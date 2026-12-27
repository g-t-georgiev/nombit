import type { Direction, MazeData, RuleSettings } from "../types";
import { type MazeInPlay, type MazeSource, MazeTrack, replayMazes } from "./mazeTrack";
import { type GameState, hashGameState } from "./gameState";
import type GameEngine from "./GameEngine";

/**
 * Input recording and replay (plan T4), also the basis of rewind (T7).
 *
 * The sim is deterministic: the same state plus the same inputs on the same ticks always gives
 * the same game. So a replay is a starting state (a keyframe), the joystick inputs after it keyed
 * on the tick they precede, and state hashes along the way to prove the replay reproduced the
 * original exactly, or to show where it stopped matching.
 */

/** The rules a replay was recorded with: the engine's `rules` (plan P1), stored as `settings`. */
export type SimSettings = RuleSettings;

/**
 * A replay file. A clip from another build is not refused: it plays, and the viewer says from
 * which frame on its state hashes stop matching.
 */
export interface Replay {
  format: "game-replay";
  /** The maze it starts on, when unlike the built-in one (a level from the Studio). */
  maze?: { id: string; data: MazeData };
  /**
   * The mazes of later levels, when another was chosen meanwhile: each from the frame that
   * started its level on (`data` null: the built-in maze).
   */
  laterMazes?: Array<{ tick: number; id: string; data: MazeData | null }>;
  settings: SimSettings;
  start: GameState;
  /** [tick, direction]: applied right before the sim frame with that tick number runs. */
  inputs: Array<[number, Direction]>;
  /** [tick, hash of the state after that tick], every CHECKPOINT_TICKS and at the end. */
  checkpoints: Array<[number, number]>;
  /** The tick the replay ends on (the state after it is the last checkpoint). */
  endTick: number;
}

export interface ReplayResult {
  /** Sim frames run. */
  ticks: number;
  /** Every checkpoint hash matched. */
  matched: boolean;
  /** First checkpoint whose hash did not match, or null. */
  divergedAt: number | null;
  /** The last checkpoint that still matched before it (the divergence is in between). */
  lastMatchedAt: number | null;
}

/** A state hash every second. */
export const CHECKPOINT_TICKS = 60;
/** A full keyframe every second (rewind re-simulates at most this many frames)... */
export const KEYFRAME_TICKS = 60;
/** ...keeping the last two minutes. */
export const MAX_KEYFRAMES = 121;

/** A copy of the engine's rules: every rule is recorded, so a new one can't be forgotten here. */
function simSettingsOf(rules: RuleSettings): SimSettings {
  return { ...rules };
}

function sameSettings(a: SimSettings, b: SimSettings): boolean {
  return (Object.keys(a) as Array<keyof SimSettings>).every((key) => a[key] === b[key]);
}

interface Keyframe {
  state: GameState;
  settings: SimSettings;
}

/**
 * The engine's rolling recording: keyframes, every input since the oldest one, and checkpoint
 * hashes. Anything that edits the state outside a tick (loading a state, a new game, a scenario)
 * or changes a sim setting starts it over from the current state.
 */
export class ReplayLog {
  private keyframes: Keyframe[] = [];
  private inputs: Array<[number, Direction]> = [];
  private checkpoints: Array<[number, number]> = [];
  /** The mazes played on since the oldest keyframe. */
  private mazes: MazeTrack | null = null;
  /** The newest tick recorded. */
  private head = 0;

  /** Starts over from the engine's current state. */
  public reset(engine: GameEngine): void {
    this.keyframes = [{ state: engine.getState(), settings: simSettingsOf(engine.rules) }];
    this.inputs = [];
    this.checkpoints = [];
    this.mazes = new MazeTrack(engine.tick, engine.mazeInPlay);
    this.head = engine.tick;
  }

  /** The oldest tick that can be rebuilt (the oldest keyframe). */
  public get oldestTick(): number {
    return this.keyframes[0]?.state.tick ?? this.head;
  }

  /** The newest tick recorded. */
  public get headTick(): number {
    return this.head;
  }

  /**
   * The newest keyframe at or before `tick` with its maze, and the inputs from it up to `tick` and
   * the mazes of the levels started on the way (rewind).
   */
  public pathTo(tick: number): {
    start: GameState;
    maze: MazeInPlay;
    mazeAt: MazeSource;
    inputs: Array<[number, Direction]>;
  } {
    let start = this.keyframes[0];
    for (const k of this.keyframes) if (k.state.tick <= tick) start = k;
    const from = start.state.tick;
    const { mazeAt } = this.mazes!; // there since the first reset, as the keyframes are
    return {
      start: start.state,
      maze: mazeAt(from),
      mazeAt,
      inputs: this.inputs.filter(([t]) => t > from && t <= tick),
    };
  }

  /** Forgets everything after `tick` (play resumes from there after a rewind). */
  public truncate(tick: number): void {
    this.keyframes = this.keyframes.filter((k) => k.state.tick <= tick);
    this.inputs = this.inputs.filter(([t]) => t <= tick);
    this.checkpoints = this.checkpoints.filter(([t]) => t <= tick);
    this.mazes?.truncate(tick);
    this.head = tick;
  }

  /** Logs a joystick input, to be applied before the next sim frame (tick + 1). */
  public onInput(engine: GameEngine, dir: Direction): void {
    this.inputs.push([engine.tick + 1, dir]);
  }

  /** Call after every sim frame that ran. */
  public afterTick(engine: GameEngine): void {
    const latest = this.keyframes[this.keyframes.length - 1];
    if (!latest) return this.reset(engine);
    // A sim setting changed between keyframes: older inputs would no longer replay the same way
    if (!sameSettings(latest.settings, simSettingsOf(engine.rules))) return this.reset(engine);

    const tick = engine.tick;
    this.head = tick;
    this.mazes?.note(tick, engine.mazeInPlay);
    if (tick % CHECKPOINT_TICKS === 0) {
      this.checkpoints.push([tick, hashGameState(engine.getState())]);
    }
    if (tick - latest.state.tick >= KEYFRAME_TICKS) {
      this.keyframes.push({ state: engine.getState(), settings: simSettingsOf(engine.rules) });
      if (this.keyframes.length > MAX_KEYFRAMES) {
        this.keyframes.shift();
        const from = this.keyframes[0].state.tick;
        this.inputs = this.inputs.filter(([t]) => t > from);
        this.checkpoints = this.checkpoints.filter(([t]) => t > from);
        this.mazes?.dropBefore(from);
      }
    }
  }

  /**
   * A replay of (at least) the last `seconds` of play, up to now, starting from the newest
   * keyframe that far back (or the oldest one kept). Without `seconds`, everything kept.
   */
  public export(engine: GameEngine, seconds?: number): Replay {
    const now = engine.tick;
    const wanted = seconds === undefined ? -Infinity : now - Math.round(seconds * 60);
    let start = this.keyframes[0];
    for (const k of this.keyframes) if (k.state.tick <= wanted) start = k;
    const from = start.state.tick;
    const checkpoints = this.checkpoints.filter(([t]) => t > from);
    const endHash = hashGameState(engine.getState());
    if (checkpoints[checkpoints.length - 1]?.[0] !== now) checkpoints.push([now, endHash]);
    return {
      format: "game-replay",
      ...this.mazes?.forReplay(from),
      settings: { ...start.settings },
      start: structuredClone(start.state),
      inputs: this.inputs.filter(([t]) => t > from),
      checkpoints: now > from ? checkpoints : [],
      endTick: now,
    };
  }
}

/**
 * Records a replay by driving `engine` for `ticks` frames, asking `chooseInput(tick)` for a
 * joystick direction (or null) before each one. Used to build golden replays.
 */
export function recordReplay(
  engine: GameEngine,
  ticks: number,
  chooseInput: (tick: number) => Direction | null
): Replay {
  engine.replayLog.reset(engine);
  const start = engine.getState();
  const settings = simSettingsOf(engine.rules);
  const inputs: Array<[number, Direction]> = [];
  const checkpoints: Array<[number, number]> = [];
  const mazes = new MazeTrack(start.tick, engine.mazeInPlay);
  for (let i = 0; i < ticks; i++) {
    const next = engine.tick + 1;
    const dir = chooseInput(next);
    if (dir) {
      inputs.push([next, dir]);
      engine.setInputDirection(dir);
    }
    stepOrThrow(engine);
    mazes.note(engine.tick, engine.mazeInPlay);
    if (engine.tick % CHECKPOINT_TICKS === 0 || i === ticks - 1) {
      checkpoints.push([engine.tick, hashGameState(engine.getState())]);
    }
  }
  engine.drainEvents();
  return {
    format: "game-replay",
    ...mazes.forReplay(start.tick),
    settings,
    start,
    inputs,
    checkpoints,
    endTick: engine.tick,
  };
}

/**
 * Puts the mazes a replay was played on in `engine`: the one it starts on now, and the later
 * ones as their levels start. Load its `start` state next.
 */
export function setReplayMazes(engine: GameEngine, replay: Replay): void {
  const mazes = replayMazes(replay);
  const first = mazes(replay.start.tick);
  engine.playMaze(first.template, first.id);
  engine.levelMazes = mazes;
}

/**
 * Plays a replay on `engine` (its state is replaced) and checks every checkpoint. `onTick` runs
 * after each frame (rendering, events). Stops at the first checkpoint that does not match.
 */
export function playReplay(engine: GameEngine, replay: Replay, onTick?: () => void): ReplayResult {
  checkReplayFile(replay);
  Object.assign(engine.rules, replay.settings);
  if (engine.nibble) engine.nibble.invincible = replay.settings.invincible;
  setReplayMazes(engine, replay);
  engine.setState(replay.start);
  engine.paused = false;
  engine.rewindIndex = -1;

  const inputsByTick = new Map<number, Direction[]>();
  for (const [t, dir] of replay.inputs) {
    const list = inputsByTick.get(t) ?? [];
    list.push(dir);
    inputsByTick.set(t, list);
  }
  const expected = new Map(replay.checkpoints);

  let ticks = 0;
  let lastMatchedAt: number | null = null;
  while (engine.tick < replay.endTick) {
    for (const dir of inputsByTick.get(engine.tick + 1) ?? []) engine.setInputDirection(dir, true);
    stepOrThrow(engine);
    ticks++;
    onTick?.();
    const hash = expected.get(engine.tick);
    if (hash === undefined) continue;
    if (hashGameState(engine.getState()) !== hash) {
      return { ticks, matched: false, divergedAt: engine.tick, lastMatchedAt };
    }
    lastMatchedAt = engine.tick;
  }
  return { ticks, matched: true, divergedAt: null, lastMatchedAt };
}

/** Throws unless `replay` is a replay file. */
export function checkReplayFile(replay: Replay): void {
  if (replay?.format !== "game-replay" || !replay.start || !Array.isArray(replay.inputs)) {
    throw new Error("Not a game-replay file");
  }
}

function stepOrThrow(engine: GameEngine): void {
  const before = engine.tick;
  engine.update();
  if (engine.tick !== before + 1) {
    throw new Error(`Replay stalled at tick ${before}: the engine is paused or rewinding`);
  }
}
