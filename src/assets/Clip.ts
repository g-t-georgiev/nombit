/**
 * One clip: the sprites of an animation, in order, and how it repeats. The game picks a frame by
 * a whole number it counts itself (game frames, pixels moved, a phase's frames), as the arcade
 * games did: no clock time and no fractions, so a frame shows for an exact number of game frames.
 * Durations written in the art files are not used for this (see assets/skin.ts, CLIP_TABLE).
 */
export type Playback = "loop" | "once" | "pingpong";

export class Clip {
  constructor(
    /** The sprite of each drawing, in order. */
    public readonly sprites: readonly string[],
    public readonly playback: Playback = "loop"
  ) {}

  public get length(): number {
    return this.sprites.length;
  }

  /** The drawing for step `step` (0, 1, 2, ...): wrapped, held on the last, or back and forth. */
  public indexAt(step: number): number {
    const n = this.sprites.length;
    const i = Math.max(0, Math.floor(step));
    if (n === 1) return 0;
    if (this.playback === "once") return Math.min(n - 1, i);
    if (this.playback === "pingpong") {
      // 0 1 2 3 2 1 | 0 1 ...: the ends aren't repeated
      const period = 2 * n - 2;
      const k = i % period;
      return k < n ? k : period - k;
    }
    return i % n;
  }

  public spriteAt(step: number): string {
    return this.sprites[this.indexAt(step)];
  }

  /** The drawing for `done` of `total` (whole frames of a timed phase): evenly spread, once. */
  public spriteOver(done: number, total: number): string {
    const n = this.sprites.length;
    if (total <= 0) return this.sprites[n - 1];
    const i = Math.floor((Math.max(0, Math.min(done, total - 1)) * n) / total);
    return this.sprites[Math.min(n - 1, i)];
  }
}

/**
 * The art tools' frame naming, which makes a clip out of sprites: the frames of clip X are the
 * sprites named X, a separator, and a number ("nibble.move.left/0", "nibble.move.left_1",
 * "nibble.move.left-0002", "nibble.move.left 3", "nibble.move.left(4)"), ordered by the number
 * (it may start at 0 or 1, be zero-padded, and have gaps). Separators: / _ - . and space.
 */
const NUMBERED = /^(.+?)(?:[/_\-. ]|\s?\()(\d+)\)?$/;

/**
 * The clips a sheet's sprite names give: every numbered series (X<sep><n>) is clip X, and every
 * sprite is also a one-frame clip under its own exact name. A series wins over a sprite named
 * exactly X. (Names are not grouped by "everything before the last number" as a whole: score.100
 * and score.200 stay the one-frame clips "score.100" and "score.200"; the series "score" they
 * also make is simply never asked for.)
 */
export function clipsFromSpriteNames(names: Iterable<string>): Map<string, Clip> {
  const series = new Map<string, Array<{ n: number; sprite: string }>>();
  const clips = new Map<string, Clip>();
  for (const sprite of names) {
    clips.set(sprite, new Clip([sprite]));
    const m = NUMBERED.exec(sprite);
    if (!m) continue;
    const list = series.get(m[1]) ?? [];
    list.push({ n: Number(m[2]), sprite });
    series.set(m[1], list);
  }
  for (const [name, frames] of series) {
    frames.sort((a, b) => a.n - b.n);
    clips.set(name, new Clip(frames.map((f) => f.sprite)));
  }
  return clips;
}
