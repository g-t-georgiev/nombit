import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { SpriteSheet } from "../../src/assets/SpriteSheet";
import { freshBrowser, mountApp, unmountApp } from "./app";
import { CANVAS_WIDTH } from "../../src/game/constants";

beforeEach(freshBrowser);
afterEach(unmountApp);

/** The colors in the "HIGH SCORE" label's area (tiles 9 to 18 of the top row), and how often. */
function labelColors(): Map<string, number> {
  const canvas = document.querySelector("canvas")!;
  const scale = canvas.width / CANVAS_WIDTH;
  const at = (v: number) => Math.round(v * scale);
  const { data } = canvas.getContext("2d")!.getImageData(at(9 * 16), 0, at(10 * 16), at(16));
  const colors = new Map<string, number>();
  for (let i = 0; i < data.length; i += 4) {
    const color = `${data[i]},${data[i + 1]},${data[i + 2]}`;
    colors.set(color, (colors.get(color) ?? 0) + 1);
  }
  return colors;
}

describe("e2e: the game's own letters", () => {
  it("the texts are drawn from the packed letters, in sharp pixels", async () => {
    await mountApp();
    await expect.poll(() => labelColors().get("255,255,255") ?? 0).toBeGreaterThan(100);
    // A font would blur its edges: here the greys can only come from between two canvas pixels
    const colors = labelColors();
    const total = [...colors.values()].reduce((a, b) => a + b, 0);
    const sharp = (colors.get("255,255,255") ?? 0) + (colors.get("0,0,0") ?? 0);
    expect(sharp / total).toBeGreaterThan(0.75);
  });

  it("a tint colors the white, darkens it on the greys, and leaves the empty pixels empty", () => {
    const image = document.createElement("canvas");
    image.width = 3;
    image.height = 1;
    const art = image.getContext("2d")!;
    art.fillStyle = "#ffffff";
    art.fillRect(0, 0, 1, 1);
    art.fillStyle = "#808080";
    art.fillRect(1, 0, 1, 1);
    const sheet = new SpriteSheet(
      {
        version: 1,
        kind: "spritesheet",
        id: "t",
        name: "t",
        image: "t.png",
        width: 3,
        height: 1,
        frames: { a: { x: 0, y: 0, w: 3, h: 1, pivot: { x: 0, y: 0 } } },
      },
      image
    );
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const pixels = (tint?: string) => {
      ctx.clearRect(0, 0, 3, 1);
      sheet.draw(ctx, "a", 0, 0, { tint });
      return [...ctx.getImageData(0, 0, 3, 1).data];
    };
    expect(pixels("#ff8000")).toEqual([255, 128, 0, 255, 128, 64, 0, 255, 0, 0, 0, 0]);
    expect(pixels()).toEqual([255, 255, 255, 255, 128, 128, 128, 255, 0, 0, 0, 0]);
  });
});
