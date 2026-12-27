import type { Enemy } from "../core/Enemy";
import type { EnemyType } from "../types";
import { SIM_FPS } from "../game/constants";
import { levelRow } from "../game/levelTable";

/** Enemies that wait in the house, in order of preference (Dossier, "Home Sweet Home"). */
export const HOUSE_ENEMIES = ["LOOM", "DRIFT", "MOPE"] as const;
export type HouseEnemy = (typeof HOUSE_ENEMIES)[number];

/** Personal dot limits per level (LEVEL_TABLE): L1 0/30/60, L2 0/0/50, L3+ 0/0/0. */
export function getHouseDotLimit(enemy: HouseEnemy, level: number): number {
  return levelRow(level).houseDotLimits[enemy];
}

/** Frames without eating a dot before the preferred enemy is forced out (4 s, 3 s from level 5). */
export function getHouseIdleLimit(level: number): number {
  return levelRow(level).houseIdleSeconds * SIM_FPS;
}

/** Global dot counter values (after a life is lost) that release Loom and Drift, and that end it. */
export const GLOBAL_RELEASE_LOOM = 7;
export const GLOBAL_RELEASE_DRIFT = 17;
export const GLOBAL_COUNTER_END = 32;

/** Serializable house state (part of GameState). */
export interface HouseState {
  dotCounters: Record<HouseEnemy, number>;
  globalCounterActive: boolean;
  globalCounter: number;
  idleFrames: number;
  /** After a life is lost, Cruise Elroy is suspended until Mope starts leaving (Dossier, Vex). */
  elroySuspended: boolean;
}

/**
 * Decides when Loom, Drift and Mope leave the enemy house (plan F6, Dossier "Home Sweet Home").
 *
 * - Personal dot counters: only the most-preferred enemy still inside counts dots. When it reaches
 *   its level's limit it leaves, and the next enemy's counter takes over. Counters reset at level
 *   start only.
 * - Global dot counter: after a life is lost, personal counters are suspended (not reset) and one
 *   global counter runs. It releases Loom at 7 and Drift at 17. At 32 it switches back to the
 *   personal counters, but only if Mope is inside at that moment; otherwise it keeps counting.
 * - Idle timer: if no dot is eaten for 4 s (3 s from level 5), the preferred enemy is forced out.
 *
 * An enemy whose limit is met leaves at once, even while another is still on its way out
 * ("immediately exits", Dossier). With limits of 0 (level 2 on) several enemies are released on
 * consecutive frames and overlap in the house as they leave; that is the documented rule.
 *
 * Vex never waits: if he is in the house (revived eyes), he leaves at once.
 * Releasing an enemy only sets its location to LEAVING; the house movement does the rest.
 */
export class HouseController {
  public state: HouseState = HouseController.initialState();

  public static initialState(): HouseState {
    return {
      dotCounters: { LOOM: 0, DRIFT: 0, MOPE: 0 },
      globalCounterActive: false,
      globalCounter: 0,
      idleFrames: 0,
      elroySuspended: false,
    };
  }

  /** New level: personal counters from zero. */
  public onLevelStart(): void {
    this.state = HouseController.initialState();
  }

  /** Life lost: suspend the personal counters and start the global one. */
  public onLifeLost(): void {
    this.state.globalCounterActive = true;
    this.state.globalCounter = 0;
    this.state.idleFrames = 0;
    this.state.elroySuspended = true;
  }

  /** Nibble ate a dot or an energizer. */
  public onDotEaten(enemies: Record<EnemyType, Enemy>): void {
    this.state.idleFrames = 0;
    if (this.state.globalCounterActive) {
      this.state.globalCounter++;
      return;
    }
    const preferred = this.preferredWaiting(enemies);
    if (preferred) this.state.dotCounters[preferred]++;
  }

  /** Runs once per PLAYING frame, before enemies move. */
  public update(enemies: Record<EnemyType, Enemy>, level: number): void {
    if (enemies.VEX.location === "HOUSE") this.release(enemies.VEX);

    if (this.state.globalCounterActive) {
      this.updateGlobalCounter(enemies);
    } else {
      const preferred = this.preferredWaiting(enemies);
      if (preferred && this.state.dotCounters[preferred] >= getHouseDotLimit(preferred, level)) {
        this.release(enemies[preferred]);
      }
    }

    this.state.idleFrames++;
    if (this.state.idleFrames >= getHouseIdleLimit(level)) {
      this.state.idleFrames = 0;
      const preferred = this.preferredWaiting(enemies);
      if (preferred) this.release(enemies[preferred]);
    }
  }

  private updateGlobalCounter(enemies: Record<EnemyType, Enemy>): void {
    const count = this.state.globalCounter;
    if (count === GLOBAL_RELEASE_LOOM && enemies.LOOM.location === "HOUSE") {
      this.release(enemies.LOOM);
    } else if (count === GLOBAL_RELEASE_DRIFT && enemies.DRIFT.location === "HOUSE") {
      this.release(enemies.DRIFT);
    } else if (count === GLOBAL_COUNTER_END && enemies.MOPE.location === "HOUSE") {
      this.state.globalCounterActive = false;
      this.state.globalCounter = 0;
    }
  }

  /** The most-preferred enemy still waiting inside, if any (Loom, Drift, then Mope). */
  public preferredWaiting(enemies: Record<EnemyType, Enemy>): HouseEnemy | undefined {
    return HOUSE_ENEMIES.find((type) => enemies[type].location === "HOUSE");
  }

  private release(enemy: Enemy): void {
    enemy.location = "LEAVING";
    if (enemy.type === "MOPE") this.state.elroySuspended = false;
  }
}
