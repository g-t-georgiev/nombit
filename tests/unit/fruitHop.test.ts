/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import type { SpriteSheetAsset } from "../../src/assets/contracts";
import { clipsFromSpriteNames } from "../../src/assets/Clip";
import { CLIP } from "../../src/assets/skin";
import { FRUIT_CYCLE_FRAMES } from "../../src/game/constants";
import { frameFor } from "../../src/game/render/skinDraw";

describe("The fruit's move (our own touch, drawn only)", () => {
  const step = (frame: number | undefined, drawings = 4) =>
    (frameFor(CLIP.fruit("Cherry"), drawings, { frame }) as { step: number }).step;
  const cycle = Array.from({ length: FRUIT_CYCLE_FRAMES }, (_, i) => step(i));

  it("plays its drawings once, held for frames, then rests on the first; again every cycle", () => {
    const runs = cycle.filter((s, i) => i === 0 || s !== cycle[i - 1]);
    expect(runs).toEqual([1, 2, 3, 0]);
    expect(cycle.filter((s) => s === 0).length).toBeGreaterThan(FRUIT_CYCLE_FRAMES / 2);
    expect(step(FRUIT_CYCLE_FRAMES * 3 + 5)).toBe(cycle[5]);
  });

  it("holds still when drawn once, and in the HUD (no frame)", () => {
    expect([0, 10, 50].map((f) => step(f, 1))).toEqual([0, 0, 0]);
    expect(step(undefined)).toBe(0);
  });

  it("the game's art draws it as a hop: up 1, 2 and 1 pixels", () => {
    const sheet = JSON.parse(
      readFileSync("assets/sprites/sprites.sheet.json", "utf8")
    ) as SpriteSheetAsset;
    const { sprites } = clipsFromSpriteNames(Object.keys(sheet.frames)).get(CLIP.fruit("Cherry"))!;
    const tops = sprites.map((s) => sheet.frames[s].source!.y);
    expect(tops.map((y) => tops[0] - y)).toEqual([0, 1, 2, 1]);
  });
});
