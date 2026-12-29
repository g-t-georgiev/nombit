import type { SoundPlayer } from "../../audio/SoundPlayer";
import { CUES, type Cue, GAME_CHANNELS, type SoundEvent } from "./soundTable";

/** Plays the short sounds of what happens, as `CUES` says. */
export class CuePlayer {
  /**
   * Per cue: which of its sounds is next, and when it was last heard. "Last" begins at 0, where a
   * clock the browser still holds stands too: chomps before the first click are left out, rather
   * than all heard at once when it starts.
   */
  private readonly turns = new Map<Cue, { next: number; last: number }>();

  /** Whether the game is held. */
  private held = false;
  /** Whether what played when it was held still waits to go on. */
  private waiting = false;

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
    this.player.play(key, { channel: cue.channel, replace: cue.replace });
  }

  /**
   * The game is held, or goes on: its sounds wait where they are, and go on with it. One that
   * begins meanwhile (a frame stepped by hand) is heard.
   */
  public hold(held: boolean): void {
    if (held === this.held) return;
    this.held = this.waiting = held;
    for (const channel of GAME_CHANNELS) {
      if (held) this.player.pause(channel);
      else this.player.resume(channel);
    }
  }

  /** Ends the game's sounds: it is no longer where they began. */
  public cutOff(): void {
    this.waiting = false;
    for (const channel of GAME_CHANNELS) this.player.stop(channel);
  }

  /** The held game is stepped by hand: what waited for it has lost its place, and ends. */
  public stepped(): void {
    if (this.waiting) this.cutOff();
  }
}
