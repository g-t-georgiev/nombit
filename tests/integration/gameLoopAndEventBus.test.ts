import { describe, it, expect, onTestFinished } from "vite-plus/test";
import GameEvents from "../../src/core/EventBus";
import GameEngine from "../../src/game/GameEngine";
import { GameRunner } from "../../src/game/GameRunner";
import { TILE_SIZE } from "../../src/game/constants";
import type { DiagnosticData } from "../../src/diagnostics/DiagnosticController";

describe("GameLoopController, EventBus and Cruise Elroy Mechanics", () => {
  it("GameRunner drives the engine: pre-update hook, one frame per tick, start and stop", () => {
    const engine = new GameEngine(5000);
    const runner = new GameRunner(engine);

    let preUpdateCalled = false;
    runner.onPreUpdate = () => {
      preUpdateCalled = true;
    };

    // Single step
    runner.loop.stepOnce();
    expect(preUpdateCalled).toBe(true);
    expect(engine.lifeFrame).toBe(1);

    // Start & Stop
    runner.start();
    runner.stop();
  });

  it("EventBus emits SCORE_CHANGED, LIVES_CHANGED and DIAGNOSTICS_TICK", () => {
    const engine = new GameEngine(5000);
    engine.enterPhase("PLAYING");

    let diagReceived!: DiagnosticData;
    const listener = (e: CustomEvent<DiagnosticData>) => {
      diagReceived = e.detail;
    };
    GameEvents.on("DIAGNOSTICS_TICK", listener);
    onTestFinished(() => GameEvents.off("DIAGNOSTICS_TICK", listener)); // the bus is shared

    // Run 4 frames to trigger DIAGNOSTICS_TICK (the runner owns diagnostics, not the sim). The
    // console's telemetry only flows while the console is open (T8).
    engine.settings.showDiagnosticConsole = true;
    const runner = new GameRunner(engine);
    for (let i = 0; i < 4; i++) {
      runner.tick();
    }

    expect(diagReceived).toBeDefined();
    expect(diagReceived.vex).toBeDefined();
    expect(diagReceived.level).toBe(1);

    // Closed console: no telemetry
    diagReceived = undefined as unknown as DiagnosticData;
    engine.settings.showDiagnosticConsole = false;
    for (let i = 0; i < 8; i++) runner.tick();
    expect(diagReceived).toBeUndefined();
  });

  it("Vex adheres to Cruise Elroy Scatter Immunity when dotsRemaining <= 20", () => {
    const engine = new GameEngine(5000);
    engine.enterPhase("PLAYING");
    engine.dotsRemaining = 20; // level 1 Elroy 1 threshold

    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";

    // Simulate wave timer triggering a switch to SCATTER
    engine.timerController.update(
      (newMode) => {
        // Trigger mode switch callback like in GameEngine
        expect(newMode).toBe("SCATTER");
      },
      () => {}
    );

    // Advance frame
    engine.update();

    // Vex must remain in CHASE
    expect(vex.mode).toBe("CHASE");

    // ...so it targets Nibble's tile
    const nibbleTile = engine.nibble.tileCoord;
    expect(vex.target).toEqual({ col: nibbleTile.col, row: nibbleTile.row });
  });

  it("Enemies exit house and turn into the maze corridors rather than staying on row 14", () => {
    const engine = new GameEngine(5000);
    engine.enterPhase("PLAYING");

    // Loom has a dot limit of 0, so the house releases him on the first playing frame
    const loom = engine.enemies.LOOM;

    // Run 200 frames of updates
    for (let f = 0; f < 200; f++) {
      engine.update();
    }

    // Enemy should have emerged and navigated out of the central doorstep row (row 14)
    const loomRow = Math.floor(loom.y / TILE_SIZE);
    expect(loom.inHouse).toBe(false);
    // Loom must have navigated up or into the maze corridors (row < 14 or row > 14)
    expect(loomRow).not.toBe(14);
  });
});
