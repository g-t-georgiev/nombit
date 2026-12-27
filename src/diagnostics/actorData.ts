import type GameEngine from "../game/GameEngine";
import type { EnemyType } from "../types";
import { TILE_SIZE } from "../game/constants";
import type { DiagnosticData } from "./DiagnosticController";

/** One enemy's readout for the diagnostics console (plan M1: this lived in GameEngine). */
function enemyData(engine: GameEngine, type: EnemyType) {
  const g = engine.enemies?.[type];
  const x = g ? g.x : 0;
  const y = g ? g.y : 0;
  return {
    aiMode: g ? g.mode : "SCATTER",
    targetTile: g ? g.target : { col: 0, row: 0 },
    x,
    y,
    tileCol: Math.floor(x / TILE_SIZE),
    tileRow: Math.floor(y / TILE_SIZE),
    dir: g ? g.dir : "NONE",
    speed: g ? g.speed : 0,
    inHouse: g ? g.inHouse : false,
    enteringHousePhase: g?.enteringHousePhase ?? "NONE",
  };
}

/** Every actor and the round, for the diagnostics console and its telemetry. */
export function actorsDiagnostics(engine: GameEngine): DiagnosticData {
  const px = engine.nibble ? engine.nibble.x : 0;
  const py = engine.nibble ? engine.nibble.y : 0;
  return {
    vex: enemyData(engine, "VEX"),
    loom: enemyData(engine, "LOOM"),
    drift: enemyData(engine, "DRIFT"),
    mope: enemyData(engine, "MOPE"),
    nibble: {
      x: px,
      y: py,
      tileCol: Math.floor(px / TILE_SIZE),
      tileRow: Math.floor(py / TILE_SIZE),
      dir: engine.nibble ? engine.nibble.dir : "NONE",
      speed: engine.nibble ? engine.nibble.speed : 0,
      eatingFreezeFrames: engine.nibble ? engine.nibble.eatingFreezeFrames : 0,
    },
    level: engine.level,
    frame: engine.lifeFrame,
    wave: engine.timerController.currentWave?.mode ?? "CHASE",
    waveTimer: engine.waveTimer,
    frightenedTimer: engine.frightenedGlobalTimer,
    score: engine.score,
    highScore: engine.highScore,
    lives: engine.lives,
  };
}
