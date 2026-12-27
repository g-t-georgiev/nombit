import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { ensureFont, fontLoaded } from "../../src/utils/fontLoader";
import { freshBrowser, mountApp, unmountApp } from "./app";
import { CANVAS_WIDTH, arcadeFont } from "../../src/game/constants";

beforeEach(freshBrowser);
afterEach(unmountApp);

/** Lit (whitish) pixels of the "HIGH SCORE" label's area: tiles 9 to 18 of the top row. */
function litPixels(ctx: CanvasRenderingContext2D, scale: number): number {
  const at = (v: number) => Math.round(v * scale);
  const data = ctx.getImageData(at(9 * 16), 0, at(10 * 16), at(16)).data;
  let lit = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 128 && data[i + 1] > 128) lit++;
  return lit;
}

/** The label as the HUD draws it (a character per tile), in `font`, at `scale`. */
function referenceLabel(font: string, scale: number): number {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(CANVAS_WIDTH * scale);
  canvas.height = Math.round(32 * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.font = font;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const text = "HIGH SCORE";
  for (let i = 0; i < text.length; i++) ctx.fillText(text[i], (9 + i) * 16 + 8, 9);
  return litPixels(ctx, scale);
}

/**
 * Whether the game's "HIGH SCORE" is drawn in the arcade font: its lit pixels are closer to the label
 * drawn in that font than to the label in the fallback font, at the canvas's own scale (it has as
 * many pixels as it shows, so it grows with the window).
 */
function labelInArcadeFont(): boolean {
  const canvas = document.querySelector("canvas")!;
  const scale = canvas.width / CANVAS_WIDTH;
  const game = litPixels(canvas.getContext("2d")!, scale);
  const arcade = referenceLabel(arcadeFont(16), scale);
  const fallback = referenceLabel('16px "Courier New", monospace', scale);
  return Math.abs(game - arcade) < Math.abs(game - fallback) && game > 0;
}

describe("e2e: the canvas pixel font", () => {
  it("the game draws its texts in Press Start 2P", async () => {
    await mountApp();
    await expect.poll(() => fontLoaded("Press Start 2P")).toBe(true);
    await expect.poll(labelInArcadeFont).toBe(true);
  });

  it("a font that failed to load is loaded again once its file is reachable", async () => {
    // Bug seen 2026-11-18: the font request failed once (the dev server was restarting) and the
    // browser never retried it, so every canvas text stayed in a thin fallback font
    expect(await ensureFont("GameTestFont", "fonts/missing.ttf", [])).toBe(false);
    expect(fontLoaded("GameTestFont")).toBe(false);
    expect(await ensureFont("GameTestFont", "fonts/PressStart2P-Regular.ttf", [])).toBe(true);
    expect(fontLoaded("GameTestFont")).toBe(true);
  });
});
