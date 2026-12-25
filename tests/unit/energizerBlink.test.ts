import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { ENERGIZER_BLINK_FRAMES } from "../../src/game/constants";
import { CLIP } from "../../src/assets/skin";
import { frameFor } from "../../src/game/render/skinDraw";
import { playing } from "../helpers";

/** Whether the energizers show their first drawing (lit) of the two they are drawn with. */
const lit = (e: GameEngine): boolean => {
  const select = frameFor(CLIP.energizer, 2, { frame: e.energizerFrame }) as { step: number };
  return select.step % 2 === 0;
};

/** The energizers' look, as on footage of the original. */
describe("Energizer blink", () => {
  it("stays on through PLAYER ONE and READY", () => {
    const e = new GameEngine(0);
    expect(e.phase).toBe("PLAYER_ONE");
    while (e.playState === "READY") {
      expect(lit(e)).toBe(true);
      e.update();
    }
    expect(e.phase).toBe("PLAYING");
  });

  it("blinks in play: on and off for the same number of frames, on game frames", () => {
    const e = playing().engine;
    const seen: boolean[] = [];
    for (let i = 0; i < 4 * ENERGIZER_BLINK_FRAMES; i++) {
      seen.push(lit(e));
      e.update();
    }
    const runs: number[] = [];
    let run = 1;
    for (let i = 1; i < seen.length; i++) {
      if (seen[i] === seen[i - 1]) run++;
      else {
        runs.push(run);
        run = 1;
      }
    }
    // Whole runs between two changes are exactly the blink length
    expect(runs.slice(1).length).toBeGreaterThan(1);
    for (const r of runs.slice(1)) expect(r).toBe(ENERGIZER_BLINK_FRAMES);

    // Paused, the frame doesn't advance, so the energizers hold still
    e.paused = true;
    const held = lit(e);
    for (let i = 0; i < 2 * ENERGIZER_BLINK_FRAMES; i++) {
      e.update();
      expect(lit(e)).toBe(held);
    }
  });

  it("keeps blinking through a death", () => {
    const e = playing().engine;
    const blinky = e.enemies.BLINKY;
    blinky.location = "ACTIVE";
    blinky.x = e.player.x;
    blinky.y = e.player.y;
    e.update();
    expect(e.phase).toBe("DEATH_FREEZE");
    const seen = new Set<boolean>();
    for (let i = 0; i < 2 * ENERGIZER_BLINK_FRAMES; i++) {
      seen.add(lit(e));
      e.update();
    }
    expect(seen.size).toBe(2); // both on and off
  });
});
