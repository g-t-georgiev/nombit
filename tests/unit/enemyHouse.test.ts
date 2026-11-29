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
import { faceBlinky } from "../helpers";

/** Blinky outside, the other three waiting inside (on the house's center row). */
function houseEnemies(): Record<EnemyType, Enemy> {
  return {
    BLINKY: new Enemy("BLINKY", 0, 0, "LEFT", false),
    PINKY: new Enemy("PINKY", 112, HOUSE_CENTER_Y, "UP", true),
    INKY: new Enemy("INKY", 96, HOUSE_CENTER_Y, "UP", true),
    CLYDE: new Enemy("CLYDE", 128, HOUSE_CENTER_Y, "UP", true),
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
  (["PINKY", "INKY", "CLYDE"] as const).filter((t) => enemies[t].location === "HOUSE");

describe("House release: personal dot counters (Dossier, Home Sweet Home)", () => {
  it("has the Dossier's dot limits and idle limits", () => {
    expect([1, 2, 3, 9].map((l) => getHouseDotLimit("PINKY", l))).toEqual([0, 0, 0, 0]);
    expect([1, 2, 3, 9].map((l) => getHouseDotLimit("INKY", l))).toEqual([30, 0, 0, 0]);
    expect([1, 2, 3, 9].map((l) => getHouseDotLimit("CLYDE", l))).toEqual([60, 50, 0, 0]);
    expect(getHouseIdleLimit(4)).toBe(240);
    expect(getHouseIdleLimit(5)).toBe(180);
  });

  it("level 1: Pinky leaves at once, Inky after 30 dots, then Clyde after 60 more", () => {
    const house = new HouseController();
    const enemies = houseEnemies();

    house.update(enemies, 1);
    expect(enemies.PINKY.location).toBe("LEAVING");
    expect(waiting(enemies)).toEqual(["INKY", "CLYDE"]);

    for (let i = 0; i < 29; i++) eatDot(house, enemies, 1);
    expect(enemies.INKY.location).toBe("HOUSE");
    eatDot(house, enemies, 1);
    expect(enemies.INKY.location).toBe("LEAVING");

    // Only the preferred enemy counts: Clyde's counter started from zero when Inky left
    expect(house.state.dotCounters.CLYDE).toBe(0);
    for (let i = 0; i < 59; i++) eatDot(house, enemies, 1);
    expect(enemies.CLYDE.location).toBe("HOUSE");
    eatDot(house, enemies, 1);
    expect(enemies.CLYDE.location).toBe("LEAVING");
  });

  it("level 2: Pinky and Inky leave at once, Clyde after 50 dots", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.update(enemies, 2); // Pinky
    house.update(enemies, 2); // Inky: his limit is 0, he does not wait for Pinky to get out
    expect(waiting(enemies)).toEqual(["CLYDE"]);
    for (let i = 0; i < 49; i++) eatDot(house, enemies, 2);
    expect(waiting(enemies)).toEqual(["CLYDE"]);
    eatDot(house, enemies, 2);
    expect(waiting(enemies)).toEqual([]);
  });

  it("an enemy whose limit is met leaves at once, even while another is still leaving", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.update(enemies, 3); // level 3: every limit is 0
    expect(waiting(enemies)).toEqual(["INKY", "CLYDE"]); // one release per frame, in order
    house.update(enemies, 3);
    expect(waiting(enemies)).toEqual(["CLYDE"]);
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
    house.update(enemies, 1); // Pinky leaving (limit 0); Inky needs 30 dots
    for (let i = 1; i < getHouseIdleLimit(1); i++) house.update(enemies, 1);
    expect(enemies.INKY.location).toBe("LEAVING");
    expect(enemies.PINKY.location).toBe("LEAVING"); // never walked out in this test
    expect(house.state.idleFrames).toBe(0);
  });

  it("a life lost restarts the idle timer (no time left over from before the death)", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    for (let i = 0; i < 200; i++) house.update(enemies, 1);
    house.onLifeLost();
    expect(house.state.idleFrames).toBe(0);
  });

  it("Blinky never waits: revived in the house, he leaves at once", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    enemies.BLINKY.location = "HOUSE";
    house.update(enemies, 1);
    expect(enemies.BLINKY.location).toBe("LEAVING");
  });
});

describe("House release: global dot counter after a life is lost", () => {
  it("releases Pinky at 7 and Inky at 17, then hands back to personal counters at 32", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.state.dotCounters.CLYDE = 40; // kept from before the death (not reset)
    house.onLifeLost();

    for (let i = 0; i < 6; i++) eatDot(house, enemies, 1);
    expect(enemies.PINKY.location).toBe("HOUSE");
    eatDot(house, enemies, 1); // 7
    expect(enemies.PINKY.location).toBe("LEAVING");

    for (let i = 7; i < 16; i++) eatDot(house, enemies, 1);
    expect(enemies.INKY.location).toBe("HOUSE");
    eatDot(house, enemies, 1); // 17
    expect(enemies.INKY.location).toBe("LEAVING");

    for (let i = 17; i < 32; i++) eatDot(house, enemies, 1); // 32 with Clyde inside
    expect(house.state.globalCounterActive).toBe(false);
    expect(enemies.CLYDE.location).toBe("HOUSE");

    // Back on Clyde's personal counter, which kept its 40: 20 more dots release him
    for (let i = 0; i < 19; i++) eatDot(house, enemies, 1);
    expect(enemies.CLYDE.location).toBe("HOUSE");
    eatDot(house, enemies, 1);
    expect(enemies.CLYDE.location).toBe("LEAVING");
  });

  it("reproduces the enemy-house trick: with Clyde out at 32, the counter never hands back", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.onLifeLost();
    enemies.CLYDE.location = "ACTIVE"; // forced out early by the idle timer

    for (let i = 0; i < 40; i++) eatDot(house, enemies, 1);
    expect(house.state.globalCounterActive).toBe(true);
    expect(house.state.globalCounter).toBe(40);

    // Enemies eaten later come home and stay: the counter is past 7, 17 and 32
    enemies.PINKY.location = "HOUSE";
    enemies.INKY.location = "HOUSE";
    for (let i = 0; i < 20; i++) eatDot(house, enemies, 1);
    expect(waiting(enemies)).toEqual(["PINKY", "INKY"]);
  });
});

describe("House release: idle timer", () => {
  it("forces the preferred enemy out after 4 s without a dot, and a dot resets the timer", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    enemies.PINKY.location = "ACTIVE";

    for (let f = 0; f < 239; f++) house.update(enemies, 1);
    eatDot(house, enemies, 1); // timer back to 0 (after this frame: 1)
    for (let f = 0; f < 238; f++) house.update(enemies, 1);
    expect(enemies.INKY.location).toBe("HOUSE");
    house.update(enemies, 1);
    expect(enemies.INKY.location).toBe("LEAVING");
    expect(enemies.CLYDE.location).toBe("HOUSE");
  });

  it("uses 3 s from level 5", () => {
    const house = new HouseController();
    const enemies = houseEnemies();
    house.onLifeLost(); // global counter: nobody leaves on dot limits until 7 dots
    for (let f = 0; f < 179; f++) house.update(enemies, 5);
    expect(enemies.PINKY.location).toBe("HOUSE");
    house.update(enemies, 5);
    expect(enemies.PINKY.location).toBe("LEAVING");
  });
});

/** Releases Inky by hand (kept out of line so TypeScript does not narrow `location`). */
function releaseInky(engine: GameEngine): void {
  engine.enemies.INKY.location = "LEAVING";
}
const pinky0 = (engine: GameEngine) => engine.enemies.PINKY;

describe("Enemy state machine in the engine", () => {
  function playing(level = 1): GameEngine {
    const engine = new GameEngine(0);
    engine.initGame(level);
    engine.enterPhase("PLAYING");
    return engine;
  }

  it("a released enemy walks out of the door and turns left", () => {
    const engine = playing();
    const pinky = engine.enemies.PINKY;
    for (let f = 0; f < 200 && pinky.location !== "ACTIVE"; f++) engine.update();
    expect(pinky.location).toBe("ACTIVE");
    expect(pinky.y).toBe(HOUSE_EXIT_Y);
    expect(pinky.dir).toBe("LEFT");
  });

  it("an enemy inside during a mode change leaves left, then reverses at its next tile (F7)", () => {
    const engine = playing();
    const pinky = engine.enemies.PINKY;
    // Switch scatter -> chase on the very next frame, while Pinky is still inside
    engine.timerController.waveTimer = engine.timerController.currentWave!.frames - 1;
    for (let f = 0; f < 200 && pinky.location !== "ACTIVE"; f++) engine.update();
    expect(pinky.wave).toBe("CHASE");
    expect(pinky.dir).toBe("LEFT");
    expect(pinky.reversalPrimed).toBe(true);

    // The door is on the col 13/14 seam: the col 13 center is 4 px to the left
    const exitX = pinky.x;
    for (let f = 0; f < 30 && pinky.reversalPrimed; f++) engine.update();
    expect(pinky.reversalPrimed).toBe(false);
    expect(pinky.dir).toBe("RIGHT");
    expect(exitX - Math.min(pinky.x, exitX)).toBeLessThanOrEqual(4);
  });

  it("without a mode change, an enemy leaves left and keeps going", () => {
    const engine = playing();
    const pinky = engine.enemies.PINKY;
    for (let f = 0; f < 200 && pinky.location !== "ACTIVE"; f++) engine.update();
    expect(pinky.reversalPrimed).toBe(false);
    for (let f = 0; f < 10; f++) engine.update();
    expect(pinky.dir).not.toBe("RIGHT"); // no reversal (it may turn at a junction)
  });

  it("enemies in the house turn blue too, and stay blue after leaving (F8)", () => {
    const engine = playing();
    const inky = engine.enemies.INKY;
    engine.triggerFrightenedMode();
    expect(inky.location).toBe("HOUSE");
    expect(inky.mode).toBe("FRIGHTENED");

    engine.houseController.update(engine.enemies, 1); // Pinky out
    pinky0(engine).location = "ACTIVE";
    releaseInky(engine);
    for (let f = 0; f < 200 && inky.location !== "ACTIVE"; f++) engine.update();
    expect(inky.location).toBe("ACTIVE");
    expect(inky.frightened).toBe(true);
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

  it("Elroy Blinky still reverses on a scatter/chase switch (F12)", () => {
    const engine = playing();
    engine.dotsRemaining = 10;
    const blinky = engine.enemies.BLINKY;
    // 3 px right of a tile center, moving left: no center is crossed this frame
    blinky.x = 13 * 8 + 4 + 3;
    blinky.lastOccupiedTile = { col: 13, row: 14 }; // already in this tile: no entry this frame
    blinky.dir = "LEFT";
    blinky.nextDir = "LEFT";
    engine.timerController.waveTimer = engine.timerController.currentWave!.frames - 1;
    engine.update();
    expect(blinky.wave).toBe("CHASE");
    expect(blinky.reversalPrimed).toBe(true);
  });

  it("only active enemies can catch the player", () => {
    const engine = playing();
    const pinky = engine.enemies.PINKY;
    engine.player.x = pinky.x;
    engine.player.y = pinky.y;
    engine.update();
    expect(engine.playState).toBe("PLAYING");
  });

  it("losing a life switches the house to the global counter", () => {
    const engine = playing();
    const blinky = engine.enemies.BLINKY;
    engine.player.x = blinky.x;
    engine.player.y = blinky.y;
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
    faceBlinky(restarted);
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
