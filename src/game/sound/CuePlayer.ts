import type { SoundPlayer } from "../../audio/SoundPlayer";
import { CUES, type Cue, type SoundEvent } from "./soundTable";

/** Plays the short sounds of what happens, as `CUES` says. */
export class CuePlayer {
  /**
   * Per cue: which of its sounds is next, and when it was last heard. "Last" begins at 0, where a
   * clock the browser still holds stands too: chomps before the first click are left out, rather
   * than all heard at once when it starts.
   */
  private readonly turns = new Map<Cue, { next: number; last: number }>();

  constructor(private readonly player: SoundPlayer) {}

  public play(event: SoundEvent): void {
    const cue = CUES[event];
    if (!cue || !this.player.wake()) return;
    const turn = this.turns.get(cue) ?? { next: 0, last: 0 };
    this.turns.set(cue, turn);
    if (cue.minGapSec !== undefined) {
      const now = this.player.clock.time;
      if (now - turn.last < cue.minGapSec) return;
      turn.last = now;
    }
    const key = cue.keys[turn.next];
    turn.next = (turn.next + 1) % cue.keys.length;
    this.player.play(key, { channel: cue.channel, replace: cue.replace, seconds: cue.seconds });
  }
}
