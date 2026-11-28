import type GameEngine from "./GameEngine";
import type { EnemyType } from "../types";
import { seamPx } from "./mazes";
import type { GameRunner } from "./GameRunner";

/**
 * Practice-tab actions that change the game from outside a tick (plan D3: they used to be engine
 * methods). Each one first plays on from a rewound frame (if the Lab shows one), then changes the
 * game, then restarts the replay recording: rewinds and clips never mix the frames before the
 * edit with the ones after it, and a rewound frame is never edited in place.
 */
function edit(engine: GameEngine, change: () => void): void {
  engine.timeline.resume();
  change();
  engine.practiceAssisted = true;
  engine.replayLog.reset(engine);
}

/** The player can't be caught (a rule setting: recorded in replays). */
export function setInvincible(engine: GameEngine, on: boolean): void {
  edit(engine, () => {
    engine.rules.invincible = on;
    engine.player.invincible = on;
  });
}

/** An energizer's effect now: the enemies turn blue (or only reverse, on the levels with none). */
export function frightenEnemies(engine: GameEngine): void {
  edit(engine, () => engine.triggerFrightenedMode());
}

/** This level's fruit below the house now. */
export function spawnFruitNow(engine: GameEngine): void {
  edit(engine, () => engine.spawnFruit());
}

/** Every enemy back on its spawn point (Blinky outside, the others in the house), not blue. */
export function sendEnemiesHome(engine: GameEngine): void {
  edit(engine, () => {
    const spawns = engine.maze.enemySpawns;
    (Object.keys(engine.enemies) as EnemyType[]).forEach((type) => {
      const g = engine.enemies[type];
      const pos = seamPx(spawns[type].candidates);
      g.x = pos.x;
      g.y = pos.y;
      g.dir = spawns[type].initialDir;
      g.nextDir = spawns[type].initialDir;
      g.location = spawns[type].inHouse ? "HOUSE" : "ACTIVE";
      g.frightened = false;
      g.reversalPrimed = false;
      g.enteringHousePhase = "NONE";
      g.lastDecisionTile = undefined;
    });
    // Not blue any more: frightened time ends too (its siren, and the eaten-enemy score chain)
    engine.frightenedGlobalTimer = 0;
    engine.eatenEnemiesInEnergizer = 0;
  });
}

/**
 * Why the Practice tab can't act now, or null when it can. Its tools change the game and its
 * recording (rewind, speed, invincibility, the instant actions), so they are for a game being
 * played: not the attract loop's demo (which plays a recording, and gives the rules back when it
 * ends) and not a replay being watched (which would stop matching its recording).
 */
export function practiceBlockedBy(runner: GameRunner | undefined): string | null {
  if (!runner) return null;
  if (runner.viewer.state.active) return "You are watching a replay: leave it to practice.";
  if (runner.cabinet.state !== "GAME") return "No game is being played: start one to practice.";
  return null;
}
