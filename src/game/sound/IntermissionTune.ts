import type { Playing, SoundPlayer } from "../../audio/SoundPlayer";
import { TUNES } from "./soundTable";

/** How far a tune may be off its scene before it is put back in step. */
const DRIFT_SEC = 0.15;

/** Where an intermission's scene is. */
export interface TunePlace {
  /** The intermission's number. */
  number: number;
  /** How far the scene is, in seconds at the arcade's speed. */
  atSec: number;
  /** How fast it runs, 1 being the arcade's speed. */
  rate: number;
}

/** Keeps an intermission's tune in step with its scene. */
export class IntermissionTune {
  private tune: { number: number; key: string; rate: number; playback: Playing } | null = null;

  constructor(private readonly player: SoundPlayer) {}

  /** The number of the intermission whose tune is playing, or null (for tests and debugging). */
  public get playing(): number | null {
    return this.tune?.number ?? null;
  }

  /**
   * Called on every frame of a scene (null: there is none, or it is held). Starts the tune at the
   * scene's place, and again when the two drift apart (a pause, a rewind, another game speed).
   */
  public follow(place: TunePlace | null): void {
    if (!place) return this.stop();
    const { number, atSec, rate } = place;
    const key = TUNES.keys[number];
    if (key === undefined || !this.player.wake()) return;
    const { tune } = this;
    if (tune?.number === number && tune.rate === rate) {
      // While the browser holds the sound back, its clock stands still: nothing to compare
      if (!this.player.clock.running) return;
      const { position } = tune.playback; // null until it is ready, and once it is over
      if (position === null) return;
      if (Math.abs(position * rate - atSec) < DRIFT_SEC * Math.max(1, rate)) return;
    }
    const playback = this.player.play(key, {
      channel: TUNES.channel,
      replace: true,
      from: atSec / rate,
      rate,
    });
    this.tune = playback && { number, key, rate, playback };
  }

  /** Makes a tune ready to start on time at the speed the game runs at. */
  public prepare(number: number, rate: number): void {
    const key = TUNES.keys[number];
    if (key === undefined) return;
    this.player.prepare(key, { rate }).catch((error: unknown) => {
      console.error(`The sound "${key}" can't be made ready:`, error);
    });
  }

  public stop(): void {
    if (!this.tune) return;
    this.tune = null;
    this.player.stop(TUNES.channel);
  }

  /** Whether the tune playing is the sound under this key. */
  public plays(key: string): boolean {
    return this.tune?.key === key;
  }

  /**
   * Another sound is ready under a key: if it is the tune's, the tune stops, and the scene's next
   * frame starts it again, at its place.
   */
  public soundChanged(key: string): void {
    if (this.plays(key)) this.stop();
  }
}
