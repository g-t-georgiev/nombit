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

/** A tune being played: how far it is, told as the scene's place is, and when it was. */
interface Tune {
  number: number;
  key: string;
  atSec: number;
  time: number;
  playback: Playing;
}

/** Keeps an intermission's tune in step with its scene. */
export class IntermissionTune {
  private tune: Tune | null = null;

  constructor(private readonly player: SoundPlayer) {}

  /** The number of the intermission whose tune is playing, or null (for tests and debugging). */
  public get playing(): number | null {
    return this.tune?.number ?? null;
  }

  /**
   * Called on every frame of a scene (null: there is none, or it is held). Starts the tune at the
   * scene's place, and again when the two drift apart (a rewind, a hidden tab). It follows the
   * game's speed by itself.
   */
  public follow(place: TunePlace | null): void {
    if (!place) return this.stop();
    const { number, atSec, rate } = place;
    const key = TUNES.keys[number];
    if (key === undefined || !this.player.wake()) return;
    const { time, running } = this.player.clock;
    const { tune } = this;
    if (tune?.number === number) {
      const passed = time - tune.time;
      tune.time = time;
      // Held back by the browser, not read yet, or over: nothing to compare
      if (!running || tune.playback.state !== "playing") return;
      tune.atSec += passed * rate;
      if (Math.abs(tune.atSec - atSec) < DRIFT_SEC * Math.max(1, rate)) return;
    }
    const from = atSec / rate;
    const playback = this.player.play(key, { channel: TUNES.channel, replace: true, from });
    this.tune = playback && { number, key, atSec, time, playback };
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
