import { type AnimationClip, type TimingBasis, frameMs } from "./contracts";

/**
 * Which frame of a clip to show:
 * - `ms`: time since the clip started (playback decides what happens after the end);
 * - `index`: a frame number the game works out itself (the player's mouth follows distance
 *   moved, not time), wrapped around the clip (or held on the last frame for "once");
 * - `progress`: 0 to 1 over the whole clip (the death animation follows its sequence).
 */
export type FrameSelect = { ms: number } | { index: number } | { progress: number };

/** One clip of an animation, ready to pick frames from. */
export class Clip {
  /** The sprite of each frame, in order. */
  public readonly sprites: string[];
  /** Each frame's duration in milliseconds. */
  public readonly durations: number[];
  public readonly playback: "loop" | "once" | "pingpong";
  /** The length of one pass, in milliseconds. */
  public readonly totalMs: number;

  constructor(clip: AnimationClip, timing?: TimingBasis) {
    this.sprites = clip.frames.map((f) => f.sprite);
    this.durations = clip.frames.map((f) => Math.max(0, frameMs(f, timing)));
    this.playback = clip.playback ?? "loop";
    this.totalMs = this.durations.reduce((a, b) => a + b, 0);
  }

  public get length(): number {
    return this.sprites.length;
  }

  /** The sprite to show for `select`. */
  public spriteAt(select: FrameSelect): string {
    return this.sprites[this.indexAt(select)];
  }

  /** The frame number to show for `select`. */
  public indexAt(select: FrameSelect): number {
    const n = this.sprites.length;
    if (n === 1) return 0;
    if ("index" in select) {
      const i = Math.floor(select.index);
      return this.playback === "once" ? Math.max(0, Math.min(n - 1, i)) : ((i % n) + n) % n;
    }
    if ("progress" in select) {
      return Math.max(0, Math.min(n - 1, Math.floor(select.progress * n)));
    }
    return this.indexAtMs(select.ms);
  }

  private indexAtMs(ms: number): number {
    const n = this.sprites.length;
    if (this.totalMs <= 0) return 0;
    let t = Math.max(0, ms);
    if (this.playback === "once") {
      if (t >= this.totalMs) return n - 1;
    } else if (this.playback === "pingpong") {
      // Forward, then back without repeating the ends: 0 1 2 3 2 1 0 1 ...
      const back = this.durations.slice(1, -1).reduce((a, b) => a + b, 0);
      const period = this.totalMs + back;
      t %= period;
      if (t >= this.totalMs) {
        let rest = t - this.totalMs;
        for (let i = n - 2; i >= 1; i--) {
          if (rest < this.durations[i]) return i;
          rest -= this.durations[i];
        }
        return 0;
      }
    } else {
      t %= this.totalMs;
    }
    for (let i = 0; i < n; i++) {
      if (t < this.durations[i]) return i;
      t -= this.durations[i];
    }
    return n - 1;
  }
}
