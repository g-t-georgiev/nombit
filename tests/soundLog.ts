import { vi } from "vite-plus/test";
import {
  SoundPlayer,
  type PageAudio,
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

/** The browser's audio and what the game asks of it. */
export class AudioLog {
  public now = 0;
  public state: AudioContextState = "running";
  private began: string[] = [];
  private cut: string[] = [];
  /** The sounds made ready at another speed or length. */
  public prepared: string[] = [];
  /** Whether the game asked the browser to let its clock run (how often doesn't matter). */
  private asked = false;

  public ask() {
    if (this.state !== "running") this.asked = true;
  }

  public begin(key: string, sound: SoundAsset, options: PlayOptions): void {
    const { channel = key, from = 0, rate = 1, seconds } = options;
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

  public stopped(key: string): void {
    this.cut.push(key);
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

/**
 * Stands in for the page's audio: the shared engine's calls, written down. A sound is ready a
 * moment after it is loaded, and at another speed only once it was prepared or played at it.
 */
export function loggedAudio(log: AudioLog): PageAudio {
  const sounds = new Map<string, SoundAsset>();
  const playing = new Map<Playing, { channel?: string }>();
  const context = {
    get currentTime() {
      return log.now;
    },
    get state() {
      return log.state;
    },
  };
  const engine: PageAudio["engine"] = {
    volume: 1,
    load: async (key, sound) => {
      await Promise.resolve();
      sounds.set(key, sound as SoundAsset);
    },
    prepare: async (key, { rate, seconds }) => {
      await Promise.resolve();
      if (typeof key === "string" && !sounds.has(key))
        throw new Error(`Nothing to prepare: ${key}`);
      log.prepared.push(`${key as string} ${rate === undefined ? `in ${seconds} s` : rate}`);
    },
    unlock: () => {
      log.ask();
      return Promise.resolve();
    },
    play(key, options = {}) {
      const sound = sounds.get(key);
      if (!sound) throw new Error(`${key} is played before it is loaded`);
      log.begin(key, sound, options);
      const { channel, replace, from = 0, rate = 1, seconds } = options;
      if (replace) engine.stop(channel);
      const startedAt = log.now;
      const length = sound.kind === "loop" ? Infinity : (seconds ?? sound.durationSec / rate);
      let ended = false;
      const place = () => from + log.now - startedAt;
      const over = () => ended || place() >= length;
      const playback: Playing = {
        get state() {
          return over() ? "ended" : "playing";
        },
        get position() {
          return over() ? null : place();
        },
        stop() {
          if (!over()) log.stopped(key);
          ended = true;
          playing.delete(playback);
        },
      };
      playing.set(playback, { channel });
      return playback;
    },
    stop(channel) {
      for (const [playback, on] of playing) {
        if (channel === undefined || on.channel === channel) playback.stop();
      }
    },
  };
  return { context, engine };
}

/** Lets what waits for a sound to be read go on. */
export async function settled() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/** A game played with its sounds written down. */
export function soundLog() {
  const audio = new AudioLog();
  const sound = new GameSound(new SoundPlayer(() => loggedAudio(audio)));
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
