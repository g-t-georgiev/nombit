/**
 * Drawing the actors (plan M2: this lived in GameRenderer): the player, the enemies and the
 * fruit, from the skin's clips (see assets/skin.ts and render/defaultSkin.ts). Purely visual:
 * reads the engine, never changes it.
 */
import type GameEngine from "../GameEngine";
import type { EnemyType } from "../../types";
import {
  type FruitName,
  arcadeFont,
  RENDER_SCALE,
  RENDER_TILE_SIZE as TILE_SIZE,
} from "../constants";
import { frightenedFlashWhite } from "../enemyLooks";
import { frightenedEnding } from "../accessibility";
import { CLIP } from "../../assets/skin";
import { type Mouth, drawClip, paletteVariant } from "./skinDraw";

/** Sim pixels to canvas pixels. All tile drawing below already uses canvas-sized tiles. */
const px = (simPx: number) => simPx * RENDER_SCALE;
/** The invincibility shield's hue turns 200 degrees a second. */
const SHIELD_HUE_PER_FRAME = 200 / 60;

export function renderPlayer(ctx: CanvasRenderingContext2D, engine: GameEngine) {
  const p = engine.player;
  if (!p || !engine.playerVisible) return;
  const x = px(p.x);
  const y = px(p.y);

  if (p.isDying) {
    // Spread over the death phase's frames (whole frames, as the sequencer counts them)
    const { framesLeft, framesTotal } = engine.sequencer.state;
    const phase =
      engine.phase === "DEATH_ANIM"
        ? { done: framesTotal - framesLeft, total: framesTotal }
        : { done: 0, total: 1 };
    drawClip(ctx, CLIP.playerDeath, { phase }, x, y);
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

  drawClip(ctx, CLIP.playerMove(p.dir), { mouth: mouthShown(engine) }, x, y);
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
      // Blue, flashing white near the end; with reduced flashing it stays blue and gets a
      // steady outline for the last stretch instead (blue alone when a skin hasn't one)
      if (flashWhite) drawClip(ctx, CLIP.enemyFrightenedFlash, time, x, y, { variant });
      else if (
        !steadyEnding ||
        !drawClip(ctx, CLIP.enemyFrightenedEnding, time, x, y, { variant })
      ) {
        drawClip(ctx, CLIP.enemyFrightened, time, x, y, { variant });
      }
      return;
    }
    drawClip(ctx, CLIP.enemyMove(type, g.dir), time, x, y, { variant });
  });

  // The eaten enemy's score goes over the other enemies: two can reach the player on one tile in
  // the same frame (the attract demo's Blinky and Inky do). One is eaten per frame, so the other
  // waits frozen on that tile, still blue, through the pause, and is eaten on the frame after it
  // (the next score up). Drawn under that enemy, the first score was hidden.
  if (eatenEnemy && (!only || only.has(eatenEnemy))) {
    const g = engine.enemies[eatenEnemy];
    drawPoints(ctx, eatenPoints, px(g.x), px(g.y));
  }
}

/** Points where something was eaten: the skin's `score.<points>` sprite, else the number. */
export function drawPoints(
  ctx: CanvasRenderingContext2D,
  points: number,
  x: number,
  y: number
): void {
  if (drawClip(ctx, CLIP.score(points), {}, x, y)) return;
  ctx.save();
  ctx.font = arcadeFont(12);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#00ffff";
  ctx.fillText(`${points}`, x, y);
  ctx.restore();
}

/**
 * The mouth frame drawn: the player's own, except through a level clear (the freeze and the
 * flashes), where it is a closed circle, as on footage of the original.
 */
export function mouthShown(engine: GameEngine): Mouth {
  const frame = mouthFrameShown(engine);
  return {
    frame,
    position: frame === 0 && !engine.player.hasMoved ? -1 : mouthPositionShown(engine),
  };
}

/** The mouth's position in its chomp as drawn: closed (-1) through a level clear. */
function mouthPositionShown(engine: GameEngine): number {
  const clearing = engine.phase === "LEVEL_CLEAR_FREEZE" || engine.phase === "MAZE_FLASH";
  return clearing ? -1 : engine.player.mouthPosition;
}

export function mouthFrameShown(engine: GameEngine): 0 | 1 | 2 {
  const clearing = engine.phase === "LEVEL_CLEAR_FREEZE" || engine.phase === "MAZE_FLASH";
  return clearing ? 0 : engine.player.mouthFrame;
}

/**
 * The bonus fruit's hop, our own touch (the 1980 arcade's fruit sits still): a small, slow hop
 * every 1.5 s to draw the eye, in whole pixels held for whole frames (6 frames 1 px up, 8 frames
 * 2 px up, 6 frames 1 px up, then 70 frames at rest). Counted on the fruit's own frames left, so
 * it freezes with the game and replays draw it the same; it isn't part of the simulation.
 */
export const FRUIT_HOP_FRAMES = 90;
const FRUIT_HOP: readonly number[] = [
  ...Array<number>(6).fill(1),
  ...Array<number>(8).fill(2),
  ...Array<number>(6).fill(1),
];

/** How many sim pixels the fruit is raised with `framesLeft` of its time to go (0 at rest). */
export function fruitHopHeight(framesLeft: number): number {
  const frame = FRUIT_HOP_FRAMES - 1 - (Math.max(0, framesLeft) % FRUIT_HOP_FRAMES);
  return FRUIT_HOP[frame] ?? 0;
}

export function renderFruit(ctx: CanvasRenderingContext2D, engine: GameEngine) {
  const f = engine.fruit;
  if (!f || !f.active) return;
  // Centered on the seam between its two tiles (13/14), like the spawn points
  const x = (f.col + 1) * TILE_SIZE;
  const y = f.row * TILE_SIZE + TILE_SIZE / 2 - px(fruitHopHeight(f.duration));
  drawClip(ctx, CLIP.fruit(f.name as FruitName), {}, x, y);
}
