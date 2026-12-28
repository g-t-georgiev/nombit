import { vi } from "vite-plus/test";
import { SoundEngine, type PlayOptions, type SoundAsset } from "../src/audio/SoundEngine";
import { onSoundSaved, reloadSounds } from "../src/audio/soundFiles";
import { AgentDriver } from "../src/agent/AgentDriver";
import { EventBus } from "../src/core/EventBus";
import GameEngine from "../src/game/GameEngine";
import { GameRunner } from "../src/game/GameRunner";
import { GameSound } from "../src/game/sound/GameSound";

/**
 * A game whose every sound is written down: which, on what channel, from where, how fast, and what
 * it cuts off. The recordings in `tests/fixtures/sounds/` were made before the shared engine took
 * over from the game's own, so a change that alters a sound's moment or place shows
 * (`soundRecordings.test.ts`). What a sound is like is the engine's business, not theirs.
 */

const short = (n: number) => String(Number(n.toFixed(4)));

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

interface Heard {
  key: string;
  channel: string;
  /** When it is over by itself, on the audio's clock. */
  endsAt: number;
}

/** The browser's audio and what the game asks of it. */
class AudioLog {
  public now = 0;
  public state: AudioContextState = "running";
  private heard: Heard[] = [];
  private began: string[] = [];
  private cut: string[] = [];
  /** Whether the game asked the browser to let its clock run (how often doesn't matter). */
  private asked = false;

  public ask() {
    if (this.state !== "running") this.asked = true;
  }

  public begin(key: string, sound: SoundAsset, options: PlayOptions): void {
    const { channel = key, replace, from = 0, rate = 1, seconds } = options;
    if (replace) this.end(channel);
    const whole = sound.kind === "loop" ? Infinity : (seconds ?? sound.durationSec / rate);
    this.heard.push({ key, channel, endsAt: this.now + whole - from });
    this.began.push(
      [
        `play ${key} #${hash(JSON.stringify(sound))} on ${channel}`,
        from ? `from ${short(from)}` : "",
        rate === 1 ? "" : `rate ${short(rate)}`,
        seconds === undefined ? "" : `in ${short(seconds)} s`,
      ]
        .filter(Boolean)
        .join(" ")
    );
  }

  public end(channel?: string): void {
    this.heard = this.heard.filter((h) => {
      const over = h.endsAt <= this.now + 1e-6;
      if (over || (channel !== undefined && h.channel !== channel)) return !over;
      this.cut.push(h.key);
      return false;
    });
  }

  /** What was heard to begin and end since the last call, in a line, or null. */
  public take(): string | null {
    const parts = [...this.began.sort()];
    if (this.cut.length) parts.unshift(`cut ${this.cut.sort().join(" ")}`);
    if (this.asked) parts.push("ask to run");
    this.began = [];
    this.cut = [];
    this.asked = false;
    return parts.length ? parts.join(", ") : null;
  }
}

/** Today's engine, its requests written down. */
class LoggedEngine extends SoundEngine {
  private readonly sounds = new Map<string, SoundAsset>();

  constructor(private readonly log: AudioLog) {
    const param = { setValueAtTime() {}, linearRampToValueAtTime() {} };
    const node = () => ({
      connect() {},
      disconnect() {},
      gain: param,
      frequency: param,
      setPeriodicWave() {},
      start() {},
      stop() {},
    });
    super(
      () =>
        ({
          get currentTime() {
            return log.now;
          },
          get state() {
            return log.state;
          },
          resume: () => (log.ask(), Promise.resolve()),
          createPeriodicWave: () => ({}),
          createGain: node,
          createOscillator: node,
        }) as unknown as AudioContext
    );
  }

  public override load(key: string, sound: SoundAsset) {
    this.sounds.set(key, sound);
    super.load(key, sound);
  }

  public override play(key: string, options: PlayOptions = {}) {
    const playback = super.play(key, options);
    if (playback.active) this.log.begin(key, this.sounds.get(key)!, options);
    return playback;
  }

  public override stop(channel?: string) {
    this.log.end(channel);
    super.stop(channel);
  }

  public override setEnabled(enabled: boolean) {
    if (!enabled) this.log.end();
    super.setEnabled(enabled);
  }
}

/** Lets what waits for a sound to be read go on. */
async function settled() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/** A game played with its sounds written down. */
export function soundLog() {
  const audio = new AudioLog();
  const sound = new GameSound(new LoggedEngine(audio));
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
