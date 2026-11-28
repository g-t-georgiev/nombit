/**
 * The Learn overlays, drawn under the actors: the enemy targets and the enemy paths. Both are
 * switched in the Lab's Learn tab, and both show only the enemies picked there.
 *
 * - **Targets:** each enemy's target tile (a reticle with its coordinates), the vector from the
 *   enemy to it, Inky's pivot (the vector from Blinky through it), Clyde's 8-tile circle, a badge
 *   over the enemy (name, mode, target), and a proximity alert when a dangerous enemy is within
 *   5 tiles of the player.
 * - **Paths:** the next 7 tiles each enemy will take, decided as the enemy AI decides them.
 */
import type GameEngine from "../GameEngine";
import type { Direction, EnemyType } from "../../types";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  ENEMY_COLORS,
  SPRITE_HALF,
  RENDER_SCALE,
  RENDER_TILE_SIZE as TILE_SIZE,
  TILE_SIZE as SIM_TILE_SIZE,
} from "../constants";
import { chooseNextEnemyDirection, getDirectionVector } from "../enemyAiUtils";
import { clydeFlees, inkyPivot } from "../../controllers/EnemyAiController";
import { enemyBodyColor } from "../accessibility";
import type { Enemy } from "../../core/Enemy";

/** Sim pixels to canvas pixels. All tile drawing below already uses canvas-sized tiles. */
const px = (simPx: number) => simPx * RENDER_SCALE;

/** A dangerous enemy this close to the player (in tiles) gets the proximity alert. */
export const PROXIMITY_ALERT_TILES = 5;

/** The enemies the Learn overlays show: picked in the Learn tab, out of the house, with a target. */
function shownEnemies(engine: GameEngine): Enemy[] {
  const picked = engine.settings.overlayEnemies;
  return (Object.keys(engine.enemies) as EnemyType[])
    .filter((type) => picked[type])
    .map((type) => engine.enemies[type])
    .filter((g) => !g.inHouse && g.target !== null); // frightened enemies have no target
}

/** Whether an enemy can catch the player now and is within the alert distance (in tiles), or null. */
export function proximityAlert(engine: GameEngine, g: Enemy): number | null {
  if (g.mode === "FRIGHTENED" || g.mode === "EATEN") return null;
  const tiles = Math.hypot(g.x - engine.player.x, g.y - engine.player.y) / SIM_TILE_SIZE;
  return tiles <= PROXIMITY_ALERT_TILES ? tiles : null;
}

function pill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/** The enemy's mode as the badge shows it. */
function modeLabel(engine: GameEngine, g: Enemy): string {
  switch (g.mode) {
    case "CHASE":
      return g.type === "CLYDE" && clydeFlees(g, engine.player) ? "FLEE" : "CHASE";
    case "FRIGHTENED":
      return "FRIGHT";
    case "EATEN":
      return "EYES";
    default:
      return g.mode;
  }
}

export function renderTargets(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  for (const g of shownEnemies(engine)) {
    const target = g.target!;
    const color = enemyBodyColor(g.type, engine.settings);
    const targetX = target.col * TILE_SIZE + TILE_SIZE / 2;
    const targetY = target.row * TILE_SIZE + TILE_SIZE / 2;
    const alert = proximityAlert(engine, g);
    ctx.save();

    // The vector from the enemy to its target tile (red and bolder while it is close)
    ctx.strokeStyle = alert !== null ? "#ff3344" : color;
    ctx.lineWidth = alert !== null ? 2 : 1;
    ctx.setLineDash(alert !== null ? [6, 2] : [4, 4]);
    ctx.beginPath();
    ctx.moveTo(px(g.x), px(g.y));
    ctx.lineTo(targetX, targetY);
    ctx.stroke();
    ctx.setLineDash([]);

    // The target tile: a reticle and its coordinates, kept on the canvas (scatter corners sit in
    // the top and bottom rows)
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      target.col * TILE_SIZE + 2,
      target.row * TILE_SIZE + 2,
      TILE_SIZE - 4,
      TILE_SIZE - 4
    );
    ctx.beginPath();
    ctx.moveTo(targetX - 5, targetY);
    ctx.lineTo(targetX + 5, targetY);
    ctx.moveTo(targetX, targetY - 5);
    ctx.lineTo(targetX, targetY + 5);
    ctx.stroke();
    ctx.font = "bold 8px monospace";
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    const above = target.row * TILE_SIZE > 10;
    ctx.textBaseline = above ? "bottom" : "top";
    const labelX = Math.max(14, Math.min(CANVAS_WIDTH - 14, targetX));
    ctx.fillText(
      `[${target.col},${target.row}]`,
      labelX,
      above ? target.row * TILE_SIZE : Math.min(CANVAS_HEIGHT - 10, (target.row + 1) * TILE_SIZE)
    );

    // Inky: the pivot 2 tiles ahead of the player, and Blinky's vector through it (while chasing)
    const pivot =
      g.type === "INKY" && g.mode === "CHASE"
        ? inkyPivot(engine.player, engine.rules.emulateRomQuirks)
        : null;
    if (pivot) {
      const pivotX = pivot.col * TILE_SIZE + TILE_SIZE / 2;
      const pivotY = pivot.row * TILE_SIZE + TILE_SIZE / 2;
      const blinky = engine.enemies.BLINKY;
      ctx.strokeStyle = "rgba(0, 255, 255, 0.5)";
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(px(blinky.x), px(blinky.y));
      ctx.lineTo(pivotX, pivotY);
      ctx.lineTo(targetX, targetY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#00ffff";
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Clyde: the 8-tile circle inside which he turns for his corner
    if (g.type === "CLYDE") {
      ctx.strokeStyle = "rgba(255, 184, 82, 0.45)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.arc(px(g.x), px(g.y), 8 * TILE_SIZE, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // The badge over the enemy: name, mode and target; the proximity alert replaces it
    const label =
      alert !== null
        ? `⚠ ${ENEMY_COLORS[g.type].name.toUpperCase()} ${alert.toFixed(1)}t`
        : `${ENEMY_COLORS[g.type].name.toUpperCase()} · ${modeLabel(engine, g)} [${target.col},${target.row}]`;
    ctx.font = "bold 8.5px monospace";
    const badgeW = ctx.measureText(label).width + 8;
    const badgeH = 13;
    // Above the enemy; below it when too close to the top of the canvas
    let badgeY = px(g.y) - SPRITE_HALF - 4 - badgeH;
    if (badgeY < 2) badgeY = px(g.y) + SPRITE_HALF + 4;
    const badgeX = Math.max(4, Math.min(CANVAS_WIDTH - badgeW - 4, px(g.x) - badgeW / 2));
    ctx.fillStyle = alert !== null ? "rgba(255, 20, 50, 0.9)" : "rgba(0, 0, 0, 0.88)";
    ctx.strokeStyle = alert !== null ? "#ff3344" : color;
    ctx.lineWidth = 1;
    pill(ctx, badgeX, badgeY, badgeW, badgeH, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, badgeX + badgeW / 2, badgeY + badgeH / 2);

    ctx.restore();
  }
}

/** How many tiles ahead the paths look. */
export const PATH_TILES = 7;

/** The next tiles an enemy will take, each with the direction it leaves the previous one by. */
export function enemyPath(
  engine: GameEngine,
  g: Enemy
): Array<{ col: number; row: number; dir: Direction }> {
  const maze = engine.maze;
  const target = g.target;
  if (!target) return [];
  const points: Array<{ col: number; row: number; dir: Direction }> = [];
  let col = Math.floor(px(g.x) / TILE_SIZE);
  let row = Math.floor(px(g.y) / TILE_SIZE);
  let dir = g.dir;
  for (let step = 0; step < PATH_TILES; step++) {
    const next = chooseNextEnemyDirection(g, target, maze, col, row, dir);
    const { dx, dy } = getDirectionVector(next);
    col += dx;
    row += dy;
    dir = next;
    if (col < 0 || col >= maze.width || row < 0 || row >= maze.height) break;
    if (maze.tiles[row][col] === "WALL") break;
    points.push({ col, row, dir });
  }
  return points;
}

export function renderEnemyPaths(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  for (const g of shownEnemies(engine)) {
    const points = enemyPath(engine, g);
    if (points.length === 0) continue;
    const color = enemyBodyColor(g.type, engine.settings);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([3, 3]);
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(px(g.x), px(g.y));
    for (const p of points)
      ctx.lineTo(p.col * TILE_SIZE + TILE_SIZE / 2, p.row * TILE_SIZE + TILE_SIZE / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // A dot per tile, smaller further ahead, and a chevron at each turn and at the end
    points.forEach((p, i) => {
      const x = p.col * TILE_SIZE + TILE_SIZE / 2;
      const y = p.row * TILE_SIZE + TILE_SIZE / 2;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.8, 3.8 - i * 0.35), 0, Math.PI * 2);
      ctx.fill();
      if ((i > 0 && p.dir !== points[i - 1].dir) || i === points.length - 1) {
        const { dx, dy } = getDirectionVector(p.dir);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x - dx * 2.5, y - dy * 2.5);
        ctx.lineTo(x + dx * 3.5, y + dy * 3.5);
        ctx.stroke();
      }
    });
    ctx.restore();
  }
}

/** The Learn overlays that are switched on (drawn under the actors). */
export function renderPlayerOverlay(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  if (engine.settings.showEnemyPaths) renderEnemyPaths(ctx, engine);
  if (engine.settings.showTargets) renderTargets(ctx, engine);
}

/** Whether a Learn overlay draws anything: one is on and at least one enemy is picked. */
export function learnOverlayActive(engine: GameEngine): boolean {
  const s = engine.settings;
  return (s.showTargets || s.showEnemyPaths) && Object.values(s.overlayEnemies).some(Boolean);
}
