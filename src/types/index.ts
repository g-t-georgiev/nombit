import type { HudAnchor, HudAnchorName } from "../game/hudAnchors";
import type { DrawLayers } from "../game/drawLayers";
export type EnemyType = "BLINKY" | "PINKY" | "INKY" | "CLYDE";

/** What an enemy is doing, as shown to players and tools. Derived from EnemyLocation, frightened and the wave. */
export type EnemyBehavior = "CHASE" | "SCATTER" | "FRIGHTENED" | "EATEN";
/** The global scatter/chase wave (owned by TimerController). */
export type WaveMode = "SCATTER" | "CHASE";
/** Blinky's Cruise Elroy stage: 0 normal, 1 and 2 faster (and chasing during scatter). */
export type ElroyStage = 0 | 1 | 2;
/**
 * Where an enemy is in its life cycle:
 * HOUSE (waiting inside) -> LEAVING (moving out through the door) -> ACTIVE (in the maze)
 * -> EYES (eaten, returning to the door) -> ENTERING (descending to its slot) -> HOUSE.
 */
export type EnemyLocation = "HOUSE" | "LEAVING" | "ACTIVE" | "EYES" | "ENTERING";
export type EnemiesToHousePhase = "NONE" | "APPROACH_SEAM" | "DESCENDING_DOOR" | "MOVING_TO_SLOT";

export interface ScatterChaseSchedule {
  /** Wave length in frames (Infinity = permanent). */
  frames: number;
  mode: WaveMode;
}

export interface LevelSpeedConfig {
  playerNormal: number;
  playerFright: number;
  enemyNormal: number;
  enemyTunnel: number;
  enemyFrightened: number;
  elroy1: number;
  elroy2: number;
}

export type Direction = "UP" | "DOWN" | "LEFT" | "RIGHT" | "NONE";

export interface Point {
  x: number;
  y: number;
}

export interface TileCoord {
  col: number;
  row: number;
}

export type DualTileCoord = readonly [TileCoord, TileCoord];

export type TileType =
  | "EMPTY"
  | "WALL"
  | "DOT"
  | "ENERGIZER"
  | "GATE"
  | "ENEMY_HOUSE"
  | "TUNNEL"
  | "NO_UP_ZONE"; // Classic restriction: enemies cannot turn UP here

export interface MazeData {
  width: number; // usually 28 tiles
  height: number; // usually 31 tiles for active maze
  tiles: TileType[][];
  playerSpawn: {
    x: number;
    y: number;
    dir: Direction;
    /** The two tiles the player starts between (it stands on their seam). */
    candidates: DualTileCoord;
  };
  enemySpawns: Record<
    EnemyType,
    {
      x: number;
      y: number;
      inHouse: boolean;
      initialDir: Direction;
      /** The two tiles the enemy starts between (it stands on their seam). */
      candidates: DualTileCoord;
    }
  >;
  fruitSpawn?: {
    candidates?: DualTileCoord;
  };
  scatterTargets: Record<EnemyType, TileCoord>;
  tunnels: Array<{ y: number; leftExit: number; rightExit: number }>;
  wallColor: string;
  dotColor: string;
  bgColor: string;
  gateColor: string;
  specialNoUpTiles?: TileCoord[];
  /** Points of the dots and energizers that don't give the arcade's, by "col,row". */
  dotPoints?: Record<string, number>;
  intersections?: TileCoord[];
  /** Where the screen's texts and HUD go (hudAnchors.ts); absent, the arcade's places. */
  hud?: Partial<Record<HudAnchorName, HudAnchor>>;
  /** Which level layer each drawn part is on, and their order (drawLayers.ts); absent, the game's. */
  drawLayers?: DrawLayers;
}

export interface PlayerState {
  x: number; // in pixel / sub-tile coordinates
  y: number;
  dir: Direction;
  nextDir: Direction;
  speed: number;
  /** Moved since this life began (until then: a closed circle). Missing in old saves = moved. */
  hasMoved?: boolean;
  isDying: boolean;
  deathProgress: number; // 0 to 1
  invincible: boolean;
  eatingFreezeFrames?: number;
  /** Perpendicular coordinate the player is easing onto during a pre/post-turn, or null. */
  cornerTarget?: number | null;
}

export interface EnemyState {
  type: EnemyType;
  x: number;
  y: number;
  dir: Direction;
  /** The turn to take at the next tile center the enemy reaches. */
  nextDir: Direction;
  /** Decided on tile entry: the turn for the tile after the current one (see F14). */
  plannedDir: Direction;
  location: EnemyLocation;
  frightened: boolean;
  /** This enemy's copy of the global wave, set by the engine at round start and on every switch. */
  wave: WaveMode;
  /** Cruise Elroy stage (Blinky only; always 0 for the others). Set by the engine every frame. */
  elroyStage: ElroyStage;
  /** Derived from location, frightened and wave (read-only; ignored by restore). */
  mode: EnemyBehavior;
  /** Derived: location is HOUSE or LEAVING (read-only; ignored by restore). */
  inHouse: boolean;
  speed: number;
  /** Target tile; null while frightened (turns come from the PRNG). */
  target: TileCoord | null;
  reversalPrimed?: boolean;
  lastDecisionTile?: TileCoord;
  lastOccupiedTile?: TileCoord;
  enteringHousePhase?: EnemiesToHousePhase;
}

export interface FruitItem {
  name: string;
  points: number;
  col: number;
  row: number;
  active: boolean;
  duration: number; // frames left
  color: string;
  symbol: string;
}

/**
 * The rules a tick follows (plan P1): everything here changes what the simulation does, so
 * replays record these (and only these). Kept in `engine.rules`.
 */
export interface RuleSettings {
  /** The arcade's targeting overflow for Pinky and Inky when the player faces up (F15). */
  emulateRomQuirks: boolean;
  /** The player can't be caught (practice). */
  invincible: boolean;
  /** Turbo (practice): actors move faster. */
  turbo: boolean;
  turboSpeedMultiplier: number;
}

/**
 * Everything that doesn't change what a tick does: display, sound, timing of the real-time loop,
 * input feel, Learn/Practice/debug views. Kept in `engine.settings`; never recorded in replays.
 */
export interface GameSettings {
  /** Learn: each enemy's target tile, the vector to it, and the proximity alert, on the maze. */
  showTargets: boolean;
  /** Learn: the next tiles each enemy will take. */
  showEnemyPaths: boolean;
  /** The enemies the Learn overlays show. */
  overlayEnemies: Record<EnemyType, boolean>;
  gameSpeed: number; // 0.1 to 2.0
  /** Run the real-time loop at the arcade's 60.606 Hz instead of 60 (F5). */
  arcadeRefreshRate: boolean;
  soundEnabled: boolean;
  crtFilter: boolean;
  /**
   * Joystick feel: releasing a direction forgets a turn queued with it that hasn't been taken
   * yet (keyboard and gamepad). Off: a queued turn waits until the next junction (Decision 5).
   */
  releaseClearsBuffer: boolean;
  /** Accessibility: no strobing (level-clear maze flash, energizer blink, frightened warning). */
  reducedFlash: boolean;
  /** Accessibility: enemy and frightened colors that stay apart under color vision deficiencies. */
  colorblindPalette: boolean;
  showDiagnosticConsole: boolean; // In-game testing & diagnostics HUD console
  /** Debug overlay (F1, dev builds): the master switch and its layers (plan T1-T3). */
  debugOverlay: boolean;
  debugLayers: DebugLayers;
}

/** The debug overlay's layers, each toggled on its own (plan T1-T3). */
export interface DebugLayers {
  /** Tile grid lines. */
  grid: boolean;
  /** Each actor's occupied tile and exact sim position. */
  occupiedTiles: boolean;
  /** Enemy target tiles and the line to them. */
  /** Enemy decisions: the turn at the next center (nextDir) and the planned one after (plannedDir). */
  decisions: boolean;
  /** No-up tiles and the tunnel slow zones. */
  zones: boolean;
  /** Intersections derived from the tiles, compared with the maze's hand-made list. */
  intersections: boolean;
  /** The player's turn window on its lane and whether its buffered turn is open. */
  cornerWindow: boolean;
  /** Per actor: speed %, its source, and pixels moved this frame. */
  readout: boolean;
  /** Scatter/chase timeline (bottom rows) and enemy house counters (top rows). */
  timeline: boolean;
}

export interface HighScoreRecord {
  id: string;
  name: string;
  score: number;
  level: number;
  date: string;
  /** A two-player game's score: which player made it (absent: a one-player game). */
  player?: 1 | 2;
  /** Players in the game it came from (absent in records saved before two players existed). */
  players?: 1 | 2;
}

export type PlayState =
  | "MENU"
  | "READY"
  | "PLAYING"
  | "PAUSED"
  | "DYING"
  | "LEVEL_CLEAR"
  | "GAME_OVER";
