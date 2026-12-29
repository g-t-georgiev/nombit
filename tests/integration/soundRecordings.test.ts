/// <reference types="node" />
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Replay } from "../../src/game/replay";
import { randomInput } from "../helpers";
import { settled, soundLog } from "../soundLog";

/**
 * Everything the game plays, against recordings of it (`tests/fixtures/sounds/`): which sounds,
 * when, and what cuts them off. If a sound was changed on purpose, write them again with
 * `vp test --project unit soundRecordings -u` and look at what changed.
 */
describe("Sound recordings", () => {
  let game: ReturnType<typeof soundLog>;

  beforeEach(async () => {
    vi.useFakeTimers();
    game = soundLog();
    await settled(); // the sounds are loaded
  });

  afterEach(() => {
    game.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const matches = (name: string) =>
    expect(game.text()).toMatchFileSnapshot(`../fixtures/sounds/${name}.txt`);
  const file = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  const own = (name: string) => file(`src/audio/sounds/${name}.sound.json`);

  it.each(["l1-clear-to-l2", "l2-eat-enemies", "l3-fruit-eaten"])("a replay: %s", async (name) => {
    const replay = file(`tests/golden/${name}.json`) as unknown as Replay;
    game.agent.watchReplay(replay);
    game.run(replay.endTick - replay.start.tick + 60);
    await matches(name);
  });

  it("a game with coins, pauses, speeds, a rewind, the sound button and turbo", async () => {
    const { engine, runner } = game;
    runner.cabinet.freePlay = false;
    runner.cabinet.enterAttract();
    game.run(4000, () => runner.cabinet.inDemo);
    expect(runner.cabinet.inDemo).toBe(true);
    game.run(300);
    await game.act("a coin ends the demo", () => game.coin());
    game.run(30);
    await game.act("start", () => {
      expect(runner.cabinet.pressStart()).toBe(true);
      runner.flush();
    });
    game.run(100);
    await game.act("a new game cuts the tune off", () => {
      runner.cabinet.newGame();
      runner.flush();
    });
    game.run(400);
    const input = randomInput(5, 15);
    const play = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        const dir = input(i);
        if (dir) game.agent.input(dir);
        game.run(1);
      }
    };
    play(200);
    await game.act("pause", () => runner.setPaused("user", true));
    game.run(30);
    await game.act("three frames by hand", () => runner.stepWhilePaused(3));
    await game.act("play on", () => runner.setPaused("user", false));
    play(100);
    await game.act("half speed", () => (engine.settings.gameSpeed = 0.5));
    play(100);
    await game.act("three times the speed", () => (engine.settings.gameSpeed = 3));
    play(100);
    await game.act("the usual speed", () => (engine.settings.gameSpeed = 1));
    await game.act("sound off", () => game.mute(true));
    play(100);
    await game.act("sound on", () => game.mute(false));
    play(100);
    await game.act("rewind", () => {
      engine.timeline.rewindSeconds(2);
      runner.flush();
    });
    game.run(20);
    await game.act("the runner stops", () => runner.stop());
    await matches("a-game");
  });

  it("a pause holds the short sounds, and they go on only with their own game", async () => {
    const { engine, runner } = game;
    const pause = (paused: boolean) => runner.setPaused("user", paused);
    const playing = () => engine.phase === "PLAYING";
    /** Lets Vex catch Nibble, and runs into the death's sound. */
    const die = () => {
      const { nibble, enemies } = engine;
      [enemies.VEX.x, enemies.VEX.y] = [nibble.x, nibble.y];
      game.run(200, () => engine.phase === "DEATH_ANIM");
      expect(engine.phase).toBe("DEATH_ANIM");
      game.run(20);
    };
    await game.act("a new game", () => {
      runner.cabinet.newGame();
      runner.flush();
    });
    game.run(100);
    await game.act("pause in the start tune", () => pause(true));
    game.run(300); // longer than the tune
    await game.act("play on", () => pause(false));
    game.run(400, playing);
    game.run(60);
    die();
    await game.act("pause in a death", () => pause(true));
    game.run(30);
    await game.act("a new game from the pause", () => {
      runner.cabinet.newGame();
      pause(false);
    });
    game.run(400, playing);
    game.run(60);
    die();
    await game.act("pause in a death", () => pause(true));
    await game.act("rewind in the pause", () => engine.timeline.rewindSeconds(1));
    game.run(5);
    await game.act("play on from there", () => {
      engine.timeline.resume();
      pause(false);
    });
    game.run(20);
    die();
    const replay = game.agent.saveReplay();
    await game.act("watch the game in a death", () => game.agent.watchReplay(replay));
    game.run(60);
    await game.act("back to the game, held", () => game.agent.stopWatching());
    game.run(5);
    await game.act("a new game", () => {
      runner.cabinet.newGame();
      pause(false);
    });
    game.run(50);
    await game.act("pause in the start tune", () => pause(true));
    await game.act("leave for the title loop", () => runner.cabinet.enterAttract());
    await game.act("the title loop goes on", () => pause(false));
    game.run(5);
    await matches("held-sounds");
  });

  it("an extra life, and on to the end of a game", async () => {
    game.agent.scenario({ phase: "PLAYING", frightened: true });
    game.engine.lives = 1;
    game.engine.score = 9_950;
    const input = randomInput(3, 20);
    for (let i = 0; i < 6000 && game.engine.phase !== "GAME_OVER"; i++) {
      const dir = input(i);
      if (dir) game.agent.input(dir);
      game.run(1);
    }
    expect(game.engine.phase).toBe("GAME_OVER");
    expect(game.engine.extraLifeAwarded).toBe(true);
    game.run(60);
    await matches("to-game-over");
  });

  /** Plays the last dot of `level` and goes on to the first frames of its intermission. */
  function toIntermission(level: number) {
    const { engine, agent } = game;
    agent.scenario({ level, phase: "PLAYING", dotsRemaining: 1 });
    const last = engine.maze.tiles
      .flatMap((row, r) =>
        row.flatMap((t, c) => (t === "DOT" || t === "ENERGIZER" ? [{ col: c, row: r }] : []))
      )
      .at(0)!;
    agent.scenario({ nibble: last });
    game.run(1000, () => engine.phase === "INTERMISSION");
    expect(engine.phase).toBe("INTERMISSION");
  }

  it.each([2, 5, 9])("the intermission after level %i, through to the next", async (level) => {
    toIntermission(level);
    game.run(2000, () => game.engine.phase === "PLAYING");
    await matches(`intermission-after-${level}`);
  });

  it("an intermission paused, slowed, sped up, muted, rewound and skipped", async () => {
    const { engine, runner } = game;
    toIntermission(2);
    game.run(100);
    await game.act("pause", () => runner.setPaused("user", true));
    game.run(60);
    await game.act("play on", () => runner.setPaused("user", false));
    game.run(60);
    for (const speed of [0.5, 2, 1]) {
      await game.act(`speed ${speed}`, () => (engine.settings.gameSpeed = speed));
      game.run(40);
    }
    await game.act("sound off", () => game.mute(true));
    game.run(20);
    await game.act("sound on", () => game.mute(false));
    game.run(20);
    await game.act("the page was hidden for a second", () => (game.audio.now += 1));
    game.run(20);
    await game.act("rewind", () => {
      engine.timeline.rewindSeconds(1);
      runner.flush();
    });
    game.run(10);
    await game.act("play on from there", () => {
      engine.timeline.resume();
      runner.flush();
    });
    game.run(30);
    await game.act("skip", () => expect(runner.skipIntermission()).toBe(true));
    game.run(60);
    await matches("an-intermission-handled");
  });

  it("before the first click the clock stands still, and nothing piles up", async () => {
    game.audio.state = "suspended";
    game.agent.scenario({ phase: "PLAYING" });
    game.run(200);
    await game.act("the first click", () => (game.audio.state = "running"));
    game.run(200);
    await game.act("to an intermission, held again", () => (game.audio.state = "suspended"));
    toIntermission(2);
    game.run(60);
    await game.act("the click", () => (game.audio.state = "running"));
    game.run(60);
    await matches("before-the-first-click");
  });

  it("sound sets and saved files, in play and in an intermission", async () => {
    const set = (name: string) => `skins/test-log/sounds/${name}.sound.json`;
    const other = (name: string) => `skins/test-other/sounds/${name}.sound.json`;
    const quiet = (name: string) => ({ ...own(name), name: "Quiet", level: 0.01 });
    const files: string[] = [];
    const save = (path: string, sound: unknown) => {
      if (path.startsWith("skins/")) files.push(path);
      return game.save(path, sound);
    };
    try {
      game.agent.scenario({ phase: "PLAYING" });
      game.run(30);
      await save(set("siren-normal-0"), quiet("siren-normal-0"));
      await save(set("coin"), { ...own("extra-life"), id: "coin" });
      await save(set("intermission-1"), { ...own("intermission-2"), id: "intermission-1" });
      await save(set("waka-wa"), { ...own("waka-ka"), id: "waka-wa" });
      game.run(150);
      await game.act("choose the set", () => game.chooseSet("test-log"));
      game.run(60);
      await save(set("siren-normal-0"), { ...quiet("siren-normal-0"), level: 0.02 });
      game.run(30);
      await save(other("siren-normal-0"), quiet("siren-normal-0"));
      game.run(150);
      await save("src/audio/sounds/siren-normal-0.sound.json", {
        ...quiet("siren-normal-0"),
        level: 0.03,
      });
      game.run(150);
      await save("src/audio/sounds/siren-normal-0.sound.json", own("siren-normal-0"));
      game.run(150);
      await game.act("the game's own", () => game.chooseSet(null));
      game.run(60);
      await save("src/audio/sounds/siren-normal-0.sound.json", quiet("siren-normal-0"));
      game.run(60);
      await save("src/audio/sounds/siren-normal-0.sound.json", own("siren-normal-0"));
      game.run(60);
      await game.act("the set again", () => game.chooseSet("test-log"));
      toIntermission(2);
      game.run(60);
      await save(set("intermission-1"), { ...own("intermission-3"), id: "intermission-1" });
      game.run(30);
      await game.act("the game's own", () => game.chooseSet(null));
      game.run(30);
      await game.act("a set there isn't", () => game.chooseSet("no such set"));
      game.run(30);
      await game.act("the set, whose siren is taken away", () => game.chooseSet("test-log"));
      game.agent.scenario({ level: 1, phase: "PLAYING" });
      game.run(30);
      await game.save(set("siren-normal-0"), null);
      game.run(30);
      await game.act("pause", () => game.runner.setPaused("user", true));
      await game.act("play on", () => game.runner.setPaused("user", false));
      game.run(30);
      await matches("sets-and-saves");
    } finally {
      for (const path of files) await game.save(path, null);
      await game.save("src/audio/sounds/siren-normal-0.sound.json", own("siren-normal-0"));
    }
  });
});
