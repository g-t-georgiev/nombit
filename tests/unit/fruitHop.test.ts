import { describe, expect, it } from "vite-plus/test";
import { FRUIT_HOP_FRAMES, fruitHopHeight } from "../../src/game/render/actors";

describe("The fruit's hop (our own touch, drawn only)", () => {
  const cycle = Array.from({ length: FRUIT_HOP_FRAMES }, (_, i) => fruitHopHeight(1000 - i));

  it("hops up to 2 whole pixels and back, in steps held for frames, then rests", () => {
    expect(new Set(cycle)).toEqual(new Set([0, 1, 2]));
    const changes = cycle.filter((h, i) => i > 0 && h !== cycle[i - 1]).length;
    expect(changes).toBeLessThanOrEqual(5); // a few steps per cycle, never a frame-by-frame wobble
    expect(cycle.filter((h) => h === 0).length).toBeGreaterThan(FRUIT_HOP_FRAMES / 2); // mostly at rest
  });

  it("repeats every cycle and depends on the frames left alone", () => {
    for (let f = 0; f < FRUIT_HOP_FRAMES; f++) {
      expect(fruitHopHeight(f)).toBe(fruitHopHeight(f + FRUIT_HOP_FRAMES * 3));
    }
  });
});
