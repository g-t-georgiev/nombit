import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import {
  Cabinet,
  GAME_OVER_HOLD_FRAMES,
  TURN_GAME_OVER_FRAMES,
  TWO_PLAYER_HINT,
} from "../../src/game/cabinet/Cabinet";
import { START_HINT } from "../../src/game/cabinet/IntroScreen";
import { StartScreen } from "../../src/game/cabinet/StartScreen";

/** A frame as the runner runs it: the cabinet first, then the engine. */
function frame(cabinet: Cabinet, engine: GameEngine, held = false): void {
  cabinet.beforeTick(held);
  engine.paused = held;
  engine.update();
}

/** A two-player game in free play, player one's PLAYER ONE stage. */
function twoPlayerGame(): { engine: GameEngine; cabinet: Cabinet } {
  const engine = new GameEngine("PACMAN", 0);
  const cabinet = new Cabinet(engine, null);
  cabinet.enterAttract();
  expect(cabinet.pressStart(2)).toBe(true);
  return { engine, cabinet };
}

/** The current player loses a life: the end of the death, as the engine runs it. */
function loseLife(cabinet: Cabinet, engine: GameEngine): void {
  engine.enterPhase("DEATH_WAIT", 1);
  frame(cabinet, engine);
}

describe("Two players taking turns", () => {
  it("2 starts a two-player game: player one first, both scores at 00", () => {
    const { engine, cabinet } = twoPlayerGame();
    expect(cabinet.players).toBe(2);
    expect(cabinet.currentPlayer).toBe(1);
    expect(cabinet.playerLabel).toBe("PLAYER ONE");
    expect(cabinet.scores).toEqual([0, 0]);
    expect(engine.phase).toBe("PLAYER_ONE");
    expect(engine.lives).toBe(3);
  });

  it("a life lost passes the turn: the other player's own game, from PLAYER TWO", () => {
    const { engine, cabinet } = twoPlayerGame();
    engine.score = 500;
    const dotsLeft = engine.dotsRemaining;
    engine.dotsRemaining = dotsLeft - 7; // player one ate some
    loseLife(cabinet, engine);

    expect(cabinet.currentPlayer).toBe(2);
    expect(cabinet.playerLabel).toBe("PLAYER TWO");
    expect(engine.phase).toBe("PLAYER_ONE"); // the turn's PLAYER TWO stage
    expect(engine.score).toBe(0);
    expect(engine.lives).toBe(3);
    expect(engine.dotsRemaining).toBe(dotsLeft); // a full maze
    expect(cabinet.scores).toEqual([500, 0]);

    // Player two's turn ends: back to player one's game, as they left it
    engine.score = 120;
    loseLife(cabinet, engine);
    expect(cabinet.currentPlayer).toBe(1);
    expect(engine.score).toBe(500);
    expect(engine.lives).toBe(2);
    expect(engine.dotsRemaining).toBe(dotsLeft - 7);
    expect(cabinet.scores).toEqual([500, 120]);
  });

  it("the high score carries over between turns", () => {
    const { engine, cabinet } = twoPlayerGame();
    engine.addScore(1000);
    expect(engine.highScore).toBe(1000);
    loseLife(cabinet, engine);
    expect(cabinet.currentPlayer).toBe(2);
    expect(engine.highScore).toBe(1000); // not player two's saved 0
  });

  it("one player out: their GAME OVER stands, then the other plays on alone to the end", () => {
    const { engine, cabinet } = twoPlayerGame();
    engine.lives = 1;
    engine.score = 300;
    loseLife(cabinet, engine);
    expect(engine.phase).toBe("GAME_OVER");
    expect(cabinet.gameOverIsFinal).toBe(false); // player two is still in

    // Held (a panel open): it waits
    for (let i = 0; i < TURN_GAME_OVER_FRAMES + 5; i++) frame(cabinet, engine, true);
    expect(cabinet.currentPlayer).toBe(1);
    for (let i = 0; i < TURN_GAME_OVER_FRAMES; i++) frame(cabinet, engine);
    expect(cabinet.currentPlayer).toBe(2);
    expect(engine.phase).toBe("PLAYER_ONE");
    expect(cabinet.scores).toEqual([300, 0]);

    // With player one out, player two keeps their turn through a death
    loseLife(cabinet, engine);
    expect(cabinet.currentPlayer).toBe(2);
    expect(engine.phase).toBe("READY");
    expect(engine.lives).toBe(2);

    // Player two's last life: the game is over, both scores go to the table
    engine.lives = 1;
    engine.score = 900;
    engine.level = 2;
    loseLife(cabinet, engine);
    expect(engine.phase).toBe("GAME_OVER");
    expect(cabinet.gameOverIsFinal).toBe(true);
    expect(cabinet.results).toEqual([
      { player: 1, players: 2, score: 300, level: 1 },
      { player: 2, players: 2, score: 900, level: 2 },
    ]);
    for (let i = 0; i < GAME_OVER_HOLD_FRAMES; i++) frame(cabinet, engine);
    expect(cabinet.state).toBe("ATTRACT");
    expect(cabinet.players).toBe(1);
    expect(cabinet.scores).toBeNull();
    expect(engine.onTurnEnd).toBeNull();
  });

  it("a game started another way (New Game, the agent driver) is a one-player game", () => {
    const { engine, cabinet } = twoPlayerGame();
    engine.initGame("PACMAN", 1);
    frame(cabinet, engine);
    expect(cabinet.players).toBe(1);
    expect(cabinet.scores).toBeNull();
    engine.lives = 2;
    loseLife(cabinet, engine);
    expect(cabinet.currentPlayer).toBe(1);
    expect(engine.phase).toBe("READY");
  });

  it("a one-player game: no turns, one result", () => {
    const engine = new GameEngine("PACMAN", 0);
    const cabinet = new Cabinet(engine, null);
    cabinet.enterAttract();
    cabinet.pressStart(1);
    expect(cabinet.scores).toBeNull();
    expect(cabinet.gameOverIsFinal).toBe(true);
    engine.score = 40;
    expect(cabinet.results).toEqual([{ player: 1, players: 1, score: 40, level: 1 }]);
  });
});

describe("Two players in coin mode", () => {
  function coinCabinet(): { engine: GameEngine; cabinet: Cabinet } {
    const engine = new GameEngine("PACMAN", 0);
    const cabinet = new Cabinet(engine, null);
    cabinet.freePlay = false;
    cabinet.enterAttract();
    return { engine, cabinet };
  }

  it("two players need two credits, and use both", () => {
    const { cabinet } = coinCabinet();
    cabinet.insertCoin();
    expect(cabinet.hint).toBe(START_HINT);
    expect(cabinet.pressStart(2)).toBe(false); // one credit
    cabinet.insertCoin();
    expect(cabinet.hint).toBe(TWO_PLAYER_HINT);
    expect(cabinet.pressStart(2)).toBe(true);
    expect(cabinet.credits).toBe(0);
    expect(cabinet.players).toBe(2);
  });

  it("the start screen says 1 PLAYER ONLY with one credit, 1 OR 2 PLAYERS with two", () => {
    let credits = 1;
    const screen = new StartScreen(() => credits);
    const texts: string[] = [];
    const ctx = new Proxy<Record<string | symbol, unknown>>(
      {},
      {
        get: (target, key) =>
          key === "fillText"
            ? (t: string) => texts.push(t)
            : key in target
              ? target[key]
              : () => {},
      }
    ) as unknown as CanvasRenderingContext2D;
    screen.render(ctx, new GameEngine("PACMAN", 0), 0, null);
    expect(texts).toContain("1 PLAYER ONLY");
    credits = 2;
    texts.length = 0;
    screen.render(ctx, new GameEngine("PACMAN", 0), 0, null);
    expect(texts).toContain("1 OR 2 PLAYERS");
  });
});
