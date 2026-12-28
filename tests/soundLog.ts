import { vi } from "vite-plus/test";
import { SoundEngine } from "../src/audio/SoundEngine";
import { onSoundSaved, reloadSounds } from "../src/audio/soundFiles";
import { AgentDriver } from "../src/agent/AgentDriver";
import { EventBus } from "../src/core/EventBus";
import GameEngine from "../src/game/GameEngine";
import { GameRunner } from "../src/game/GameRunner";
import { GameSound } from "../src/game/sound/GameSound";

/**
 * A game whose every note is written down: a stand-in for the browser's audio notes each
 * oscillator started and stopped, what it plays and when. The recordings in
 * `tests/fixtures/sounds/` were made before the sound code was split up, so a change that alters
 * a sound, its moment or its order shows (`soundRecordings.test.ts`).
 */

/** A number short enough to read, and the same whichever way it was worked out. */
const short = (n: number) => String(Number(n.toFixed(4)));

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** The browser's audio, as far as the game uses it. */
class AudioLog {
  /** What happened since the last `take`. */
  private started: string[][] = [];
  private stopped: number[] = [];
  /** Whether the game asked the browser to let its clock run (how often doesn't matter). */
  private asked = false;
  private count = 0;
  public now = 0;
  public state: AudioContextState = "running";

  private param(notes: string[], name: string) {
    // Times count from the note's own moment, so a line says the same wherever it is
    const at = (t: number) => short(t - this.now);
    return {
      setValueAtTime: (v: number, t: number) => notes.push(`${name}=${short(v)}@${at(t)}`),
      linearRampToValueAtTime: (v: number, t: number) => notes.push(`${name}>${short(v)}@${at(t)}`),
    };
  }

  public readonly context = (() => {
    // oxlint-disable-next-line typescript/no-this-alias
    const log = this;
    const node = (notes: string[]) => ({
      notes,
      connect(to: { notes?: string[] }) {
        // A note's parts (its level, the siren's sweep) are written down with it
        if (to.notes && to.notes !== notes) notes.push("to", ...to.notes);
      },
      disconnect() {},
    });
    return {
      destination: {},
      get currentTime() {
        return log.now;
      },
      get state() {
        return log.state;
      },
      resume() {
        log.asked = true;
        return Promise.resolve();
      },
      createPeriodicWave: (real: Float32Array, imag: Float32Array) =>
        hash([...real, ...imag].map(short).join()),
      createGain() {
        const notes: string[] = [];
        return { ...node(notes), gain: log.param(notes, "level") };
      },
      createOscillator() {
        const notes: string[] = [];
        const id = log.count++;
        let ended = false;
        return {
          ...node(notes),
          set type(type: string) {
            notes.push(type);
          },
          frequency: log.param(notes, "hz"),
          setPeriodicWave: (wave: unknown) => notes.push(String(wave)),
          start(t: number) {
            notes.push(`start@${short(t - log.now)}`);
            log.started.push(notes);
          },
          stop(t?: number) {
            if (t !== undefined) notes.push(`end@${short(t - log.now)}`);
            else if (!ended) {
              ended = true;
              log.stopped.push(id);
            }
          },
        };
      },
    } as unknown as AudioContext;
  })();

  /** What was heard to begin and end since the last call, in a line, or null. */
  public take(): string | null {
    const parts: string[] = [];
    if (this.stopped.length) {
      parts.push(
        `stop ${this.stopped.length} (${hash(this.stopped.sort((a, b) => a - b).join())})`
      );
    }
    if (this.started.length) {
      const first = this.started[0].find((n) => n.startsWith("hz=")) ?? "";
      const all = this.started.map((notes) => notes.join(" ")).sort();
      parts.push(`start ${all.length} ${first} (${hash(all.join("\n"))})`);
    }
    if (this.asked) parts.push("ask to run");
    this.started = [];
    this.stopped = [];
    this.asked = false;
    return parts.length ? parts.join(", ") : null;
  }
}

/** A game played with its sounds written down. */
export function soundLog() {
  const audio = new AudioLog();
  const sound = new GameSound(new SoundEngine(() => audio.context));
  const engine = new GameEngine(0);
  const runner = new GameRunner(engine, { events: new EventBus(), sound });
  const agent = new AgentDriver(engine, runner);
  onSoundSaved((saved) => sound.saved(saved));

  const lines: string[] = [];
  let frame = 0;
  const write = () => {
    const heard = audio.take();
    // The same line on frame after frame (a held clock) is written once
    if (heard && !lines.at(-1)?.endsWith(`: ${heard}`)) lines.push(`${frame}: ${heard}`);
  };
  return {
    engine,
    runner,
    agent,
    audio,
    /** What was heard, as text. */
    text: () => lines.join("\n") + "\n",
    /** Something done between two frames, named in the recording. */
    act(what: string, doIt: () => void) {
      write();
      lines.push(`${frame}: -- ${what}`);
      doIt();
      write();
    },
    /** Runs frames as the page does: the clock moves on by a frame's real time after each. */
    run(frames: number, until?: () => boolean) {
      for (let i = 0; i < frames && !until?.(); i++) {
        runner.tick();
        write();
        frame++;
        const seconds = 1 / runner.ticksPerSecond;
        if (audio.state === "running") audio.now += seconds;
        vi.advanceTimersByTime(seconds * 1000);
      }
    },
    /** The sound button. */
    mute(muted: boolean) {
      engine.settings.soundEnabled = !muted;
      sound.setEnabled(!muted);
    },
    coin() {
      if (runner.cabinet.insertCoin()) sound.happened("COIN");
      runner.flush();
    },
    chooseSet: (name: string | null) => sound.chooseSet(name),
    /** A sound's file is written, or taken away (null). The game takes it up a moment later. */
    async save(path: string, file: unknown) {
      write();
      lines.push(`${frame}: -- ${file === null ? "take away" : "save"} ${path}`);
      vi.stubGlobal("fetch", () =>
        Promise.resolve(file === null ? new Response("", { status: 404 }) : Response.json(file))
      );
      await reloadSounds([path]);
      vi.unstubAllGlobals();
      write();
    },
    close: () => onSoundSaved(() => {}),
  };
}
