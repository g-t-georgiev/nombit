import { describe, expect, it } from "vite-plus/test";
import { Enemy } from "../../src/core/Enemy";
import GameEngine from "../../src/game/GameEngine";
import {
  HOUSE_ENEMIES,
  HouseController,
  getHouseDotLimit,
  getHouseIdleLimit,
} from "../../src/controllers/HouseController";
import { houseOf } from "../../src/game/enemyHouse";
import { getMazeData } from "../../src/game/mazes";

/** The arcade's house: seats on row 17, the doorstep on row 14 (centerlines, in pixels). */
const { seatY: HOUSE_CENTER_Y, exitY: HOUSE_EXIT_Y } = houseOf(getMazeData());
import type { EnemyType } from "../../src/types";
import { AgentDriver } from "../../src/agent/AgentDriver";
import { hashGameState } from "../../src/game/gameState";
import { faceVex } from "../helpers";

/** Vex outside, the other three waiting inside (on the house's center row). */
function houseEnemies(): Record<EnemyType, Enemy> {
  return {
    VEX: new Enemy("VEX", 0, 0, "LEFT", false),
    LOOM: new Enemy("LOOM", 112, HOUSE_CENTER_Y, "UP", true),
    DRIFT: new Enemy("DRIFT", 96, HOUSE_CENTER_Y, "UP", true),
    MOPE: new Enemy("MOPE", 128, HOUSE_CENTER_Y, "UP", true),
  };
}

/** An enemy released on one frame has walked out of the house by the next (no movement here). */
function walkOut(enemies: Record<EnemyType, Enemy>) {
  for (const g of Object.values(enemies)) if (g.location === "LEAVING") g.location = "ACTIVE";
}

/** Eats one dot and runs one frame. */
function eatDot(house: HouseController, enemies: Record<EnemyType, Enemy>, level: number) {
  walkOut(enemies);
  house.onDotEaten(enemies);
  house.update(enemies, level);
}

const waiting = (enemies: Record<EnemyType, Enemy>) =>
  (["LOOM", "DRIFT", "MOPE"] as const).filter((t) => enemies[t].location === "HOUSE");

describe("House release: personal dot counters (Dossier, Home Sweet Home)", () => {
  it("has the Dossier's dot limits and idle limits", () => {
    expect([1, 2, 3, 9].map((l) => getHouseDotLimit("LOOM", l))).toEqual([0, 0, 0, 0]);
    expect([1, 2, 3, 9].map((l) => getHouseDotLimit("DRIFT", l))).toEqual([30, 0, 0, 0]);
    expect([1, 2, 3, 9].map((l) => getHouseDotLimit("MOPE", l))).toEqual([60, 50, 0, 0]);
    expect(getHouseIdleLimit(4)).toBe(240);
    expect(getHouseIdleLimit(5)).toBe(180);
  });

  it("level 1: Loom leaves at once, Drift after 30 dots, then Mope after 60 more", () => {
    const house = new HouseController();
    const enemies = houseEnemies();

    house.update(enemies, 1);
    expect(enemies.LOOM.location).toBe("LEAVING");
    expect(waiting(enemies)).toEqual(["DRIFT", "MOPE"]);

    for (let i = 0; i < 29; i++) eatDot(house, enemies, 1);
    expect(enemies.DRIFT.location).toBe("HOUSE");
    eatDot(house, enemies, 1);
    expect(enemies.DRIFT.location).toBe("LEAVING");

    // Only the preferred enemy counts: Mope's counter started from zero when Drift left
    expect(house.state.dotCounters.MOPE).toBe(0);
    for (let i = 0; i < 59; i++) eatDot(house, enemies, 1);
    expect(enemies.MOPE.location).toBe("HOUSE");
    eatDot(house, enemies, 1);
    expect(enemies.MOPE.location).toBe("LEAVING");
  });

  it("level 2: Loom and Drift leave at once, Mope after 50 dots", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.update(enemies, 2); // Loom
    house.update(enemies, 2); // Drift: his limit is 0, he does not wait for Loom to get out
    expect(waiting(enemies)).toEqual(["MOPE"]);
    for (let i = 0; i < 49; i++) eatDot(house, enemies, 2);
    expect(waiting(enemies)).toEqual(["MOPE"]);
    eatDot(house, enemies, 2);
    expect(waiting(enemies)).toEqual([]);
  });

  it("an enemy whose limit is met leaves at once, even while another is still leaving", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.update(enemies, 3); // level 3: every limit is 0
    expect(waiting(enemies)).toEqual(["DRIFT", "MOPE"]); // one release per frame, in order
    house.update(enemies, 3);
    expect(waiting(enemies)).toEqual(["MOPE"]);
    house.update(enemies, 3);
    expect(waiting(enemies)).toEqual([]);
    expect(HOUSE_ENEMIES.map((t) => enemies[t].location)).toEqual([
      "LEAVING",
      "LEAVING",
      "LEAVING",
    ]);
  });

  it("the idle timer releases even while another enemy is leaving, and restarts", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.update(enemies, 1); // Loom leaving (limit 0); Drift needs 30 dots
    for (let i = 1; i < getHouseIdleLimit(1); i++) house.update(enemies, 1);
    expect(enemies.DRIFT.location).toBe("LEAVING");
    expect(enemies.LOOM.location).toBe("LEAVING"); // never walked out in this test
    expect(house.state.idleFrames).toBe(0);
  });

  it("a life lost restarts the idle timer (no time left over from before the death)", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    for (let i = 0; i < 200; i++) house.update(enemies, 1);
    house.onLifeLost();
    expect(house.state.idleFrames).toBe(0);
  });

  it("Vex never waits: revived in the house, he leaves at once", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    enemies.VEX.location = "HOUSE";
    house.update(enemies, 1);
    expect(enemies.VEX.location).toBe("LEAVING");
  });
});

describe("House release: global dot counter after a life is lost", () => {
  it("releases Loom at 7 and Drift at 17, then hands back to personal counters at 32", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.state.dotCounters.MOPE = 40; // kept from before the death (not reset)
    house.onLifeLost();

    for (let i = 0; i < 6; i++) eatDot(house, enemies, 1);
    expect(enemies.LOOM.location).toBe("HOUSE");
    eatDot(house, enemies, 1); // 7
    expect(enemies.LOOM.location).toBe("LEAVING");

    for (let i = 7; i < 16; i++) eatDot(house, enemies, 1);
    expect(enemies.DRIFT.location).toBe("HOUSE");
    eatDot(house, enemies, 1); // 17
    expect(enemies.DRIFT.location).toBe("LEAVING");

    for (let i = 17; i < 32; i++) eatDot(house, enemies, 1); // 32 with Mope inside
    expect(house.state.globalCounterActive).toBe(false);
    expect(enemies.MOPE.location).toBe("HOUSE");

    // Back on Mope's personal counter, which kept its 40: 20 more dots release him
    for (let i = 0; i < 19; i++) eatDot(house, enemies, 1);
    expect(enemies.MOPE.location).toBe("HOUSE");
    eatDot(house, enemies, 1);
    expect(enemies.MOPE.location).toBe("LEAVING");
  });

  it("reproduces the enemy-house trick: with Mope out at 32, the counter never hands back", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.onLifeLost();
    enemies.MOPE.location = "ACTIVE"; // forced out early by the idle timer

    for (let i = 0; i < 40; i++) eatDot(house, enemies, 1);
    expect(house.state.globalCounterActive).toBe(true);
    expect(house.state.globalCounter).toBe(40);

    // Enemies eaten later come home and stay: the counter is past 7, 17 and 32
    enemies.LOOM.location = "HOUSE";
    enemies.DRIFT.location = "HOUSE";
    for (let i = 0; i < 20; i++) eatDot(house, enemies, 1);
    expect(waiting(enemies)).toEqual(["LOOM", "DRIFT"]);
  });
});

describe("House release: idle timer", () => {
  it("forces the preferred enemy out after 4 s without a dot, and a dot resets the timer", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    enemies.LOOM.location = "ACTIVE";

    for (let f = 0; f < 239; f++) house.update(enemies, 1);
    eatDot(house, enemies, 1); // timer back to 0 (after this frame: 1)
    for (let f = 0; f < 238; f++) house.update(enemies, 1);
    expect(enemies.DRIFT.location).toBe("HOUSE");
    house.update(enemies, 1);
    expect(enemies.DRIFT.location).toBe("LEAVING");
    expect(enemies.MOPE.location).toBe("HOUSE");
  });

  it("uses 3 s from level 5", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.onLifeLost(); // global counter: nobody leaves on dot limits until 7 dots
    for (let f = 0; f < 179; f++) house.update(enemies, 5);
    expect(enemies.LOOM.location).toBe("HOUSE");
    house.update(enemies, 5);
    expect(enemies.LOOM.location).toBe("LEAVING");
  });
});

/** Releases Drift by hand (kept out of line so TypeScript does not narrow `location`). */
function releaseDrift(engine: GameEngine): void {
  engine.enemies.DRIFT.location = "LEAVING";
}
const loom0 = (engine: GameEngine) => engine.enemies.LOOM;

describe("Enemy state machine in the engine", () => {
  function playing(level = 1): GameEngine {
    const engine = new GameEngine(0);
    engine.initGame(level);
    engine.enterPhase("PLAYING");
    return engine;
  }

  it("a released enemy walks out of the door and turns left", () => {
    const engine = playing();
    const loom = engine.enemies.LOOM;
    for (let f = 0; f < 200 && loom.location !== "ACTIVE"; f++) engine.update();
    expect(loom.location).toBe("ACTIVE");
    expect(loom.y).toBe(HOUSE_EXIT_Y);
    expect(loom.dir).toBe("LEFT");
  });

  it("an enemy inside during a mode change leaves left, then reverses at its next tile (F7)", () => {
    const engine = playing();
    const loom = engine.enemies.LOOM;
    // Switch scatter -> chase on the very next frame, while Loom is still inside
    engine.timerController.waveTimer = engine.timerController.currentWave!.frames - 1;
    for (let f = 0; f < 200 && loom.location !== "ACTIVE"; f++) engine.update();
    expect(loom.wave).toBe("CHASE");
    expect(loom.dir).toBe("LEFT");
    expect(loom.reversalPrimed).toBe(true);

    // The door is on the col 13/14 seam: the col 13 center is 4 px to the left
    const exitX = loom.x;
    for (let f = 0; f < 30 && loom.reversalPrimed; f++) engine.update();
    expect(loom.reversalPrimed).toBe(false);
    expect(loom.dir).toBe("RIGHT");
    expect(exitX - Math.min(loom.x, exitX)).toBeLessThanOrEqual(4);
  });

  it("without a mode change, an enemy leaves left and keeps going", () => {
    const engine = playing();
    const loom = engine.enemies.LOOM;
    for (let f = 0; f < 200 && loom.location !== "ACTIVE"; f++) engine.update();
    expect(loom.reversalPrimed).toBe(false);
    for (let f = 0; f < 10; f++) engine.update();
    expect(loom.dir).not.toBe("RIGHT"); // no reversal (it may turn at a junction)
  });

  it("enemies in the house turn blue too, and stay blue after leaving (F8)", () => {
    const engine = playing();
    const drift = engine.enemies.DRIFT;
    engine.triggerFrightenedMode();
    expect(drift.location).toBe("HOUSE");
    expect(drift.mode).toBe("FRIGHTENED");

    engine.houseController.update(engine.enemies, 1); // Loom out
    loom0(engine).location = "ACTIVE";
    releaseDrift(engine);
    for (let f = 0; f < 200 && drift.location !== "ACTIVE"; f++) engine.update();
    expect(drift.location).toBe("ACTIVE");
    expect(drift.frightened).toBe(true);
  });

  it("frightened ends for every enemy at once, back to the global wave", () => {
    const engine = playing();
    engine.triggerFrightenedMode();
    engine.frightenedGlobalTimer = 1;
    engine.update();
    for (const g of Object.values(engine.enemies)) {
      expect(g.frightened).toBe(false);
      expect(g.mode).toBe(engine.timerController.currentWave!.mode);
    }
  });

  it("Elroy Vex still reverses on a scatter/chase switch (F12)", () => {
    const engine = playing();
    engine.dotsRemaining = 10;
    const vex = engine.enemies.VEX;
    // 3 px right of a tile center, moving left: no center is crossed this frame
    vex.x = 13 * 8 + 4 + 3;
    vex.lastOccupiedTile = { col: 13, row: 14 }; // already in this tile: no entry this frame
    vex.dir = "LEFT";
    vex.nextDir = "LEFT";
    engine.timerController.waveTimer = engine.timerController.currentWave!.frames - 1;
    engine.update();
    expect(vex.wave).toBe("CHASE");
    expect(vex.reversalPrimed).toBe(true);
  });

  it("only active enemies can catch Nibble", () => {
    const engine = playing();
    const loom = engine.enemies.LOOM;
    engine.nibble.x = loom.x;
    engine.nibble.y = loom.y;
    engine.update();
    expect(engine.playState).toBe("PLAYING");
  });

  it("losing a life switches the house to the global counter", () => {
    const engine = playing();
    const vex = engine.enemies.VEX;
    engine.nibble.x = vex.x;
    engine.nibble.y = vex.y;
    engine.update();
    expect(engine.playState).toBe("DYING");
    for (let f = 0; f < 400 && engine.playState === "DYING"; f++) engine.update();
    expect(engine.houseController.state.globalCounterActive).toBe(true);
    expect(engine.houseController.state.globalCounter).toBe(0);
  });
});

describe("Restart level (fresh start at the current level)", () => {
  it("equals a new game at that level except the score: no global counter or Elroy suspension left", () => {
    const restarted = new AgentDriver(new GameEngine(0));
    restarted.scenario({ level: 3, phase: "PLAYING" });
    const e = restarted.engine;
    restarted.advance(400); // some dots, enemies out
    faceVex(restarted);
    restarted.runUntil((v) => v.phase === "READY", 600); // lost a life mid-level
    expect(e.houseController.state.globalCounterActive).toBe(true);
    expect(e.houseController.state.elroySuspended).toBe(true);
    e.score = 1230;
    e.restartLevel();

    const fresh = new GameEngine(0);
    fresh.initGame(3);
    fresh.score = 1230;
    fresh.highScore = e.highScore; // kept too
    expect(e.houseController.state).toEqual(HouseController.initialState());
    expect(e.lives).toBe(3);
    expect(e.level).toBe(3);
    expect(hashGameState(e.getState())).toBe(hashGameState(fresh.getState()));
    for (let i = 0; i < 600; i++) {
      e.update();
      fresh.update();
    }
    expect(hashGameState(e.getState())).toBe(hashGameState(fresh.getState()));
  });
});
