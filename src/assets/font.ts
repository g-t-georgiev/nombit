/**
 * The game's own letters: `font` and `font-small` in `workFiles/sprites/`, one clip per character (`font.A`,
 * `font.small.0`). Drawn by drawText (game/render/text.ts).
 */

/** The marks' clip names; letters and digits go by themselves. */
const MARKS: Record<string, string> = {
  "!": "exclamation",
  "?": "question",
  "/": "slash",
  "-": "dash",
  "+": "plus",
  "#": "hash",
  '"': "quote",
  "'": "apostrophe",
  ".": "period",
  ",": "comma",
  ":": "colon",
  "(": "open",
  ")": "close",
  "●": "bullet",
};

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split("");

/** The two sizes, in level pixels: a tile per character, and the small one (points, replay). */
export const FONT_SIZES = {
  normal: { prefix: "font.", width: 8, height: 8, chars: [...LETTERS, ...Object.keys(MARKS)] },
  small: { prefix: "font.small.", width: 5, height: 7, chars: [...LETTERS, "●"] },
} as const;

export type TextSize = keyof typeof FONT_SIZES;

/** The clip of a character, or null when that size has no drawing for it (a space, say). */
export function letterClip(char: string, size: TextSize = "normal"): string | null {
  const { prefix, chars } = FONT_SIZES[size];
  const c = char.toUpperCase();
  return (chars as readonly string[]).includes(c) ? prefix + (MARKS[c] ?? c) : null;
}

/** Every letter's clip, for the list of what the game needs. */
export const FONT_CLIPS: readonly string[] = (Object.keys(FONT_SIZES) as TextSize[]).flatMap(
  (size) => FONT_SIZES[size].chars.map((c) => letterClip(c, size)!)
);
