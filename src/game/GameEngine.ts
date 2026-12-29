import { Timeline } from "./timeline";
import type {
  Direction,
  FruitItem,
  GameSettings,
  RuleSettings,
  EnemyType,
  MazeData,
  PlayState,
} from "../types";
import { getSpeedConfigForLevel } from "./levelTable";
import { EXTRA_LIFE_SCORE } from "./constants";
import type { Nibble } from "../core/Nibble";
import type { Enemy } from "../core/Enemy";
import { PRNG } from "../core/PRNG";
import { SimRandom } from "../core/SimRandom";
import {
  MAZE_FLASH_TOGGLE_FRAMES,
  PHASE_PLAY_STATE,
  READY_FRAMES_GAME_START,
  type RoundPhase,
  RoundSequencer,
} from "./RoundSequencer";
import { TimerController } from "../controllers/TimerController";
import { EnemyAiController } from "../controllers/EnemyAiController";
import { MovementController } from "../controllers/MovementController";
import { HouseController } from "../controllers/HouseController";
import { DiagnosticController } from "../diagnostics/DiagnosticController";
import { getMazeData } from "./mazes";
import { CLASSIC_LEVEL_ID } from "./levels";
import type { MazeInPlay, MazeSource } from "./mazeTrack";
import type { SimEvent, SirenState } from "./simEvents";
import { sirenStateOf } from "./siren";
import { checkCollisions, triggerFrightenedMode } from "./sim/collisions";
import { spawnFruit, updateFruit } from "./sim/fruit";
import { IntermissionController } from "./intermissions/IntermissionController";
import type { Intermission } from "./intermissions/Intermission";
import { createActors, spawnActors } from "./sim/spawn";
import { moveActiveEnemy, moveEnemies, moveNibble } from "./sim/movement";
import { defaultRules, defaultSettings } from "./settings";
import { type GameState, applyState, captureState } from "./gameState";
import { ReplayLog } from "./replay";

/**
 * The simulation. It only updates state and queues SimEvents; it never plays audio, touches the
 * UI event bus or reads the clock. GameRunner is the shell that drives it in real time.
 */
/** A maze to play: a copy of `template` (its tiles change as dots go), or the classic maze. */
function copyMaze(template: MazeData | null): MazeData {
  if (!template) return getMazeData();
  return { ...template, tiles: template.tiles.map((row) => [...row]) };
}

export default class GameEngine {
  /** The timed round phases (READY, PLAYING, the eat pause, the death and level-clear steps). */
  public sequencer: RoundSequencer = new RoundSequencer();
  /** User pause (Practice panel, P key). Orthogonal to the round phase. */
  public paused: boolean = false;

  public get phase(): RoundPhase {
    return this.sequencer.phase;
  }

  /** The coarse state the UI shows, derived from the round phase and the pause flag. */
  public get playState(): PlayState {
    return this.paused ? "PAUSED" : PHASE_PLAY_STATE[this.sequencer.phase];
  }

  /** The rules a tick follows (plan P1); recorded in replays. */
  public readonly rules: RuleSettings = defaultRules();

  /** Display, sound, loop timing, input feel and views (plan P1); never recorded. */
  public readonly settings: GameSettings = defaultSettings();

  public maze: MazeData;
  public score: number = 0;
  public highScore: number = 0;
  public level: number = 1;
  public lives: number = 3;
  public dotsRemaining: number = 0;
  public totalDots: number = 0;
  public dotsEatenThisLevel: number = 0;
  /** The one bonus life of a game has been given. */
  public extraLifeAwarded: boolean = false;

  public fruit: FruitItem | null = null;
  public eatenEnemiesInEnergizer: number = 0;

  /** Frames since the level (or the current life) started. Indexes the 16-frame speed masks. */
  public lifeFrame: number = 0;
  /** Sim frames since the game started (never reset mid-game). Replays key inputs on it. */
  public tick: number = 0;

  /** Events queued during this tick, for the shell to dispatch (see GameRunner). */
  private outbox: SimEvent[] = [];

  /** The sim's only source of randomness. Reset at every level start and after every life lost. */
  public prng: PRNG = new PRNG();
  /** Randomness that isn't the enemies' (fruit timer). Reset only when a game starts. */
  public simRandom: SimRandom = new SimRandom();
  /** Rolling input recording (keyframes, inputs, hashes) for replays and bug reports (T4). */
  public replayLog: ReplayLog = new ReplayLog();
  /** Rewinding and scrubbing through the recording (plan P4). */
  public readonly timeline: Timeline = new Timeline(this);

  // Modular Controllers
  public timerController: TimerController = new TimerController(1);
  public enemyAiController: EnemyAiController = new EnemyAiController(this.rules, this.prng);
  public movementController: MovementController = new MovementController();
  public houseController: HouseController = new HouseController();
  public diagnosticController: DiagnosticController = new DiagnosticController();

  // Actors
  public nibble: Nibble;
  public enemies: Record<EnemyType, Enemy>;

  public get waveIndex(): number {
    return this.timerController.waveIndex;
  }
  public set waveIndex(v: number) {
    this.timerController.waveIndex = v;
  }

  public get waveTimer(): number {
    return this.timerController.waveTimer;
  }
  public set waveTimer(v: number) {
    this.timerController.waveTimer = v;
  }

  public get frightenedGlobalTimer(): number {
    return this.timerController.frightenedGlobalTimer;
  }
  public set frightenedGlobalTimer(v: number) {
    this.timerController.frightenedGlobalTimer = v;
  }

  /** Frames left in the current round phase (READY countdown, eat pause, ...). */
  public get phaseFramesLeft(): number {
    return this.sequencer.state.framesLeft;
  }

  /**
   * Enemies vanish once the death animation starts (through game over) and while the maze flashes,
   * and aren't shown yet in a new game's PLAYER ONE stage or the black screen before a level.
   */
  public get enemiesVisible(): boolean {
    const phase = this.sequencer.phase;
    return (
      this.boardVisible &&
      phase !== "PLAYER_ONE" &&
      phase !== "DEATH_ANIM" &&
      phase !== "DEATH_WAIT" &&
      phase !== "MAZE_FLASH" &&
      phase !== "GAME_OVER" // after the last death they stay gone
    );
  }

  /**
   * Nibble is hidden while an enemy's score is shown, after the death animation, and before he
   * appears (PLAYER ONE, the black screen before a level).
   */
  public get nibbleVisible(): boolean {
    const phase = this.sequencer.phase;
    return (
      this.boardVisible &&
      phase !== "PLAYER_ONE" &&
      phase !== "ENEMY_EATEN_PAUSE" &&
      phase !== "DEATH_WAIT" &&
      phase !== "GAME_OVER"
    );
  }

  /**
   * False during the black screen between a level's flashes and the next level's READY, and
   * through an intermission (which draws its own scene).
   */
  public get boardVisible(): boolean {
    const phase = this.sequencer.phase;
    return phase !== "LEVEL_BLANK" && phase !== "INTERMISSION";
  }

  /** Which intermission follows which level (intermissions/). */
  public readonly intermissions = new IntermissionController();

  /** The intermission playing now, or null. */
  public get intermission(): Intermission | null {
    return this.sequencer.phase === "INTERMISSION" ? this.intermissions.after(this.level) : null;
  }

  /** Frames into the intermission playing now (0 on its first frame). */
  public get intermissionFrame(): number {
    const { framesTotal, framesLeft } = this.sequencer.state;
    return framesTotal - framesLeft;
  }

  /**
   * Cuts the intermission playing now short, if it may be skipped: its remaining frames run at
   * once (nothing in the game moves during them), so the next level's READY comes on exactly the
   * frame it would have, and replays, rewind and the speed masks stay as if it had been watched.
   * Not while paused or scrubbing. Returns whether it skipped.
   */
  public skipIntermission(): boolean {
    if (!this.intermission?.skippable || this.paused || this.rewindIndex !== -1) return false;
    while (this.sequencer.phase === "INTERMISSION") this.update();
    return true;
  }

  /** The next level, from its READY (after a level clear, and its intermission if any). */
  private startNextLevel(): void {
    this.loadLevel(this.level + 1);
    this.enterPhase("READY");
  }

  /**
   * The frame the energizers' clip is on: they blink on game frames (so they hold still while
   * paused), and stay on their first drawing through PLAYER ONE and READY, as on the original.
   */
  public get energizerFrame(): number {
    return PHASE_PLAY_STATE[this.sequencer.phase] === "READY" ? 0 : this.tick;
  }

  /** While the maze flashes after a level clear: whether the walls are white this frame. */
  public get isMazeFlashWhite(): boolean {
    const { phase, framesLeft } = this.sequencer.state;
    return phase === "MAZE_FLASH" && Math.floor(framesLeft / MAZE_FLASH_TOGGLE_FRAMES) % 2 === 1;
  }

  /**
   * While scrubbing: how many frames after the oldest rewindable one the shown frame is
   * (-1 = live play). The sim does not advance while scrubbing.
   */
  public rewindIndex: number = -1;
  /**
   * A replay is being watched (T12): player input is ignored and the renderer shows REPLAY.
   * Set by the shell's ReplayViewer; not part of GameState.
   */
  public watchingReplay: boolean = false;
  /** True while a rewind re-simulates frames (inputs are not logged, no events reach the shell). */
  private resimulating: boolean = false;
  /**
   * Counts games started (`initGame`, `restartLevel`). Not part of GameState: the cabinet reads it
   * to tell a game it started from one started some other way (a button, the agent driver).
   */
  public gameNumber: number = 0;
  /**
   * Two players taking turns (set by the cabinet; null in a one-player game): called when a
   * player loses a life and has lives left, once their next life is set up. Returning true means
   * the cabinet switched to the other player (`resumeTurn`), so this player's READY doesn't start.
   * The engine itself stays a simulation of one game.
   */
  public onTurnEnd: (() => boolean) | null = null;

  constructor(highScoresRecord: number = 0) {
    this.highScore = highScoresRecord;
    // The maze and the actors exist from the start (plan N5: no "!" on them); initGame then
    // sets up level 1 properly
    this.maze = this.freshMaze();
    const actors = createActors(this);
    this.nibble = actors.nibble;
    this.enemies = actors.enemies;
    this.initGame(1);
  }

  /**
   * The maze new games, restarts and next levels play (a level from an LDtk file or an older
   * `.level.json`, read by game/levels.ts), or null for the built-in classic maze. Not part of the
   * saved state, like the maze's walls: replays made on another maze carry it (see replay.ts).
   */
  public mazeTemplate: MazeData | null = null;
  /** The maze's id: "classic", or the level's id. */
  public mazeId = CLASSIC_LEVEL_ID;

  /** Chooses the maze for the next level, new game or restart (the one in play doesn't change). */
  public setMaze(template: MazeData | null, id: string = CLASSIC_LEVEL_ID): void {
    this.mazeTemplate = template;
    this.mazeId = template ? id : CLASSIC_LEVEL_ID;
  }

  /**
   * The maze in play: the one the current level started on (the chosen maze may have changed
   * since). The recording keeps which one was in play when (mazeTrack.ts).
   */
  public mazeInPlay: MazeInPlay = {
    id: CLASSIC_LEVEL_ID,
    template: null,
  };

  /**
   * While frames that were already played run again (a rewind, a replay, the attract demo): the
   * maze each level was played on, instead of the chosen one. A new game or restart ends it.
   */
  public levelMazes: MazeSource | null = null;

  /**
   * Puts `template` (null: the classic maze) in play now, all its dots back, without changing the
   * chosen maze: a replay or the attract demo playing on its own maze. The state loaded next
   * fills in its dots.
   */
  public playMaze(template: MazeData | null, id: string = CLASSIC_LEVEL_ID): void {
    this.maze = copyMaze(template);
    this.mazeInPlay = { id: template ? id : CLASSIC_LEVEL_ID, template };
  }

  /** A fresh copy of the maze for a new game or level (the tiles change as dots go). */
  private freshMaze(): MazeData {
    const { id, template } = this.levelMazes?.(this.tick) ?? {
      id: this.mazeId,
      template: this.mazeTemplate,
    };
    this.mazeInPlay = { id, template };
    return copyMaze(template);
  }

  /** Returns and clears the events queued since the last call. */
  public drainEvents(): SimEvent[] {
    const events = this.outbox;
    this.outbox = [];
    return events;
  }

  /** Queues an event for the shell. For the sim's own modules (`src/game/sim`), not the shell. */
  public emit(event: SimEvent): void {
    this.outbox.push(event);
  }

  public emitScore(): void {
    this.emit({ type: "SCORE_CHANGED", score: this.score, highScore: this.highScore });
  }

  /**
   * Starts a round phase, telling the UI when the coarse play state changes. For the sim's modules
   * and for setting up a game from outside (tests, scenarios); `playState` is read-only (N2).
   */
  public enterPhase(phase: RoundPhase, frames?: number): void {
    const before = this.playState;
    // An intermission lasts as long as the one that follows this level
    if (phase === "INTERMISSION" && frames === undefined) {
      frames = this.intermissions.after(this.level)?.frames ?? 1;
    }
    this.sequencer.enter(phase, frames);
    if (this.playState !== before) {
      this.emit({ type: "PLAY_STATE_CHANGED", playState: this.playState });
    }
  }

  /** Adds points, awards the one bonus life, and tracks the high score. For sim modules. */
  public addScore(points: number): void {
    this.score += points;
    if (!this.extraLifeAwarded && this.score >= EXTRA_LIFE_SCORE) {
      this.extraLifeAwarded = true;
      this.lives++;
      this.emit({ type: "LIVES_CHANGED", lives: this.lives });
      this.emit({ type: "EXTRA_LIFE", lives: this.lives });
    }
    if (this.score > this.highScore) this.highScore = this.score;
    this.emitScore();
  }

  /** The background siren for the current state (see `sirenStateOf`). */
  public getSirenState(): SirenState {
    return sirenStateOf(this);
  }

  /**
   * No game: the engine idles in the MENU phase while the cabinet shows its attract loop (or a
   * start screen). Nothing moves; the last game's score stays for the HUD. `initGame` ends it.
   */
  public idle(): void {
    this.enterPhase("MENU");
  }

  /** A new game: score 0 and the bonus life available again, then a fresh start at `level`. */
  public initGame(level: number = 1) {
    this.practiceAssisted = false;
    this.score = 0;
    this.extraLifeAwarded = false;
    this.emitScore();
    this.startFresh(level);
  }

  /**
   * Restart a level: the same fresh start as a new game, at the given (or current) level, but
   * the score is kept. Everything a life loss or other event turned on (global house counter,
   * Elroy suspension, frightened time, fruit) is reset by `startFresh`. The bonus life stays
   * given if it was, since the kept score has already passed it.
   */
  public restartLevel(level: number = this.level) {
    this.practiceAssisted = true; // a continue: fresh lives, the score kept
    this.startFresh(level);
  }

  /** Everything except the score: 3 lives, the level's first frame, a new recording. */
  private startFresh(level: number) {
    this.gameNumber++;
    this.lives = 3;
    this.eatenEnemiesInEnergizer = 0;
    this.rewindIndex = -1;
    this.paused = false;
    this.tick = 0;
    this.levelMazes = null;
    this.simRandom.reset();

    this.loadLevel(level); // maze, timers, house counters, PRNG, actors

    this.emit({ type: "LIVES_CHANGED", lives: this.lives });
    this.emit({ type: "LEVEL_CHANGED", level: this.level });
    this.emit({ type: "INTRO" });
    this.enterPhase("PLAYER_ONE");
    this.replayLog.reset(this);
  }

  public loadLevel(lvl: number) {
    this.level = lvl;
    this.timerController.level = lvl;
    this.maze = this.freshMaze();
    this.timerController.resetTimers();
    this.houseController.onLevelStart();
    this.lifeFrame = 0;
    this.prng.reset();
    this.dotsRemaining = 0;
    this.dotsEatenThisLevel = 0;
    this.fruit = null;

    // Count dots and energizers
    for (let r = 0; r < this.maze.height; r++) {
      for (let c = 0; c < this.maze.width; c++) {
        const t = this.maze.tiles[r][c];
        if (t === "DOT" || t === "ENERGIZER") {
          this.dotsRemaining++;
        }
      }
    }
    this.totalDots = this.dotsRemaining;

    this.resetActorPositions();
    this.emit({ type: "LEVEL_CHANGED", level: this.level });
  }

  /** New actors on their spawn points (a level start or a new life). */
  private resetActorPositions(): void {
    spawnActors(this);
  }

  /**
   * A joystick direction. While a replay is being watched (T12) only the replay's own inputs
   * (`fromReplay`) get through: the player, the gamepad and the agent are locked out.
   */
  public setInputDirection(dir: Direction, fromReplay: boolean = false) {
    if (this.watchingReplay && !fromReplay) return;
    // A rewound frame on show takes no input: the recording would drop it when play resumes
    // (it keeps nothing after the frame shown), so the game would no longer replay as played
    if (this.rewindIndex !== -1 && !fromReplay) return;
    if (!this.resimulating) this.replayLog.onInput(this, dir);
    if (this.nibble && !this.nibble.isDying) {
      this.nibble.setRequestedDirection(dir);
    }
  }

  /**
   * The player let go of `dir`. With `releaseClearsBuffer`, a turn queued with it and not taken
   * yet is forgotten (logged as a NONE input, so replays stay exact); Nibble keeps going.
   */
  public releaseInputDirection(dir: Direction) {
    if (!this.settings.releaseClearsBuffer || !this.nibble) return;
    if (this.nibble.nextDir === dir && this.nibble.dir !== dir) this.setInputDirection("NONE");
  }

  /**
   * Whether this game had help: invincibility, slow motion, a rewind played on from, a Practice
   * action, or a Restart Level (a continue with the score kept). Its score isn't offered to the
   * high score table. Not part of the saved state, so rewinding can't clear it; a new game does.
   */
  public practiceAssisted = false;

  /** Advances the simulation by exactly one frame. */
  public update() {
    // A paused or scrubbing frame changes nothing, not even the frame counter: the speed masks
    // are indexed by it, so counting paused frames would shift every actor's speed pattern.
    if (this.paused || this.rewindIndex !== -1) {
      return;
    }
    if (this.rules.invincible || this.settings.gameSpeed < 1) this.practiceAssisted = true;
    this.lifeFrame++;
    this.tick++;
    this.runFrame();
    if (!this.resimulating) this.replayLog.afterTick(this);
  }

  /** One sim frame: normal play, or a step of the current timed phase. */
  private runFrame(): void {
    if (this.sequencer.phase === "PLAYING") {
      this.updatePlaying();
      return;
    }

    // Every other phase is a countdown. While an enemy's score is shown, eyes that were already
    // heading home keep moving; everything else (timers included) is frozen.
    if (this.sequencer.phase === "ENEMY_EATEN_PAUSE") {
      const shown = this.sequencer.state.eatenEnemy;
      const speedConfig = getSpeedConfigForLevel(this.level);
      for (const g of Object.values(this.enemies)) {
        if (g.isEyes && g.type !== shown) moveActiveEnemy(this, g, speedConfig);
      }
    }

    // Through a death a fruit stays on the board and its time keeps running, so it can run out
    // partway (seen on footage of the original.
    if (this.sequencer.phase.startsWith("DEATH_")) updateFruit(this);

    const ended = this.sequencer.tick();
    if (this.sequencer.phase === "DEATH_ANIM") {
      this.nibble.deathProgress = this.sequencer.progress;
    }
    if (ended) this.onPhaseEnd(ended);
  }

  /** What happens when a timed phase runs out. */
  private onPhaseEnd(phase: RoundPhase): void {
    switch (phase) {
      case "PLAYER_ONE":
        this.enterPhase("READY", READY_FRAMES_GAME_START);
        break;
      case "READY":
      case "ENEMY_EATEN_PAUSE":
        this.enterPhase("PLAYING");
        break;
      case "DEATH_FREEZE":
        this.nibble.isDying = true;
        this.nibble.deathProgress = 0;
        this.enterPhase("DEATH_ANIM");
        this.emit({ type: "NIBBLE_DIED" });
        break;
      case "DEATH_ANIM":
        this.enterPhase("DEATH_WAIT");
        break;
      case "DEATH_WAIT":
        this.loseLife();
        break;
      case "LEVEL_CLEAR_FREEZE":
        this.enterPhase("MAZE_FLASH");
        break;
      case "MAZE_FLASH":
        this.enterPhase("LEVEL_BLANK");
        break;
      case "LEVEL_BLANK":
        // The level number goes up only after the intermission: through it the fruit row still
        // shows the level just cleared, as on the original
        if (this.intermissions.after(this.level)) this.enterPhase("INTERMISSION");
        else this.startNextLevel();
        break;
      case "INTERMISSION":
        this.startNextLevel();
        break;
    }
  }

  private loseLife(): void {
    this.fruit = null; // the death is over: a fruit still there goes (and doesn't come back)
    this.lives--;
    this.emit({ type: "LIVES_CHANGED", lives: this.lives });

    if (this.lives <= 0) {
      this.enterPhase("GAME_OVER");
      this.emit({ type: "GAME_OVER", score: this.score });
      return;
    }

    this.prepareNextLife();
    // Two players: the turn passes to the other player, if they are still in the game
    if (!this.resimulating && this.onTurnEnd?.()) return;
    this.enterPhase("READY");
  }

  /** After a life lost: the timers, the house counters, the PRNG and the actors start over. */
  private prepareNextLife(): void {
    this.timerController.resetTimers();
    this.houseController.onLifeLost();
    this.lifeFrame = 0;
    this.prng.reset();
    this.resetActorPositions();
  }

  /**
   * Two players taking turns: switches to the other player's game, saved with `getState` when
   * their turn ended (or when the game started). It starts from their PLAYER ONE/TWO stage, as a
   * turn does on the original, with no start tune. The high score carries over (the higher one),
   * and a new recording starts: replays and rewind stay within a turn. `maze` is the one the
   * turn was played on (the state only holds its tiles).
   */
  public resumeTurn(state: GameState, maze: MazeInPlay): void {
    const highScore = Math.max(this.highScore, state.highScore);
    this.playMaze(maze.template, maze.id);
    applyState(this, state);
    this.highScore = highScore;
    this.rewindIndex = -1;
    this.paused = false;
    this.enterPhase("PLAYER_ONE");
    this.replayLog.reset(this);
    this.emitScore();
    this.emit({ type: "LIVES_CHANGED", lives: this.lives });
    this.emit({ type: "LEVEL_CHANGED", level: this.level });
  }

  /** One frame of normal play. */
  private updatePlaying(): void {
    // Advance timers by one frame
    this.timerController.level = this.level;
    this.timerController.update(
      (newWave) => {
        // Scatter <-> chase switch: every enemy follows the new wave and latches a reversal.
        // Active enemies reverse at their next tile center (Elroy Vex included); enemies in the
        // house keep the latch and leave to the right.
        (Object.keys(this.enemies) as EnemyType[]).forEach((type) => {
          const g = this.enemies[type];
          g.wave = newWave === "SCATTER" ? "SCATTER" : "CHASE";
          g.primeReversal();
        });
      },
      () => {
        // Frightened mode ended: every enemy returns to the current wave
        (Object.keys(this.enemies) as EnemyType[]).forEach((type) => {
          const g = this.enemies[type];
          g.frightened = false;
        });
      }
    );

    const speedConfig = getSpeedConfigForLevel(this.level);
    // Update Nibble physical movement via MovementController
    moveNibble(this, speedConfig);
    // Update Enemies physical movement via MovementController & EnemyAiController
    moveEnemies(this, speedConfig);

    checkCollisions(this);
    updateFruit(this);
  }

  /** An energizer's effect, from outside a play frame too (scenarios, tests, the Practice tab). */
  public triggerFrightenedMode(): void {
    triggerFrightenedMode(this);
  }

  /** Puts this level's fruit on the board now (scenarios, tests, the Practice tab). */
  public spawnFruit(): void {
    spawnFruit(this);
  }

  // --- Saved state (the format and the copying live in gameState.ts) ---

  /** Captures the complete sim state (see GameState). Every object in it is a fresh copy. */
  public getState(): GameState {
    return captureState(this);
  }

  /**
   * Restores a state captured by getState() and starts a new recording from it. The state object
   * is not kept or mutated.
   */
  public setState(state: GameState): void {
    applyState(this, state);
    this.replayLog.reset(this); // a loaded state starts a new recording
  }

  // --- Rewind (T7): keyframes from the replay log plus re-simulation ---

  /** Plays on from the frame shown (scrubbing): everything recorded after it is forgotten. */
  public leaveScrub() {
    if (this.rewindIndex !== -1) {
      this.practiceAssisted = true; // played on from a rewound frame
      this.replayLog.truncate(this.tick);
      this.rewindIndex = -1;
      this.paused = false;
      this.emit({ type: "PLAY_STATE_CHANGED", playState: this.playState });
    }
  }

  /**
   * Shows recorded frame `tick` and holds there (scrubbing): loads the newest keyframe at or
   * before it and re-runs the recorded inputs up to it (at most a second of frames), silently.
   * The result is exact: the sim is deterministic. Which frame to show is `timeline`'s job.
   */
  public showRecordedFrame(tick: number): void {
    const { start, maze, mazeAt, inputs } = this.replayLog.pathTo(tick);
    const outbox = this.outbox;
    const levelMazes = this.levelMazes;

    // Played on another maze than the one in play: that one, whole (the state holds only tiles)
    if (maze.template !== this.mazeInPlay.template || maze.id !== this.mazeInPlay.id) {
      this.playMaze(maze.template, maze.id);
    }
    this.levelMazes = mazeAt; // a level started on the way is on its own maze too
    applyState(this, start); // not setState: the recording stays
    this.rewindIndex = -1;
    this.paused = false;
    this.resimulating = true;
    this.outbox = []; // no sounds or UI events for the re-simulated frames
    let next = 0;
    while (this.tick < tick) {
      while (next < inputs.length && inputs[next][0] === this.tick + 1) {
        this.setInputDirection(inputs[next++][1], true);
      }
      this.update();
    }
    this.resimulating = false;
    this.levelMazes = levelMazes;
    this.outbox = outbox;

    // Exact, high score included: the shown high score follows the rewound game (the stored
    // high-score table is only written at game over).
    this.rewindIndex = tick - this.replayLog.oldestTick;
    this.emit({ type: "REWOUND", playState: PHASE_PLAY_STATE[this.sequencer.phase] });
  }
}
