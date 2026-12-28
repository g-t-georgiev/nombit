import type { SoundEngine } from "../../audio/SoundEngine";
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
  /** The tune playing: which, its speed, and when its first second was or would be. */
  private tune: { number: number; key: string; rate: number; zeroAt: number } | null = null;

  constructor(private readonly engine: SoundEngine) {}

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
    if (key === undefined || !this.engine.wake()) return;
    const { time, running } = this.engine.clock;
    const { tune } = this;
    if (tune?.number === number && tune.rate === rate) {
      // While the browser holds the sound back, its clock stands still: nothing to compare
      if (!running) return;
      if (Math.abs((time - tune.zeroAt) * rate - atSec) < DRIFT_SEC * Math.max(1, rate)) return;
    }
    const from = atSec / rate;
    this.engine.play(key, { channel: TUNES.channel, replace: true, from, rate });
    this.tune = { number, key, rate, zeroAt: time - from };
  }

  public stop(): void {
    if (!this.tune) return;
    this.tune = null;
    this.engine.stop(TUNES.channel);
  }

  /**
   * Other sounds are loaded under these keys: if the tune's is one of them it stops, and the
   * scene's next frame starts it again, at its place.
   */
  public soundsChanged(keys: ReadonlySet<string>): boolean {
    if (!this.tune || !keys.has(this.tune.key)) return false;
    this.stop();
    return true;
  }
}
