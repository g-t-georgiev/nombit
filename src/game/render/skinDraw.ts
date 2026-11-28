/**
 * Drawing from the skin in the game's canvas: an art pixel is a sim pixel, so sprites are placed
 * at RENDER_SCALE canvas units per art pixel, and clip time runs on game frames.
 */
import { skin } from "../../assets/skin";
import type { FrameSelect } from "../../assets/Clip";
import type { DrawOptions } from "../../assets/SpriteSheet";
import type { GameSettings } from "../../types";
import { ARCADE_REFRESH_HZ, RENDER_SCALE } from "../constants";

/** Game frames as clip time (the arcade's frames, 60.606 a second). */
export const gameMs = (frames: number): number => (frames * 1000) / ARCADE_REFRESH_HZ;

/** The clip variant the display options ask for ("colorblind"), if any. */
export const paletteVariant = (settings: Pick<GameSettings, "colorblindPalette">) =>
  settings.colorblindPalette ? "colorblind" : undefined;

/** Draws a clip's frame at canvas (x, y); false when no skin has the clip. */
export function drawClip(
  ctx: CanvasRenderingContext2D,
  name: string,
  select: FrameSelect,
  x: number,
  y: number,
  options: Omit<DrawOptions, "unitsPerArtPixel"> & { variant?: string } = {}
): boolean {
  return skin.draw(ctx, name, select, x, y, { ...options, unitsPerArtPixel: RENDER_SCALE });
}
