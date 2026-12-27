import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { getElroyDotThresholds } from "../../src/game/levelTable";
import { getElroyStage } from "../../src/controllers/EnemyAiController";

describe("Layer 2 Integration Tests: Vex Cruise Elroy Progression", () => {
  it("should increase Vex speed tier when dots remaining reach Elroy 1 and Elroy 2 thresholds", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";

    const speedAt = (stage: 0 | 1 | 2) => {
      vex.elroyStage = stage;
      return vex.getSpeedPercentage(engine.maze, 1);
    };
    const baseSpeedPct = speedAt(0);
    const elroy1SpeedPct = speedAt(1);
    const elroy2SpeedPct = speedAt(2);

    expect(baseSpeedPct).toBe(75);
    expect(elroy1SpeedPct).toBe(80);
    expect(elroy2SpeedPct).toBe(85);
    expect(elroy1SpeedPct).toBeGreaterThan(baseSpeedPct);
    expect(elroy2SpeedPct).toBeGreaterThan(elroy1SpeedPct);
  });

  it("Cruise Elroy Vex keeps chasing Nibble during a scatter wave", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const vex = engine.enemies.VEX;
    const loom = engine.enemies.LOOM;
    vex.location = "ACTIVE";
    loom.location = "ACTIVE";
    vex.wave = "CHASE";
    loom.wave = "CHASE";

    // Set dots remaining to trigger Cruise Elroy 1
    engine.dotsRemaining = 20; // level 1 Elroy 1 threshold

    // Fast forward to trigger a wave switch from CHASE to SCATTER
    engine.timerController.waveIndex = 1; // CHASE wave
    engine.timerController.waveTimer = 20 * 60 - 5; // 5 frames before the 20 s chase ends

    for (let f = 0; f < 10; f++) {
      engine.update();
    }

    // Both follow the global wave into SCATTER...
    expect(loom.mode).toBe("SCATTER");
    expect(vex.mode).toBe("SCATTER");
    // ...but Elroy Vex keeps targeting Nibble instead of his corner (Dossier, Vex)
    const nibbleTile = engine.nibble.tileCoord;
    expect(vex.target).toEqual({ col: nibbleTile.col, row: nibbleTile.row });
    expect(loom.target).toEqual(engine.maze.scatterTargets.LOOM);
  });

  it("uses the Dossier's per-level Elroy thresholds (F11)", () => {
    const rows = [1, 2, 3, 5, 6, 8, 9, 11, 12, 14, 15, 18, 19, 40].map((level) => [
      level,
      getElroyDotThresholds(level).elroy1,
      getElroyDotThresholds(level).elroy2,
    ]);
    expect(rows).toEqual([
      [1, 20, 10],
      [2, 30, 15],
      [3, 40, 20],
      [5, 40, 20],
      [6, 50, 25],
      [8, 50, 25],
      [9, 60, 30],
      [11, 60, 30],
      [12, 80, 40],
      [14, 80, 40],
      [15, 100, 50],
      [18, 100, 50],
      [19, 120, 60],
      [40, 120, 60],
    ]);
    expect(getElroyStage(3, 41, false)).toBe(0);
    expect(getElroyStage(3, 40, false)).toBe(1);
    expect(getElroyStage(3, 20, false)).toBe(2);
    expect(getElroyStage(3, 5, true)).toBe(0);
  });

  it("suspends Elroy after a death until Mope starts leaving the house (F13)", () => {
    const engine = new GameEngine(10000);
    engine.initGame(3); // level 3: every dot limit is 0
    engine.enterPhase("PLAYING");
    engine.dotsRemaining = 15; // deep in Elroy 2 territory
    let vex = engine.enemies.VEX;

    engine.update();
    expect(vex.elroyStage).toBe(2);

    // Lose a life: run the death sequence
    engine.enterPhase("DEATH_FREEZE");
    for (let f = 0; f < 400 && engine.playState === "DYING"; f++) engine.update();
    expect(engine.playState).toBe("READY");
    engine.enterPhase("PLAYING");
    vex = engine.enemies.VEX; // actors are recreated on respawn

    // Global counter: nobody leaves until 7 dots (or the idle timer), so Mope stays in
    engine.update();
    expect(engine.enemies.MOPE.location).toBe("HOUSE");
    expect(vex.elroyStage).toBe(0);
    expect(vex.getSpeedPercentage(engine.maze, 3)).toBe(85); // normal level 3 enemy speed

    // Mope heads for the door: Elroy is back
    engine.enemies.MOPE.location = "HOUSE";
    engine.houseController.state.globalCounterActive = false; // personal limit 0 releases him
    engine.enemies.LOOM.location = "ACTIVE";
    engine.enemies.DRIFT.location = "ACTIVE";
    engine.update();
    expect(engine.enemies.MOPE.location).toBe("LEAVING");
    expect(vex.elroyStage).toBe(2);
  });
});
