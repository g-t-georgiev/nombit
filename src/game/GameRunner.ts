import AppEvents, { type EventBus } from "../core/EventBus";
import { GameLoopController } from "../controllers/GameLoopController";
import type GameEngine from "./GameEngine";
import type GameRenderer from "./GameRenderer";
import type { SimEvent } from "./simEvents";
import type { RuleSettings } from "../types";
import { ReplayViewer } from "./ReplayViewer";
import { PracticeTools } from "./practiceTools";
import { LatencyMeter } from "./latencyMeter";
import { ScorePopups } from "./scorePopups";
import { Measurements } from "./measurements";
import { ARCADE_REFRESH_HZ, SIM_FPS } from "./constants";
import appSound, { type GameSound } from "./sound/GameSound";
import { actorsDiagnostics } from "../diagnostics/actorData";
import { Cabinet } from "./cabinet/Cabinet";

/** Why the game is held: the player (pause key or button), an open panel, or the agent driver. */
/** Who holds the game: the player, an open panel, the agent driver, the replay viewer, the manual. */
export type PauseReason = "user" | "panel" | "agent" | "replay" | "docs";

/**
 * The shell around the pure simulation. It owns everything with side effects: the real-time
 * loop, the renderer, audio, the UI event bus and the diagnostics pass. `GameEngine` only
 * updates state and queues `SimEvent`s; this class runs a tick, then dispatches what it queued.
 */
export class GameRunner {
  public readonly loop: GameLoopController;
  /** Watches replays inside the game (T12). */
  public readonly viewer: ReplayViewer = new ReplayViewer(this);
  /** Pattern recorder and first-death heatmap (Phase 5). */
  public readonly practice = new PracticeTools();
  /** Input-to-screen latency readout (Phase 5). */
  public readonly latency = new LatencyMeter();
  /** The floating fruit points (plan P2). */
  public readonly popups = new ScorePopups();
  /** Speed recorder and tick rate (plan M6), shared by the Debug panel and the agent driver. */
  public readonly measure: Measurements;
  /** The attract loop and, later, credits: the layer above the game. */
  public readonly cabinet: Cabinet;
  public renderer: GameRenderer | null = null;
  /** Called before every tick (gamepad polling). */
  public onPreUpdate?: () => void;
  /** Observers around every tick, in live play too (the agent driver's speed recorder). */
  public onBeforeTick?: () => void;
  public onAfterTick?: () => void;
  /** Receives every batch of sim events after it is dispatched (used by the agent driver). */
  public onEvents?: (events: SimEvent[]) => void;
  /** Whether the real-time loop is running (false while an agent drives frames by hand). */
  public get running(): boolean {
    return this.loop.isRunning;
  }

  /**
   * Who is holding the game (plan T11). The game runs only when nobody is: closing a panel
   * never resumes a game the player or the agent paused.
   */
  private pauses = new Set<PauseReason>();
  /** Inside stepWhilePaused: the hold is lifted on purpose for the stepped frames. */
  private stepping = false;
  /** The game's frame when the sound last followed it. */
  private soundTick = NaN;

  public get pausedBy(): PauseReason[] {
    return [...this.pauses];
  }

  /** Adds or removes one reason to hold the game. */
  public setPaused(reason: PauseReason, paused: boolean): void {
    const before = this.pauses.size > 0;
    if (paused) this.pauses.add(reason);
    else this.pauses.delete(reason);
    this.engine.paused = this.pauses.size > 0;
    if (this.engine.paused !== before) {
      this.events.emit("PLAY_STATE_CHANGED", this.engine.playState);
    }
    this.syncSound();
  }

  /**
   * The player's rules (turbo, the preset's targeting quirk, invincibility). Usually the engine's
   * own; while the attract demo or a watched replay borrows the engine, the ones it gives back
   * when it ends. Change them through `changeRules`, so a change made meanwhile isn't lost.
   */
  public get playerRules(): RuleSettings {
    return this.viewer.rulesAfterReplay ?? this.cabinet.rulesAfterDemo ?? this.engine.rules;
  }

  /**
   * Changes the player's rules. In a game they apply from the next frame (the recording starts
   * over with them); during the demo or a watched replay they wait for the live game, so the
   * recording being played keeps the rules it was made with.
   */
  public changeRules(change: Partial<RuleSettings>): void {
    Object.assign(this.playerRules, change);
    if (this.playerRules === this.engine.rules && change.invincible !== undefined) {
      this.engine.nibble.invincible = change.invincible;
    }
  }

  /** Ticks the real-time loop runs per real second: 60.606 (arcade) or 60, × practice speed. */
  public get ticksPerSecond(): number {
    const { gameSpeed, arcadeRefreshRate } = this.engine.settings;
    return (arcadeRefreshRate ? ARCADE_REFRESH_HZ : SIM_FPS) * gameSpeed;
  }

  /** The UI event bus and the sound this runner talks to (plan M5). */
  public readonly events: EventBus;
  public readonly sound: GameSound;

  /**
   * `options.events` / `options.sound` default to the app's instances (what the UI listens to);
   * a test or tool can give a runner its own, so nothing reaches the shared ones.
   */
  constructor(
    public readonly engine: GameEngine,
    options: { events?: EventBus; sound?: GameSound } = {}
  ) {
    this.events = options.events ?? AppEvents;
    this.sound = options.sound ?? appSound;
    this.measure = new Measurements(engine);
    this.cabinet = new Cabinet(engine);
    this.loop = new GameLoopController(
      () => this.tick(),
      () => {
        this.renderer?.render(this.engine);
        this.latency.afterRender(performance.now());
      },
      // Practice speed and the arcade refresh rate change how many ticks run per real second,
      // never what a tick does.
      () => this.ticksPerSecond / GameLoopController.LOGIC_FPS
    );
  }

  public start(): void {
    this.loop.start();
    this.flush();
    this.events.emit("PLAY_STATE_CHANGED", this.engine.playState);
  }

  public stop(): void {
    this.loop.stop();
    this.sound.quiet();
  }

  /**
   * Frame stepping while the game is paused (plan T3): runs up to `maxFrames` frames, stopping
   * early once `until()` is true, then holds again. Returns the frames run (0 when not paused, or
   * while rewinding).
   */
  public stepWhilePaused(maxFrames: number, until?: () => boolean, render = true): number {
    const engine = this.engine;
    if (!engine.paused || engine.rewindIndex !== -1) return 0;
    this.sound.stepped();
    engine.paused = false;
    this.stepping = true;
    let frames = 0;
    try {
      while (frames < maxFrames) {
        this.tick();
        frames++;
        if (until?.()) break;
      }
    } finally {
      this.stepping = false;
      engine.paused = true;
    }
    if (render) this.renderer?.render(engine);
    return frames;
  }

  /** Runs one simulation tick and everything that follows it. */
  public tick(): void {
    // The runner owns pausing (T11): engine calls such as setting playState or starting a new
    // game clear the engine's flag, so re-apply who holds the game before every frame.
    if (!this.stepping) this.engine.paused = this.pauses.size > 0;
    this.onPreUpdate?.();
    // The cabinet first: it may end a finished game (back to the attract loop). A replay being
    // watched holds it too, so a game over inside a clip never leaves the viewer.
    this.cabinet.beforeTick(this.engine.paused || this.viewer.state.active);
    this.viewer.beforeTick();
    this.onBeforeTick?.();
    this.measure.before();
    const before = this.engine.tick;
    this.engine.update();
    this.measure.after(!this.stepping && this.engine.tick !== before);
    if (this.engine.tick !== before) {
      this.practice.afterTick(this.engine);
      this.latency.afterTick();
      this.popups.afterTick(this.engine);
    }
    this.onAfterTick?.();
    this.viewer.afterTick();
    this.flush();

    // Runtime invariants cost time every frame: dev builds, or with the console open (T8).
    // In CI the same rules run in the soak tests, which require zero failures.
    const consoleOpen = this.engine.settings.showDiagnosticConsole;
    if (this.engine.phase === "PLAYING" && (import.meta.env.DEV || consoleOpen)) {
      this.engine.diagnosticController.evaluateRules(this.engine, this.engine.lifeFrame);
      if (consoleOpen && this.engine.lifeFrame % 4 === 0) {
        this.events.emit("DIAGNOSTICS_TICK", actorsDiagnostics(this.engine));
      }
    }
  }

  /**
   * Skips the intermission playing now, if it may be skipped (Space, Enter, a click or a tap
   * during one): the game goes on at the next level's READY. Returns whether it skipped.
   */
  public skipIntermission(): boolean {
    if (this.viewer.state.active || !this.engine.skipIntermission()) return false;
    this.flush();
    return true;
  }

  /** Dispatches queued sim events and syncs the sound. Also call after engine calls made between ticks. */
  public flush(): void {
    const events = this.engine.drainEvents();
    this.syncSoundSettings();
    this.leaveOldSounds(); // before the new ones begin
    // The attract loop's demo is silent and tells the UI nothing (no score, no game over); only
    // the fruit points still float up on the board
    if (this.cabinet.inDemo) {
      this.popups.onEvents(events);
      this.syncSound();
      return;
    }
    for (const event of events) {
      // Two players: one player's game over isn't the game's (the other plays on), so the UI
      // (the Restart panel, the high-score offer) hears only the last one
      if (event.type === "GAME_OVER" && !this.cabinet.gameOverIsFinal) continue;
      this.sound.happened(event.type);
      dispatchSimEvent(event, this.events);
    }
    if (events.length > 0) {
      this.practice.onEvents(this.engine, events);
      this.popups.onEvents(events);
      this.onEvents?.(events);
    }
    this.syncSound();
  }

  /**
   * Pushes the current score, lives, level and play state to the UI, even when nothing changed
   * through an event (state loaded or edited between ticks). Panels that read the engine directly
   * re-render on `UI_SYNC`.
   */
  public syncUi(): void {
    this.flush();
    const e = this.engine;
    this.events.emit("SCORE_CHANGED", { score: e.score, highScore: e.highScore });
    this.events.emit("LIVES_CHANGED", e.lives);
    this.events.emit("LEVEL_CHANGED", e.level);
    this.events.emit("PLAY_STATE_CHANGED", e.playState);
    this.events.emit("UI_SYNC");
  }

  /** The sound option, and the game's speed, which the sounds that belong to a picture follow. */
  private syncSoundSettings(): void {
    this.sound.setEnabled(this.engine.settings.soundEnabled);
    this.sound.setFrameRate(this.ticksPerSecond);
  }

  /**
   * Ends the short sounds when the game isn't where they began, nor a frame on: after a rewind, a
   * new game, a replay or the way back from one; and when there is no game any more. So a sound
   * held by a pause goes on only with its own game.
   */
  private leaveOldSounds(): void {
    const { tick, phase } = this.engine;
    const elsewhere = tick !== this.soundTick && tick !== this.soundTick + 1;
    if (elsewhere || phase === "MENU") this.sound.cutOff();
    this.soundTick = tick;
  }

  /**
   * Brings the sound in line with the game now: its settings, whether its short sounds wait, the
   * siren, and the tune of an intermission, from wherever its scene is.
   */
  private syncSound(): void {
    const { engine, sound } = this;
    this.syncSoundSettings();
    this.leaveOldSounds();
    sound.hold(this.pauses.size > 0 || engine.rewindIndex !== -1);
    if (this.cabinet.inDemo || !engine.settings.soundEnabled) {
      sound.quiet();
      return;
    }
    const scene = engine.intermission;
    const held = this.pauses.size > 0 || this.stepping || engine.rewindIndex !== -1;
    sound.follow(
      engine.getSirenState(),
      scene && !held
        ? {
            number: scene.number,
            atSec: engine.intermissionFrame / ARCADE_REFRESH_HZ,
            rate: this.ticksPerSecond / ARCADE_REFRESH_HZ,
          }
        : null
    );
  }
}

/** Tells the UI bus of one sim event (its sound: `sound/soundTable.ts`). */
function dispatchSimEvent(event: SimEvent, events: EventBus): void {
  switch (event.type) {
    case "SCORE_CHANGED":
      events.emit("SCORE_CHANGED", { score: event.score, highScore: event.highScore });
      break;
    case "LIVES_CHANGED":
      events.emit("LIVES_CHANGED", event.lives);
      break;
    case "LEVEL_CHANGED":
      events.emit("LEVEL_CHANGED", event.level);
      break;
    case "PLAY_STATE_CHANGED":
      events.emit("PLAY_STATE_CHANGED", event.playState);
      events.emit("ROUND_STATE_CHANGED", event.playState);
      break;
    case "GAME_OVER":
      events.emit("GAME_OVER", event.score);
      break;
    case "LEVEL_CLEARED":
      events.emit("LEVEL_CLEARED", event.level);
      break;
    case "ENERGIZER_EATEN":
      events.emit("ENERGIZER_EATEN", { level: event.level });
      break;
    case "ENEMY_EATEN":
      events.emit("ENEMY_EATEN", { type: event.enemy, points: event.points });
      break;
    case "FRUIT_EATEN":
      events.emit("FRUIT_EATEN", event.points);
      break;
    case "REWOUND":
      events.emit("REWOUND", event.playState);
      break;
  }
}
