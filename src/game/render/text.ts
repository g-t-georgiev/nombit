/**
 * The game's texts, in its own letters (assets/font.ts): drawings made in white and drawn in the
 * color asked for, on the level's pixels, so they are as sharp as the actors.
 */
import { FONT_SIZES, type TextSize, letterClip } from "../../assets/font";
import { RENDER_SCALE } from "../constants";
import { drawClip } from "./skinDraw";

export interface TextOptions {
  /** What `x` is: the text's left edge (the default), middle or right edge. */
  align?: "left" | "center" | "right";
  size?: TextSize;
  /** Whole times larger (the intermission's countdown). */
  scale?: number;
}

/** Draws `text` in `color`, its middle at canvas `y`, moved to whole level pixels. */
export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  { align = "left", size = "normal", scale = 1 }: TextOptions = {}
): void {
  const width = FONT_SIZES[size].width * scale;
  const height = FONT_SIZES[size].height * scale;
  const chars = text.split("");
  const shift = align === "left" ? 0 : align === "center" ? 0.5 : 1;
  const left = Math.round(x / RENDER_SCALE - chars.length * width * shift);
  const top = Math.round(y / RENDER_SCALE - height / 2);
  chars.forEach((char, i) => {
    const clip = letterClip(char, size);
    if (!clip) return;
    const cx = (left + (i + 0.5) * width) * RENDER_SCALE;
    drawClip(ctx, clip, {}, cx, (top + height / 2) * RENDER_SCALE, { tint: color, scale });
  });
}
