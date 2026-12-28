import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { GameRunner } from "../../src/game/GameRunner";
import GameEvents, { EventBus } from "../../src/core/EventBus";
import { AgentDriver } from "../../src/agent/AgentDriver";
import { ARCADE_REFRESH_HZ } from "../../src/game/constants";
import { SoundPlayer } from "../../src/audio/SoundPlayer";
import { GameSound } from "../../src/game/sound/GameSound";

describe("A runner's own event bus and sound engine (M5)", () => {
  it("a runner given its own bus emits there, never on the app's", () => {
    const engine = new GameEngine(0);
    const events = new EventBus();
    const sound = new GameSound();
    const runner = new GameRunner(engine, { events, sound });
    expect(runner.events).toBe(events);
    expect(runner.sound).toBe(sound);

    let own = 0;
    let app = 0;
    const onOwn = () => own++;
    const onApp = () => app++;
    events.on("SCORE_CHANGED", onOwn);
    GameEvents.on("SCORE_CHANGED", onApp);
    try {
      engine.drainEvents(); // the new game queued its own score event
      runner.syncUi(); // emits the score, lives, level and play state
      expect(own).toBe(1);
      expect(app).toBe(0);
    } finally {
      events.off("SCORE_CHANGED", onOwn);
      GameEvents.off("SCORE_CHANGED", onApp);
    }
  });

  it("without options it uses the app's instances (what the UI listens to)", () => {
    const runner = new GameRunner(new GameEngine(0));
    expect(runner.events).toBe(GameEvents);
  });
});

describe("The intermission's tune follows the game", () => {
  /** A runner in the intermission after level 2, with a sound engine that notes what it is told. */
  function inIntermission() {
    const calls: Array<{ at: number; rate: number }> = [];
    let playing = false;
    const sound = new GameSound(new SoundPlayer(() => null));
    sound.tune.follow = (place) => {
      playing = place !== null;
      if (place) calls.push({ at: place.atSec, rate: place.rate });
    };
    sound.tune.stop = () => {
      playing = false;
    };
    const engine = new GameEngine(0);
    const runner = new GameRunner(engine, { events: new EventBus(), sound });
    const agent = new AgentDriver(engine, runner);
    agent.scenario({ level: 2, phase: "PLAYING", dotsRemaining: 1 });
    const [last] = engine.maze.tiles.flatMap((row, r) =>
      row.flatMap((t, c) => (t === "DOT" || t === "ENERGIZER" ? [{ col: c, row: r }] : []))
    );
    agent.scenario({ nibble: last });
    for (let i = 0; i < 1000 && engine.phase !== "INTERMISSION"; i++) {
      expect(playing).toBe(false);
      runner.tick();
    }
    expect(engine.phase).toBe("INTERMISSION");
    return { engine, runner, calls, isPlaying: () => playing };
  }

  it("plays from the scene's first frame to its last, at the scene's place", () => {
    const { engine, runner, calls, isPlaying } = inIntermission();
    expect(isPlaying()).toBe(true);
    expect(calls[0].at).toBeLessThan(0.05);
    for (let i = 0; i < 100; i++) runner.tick();
    expect(calls.at(-1)!.at).toBeCloseTo(engine.intermissionFrame / ARCADE_REFRESH_HZ, 5);
    while (engine.phase === "INTERMISSION") runner.tick();
    expect(isPlaying()).toBe(false);
  });

  it("stops while paused and goes on from there; skipping ends it", () => {
    const { runner, calls, isPlaying } = inIntermission();
    for (let i = 0; i < 100; i++) runner.tick();
    runner.setPaused("user", true);
    expect(isPlaying()).toBe(false);
    runner.tick();
    expect(isPlaying()).toBe(false);
    const before = calls.at(-1)!.at;
    runner.setPaused("user", false);
    expect(isPlaying()).toBe(true);
    expect(calls.at(-1)!.at).toBe(before);
    expect(runner.skipIntermission()).toBe(true);
    expect(isPlaying()).toBe(false);
  });

  it("follows the game's speed, and the sound option", () => {
    const { engine, runner, calls, isPlaying } = inIntermission();
    const { rate } = calls.at(-1)!;
    engine.settings.gameSpeed = 0.5;
    runner.tick();
    expect(calls.at(-1)!.rate).toBeCloseTo(rate / 2, 5);
    engine.settings.soundEnabled = false;
    runner.tick();
    expect(isPlaying()).toBe(false);
  });
});
