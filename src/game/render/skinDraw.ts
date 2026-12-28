/**
 * Drawing from the skin in the game's canvas. An art pixel is a sim pixel, so sprites are placed
 * at RENDER_SCALE canvas units per art pixel. Which drawing of a clip shows comes from whole
 * numbers the game counts (assets/skin.ts, clipTiming): game frames, the mouth's position, a
 * phase's frames. Never clock time.
 */
import { clipTiming, skin } from "../../assets/skin";
import type { FrameSelect } from "../../assets/SkinRegistry";
import type { DrawOptions } from "../../assets/SpriteSheet";
import type { GameSettings } from "../../types";
import { RENDER_SCALE } from "../constants";

/** The mouth as the game has it: its frame (0 closed, 1 half, 2 wide) and position (0-7, or -1). */
export interface Mouth {
  frame: 0 | 1 | 2;
  /** Pixels into the 8-pixel chomp, -1 before Nibble first moves (closed). */
  position: number;
}

/** What the game counts, for the clip's timing to pick from (each clip uses one). */
export interface Counters {
  /** Game frames (the enemies' body, the energizers, the bonus fruit in the maze). */
  frame?: number;
  /** Nibble's mouth. */
  mouth?: Mouth;
  /** Frames done of a timed phase, and its length (the death). */
  phase?: { done: number; total: number };
}

/** The clip variant the display options ask for ("colorblind"), if any. */
export const paletteVariant = (settings: Pick<GameSettings, "colorblindPalette">) =>
  settings.colorblindPalette ? "colorblind" : undefined;

/** Which drawing of clip `name` (with `drawings` drawings) the counters give. */
export function frameFor(name: string, drawings: number, counters: Counters): FrameSelect {
  const timing = clipTiming(name);
  switch (timing.driver) {
    case "mouth": {
      const mouth = counters.mouth ?? { frame: 0, position: -1 };
      if (drawings === 3) return { step: mouth.frame }; // closed, half, wide
      if (mouth.position < 0) return { step: 0 };
      return { step: Math.floor((mouth.position * drawings) / 8) };
    }
    case "phase": {
      const phase = counters.phase ?? { done: 0, total: 1 };
      const { last = [] } = timing;
      const before = drawings - last.length;
      if (last.length === 0 || before < 1) return phase; // too few drawings: evenly spread
      const begun = last.filter((frame) => phase.done >= frame).length;
      if (begun > 0) return { step: before + begun - 1 };
      return { step: Math.floor((phase.done * before) / last[0]) };
    }
    case "frames":
      return { step: Math.floor((counters.frame ?? 0) / timing.every) };
    case "burst": {
      if (counters.frame === undefined) return { step: 0 }; // at rest: the HUD's fruit
      const step = Math.floor((counters.frame % timing.cycle) / timing.every) + 1;
      return { step: step < drawings ? step : 0 };
    }
    case "still":
      return { step: 0 };
  }
}

/** Draws a clip's frame at canvas (x, y); false when no skin has the clip. */
export function drawClip(
  ctx: CanvasRenderingContext2D,
  name: string,
  counters: Counters,
  x: number,
  y: number,
  options: Omit<DrawOptions, "unitsPerArtPixel"> & { variant?: string } = {}
): boolean {
  const found = skin.clip(name, options.variant);
  if (!found) return false;
  const select = frameFor(name, found.clip.length, counters);
  return skin.draw(ctx, name, select, x, y, { ...options, unitsPerArtPixel: RENDER_SCALE });
}
