import type GameEngine from "../GameEngine";
import type { Direction } from "../../types";
import { ARCADE_REFRESH_HZ, RENDER_TILE_SIZE as T } from "../constants";
import { frightenedColors, enemyBodyColor } from "../accessibility";
import { drawEnemyAt, drawPlayerAt, mouthAfter } from "../render/sprites";
import { Intermission } from "./Intermission";

/** One actor on one frame of the scene: where (tile units, centre), facing, and how drawn. */
export interface SceneActor {
  who: "PLAYER" | "BLINKY" | "BLUE_BLINKY" | "GIANT_PLAYER";
  /** Centre, in tiles from the board's left edge (off the board when < 0 or > 28). */
  x: number;
  /** Centre row, in tiles from the top. */
  y: number;
  dir: Direction;
}

/**
 * How the first intermission moves, measured on footage of the original:
 * seconds from the scene's start, positions in tiles, speeds in
 * tiles per second. Each actor moves at a steady speed along row 20.
 */
export const FIRST_INTERMISSION_SCRIPT = {
  /** The player runs left from the right edge, Blinky after him, a little faster. */
  player: { from: 28.05, speed: -9.2, row: 20.5 },
  blinky: { from: 30.9, speed: -9.59, row: 20.5 },
  /** Then Blinky comes back blue, slowly, from the left... */
  blueBlinky: { at: 4.6, x: 1.7, speed: 5.43, row: 20.5 },
  /** ...with a giant player after it, its bottom on the same row's floor. */
  giantPlayer: { at: 7.2, x: 4.13, speed: 9.03, row: 19.5, size: 2.3 },
} as const;

/** Whether a sprite centred at `x` (tiles) shows any of itself on the 28-tile board. */
const onBoard = (x: number, halfWidth: number) => x > -halfWidth && x < 28 + halfWidth;

/**
 * The first intermission, after level 2: 10.43 s, measured on footage of the original. The player
 * runs off to the left with Blinky after him; then Blinky comes back blue, chased by a giant
 * The player. Its tune isn't played yet (an open item). It may be skipped: the frames it skips are
 * still counted (`GameEngine.skipIntermission`).
 */
export class FirstIntermission extends Intermission {
  public readonly number = 1;
  /** 10.43 s at the arcade's 60.606 Hz. */
  public readonly frames = 632;
  public readonly skippable = true;

  /** The actors on `frame` (from 0), in drawing order. */
  public actorsAt(frame: number): SceneActor[] {
    const t = frame / ARCADE_REFRESH_HZ;
    const s = FIRST_INTERMISSION_SCRIPT;
    const out: SceneActor[] = [];
    const playerX = s.player.from + s.player.speed * t;
    const blinky = s.blinky.from + s.blinky.speed * t;
    if (onBoard(blinky, 1)) out.push({ who: "BLINKY", x: blinky, y: s.blinky.row, dir: "LEFT" });
    if (onBoard(playerX, 1)) out.push({ who: "PLAYER", x: playerX, y: s.player.row, dir: "LEFT" });

    const blue = s.blueBlinky.x + s.blueBlinky.speed * (t - s.blueBlinky.at);
    if (t > s.player.from / -s.player.speed && onBoard(blue, 1)) {
      out.push({ who: "BLUE_BLINKY", x: blue, y: s.blueBlinky.row, dir: "RIGHT" });
    }
    const giant = s.giantPlayer.x + s.giantPlayer.speed * (t - s.giantPlayer.at);
    if (t > s.blueBlinky.at && onBoard(giant, 2)) {
      out.push({ who: "GIANT_PLAYER", x: giant, y: s.giantPlayer.row, dir: "RIGHT" });
    }
    return out;
  }

  public render(ctx: CanvasRenderingContext2D, engine: GameEngine, frame: number): void {
    const fright = frightenedColors(engine.settings);
    for (const a of this.actorsAt(frame)) {
      const x = a.x * T;
      const y = a.y * T;
      // The mouth follows the distance run, as in play (8 sim pixels a tile)
      const mouth = mouthAfter(a.x * 8);
      switch (a.who) {
        case "PLAYER":
          drawPlayerAt(ctx, x, y, a.dir, mouth);
          break;
        case "GIANT_PLAYER":
          drawPlayerAt(ctx, x, y, a.dir, mouth, FIRST_INTERMISSION_SCRIPT.giantPlayer.size);
          break;
        case "BLINKY":
          drawEnemyAt(ctx, x, y, enemyBodyColor("BLINKY", engine.settings), a.dir, frame);
          break;
        case "BLUE_BLINKY":
          drawEnemyAt(ctx, x, y, fright.body, a.dir, frame, fright.face);
          break;
      }
    }
  }
}
