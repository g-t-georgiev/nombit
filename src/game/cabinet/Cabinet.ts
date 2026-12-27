import type GameEngine from "../GameEngine";
import type { GameState } from "../gameState";
import type { Direction, RuleSettings } from "../../types";
import { type Replay, checkReplayFile, setReplayMazes } from "../replay";
import type { MazeInPlay } from "../mazeTrack";
import type { AttractScreen } from "./AttractScreen";
import { IntroScreen, START_HINT } from "./IntroScreen";
import { StartScreen } from "./StartScreen";
import demoFile from "./demo.json";
import { EXTRA_LIFE_SCORE } from "../constants";

/**
 * What the cabinet is doing: looping its attract mode with no game running, showing the start
 * screen (coin mode, with credits in), or running a game.
 */
export type CabinetState = "ATTRACT" | "CREDIT" | "GAME";

/** Credits stop counting here, as on the original (in MAME). */
export const MAX_CREDITS = 99;

/** The attract loop's hint in coin mode: a coin first. */
export const COIN_HINT = "PRESS 5 FOR A COIN";

/** The hint when two players may start: in free play, and on the start screen with 2 credits. */
export const TWO_PLAYER_HINT = "PRESS 1 OR 2 TO START";

/**
 * Two players: how long one player's GAME OVER stands before the other plays on (2 s; not
 * measured: no footage of a two-player game reaching a game over yet).
 */
export const TURN_GAME_OVER_FRAMES = 121;

/** One player's game in a two-player game, while the other plays. */
interface Turn {
  /** Their game, saved when their turn ended (or when the game started); null while playing. */
  saved: { state: GameState; maze: MazeInPlay } | null;
  /** Out of lives: their game is over. */
  out: boolean;
  /** Their score and level, as of their last turn (for the HUD, and the table at the end). */
  score: number;
  level: number;
}

/** How long GAME OVER stands, not held by a panel, before the attract loop comes back: 5.5 s. */
export const GAME_OVER_HOLD_FRAMES = 333;

/**
 * The attract loop's demo game: a replay recorded by `vp run demo:record` (scripts/record-demo.ts)
 * on the game's own maze, assets/levels/maze.ldtk; it carries the maze when it isn't the built-in one.
 * It plays the same every time, as the original's does.
 */
export const DEMO_REPLAY = demoFile as unknown as Replay;

/** What a demo borrows from the engine and gives back when it ends. */
interface Borrowed {
  highScore: number;
  rules: RuleSettings;
}

/**
 * The layer above the game: the original machine loops an attract
 * mode while nobody plays, and a game starts only when the player starts one. The attract loop is
 * the intro screens, then the demo, round and round. The engine stays a simulation of one game
 * and knows nothing of this; the runner calls `beforeTick` every frame and the renderer asks what
 * to draw.
 *
 * It follows the engine rather than fighting it: anything that starts a game directly (the
 * buttons, the agent driver, a rewind) puts the cabinet in GAME.
 */
export class Cabinet {
  public state: CabinetState = "GAME";
  /**
   * No coins needed: start goes straight from the attract loop to a game. Off (coin mode, an
   * option), a coin adds a credit and start uses one.
   */
  public freePlay = true;
  /** Credits in (coin mode). */
  public credits = 0;
  /** Players in the current game: one, or two taking turns. */
  public players: 1 | 2 = 1;
  /** Whose turn it is (always 1 in a one-player game). */
  public currentPlayer: 1 | 2 = 1;
  /** Each player's game, in a two-player game (index 0 is player 1). */
  private turns: [Turn, Turn] | null = null;
  /** The engine's game number when the cabinet started this game (see `GameEngine.gameNumber`). */
  private gameNumber = -1;
  /** Frames the current player's GAME OVER has stood, before the other player's turn. */
  private turnOverFrames = 0;

  /** The attract loop's screens, in order, before the demo. */
  public readonly screens: AttractScreen[] = [new IntroScreen()];
  /** The start screen (coin mode). */
  public readonly startScreen = new StartScreen(() => this.credits);
  private screenIndex = 0;
  /** Frames into the attract screen showing now. */
  public screenFrame = 0;
  /** Frames GAME OVER has stood unheld. */
  private gameOverFrames = 0;

  /** The demo playing now (inputs by tick), or null. */
  private demo: {
    replay: Replay;
    inputs: Map<number, Direction[]>;
    borrowed: Borrowed;
    /** The engine's frame count on the last frame: a new game started elsewhere resets it. */
    lastTick: number;
  } | null = null;

  constructor(
    private readonly engine: GameEngine,
    /** The demo replay; null leaves it out (the loop is then the screens alone). */
    private readonly demoReplay: Replay | null = DEMO_REPLAY
  ) {
    if (demoReplay) checkReplayFile(demoReplay);
  }

  /** The bottom row outside a game: "FREE PLAY", or the credits in coin mode. */
  public get creditText(): string {
    return this.freePlay ? "FREE PLAY" : `CREDIT ${this.credits}`;
  }

  /**
   * What the screens tell the player to press: start in free play and on the start screen, a coin
   * in the attract loop in coin mode; null during a game.
   */
  public get hint(): string | null {
    if (this.state === "GAME") return null;
    if (this.state === "CREDIT") return this.credits >= 2 ? TWO_PLAYER_HINT : START_HINT;
    return this.freePlay ? TWO_PLAYER_HINT : COIN_HINT;
  }

  /** What the board says while a turn starts (and over a player's GAME OVER in a two-player game). */
  public get playerLabel(): string {
    return this.currentPlayer === 2 ? "PLAYER TWO" : "PLAYER ONE";
  }

  /**
   * Both players' scores in a two-player game, for the HUD: the one playing from the engine, the
   * other as of their last turn. Null in a one-player game.
   */
  public get scores(): [number, number] | null {
    if (!this.turns) return null;
    const live = this.engine.score;
    return this.currentPlayer === 1 ? [live, this.turns[1].score] : [this.turns[0].score, live];
  }

  /**
   * The game's final scores, one per player, once it is over (for the high-score table): who,
   * how much, and the level they reached.
   */
  public get results(): Array<{ player: 1 | 2; players: 1 | 2; score: number; level: number }> {
    const live = { score: this.engine.score, level: this.engine.level };
    if (!this.turns) return [{ player: 1, players: 1, ...live }];
    return ([1, 2] as const).map((player) => {
      const turn = this.turns![player - 1];
      const own = player === this.currentPlayer ? live : turn;
      return { player, players: 2 as const, score: own.score, level: own.level };
    });
  }

  /** Whether a GAME OVER now ends the whole game (in a two-player game: both players are out). */
  public get gameOverIsFinal(): boolean {
    if (!this.turns) return true;
    return this.turns[this.otherPlayer - 1].out;
  }

  private get otherPlayer(): 1 | 2 {
    return this.currentPlayer === 1 ? 2 : 1;
  }

  /**
   * A coin (the 5 key): in coin mode, one more credit (up to 99), and the start screen comes up
   * at once from the attract loop. Returns whether it counted (for the coin sound). Free play
   * ignores coins.
   */
  public insertCoin(): boolean {
    if (this.freePlay || this.credits >= MAX_CREDITS) return false;
    this.credits++;
    if (this.state === "ATTRACT") {
      this.endDemo();
      this.engine.idle();
      this.state = "CREDIT";
      this.screenFrame = 0;
    }
    return true;
  }

  /** The demo game is playing (part of the attract loop). */
  public get inDemo(): boolean {
    return this.demo !== null;
  }

  /**
   * The rules the demo gives back when it ends (the player's), or null without a demo. A rule the
   * player changes during the demo goes here: the demo keeps playing by its recording's rules.
   */
  public get rulesAfterDemo(): RuleSettings | null {
    return this.demo?.borrowed.rules ?? null;
  }

  /** The high score to show while the demo plays: the player's, not the demo's. */
  public get shownHighScore(): number {
    return this.demo?.borrowed.highScore ?? this.engine.highScore;
  }

  /**
   * The screen showing now: an attract screen, or the start screen; null during a game or the
   * demo (both show the board).
   */
  public get screen(): AttractScreen | null {
    if (this.state === "CREDIT") return this.startScreen;
    return this.state === "ATTRACT" && !this.demo ? this.screens[this.screenIndex] : null;
  }

  /** Stops any game (or demo) and starts the attract loop from its first screen. */
  public enterAttract(): void {
    this.endDemo();
    this.endTurns();
    this.engine.idle();
    this.state = "ATTRACT";
    this.screenIndex = 0;
    this.screenFrame = 0;
    this.gameOverFrames = 0;
  }

  /**
   * A start button: 1 (or Enter) for one player, 2 for two taking turns. In free play, from the
   * attract loop (a screen or the demo); in coin mode, from the start screen, using a credit per
   * player. Begins the game at level 1, player one first; otherwise does nothing. Returns whether
   * a game started.
   */
  public pressStart(players: 1 | 2 = 1): boolean {
    if (this.freePlay ? this.state !== "ATTRACT" : this.state !== "CREDIT") return false;
    if (!this.freePlay) {
      if (this.credits < players) return false;
      this.credits -= players;
    }
    this.begin(players, [
      { score: 0, level: 1 },
      { score: 0, level: 1 },
    ]);
    return true;
  }

  /**
   * The Restart panel's Start New Game: a new game at level 1 with as many players as the last
   * one (a two-player game stays a two-player game). Free, in coin mode too, as the button is.
   */
  public newGame(): void {
    this.begin(this.players, [
      { score: 0, level: 1 },
      { score: 0, level: 1 },
    ]);
  }

  /**
   * The Restart panel's Restart Level: fresh lives on the level reached, the score kept (see
   * `GameEngine.restartLevel`), with as many players as the game had; in a two-player game each
   * player goes back to their own level and score, player one first.
   */
  public restartLevel(): void {
    const [one, two] = this.results;
    this.begin(this.players, [one, two ?? one], true);
  }

  /**
   * Starts a game for one or two players from each player's score and level: a new game
   * (`initGame`) when both are 0 and 1 and `restart` is off, else a restart of that level with
   * the score kept. Player two's game is set up the same way and saved until their first turn.
   */
  private begin(
    players: 1 | 2,
    from: [{ score: number; level: number }, { score: number; level: number }],
    restart = false
  ): void {
    const engine = this.engine;
    const start = ({ score, level }: { score: number; level: number }) => {
      if (!restart) return engine.initGame(level);
      engine.score = score;
      engine.extraLifeAwarded = score >= EXTRA_LIFE_SCORE; // given once the score passed it
      engine.restartLevel(level);
      engine.emitScore();
    };
    this.endDemo();
    this.endTurns();
    let second: Turn | null = null;
    if (players === 2) {
      start(from[1]);
      second = {
        saved: { state: engine.getState(), maze: engine.mazeInPlay },
        out: false,
        ...from[1],
      };
      engine.drainEvents(); // player two's start isn't heard or shown; player one's is
    }
    start(from[0]);
    this.gameNumber = engine.gameNumber;
    this.players = players;
    if (second) {
      this.turns = [{ saved: null, out: false, ...from[0] }, second];
      engine.onTurnEnd = () => this.passTurn();
    }
    this.state = "GAME";
    this.gameOverFrames = 0;
  }

  /**
   * The engine's turn-end hook: a life lost with lives left. In a two-player game with the other
   * player still in, their turn starts; otherwise this player plays on.
   */
  private passTurn(): boolean {
    if (!this.turns || this.turns[this.otherPlayer - 1].out) return false;
    this.switchTo(this.otherPlayer);
    return true;
  }

  /** Saves the current player's game and resumes the other's. */
  private switchTo(player: 1 | 2): void {
    const turns = this.turns!;
    const leaving = turns[this.currentPlayer - 1];
    leaving.score = this.engine.score;
    leaving.level = this.engine.level;
    leaving.saved = leaving.out
      ? null
      : { state: this.engine.getState(), maze: this.engine.mazeInPlay };
    const next = turns[player - 1];
    const { state, maze } = next.saved!;
    next.saved = null;
    this.currentPlayer = player;
    this.engine.resumeTurn(state, maze);
    this.turnOverFrames = 0;
  }

  /** Back to one player: no turns, nothing hooked into the engine. */
  private endTurns(): void {
    this.turns = null;
    this.players = 1;
    this.currentPlayer = 1;
    this.turnOverFrames = 0;
    this.engine.onTurnEnd = null;
  }

  /** Called by the runner before every frame; `held` is whether the game is paused by anyone. */
  public beforeTick(held: boolean): void {
    if (this.state === "ATTRACT") {
      if (this.demo) this.demoTick(held);
      else this.screenTick(held);
      return;
    }
    if (this.state === "CREDIT") {
      // The start screen waits for start, however long it takes; a game started some other way
      // (a button, the agent driver) takes over
      if (this.engine.phase !== "MENU") this.state = "GAME";
      else if (!held) this.screenFrame++;
      return;
    }

    // A game started some other way (Restart, New Game, the agent driver) is a one-player game
    if (this.turns && this.engine.gameNumber !== this.gameNumber) this.endTurns();

    // Two players: one player's GAME OVER stands a moment, then the other plays on
    if (this.turns && this.engine.phase === "GAME_OVER" && !this.gameOverIsFinal) {
      if (!held && ++this.turnOverFrames >= TURN_GAME_OVER_FRAMES) {
        this.turns[this.currentPlayer - 1].out = true;
        this.switchTo(this.otherPlayer);
      }
      return;
    }

    // A game: once GAME OVER has stood long enough with nothing holding it, back to the start
    // screen with credits left (coin mode), else to the attract loop
    if (this.engine.phase === "GAME_OVER" && !held) {
      this.gameOverFrames++;
      if (this.gameOverFrames >= GAME_OVER_HOLD_FRAMES) {
        if (!this.freePlay && this.credits > 0) {
          this.endTurns();
          this.engine.idle();
          this.state = "CREDIT";
          this.screenFrame = 0;
          this.gameOverFrames = 0;
        } else {
          this.enterAttract();
        }
      }
    } else {
      this.gameOverFrames = 0;
    }
  }

  private screenTick(held: boolean): void {
    // Something started a game directly (a button, the agent driver, a rewind into play)
    if (this.engine.phase !== "MENU") {
      this.state = "GAME";
      this.gameOverFrames = 0;
      return;
    }
    if (held) return;
    this.screenFrame++;
    if (this.screenFrame < this.screens[this.screenIndex].frames) return;
    this.screenFrame = 0;
    this.screenIndex++;
    if (this.screenIndex < this.screens.length) return;
    this.screenIndex = 0;
    this.startDemo(); // after the last screen, the demo
  }

  private demoTick(held: boolean): void {
    const demo = this.demo!;
    // A new game began some other way (a button): its frame count started again from 0
    if (this.engine.tick < demo.lastTick) {
      this.endDemo();
      this.state = "GAME";
      return;
    }
    if (this.engine.tick >= demo.replay.endTick) {
      this.endDemo();
      this.engine.idle();
      this.screenIndex = 0;
      this.screenFrame = 0;
      return;
    }
    demo.lastTick = this.engine.tick;
    if (held) return;
    for (const dir of demo.inputs.get(this.engine.tick + 1) ?? []) {
      this.engine.setInputDirection(dir, true);
    }
  }

  /** Starts the demo: the replay's start state, its rules, and its inputs from now on. */
  private startDemo(): void {
    const replay = this.demoReplay;
    if (!replay) return;
    const engine = this.engine;
    const borrowed: Borrowed = {
      highScore: engine.highScore,
      rules: { ...engine.rules },
    };
    const inputs = new Map<number, Direction[]>();
    for (const [t, dir] of replay.inputs) inputs.set(t, [...(inputs.get(t) ?? []), dir]);
    Object.assign(engine.rules, replay.settings);
    // The demo plays on the maze it was recorded on; the player's choice stays for their game
    setReplayMazes(engine, replay);
    engine.setState(replay.start);
    engine.watchingReplay = true; // the player's input can't steer it
    engine.drainEvents();
    this.demo = { replay, inputs, borrowed, lastTick: engine.tick };
  }

  /**
   * Ends the demo, giving back what it borrowed: the high score and the rules.
   */
  private endDemo(): void {
    const demo = this.demo;
    if (!demo) return;
    const engine = this.engine;
    engine.watchingReplay = false;
    engine.levelMazes = null;
    engine.highScore = demo.borrowed.highScore;
    Object.assign(engine.rules, demo.borrowed.rules);
    engine.drainEvents();
    this.demo = null;
  }
}
