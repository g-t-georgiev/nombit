/**
 * Drawing the actors (plan M2: this lived in GameRenderer): Nibble, the enemies and the
 * fruit, from the skin's clips (see assets/skin.ts). Purely visual:
 * reads the engine, never changes it.
 */
import type GameEngine from "../GameEngine";
import type { Direction, EnemyType } from "../../types";
import {
  FRUIT_CYCLE_FRAMES,
  type FruitName,
  RENDER_SCALE,
  RENDER_TILE_SIZE as TILE_SIZE,
} from "../constants";
import { frightenedFlashWhite } from "../enemyLooks";
import { frightenedEnding } from "../accessibility";
import { CLIP } from "../../assets/skin";
import { type Mouth, drawClip, paletteVariant } from "./skinDraw";
import { drawEnemy, drawNibbleAt } from "./sprites";
import { drawText } from "./text";

/** Sim pixels to canvas pixels. All tile drawing below already uses canvas-sized tiles. */
const px = (simPx: number) => simPx * RENDER_SCALE;
/** The invincibility shield's hue turns 200 degrees a second. */
const SHIELD_HUE_PER_FRAME = 200 / 60;

export function renderNibble(ctx: CanvasRenderingContext2D, engine: GameEngine) {
  const p = engine.nibble;
  if (!p || !engine.nibbleVisible) return;
  const x = px(p.x);
  const y = px(p.y);

  if (p.isDying) {
    // Spread over the death phase's frames (whole frames, as the sequencer counts them)
    const { framesLeft, framesTotal } = engine.sequencer.state;
    const phase =
      engine.phase === "DEATH_ANIM"
        ? { done: framesTotal - framesLeft, total: framesTotal }
        : { done: 0, total: 1 };
    drawClip(ctx, CLIP.nibbleDeath, { phase }, x, y);
    return;
  }

  // Invincibility: a shield around the sprite, its hue turning on game frames (P3)
  if (engine.rules.invincible) {
    ctx.save();
    ctx.strokeStyle = `hsl(${(engine.tick * SHIELD_HUE_PER_FRAME) % 360}, 100%, 70%)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, TILE_SIZE / 2 + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawNibbleAt(ctx, x, y, p.dir, mouthShown(engine), { look: nibbleLook(engine) });
}

/**
 * Where Nibble's eyes look: the direction the player chose, at once, though the turn itself waits
 * for the next opening; straight on when there is none.
 */
export function nibbleLook({ nibble }: Pick<GameEngine, "nibble">): Direction {
  return nibble.nextDir === "NONE" ? nibble.dir : nibble.nextDir;
}

export function renderEnemies(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  /** Just these enemies (the ones on the layer being drawn); absent, all four. */
  only?: ReadonlySet<string>
) {
  if (!engine.enemiesVisible) return;
  const { eatenEnemy, eatenPoints } = engine.sequencer.state;
  const time = { frame: engine.lifeFrame };
  const variant = paletteVariant(engine.settings);
  const flashWhite = frightenedFlashWhite(engine) && !engine.settings.reducedFlash;
  const steadyEnding = engine.settings.reducedFlash && frightenedEnding(engine);

  (Object.keys(engine.enemies) as EnemyType[]).forEach((type) => {
    if (only && !only.has(type)) return;
    const g = engine.enemies[type];
    const x = px(g.x);
    const y = px(g.y);

    // While the action is paused after eating an enemy, its score shows in its place (below,
    // over the others)
    if (type === eatenEnemy) return;
    if (g.mode === "EATEN") {
      drawClip(ctx, CLIP.enemyEyes(g.dir), time, x, y);
      return;
    }
    if (g.mode === "FRIGHTENED") {
      // Blue, flashing white near the end; with reduced flashing it turns white for the last
      // stretch instead, and stays so
      const clip = flashWhite || steadyEnding ? CLIP.enemyFrightenedFlash : CLIP.enemyFrightened;
      drawClip(ctx, clip, time, x, y, { variant });
      return;
    }
    drawEnemy(ctx, type, g.dir, time, x, y, variant);
  });

  // The eaten enemy's score goes over the other enemies: two can reach Nibble on one tile in
  // the same frame (the attract demo's Vex and Drift do). One is eaten per frame, so the other
  // waits frozen on that tile, still blue, through the pause, and is eaten on the frame after it
  // (the next score up). Drawn under that enemy, the first score was hidden.
  if (eatenEnemy && (!only || only.has(eatenEnemy))) {
    const g = engine.enemies[eatenEnemy];
    drawPoints(ctx, eatenPoints, px(g.x), px(g.y));
  }
}

/** The colors of the points: an enemy's, and a fruit's. */
const ENEMY_POINTS_COLOR = "#00ffff";
export const FRUIT_POINTS_COLOR = "#ffc4e0";

/** Points where something was eaten, in the small font's digits. */
export function drawPoints(
  ctx: CanvasRenderingContext2D,
  points: number,
  x: number,
  y: number,
  color: string = ENEMY_POINTS_COLOR
): void {
  drawText(ctx, `${points}`, x, y, color, { align: "center", size: "small" });
}

/**
 * The mouth frame drawn: Nibble's own, except through a level clear (the freeze and the
 * flashes), where it is a closed circle, as on footage of the original.
 */
export function mouthShown(engine: GameEngine): Mouth {
  const frame = mouthFrameShown(engine);
  return {
    frame,
    position: frame === 0 && !engine.nibble.hasMoved ? -1 : mouthPositionShown(engine),
  };
}

/** The mouth's position in its chomp as drawn: closed (-1) through a level clear. */
function mouthPositionShown(engine: GameEngine): number {
  const clearing = engine.phase === "LEVEL_CLEAR_FREEZE" || engine.phase === "MAZE_FLASH";
  return clearing ? -1 : engine.nibble.mouthPosition;
}

export function mouthFrameShown(engine: GameEngine): 0 | 1 | 2 {
  const clearing = engine.phase === "LEVEL_CLEAR_FREEZE" || engine.phase === "MAZE_FLASH";
  return clearing ? 0 : engine.nibble.mouthFrame;
}

/**
 * The bonus fruit. It plays its drawings (a hop) on its own frames left, so it holds still with
 * the game and replays draw it the same; it isn't part of the simulation.
 */
export function renderFruit(ctx: CanvasRenderingContext2D, engine: GameEngine) {
  const f = engine.fruit;
  if (!f || !f.active) return;
  // Centered on the seam between its two tiles (13/14), like the spawn points
  const x = (f.col + 1) * TILE_SIZE;
  const y = f.row * TILE_SIZE + TILE_SIZE / 2;
  const frame = FRUIT_CYCLE_FRAMES - 1 - (Math.max(0, f.duration) % FRUIT_CYCLE_FRAMES);
  drawClip(ctx, CLIP.fruit(f.name as FruitName), { frame }, x, y);
}
