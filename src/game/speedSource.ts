import type GameEngine from "./GameEngine";
import type { Enemy } from "../core/Enemy";
import { getSpeedConfigForLevel } from "./levelTable";
import { isTunnelSlowZone } from "./mazeAnalysis";

/** Why an actor moves at the speed it does this frame. */
export type SpeedSource =
  | "player-normal"
  | "player-fright"
  | "player-stall" // the 1- or 3-frame stop after eating a dot or an energizer
  | "enemy-normal"
  | "enemy-tunnel"
  | "enemy-fright"
  | "enemy-elroy1"
  | "enemy-elroy2"
  | "enemy-eyes"
  | "enemy-house";

export interface ActorSpeed {
  source: SpeedSource;
  /** Speed percentage from the level's table (0 for a stall; for eyes, the mask key). */
  pct: number;
}

/** The player's speed for the coming frame. */
export function playerSpeed(engine: GameEngine): ActorSpeed {
  const cfg = getSpeedConfigForLevel(engine.level);
  if (engine.player.eatingFreezeFrames > 0) return { source: "player-stall", pct: 0 };
  return engine.frightenedGlobalTimer > 0
    ? { source: "player-fright", pct: cfg.playerFright }
    : { source: "player-normal", pct: cfg.playerNormal };
}

/** An enemy's speed for the coming frame, and the rule that sets it. */
export function enemySpeed(engine: GameEngine, g: Enemy): ActorSpeed {
  const cfg = getSpeedConfigForLevel(engine.level);
  return { source: enemySource(engine, g), pct: g.getSpeedPercentage(engine.maze, cfg) };
}

function enemySource(engine: GameEngine, g: Enemy): SpeedSource {
  if (g.isEyes) return "enemy-eyes";
  if (g.inHouse) return "enemy-house";
  const { col, row } = g.tileCoord;
  const maze = engine.maze;
  if (isTunnelSlowZone(maze, col, row)) {
    return "enemy-tunnel";
  }
  if (g.frightened) return "enemy-fright";
  if (g.elroyStage === 2) return "enemy-elroy2";
  if (g.elroyStage === 1) return "enemy-elroy1";
  return "enemy-normal";
}
