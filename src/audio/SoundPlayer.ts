import { SoundEngine, type Playback, type PlayOptions, type SoundAsset } from "@gs2d/sound-engine";

export type { PlayOptions, SoundAsset };

/** A sound being played, as far as the game looks at it. */
export type Playing = Pick<Playback, "state" | "stop">;

/** What is used of the shared engine. */
export type Engine = Pick<
  SoundEngine,
  "load" | "stop" | "pause" | "resume" | "unlock" | "volume" | "frameRate" | "clock"
> & { play(key: string, options?: PlayOptions): Playing };

/** The engine on the page's audio, or null where there is none (tests, a server). */
function pageEngine(): Engine | null {
  if (typeof AudioContext === "undefined") return null;
  // Made now, and not with the first sound, which would be late by it
  return new SoundEngine({ context: new AudioContext() });
}

/**
 * Plays loaded sounds by key: `play("coin", { channel, replace, from })`. The sound itself is made
 * by the engine Game Studio 2D shares with its games (`@gs2d/sound-engine`), so it is what was heard
 * in the Studio. This adds what a game needs around it: a switch that also ends what plays, and an
 * error for a key that was never loaded.
 *
 * It knows nothing of this game. Which sound belongs to what, and when, is decided in
 * `game/sound/`. A test keeps game code out of here.
 */
export class SoundPlayer {
  private readonly engine: Engine | null;
  private readonly keys = new Set<string>();
  private enabled = true;

  constructor(engine: () => Engine | null = pageEngine) {
    this.engine = engine();
  }

  /**
   * Puts a sound under a key. Under a key in use, the old one is played until the new one is
   * ready, and stays if it can't be read; what plays already goes on. Resolves when it is ready.
   */
  public async load(key: string, sound: SoundAsset): Promise<void> {
    this.keys.add(key);
    await this.engine?.load(key, sound);
  }

  /**
   * How many frames the game runs a second. Sounds made in a game's frames (a `timing`, unless its
   * `lockToFps` is false) last as many of these, at the same pitch; what plays goes on from where
   * it is. It may change at any time, and be set again and again; 0, a game that stands still,
   * changes nothing.
   */
  public setFrameRate(framesPerSecond: number): void {
    if (this.engine && framesPerSecond > 0) this.engine.frameRate = framesPerSecond;
  }

  /**
   * Plays the sound loaded under `key`; null while the sound is off, or can't be had. Throws when
   * nothing was loaded there: the engine would take the key for a file's address.
   */
  public play(key: string, options?: PlayOptions): Playing | null {
    if (!this.keys.has(key)) throw new Error(`No sound is loaded as "${key}".`);
    if (!this.engine || !this.enabled) return null;
    return this.engine.play(key, options);
  }

  /** Ends what plays on a channel, or everything. */
  public stop(channel?: string): void {
    this.engine?.stop(channel);
  }

  /** Holds what plays on a channel, or everything, where it is; `resume` lets it go on. */
  public pause(channel?: string): void {
    this.engine?.pause(channel);
  }

  /** What was held on a channel, or everything, goes on from where it is. */
  public resume(channel?: string): void {
    this.engine?.resume(channel);
  }

  /** Sound on or off. Off ends everything that plays, so nothing comes back halfway. */
  public setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  /** The volume of everything, from 0 to 1. */
  public setVolume(volume: number): void {
    if (this.engine) this.engine.volume = volume;
  }

  /**
   * Asks the browser to let the audio run if it is held, which it is until the first click or key
   * on the page. Cheap, so ask again whenever something should be heard. Returns whether sounds
   * can be played (false: off, or no audio).
   */
  public wake(): boolean {
    if (!this.engine || !this.enabled) return false;
    if (!this.clock.running) this.engine.unlock().catch(() => {});
    return true;
  }

  /** The audio's own clock: its seconds, and whether it runs (held, it stands still at 0). */
  public get clock(): { time: number; running: boolean } {
    return this.engine?.clock ?? { time: 0, running: false };
  }
}
