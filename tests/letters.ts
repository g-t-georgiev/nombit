import { vi } from "vite-plus/test";
import { FONT_CLIPS, FONT_SIZES, type TextSize, letterClip } from "../src/assets/font";
import { skin } from "../src/assets/skin";
import { RENDER_TILE_SIZE as T } from "../src/game/constants";

/** A letter the game drew: which, its middle on the canvas, and its color. */
export interface Letter {
  char: string;
  clip: string;
  x: number;
  y: number;
  color: string | undefined;
  size: TextSize;
}

const CHARS = new Map(
  (Object.keys(FONT_SIZES) as TextSize[]).flatMap((size) =>
    FONT_SIZES[size].chars.map((char) => [letterClip(char, size)!, { char, size }] as const)
  )
);

/**
 * Runs `draw` with the game's letters in the skin, and returns the letters it drew, in order.
 * They go no further than the skin; everything else is drawn as it would be.
 * `onLetter` is told of each as it is drawn (its order among the rest).
 */
export function lettersDrawn(draw: () => void, onLetter?: (char: string) => void): Letter[] {
  const letters: Letter[] = [];
  skin.addSheet(
    {
      version: 1,
      kind: "spritesheet",
      id: "test-letters",
      name: "test-letters",
      image: "letters.png",
      width: FONT_CLIPS.length,
      height: 1,
      frames: Object.fromEntries(FONT_CLIPS.map((c, i) => [c, { x: i, y: 0, w: 1, h: 1 }])),
    },
    {} as CanvasImageSource
  );
  const real = skin.draw.bind(skin);
  const spy = vi.spyOn(skin, "draw").mockImplementation((ctx, clip, select, x, y, options) => {
    const letter = CHARS.get(clip);
    if (!letter) return real(ctx, clip, select, x, y, options);
    letters.push({ ...letter, clip, x, y, color: options?.tint });
    onLetter?.(letter.char);
    return true;
  });
  try {
    draw();
  } finally {
    spy.mockRestore();
    skin.remove("test-letters");
  }
  return letters;
}

/** The texts the letters make: letters side by side on a line, with single spaces kept. */
export function textsOf(letters: Letter[]): string[] {
  const texts: string[] = [];
  let last: Letter | undefined;
  for (const letter of letters) {
    const steps = last ? (letter.x - last.x) / ((FONT_SIZES[letter.size].width * T) / 8) : 0;
    const joins = last && letter.y === last.y && letter.color === last.color;
    if (joins && steps === 1) texts[texts.length - 1] += letter.char;
    else if (joins && steps === 2) texts[texts.length - 1] += ` ${letter.char}`;
    else texts.push(letter.char);
    last = letter;
  }
  return texts;
}
