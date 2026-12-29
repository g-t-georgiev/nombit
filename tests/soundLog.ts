import { vi } from "vite-plus/test";
import {
  SoundPlayer,
  type Engine,
  type PlayOptions,
  type Playing,
  type SoundAsset,
} from "../src/audio/SoundPlayer";
import { onSoundSaved, reloadSounds } from "../src/audio/soundFiles";
import { AgentDriver } from "../src/agent/AgentDriver";
import { EventBus } from "../src/core/EventBus";
import GameEngine from "../src/game/GameEngine";
import { GameRunner } from "../src/game/GameRunner";
import { GameSound } from "../src/game/sound/GameSound";

/**
 * A game whose every sound is written down: which, on what channel, from where, what it cuts off,
 * or holds, and the frame rate they are to follow. The recordings in `tests/fixtures/sounds/` were made before the shared engine took
 * over from the game's own, so a change that alters a sound's moment or place shows
 * (`soundRecordings.test.ts`). What a sound is like is the engine's business, not theirs.
 */

const short = (n: number) => String(Number(n.toFixed(4)));

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** The browser's audio and what the game asks of it. */
export class AudioLog {
  public now = 0;
  public state: AudioContextState = "running";
  private began: string[] = [];
  private cut: string[] = [];
  private held: string[] = [];
  private resumed: string[] = [];
  private frameRate: string | null = null;
  /** Whether the game asked the browser to let its clock run (how often doesn't matter). */
  private asked = false;

  public ask() {
    if (this.state !== "running") this.asked = true;
  }

  public begin(key: string, sound: SoundAsset, options: PlayOptions): void {
    const { channel = key, from = 0 } = options;
    this.began.push(
      [
        `play ${key} #${hash(JSON.stringify(sound))} on ${channel}`,
        from ? `from ${short(from)}` : "",
      ]
        .filter(Boolean)
        .join(" ")
    );
  }

  public stopped(key: string): void {
    this.cut.push(key);
  }

  public paused(key: string): void {
    this.held.push(key);
  }

  public wentOn(key: string): void {
    this.resumed.push(key);
  }

  public frames(rate: number): void {
    this.frameRate = short(rate);
  }

  /** What was heard to begin and end since the last call, in a line, or null. */
  public take(): string | null {
    const parts = [...this.began.sort()];
    if (this.resumed.length) parts.unshift(`go on with ${this.resumed.sort().join(" ")}`);
    if (this.held.length) parts.unshift(`hold ${this.held.sort().join(" ")}`);
    if (this.cut.length) parts.unshift(`cut ${this.cut.sort().join(" ")}`);
    if (this.asked) parts.push("ask to run");
    if (this.frameRate !== null) parts.unshift(`follow ${this.frameRate} frames a second`);
    this.began = [];
    this.cut = [];
    this.held = [];
    this.resumed = [];
    this.asked = false;
    this.frameRate = null;
    return parts.length ? parts.join(", ") : null;
  }
}

/**
 * Stands in for the shared engine: its calls, written down. A sound is ready a moment after it is
 * loaded, and one made in a game's frames goes as fast as the frame rate says.
 */
export function loggedEngine(log: AudioLog): Engine {
  const sounds = new Map<string, SoundAsset>();
  const playing = new Map<
    Playing,
    { channel?: string; rebase(): void; pause(): void; resume(): void }
  >();
  let frameRate: number | undefined;
  const engine: Engine = {
    volume: 1,
    get clock() {
      return { time: log.now, running: log.state === "running" };
    },
    get frameRate() {
      return frameRate;
    },
    set frameRate(rate) {
      if (rate === frameRate) return;
      for (const { rebase } of playing.values()) rebase();
      frameRate = rate;
      log.frames(rate!);
    },
    load: async (key, sound) => {
      await Promise.resolve();
      sounds.set(key, sound as SoundAsset);
    },
    unlock: () => {
      log.ask();
      return Promise.resolve();
    },
    play(key, options = {}) {
      const sound = sounds.get(key);
      if (!sound) throw new Error(`${key} is played before it is loaded`);
      log.begin(key, sound, options);
      const { channel, replace, from = 0 } = options;
      if (replace) engine.stop(channel);
      const { timing } = sound;
      const rate = () =>
        timing && timing.lockToFps !== false && frameRate ? frameRate / timing.fpsBasis : 1;
      const length = sound.kind === "loop" ? Infinity : sound.durationSec;
      let ended = false;
      let paused = false;
      // Seconds into the sound as it was made, and when it was there
      let last = { at: from * rate(), time: log.now };
      const place = () => last.at + (paused ? 0 : (log.now - last.time) * rate());
      const rebase = () => (last = { at: place(), time: log.now });
      const over = () => ended || place() >= length;
      const playback: Playing = {
        get state() {
          return over() ? "ended" : paused ? "paused" : "playing";
        },
        stop() {
          if (!over()) log.stopped(key);
          ended = true;
          playing.delete(playback);
        },
      };
      playing.set(playback, {
        channel,
        rebase,
        pause() {
          if (paused || over()) return;
          rebase();
          paused = true;
          log.paused(key);
        },
        resume() {
          if (!paused || over()) return;
          rebase();
          paused = false;
          log.wentOn(key);
        },
      });
      return playback;
    },
    stop(channel) {
      for (const [playback, on] of playing) {
        if (channel === undefined || on.channel === channel) playback.stop();
      }
    },
    pause(channel) {
      for (const on of playing.values()) if (on.channel === channel) on.pause();
    },
    resume(channel) {
      for (const on of playing.values()) if (on.channel === channel) on.resume();
    },
  };
  return engine;
}

/** Lets what waits for a sound to be read go on. */
export async function settled() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/** A game played with its sounds written down. */
export function soundLog() {
  const audio = new AudioLog();
  const sound = new GameSound(new SoundPlayer(() => loggedEngine(audio)));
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
    async act(what: string, doIt: () => unknown) {
      write();
      lines.push(`${frame}: -- ${what}`);
      await doIt();
      await settled();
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
      await settled();
      write();
    },
    close: () => onSoundSaved(() => {}),
  };
}
