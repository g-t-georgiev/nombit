import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { PHASE_FRAMES } from "../../src/game/RoundSequencer";

/** Runs frames until the play state changes (or the frame budget runs out). */
function runWhile(engine: GameEngine, playState: string, maxFrames = 1000): void {
  for (let f = 0; f < maxFrames && engine.playState === playState; f++) engine.update();
}

describe("Ready Banner Delay, Level Restart & Fruit Despawn Lifecycle", () => {
  it("should initialize READY state with full countdown timer upon initGame and Start New Game", () => {
    const engine = new GameEngine(0);
    engine.initGame(1);

    expect(engine.playState).toBe("READY");
    expect(engine.phase).toBe("PLAYER_ONE"); // a new game starts with PLAYER ONE
    expect(engine.phaseFramesLeft).toBe(PHASE_FRAMES.PLAYER_ONE);
    expect(engine.lives).toBe(3);
    expect(engine.level).toBe(1);

    // During READY state, actors must remain frozen in starting positions
    const initialNibbleX = engine.nibble.x;
    const initialNibbleY = engine.nibble.y;
    const initialVexX = engine.enemies.VEX.x;

    engine.update();

    expect(engine.phaseFramesLeft).toBe(PHASE_FRAMES.PLAYER_ONE - 1);
    expect(engine.playState).toBe("READY");
    expect(engine.nibble.x).toBe(initialNibbleX);
    expect(engine.nibble.y).toBe(initialNibbleY);
    expect(engine.enemies.VEX.x).toBe(initialVexX);
  });

  it("should buffer input direction during READY state without canceling the ready countdown prematurely", () => {
    const engine = new GameEngine(0);
    engine.initGame(1);
    expect(engine.playState).toBe("READY");

    // The player presses a direction before round starts
    engine.setInputDirection("UP");

    // Direction must be buffered on actor, but playState must REMAIN 'READY'
    expect(engine.playState).toBe("READY");
    expect(engine.nibble.nextDir).toBe("UP");

    // Next update still decrements readyTimer without jumping straight into PLAYING
    engine.update();
    expect(engine.playState).toBe("READY");
  });

  it("should emit LEVEL_CHANGED whenever loadLevel is called and track current level", () => {
    const engine = new GameEngine(0);
    const lastLevelEvent = () =>
      engine
        .drainEvents()
        .filter((e) => e.type === "LEVEL_CHANGED")
        .map((e) => e.level)
        .pop();

    engine.loadLevel(5);
    expect(engine.level).toBe(5);
    expect(lastLevelEvent()).toBe(5);

    engine.loadLevel(8);
    expect(engine.level).toBe(8);
    expect(lastLevelEvent()).toBe(8);
  });

  it("should properly restart at the current level with READY text, delay, and 3 lives upon restartLevel", () => {
    const engine = new GameEngine(0);
    engine.initGame(5); // Level 5
    expect(engine.level).toBe(5);

    // Simulate play and life lost
    engine.enterPhase("PLAYING");
    engine.lives = 1;
    engine.dotsRemaining = 100;

    // Call restartLevel for level 5
    engine.drainEvents();
    engine.restartLevel(5);

    expect(engine.level).toBe(5);
    expect(engine.lives).toBe(3);
    expect(engine.playState).toBe("READY");
    expect(engine.phaseFramesLeft).toBe(PHASE_FRAMES.PLAYER_ONE);
    expect(engine.drainEvents().some((e) => e.type === "LEVEL_CHANGED" && e.level === 5)).toBe(
      true
    );

    // Verify staggered actor emergence timings
    expect(engine.enemies.VEX.inHouse).toBe(false); // Vex starts outside
    expect(engine.enemies.LOOM.inHouse).toBe(true);
    expect(engine.enemies.DRIFT.inHouse).toBe(true);
    expect(engine.enemies.MOPE.inHouse).toBe(true);
    // A new level resets the house: personal dot counters from zero, no global counter
    expect(engine.houseController.state.dotCounters).toEqual({ LOOM: 0, DRIFT: 0, MOPE: 0 });
    expect(engine.houseController.state.globalCounterActive).toBe(false);
  });

  it("keeps the fruit through a death, its time running, then removes it for good", () => {
    const engine = new GameEngine(0);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    // Spawn bonus fruit (as would happen at 70 dots)
    engine.spawnFruit();
    expect(engine.fruit).not.toBeNull();
    expect(engine.fruit?.active).toBe(true);

    // Place a non-frightened enemy on Nibble to trigger death
    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";
    vex.x = engine.nibble.x;
    vex.y = engine.nibble.y;

    engine.update();

    // Nibble is dying: first a freeze, then the animation
    expect(engine.playState).toBe("DYING");
    expect(engine.phase).toBe("DEATH_FREEZE");

    // As on the original (footage 2026-11-19): the fruit stays, and its time keeps running
    const fruit = engine.fruit!;
    expect(fruit.active).toBe(true);
    const left = fruit.duration;
    while (engine.phase !== "DEATH_WAIT") engine.update();
    expect(engine.fruit).toBe(fruit);
    expect(fruit.active).toBe(true);
    expect(fruit.duration).toBeLessThan(left - 100);

    // It goes when the death is over (lives 3 -> 2)
    runWhile(engine, "DYING");

    // Now respawned into READY state
    expect(engine.playState).toBe("READY");
    expect(engine.lives).toBe(2);

    // Bonus fruit MUST NOT reappear after respawn
    expect(engine.fruit).toBeNull();

    // The respawn READY is the short one
    expect(engine.phaseFramesLeft).toBe(PHASE_FRAMES.READY);
    runWhile(engine, "READY");
    expect(engine.playState).toBe("PLAYING");

    // Fruit is still null and treated as already consummated
    expect(engine.fruit).toBeNull();
  });

  it("a fruit can run out during a death", () => {
    const engine = new GameEngine(0);
    engine.initGame(1);
    engine.enterPhase("PLAYING");
    engine.spawnFruit();
    engine.fruit!.duration = 90; // runs out 1.5 s into the death
    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";
    vex.x = engine.nibble.x;
    vex.y = engine.nibble.y;
    engine.update();
    expect(engine.phase).toBe("DEATH_FREEZE");
    while (engine.phase !== "DEATH_ANIM") engine.update();
    expect(engine.fruit?.active).toBe(true);
    for (let i = 0; i < 40; i++) engine.update();
    expect(engine.phase).toBe("DEATH_ANIM");
    expect(engine.fruit?.active).toBe(false);
  });

  it("should ensure fruit is not available when clicking Restart Level or Start New Game after fruit was active", () => {
    const engine = new GameEngine(0);
    engine.initGame(3);
    engine.enterPhase("PLAYING");

    // Fruit active in Level 3
    engine.spawnFruit();
    expect(engine.fruit?.active).toBe(true);

    // Nibble clicks "Restart Level"
    engine.restartLevel(3);
    expect(engine.fruit).toBeNull();
    expect(engine.level).toBe(3);
    expect(engine.playState).toBe("READY");

    // Play resumes, the fruit is active again
    engine.enterPhase("PLAYING");
    engine.spawnFruit();
    expect(engine.fruit?.active).toBe(true);

    // Nibble loses all lives -> Game Over
    engine.lives = 1;
    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";
    vex.x = engine.nibble.x;
    vex.y = engine.nibble.y;
    engine.update();
    runWhile(engine, "DYING");

    expect(engine.playState).toBe("GAME_OVER");
    expect(engine.fruit).toBeNull();

    // Nibble clicks "Start New Game"
    engine.initGame(1);
    expect(engine.fruit).toBeNull();
    expect(engine.playState).toBe("READY");
    expect(engine.phaseFramesLeft).toBe(PHASE_FRAMES.PLAYER_ONE);
  });
});
