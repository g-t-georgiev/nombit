import { SoundEngine, type Playback, type PlayOptions, type SoundAsset } from "@gs2d/sound-engine";

export type { PlayOptions, SoundAsset };

/** A sound being played, as far as the game looks at it. */
export type Playing = Pick<Playback, "state" | "position" | "stop">;

/** The page's audio: the browser's clock, and the engine that plays on it. */
export interface PageAudio {
  context: Pick<AudioContext, "currentTime" | "state">;
  engine: Pick<SoundEngine, "load" | "prepare" | "stop" | "unlock" | "volume"> & {
    play(key: string, options?: PlayOptions): Playing;
  };
}

/** The page's own audio, or null where there is none (tests, a server). */
function pageAudio(): PageAudio | null {
  if (typeof AudioContext === "undefined") return null;
  const context = new AudioContext();
  return { context, engine: new SoundEngine({ context }) };
}

/**
 * Plays loaded sounds by key: `play("coin", { channel, replace, from, rate, seconds })`. The sound
 * itself is made by the engine Game Studio 2D shares with its games (`@gs2d/sound-engine`), so it
 * is what was heard in the Studio. This adds what a game needs around it: a switch that also ends
 * what plays, an error for a key that was never loaded, and the audio's clock.
 *
 * It knows nothing of this game. Which sound belongs to what, and when, is decided in
 * `game/sound/`. A test keeps game code out of here.
 */
export class SoundPlayer {
  private readonly audio: PageAudio | null;
  private readonly keys = new Set<string>();
  private enabled = true;

  constructor(audio: () => PageAudio | null = pageAudio) {
    this.audio = audio();
  }

  /**
   * Puts a sound under a key. Under a key in use, the old one is played until the new one is
   * ready, and stays if it can't be read; what plays already goes on. Resolves when it is ready.
   */
  public async load(key: string, sound: SoundAsset): Promise<void> {
    this.keys.add(key);
    await this.audio?.engine.load(key, sound);
  }

  /** Makes a loaded sound ready to start at once at another speed, until it is loaded again. */
  public async prepare(key: string, speed: Pick<PlayOptions, "rate" | "seconds">): Promise<void> {
    await this.audio?.engine.prepare(key, speed);
  }

  /**
   * Plays the sound loaded under `key`; null while the sound is off, or can't be had. Throws when
   * nothing was loaded there: the engine would take the key for a file's address.
   */
  public play(key: string, options?: PlayOptions): Playing | null {
    if (!this.keys.has(key)) throw new Error(`No sound is loaded as "${key}".`);
    if (!this.audio || !this.enabled) return null;
    return this.audio.engine.play(key, options);
  }

  /** Ends what plays on a channel, or everything. */
  public stop(channel?: string): void {
    this.audio?.engine.stop(channel);
  }

  /** Sound on or off. Off ends everything that plays, so nothing comes back halfway. */
  public setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  /** The volume of everything, from 0 to 1. */
  public setVolume(volume: number): void {
    if (this.audio) this.audio.engine.volume = volume;
  }

  /**
   * Asks the browser to let the audio run if it is held, which it is until the first click or key
   * on the page. Cheap, so ask again whenever something should be heard. Returns whether sounds
   * can be played (false: off, or no audio).
   */
  public wake(): boolean {
    if (!this.audio || !this.enabled) return false;
    if (!this.clock.running) this.audio.engine.unlock().catch(() => {});
    return true;
  }

  /** The audio's own clock: its seconds, and whether it runs (held, it stands still at 0). */
  public get clock(): { time: number; running: boolean } {
    const context = this.audio?.context;
    return { time: context?.currentTime ?? 0, running: context?.state === "running" };
  }
}
