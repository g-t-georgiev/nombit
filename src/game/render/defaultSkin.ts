/**
 * The default skin: the game's original look, drawn with the Canvas API once at start-up into a
 * sprite sheet, with an animation file over it, both in the Studio's contracts. Everything on the
 * canvas is then drawn from sprites, so a skin made in the Studio (Pixel, Packer) replaces any of
 * these clips without code changes; what it lacks still comes from here.
 *
 * The sprites are drawn in canvas units (2 per sim pixel) at 2 or 3 sheet pixels each (see
 * sheetPxPerUnit), so the sheet's `scale` (sheet pixels per art pixel, a sim pixel) is 4 or 6. They
 * are the size the game draws them, so the renderer places them 1:1.
 */
import type { AnimationAsset, AnimationClip, SpriteSheetAsset } from "../../assets/contracts";
import { CLIP } from "../../assets/skin";
import type { SkinRegistry } from "../../assets/SkinRegistry";
import type { Direction, EnemyType, GameSettings } from "../../types";
import {
  ARCADE_REFRESH_HZ,
  ENEMY_DRAW_SCALE,
  FRUIT_CATALOG,
  FRUIT_FONT_PX,
  type FruitName,
  PLAYER_DRAW_SCALE,
  RENDER_SCALE,
  RENDER_TILE_SIZE as TILE_SIZE,
} from "../constants";
import { enemyBodyColor, frightenedColors } from "../accessibility";
import { FIRST_INTERMISSION_SCRIPT } from "../intermissions/FirstIntermission";

export const DEFAULT_SHEET_ID = "default-sprites";
export const DEFAULT_ANIMATION_ID = "default-animations";

/**
 * Sheet pixels per canvas unit: 2 by default; 3 on screens with more device pixels, where the
 * game view (now as large as the window allows) is drawn at up to about 3 pixels per unit.
 */
export function sheetPxPerUnit(devicePixelRatio = 1): number {
  return Math.min(3, Math.max(2, Math.ceil(devicePixelRatio * 1.5)));
}
/** The enemies' skirt: one cycle every 1/0.15 game frames, in this many drawings. */
const FEET_FRAMES = 6;
const FEET_FRAME_LENGTH = 1 / 0.15 / FEET_FRAMES;
/** The death animation's drawings. */
const DEATH_FRAMES = 12;

const DIRECTIONS: Direction[] = ["LEFT", "RIGHT", "UP", "DOWN"];
const ENEMIES: EnemyType[] = ["BLINKY", "PINKY", "INKY", "CLYDE"];
const ROTATION: Record<Direction, number> = {
  RIGHT: 0,
  DOWN: Math.PI / 2,
  LEFT: Math.PI,
  UP: -Math.PI / 2,
  NONE: 0,
};

// --- The original drawings (in sprite space: the origin at the sprite's centre) ---------------

/** The player's body facing right; `mouth`: 0 closed, 1 half open, 2 wide open. */
function drawPlayerBody(ctx: CanvasRenderingContext2D, mouth: 0 | 1 | 2): void {
  const radius = TILE_SIZE / 2 + 1;
  const open = [0, 0.13, 0.27][mouth];
  ctx.fillStyle = "#ffff00";
  ctx.beginPath();
  ctx.arc(0, 0, radius, open * Math.PI, (2 - open) * Math.PI);
  ctx.lineTo(0, 0);
  ctx.fill();
}

/** The death: the mouth opens until nothing is left (`progress` 0 to 1). */
function drawPlayerDeath(ctx: CanvasRenderingContext2D, progress: number): void {
  const angle = progress * Math.PI;
  ctx.fillStyle = "#ffff00";
  ctx.beginPath();
  ctx.arc(0, 0, TILE_SIZE / 2 + 1, angle, Math.PI * 2 - angle);
  ctx.lineTo(0, 0);
  ctx.fill();
}

/** An enemy's dome and wavy skirt; `feet` is where the skirt is in its cycle (0 to 1). */
function drawEnemyBody(ctx: CanvasRenderingContext2D, color: string, feet: number): void {
  const radius = TILE_SIZE / 2;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -2, radius, Math.PI, 0, false);
  ctx.lineTo(radius, radius);
  const wave = Math.sin(feet * Math.PI * 2) * 2;
  ctx.lineTo(radius * 0.5, radius - 2 + wave);
  ctx.lineTo(0, radius);
  ctx.lineTo(-radius * 0.5, radius - 2 - wave);
  ctx.lineTo(-radius, radius);
  ctx.closePath();
  ctx.fill();
}

/** A frightened enemy's face (eyes and the squiggly mouth). */
function drawFrightenedFace(ctx: CanvasRenderingContext2D, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(-3, -3, 2, 2);
  ctx.fillRect(1, -3, 2, 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-5, 3);
  ctx.lineTo(-3, 1);
  ctx.lineTo(-1, 3);
  ctx.lineTo(1, 1);
  ctx.lineTo(3, 3);
  ctx.lineTo(5, 1);
  ctx.stroke();
}

/** The eyes, looking `dir`. */
function drawEnemyEyes(ctx: CanvasRenderingContext2D, dir: Direction): void {
  const dx = dir === "LEFT" ? -2 : dir === "RIGHT" ? 2 : 0;
  const dy = dir === "UP" ? -2 : dir === "DOWN" ? 2 : 0;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(-3.5, -3, 3, 4, 0, 0, Math.PI * 2);
  ctx.ellipse(3.5, -3, 3, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0000bb";
  ctx.beginPath();
  ctx.arc(-3.5 + dx, -3 + dy, 1.8, 0, Math.PI * 2);
  ctx.arc(3.5 + dx, -3 + dy, 1.8, 0, Math.PI * 2);
  ctx.fill();
}

// --- What goes on the sheet --------------------------------------------------------------------

interface Drawing {
  /** The sprite's name on the sheet. */
  name: string;
  /** Its cell, square, in canvas units. */
  size: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

/** Each frame lasts this many game frames (the sheet's timing is the arcade's 60.606 Hz). */
const timed = (sprites: string[], frames: number): AnimationClip => ({
  frames: sprites.map((sprite) => ({ sprite, frames })),
});
const still = (sprite: string): AnimationClip => ({ frames: [{ sprite, ms: 1000 }] });

/** The drawings and the clips over them. */
function defaultSkinParts(): { drawings: Drawing[]; clips: Record<string, AnimationClip> } {
  const drawings: Drawing[] = [];
  const clips: Record<string, AnimationClip> = {};
  const add = (name: string, size: number, draw: Drawing["draw"]) => {
    drawings.push({ name, size, draw });
    return name;
  };
  const scaled = (scale: number, rotation: number, draw: Drawing["draw"]): Drawing["draw"] => {
    return (ctx) => {
      ctx.scale(scale, scale);
      ctx.rotate(rotation);
      draw(ctx);
    };
  };

  // The player: three mouth frames per direction, the death, and the intermission's giant
  for (const dir of DIRECTIONS) {
    const frames = ([0, 1, 2] as const).map((mouth) =>
      add(
        `player/${dir.toLowerCase()}/${mouth}`,
        28,
        scaled(PLAYER_DRAW_SCALE, ROTATION[dir], (ctx) => drawPlayerBody(ctx, mouth))
      )
    );
    clips[CLIP.playerMove(dir)] = { frames: frames.map((sprite) => ({ sprite, ms: 100 })) };
  }
  const giant = FIRST_INTERMISSION_SCRIPT.giantPlayer.size;
  for (const dir of ["LEFT", "RIGHT"] as const) {
    const frames = ([0, 1, 2] as const).map((mouth) =>
      add(
        `player/giant/${dir.toLowerCase()}/${mouth}`,
        Math.ceil(28 * giant),
        scaled(PLAYER_DRAW_SCALE * giant, ROTATION[dir], (ctx) => drawPlayerBody(ctx, mouth))
      )
    );
    clips[CLIP.playerGiant(dir)] = { frames: frames.map((sprite) => ({ sprite, ms: 100 })) };
  }
  const death = Array.from({ length: DEATH_FRAMES }, (_, i) =>
    add(
      `player/death/${i}`,
      28,
      scaled(PLAYER_DRAW_SCALE, 0, (ctx) => drawPlayerDeath(ctx, i / DEATH_FRAMES))
    )
  );
  clips[CLIP.playerDeath] = { ...timed(death, 8), playback: "once" };

  // The enemies, in both palettes: each one's colors looking four ways, the frightened looks
  // and the eyes
  const feet = (i: number) => i / FEET_FRAMES;
  for (const colorblind of [false, true]) {
    const settings = { colorblindPalette: colorblind } as GameSettings;
    const suffix = colorblind ? ".colorblind" : "";
    const tag = colorblind ? "colorblind/" : "";
    for (const type of ENEMIES) {
      const color = enemyBodyColor(type, settings);
      for (const dir of DIRECTIONS) {
        const frames = Array.from({ length: FEET_FRAMES }, (_, i) =>
          add(
            `enemy/${tag}${type.toLowerCase()}/${dir.toLowerCase()}/${i}`,
            38,
            scaled(ENEMY_DRAW_SCALE, 0, (ctx) => {
              drawEnemyBody(ctx, color, feet(i));
              drawEnemyEyes(ctx, dir);
            })
          )
        );
        clips[CLIP.enemyMove(type, dir) + suffix] = timed(frames, FEET_FRAME_LENGTH);
      }
    }
    const fright = frightenedColors(settings);
    const looks: Array<[string, string, string, boolean]> = [
      [CLIP.enemyFrightened, fright.body, fright.face, false],
      [CLIP.enemyFrightenedFlash, fright.flashBody, fright.flashFace, false],
      [CLIP.enemyFrightenedEnding, fright.body, fright.face, true],
    ];
    for (const [clip, body, face, outlined] of looks) {
      const frames = Array.from({ length: FEET_FRAMES }, (_, i) =>
        add(
          `${clip.replace(/\./g, "/")}/${tag}${i}`,
          38,
          scaled(ENEMY_DRAW_SCALE, 0, (ctx) => {
            drawEnemyBody(ctx, body, feet(i));
            if (outlined) {
              // Reduced flashing: a steady white outline instead of the white flash
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
            drawFrightenedFace(ctx, face);
          })
        )
      );
      clips[clip + suffix] = timed(frames, FEET_FRAME_LENGTH);
    }
  }
  for (const dir of DIRECTIONS) {
    clips[CLIP.enemyEyes(dir)] = still(
      add(
        `enemy/eyes/${dir.toLowerCase()}`,
        38,
        scaled(ENEMY_DRAW_SCALE, 0, (ctx) => drawEnemyEyes(ctx, dir))
      )
    );
  }

  // The fruit (its emoji), and a spare life for the HUD
  for (const name of Object.keys(FRUIT_CATALOG) as FruitName[]) {
    clips[CLIP.fruit(name)] = still(
      add(`fruit/${name.toLowerCase()}`, 40, (ctx) => {
        ctx.font = `${FRUIT_FONT_PX}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(FRUIT_CATALOG[name].symbol, 0, 0);
      })
    );
  }
  clips[CLIP.life] = still(
    add("life", 28, (ctx) => {
      ctx.fillStyle = "#ffff00";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, TILE_SIZE * 0.8, Math.PI + 0.6, Math.PI - 0.6);
      ctx.closePath();
      ctx.fill();
    })
  );

  return { drawings, clips };
}

/** Places the cells in rows (the tallest first), within `maxWidth` sheet pixels. */
function pack(
  drawings: Drawing[],
  maxWidth: number,
  pxPerUnit: number
): { places: Map<string, { x: number; y: number; px: number }>; width: number; height: number } {
  const places = new Map<string, { x: number; y: number; px: number }>();
  const sorted = [...drawings].sort((a, b) => b.size - a.size);
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  let width = 0;
  for (const d of sorted) {
    const px = Math.ceil(d.size * pxPerUnit);
    if (x + px > maxWidth) {
      x = 0;
      y += rowHeight;
      rowHeight = 0;
    }
    places.set(d.name, { x, y, px });
    x += px;
    width = Math.max(width, x);
    rowHeight = Math.max(rowHeight, px);
  }
  return { places, width, height: y + rowHeight };
}

/** Makes a canvas to draw the sheet on (the page's; tests pass their own). */
export type CanvasFactory = (width: number, height: number) => HTMLCanvasElement | OffscreenCanvas;

const pageCanvas: CanvasFactory = (width, height) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/**
 * Draws the default skin and returns its sheet (with the drawn image) and animation, in the
 * Studio's contracts.
 */
export function bakeDefaultSkin(
  makeCanvas: CanvasFactory = pageCanvas,
  pxPerUnit = 2
): {
  sheet: SpriteSheetAsset;
  image: HTMLCanvasElement | OffscreenCanvas;
  animation: AnimationAsset;
} {
  const { drawings, clips } = defaultSkinParts();
  const { places, width, height } = pack(drawings, 512 * pxPerUnit, pxPerUnit);
  const image = makeCanvas(width, height);
  const ctx = image.getContext("2d") as CanvasRenderingContext2D;
  const frames: SpriteSheetAsset["frames"] = {};
  for (const d of drawings) {
    const p = places.get(d.name)!;
    ctx.save();
    ctx.beginPath();
    ctx.rect(p.x, p.y, p.px, p.px);
    ctx.clip(); // a drawing never spills into its neighbour's cell
    ctx.translate(p.x + p.px / 2, p.y + p.px / 2);
    ctx.scale(pxPerUnit, pxPerUnit);
    d.draw(ctx);
    ctx.restore();
    frames[d.name] = { x: p.x, y: p.y, w: p.px, h: p.px, pivot: { x: 0.5, y: 0.5 } };
  }
  return {
    sheet: {
      version: 1,
      kind: "spritesheet",
      id: DEFAULT_SHEET_ID,
      name: "Default sprites (drawn by the game)",
      image: `${DEFAULT_SHEET_ID}.png`,
      width,
      height,
      scale: pxPerUnit * RENDER_SCALE,
      frames,
    },
    image,
    animation: {
      version: 1,
      kind: "animation",
      id: DEFAULT_ANIMATION_ID,
      name: "Default animations",
      sheet: DEFAULT_SHEET_ID,
      timing: { fpsBasis: ARCADE_REFRESH_HZ },
      clips,
    },
  };
}

/**
 * Puts the default skin in `registry` underneath anything already there, once: skins added
 * before or after it win for the clips they have.
 */
export function installDefaultSkin(
  registry: SkinRegistry,
  makeCanvas?: CanvasFactory,
  pxPerUnit = 2
): void {
  if (registry.hasAsset(DEFAULT_SHEET_ID)) return;
  const { sheet, image, animation } = bakeDefaultSkin(makeCanvas, pxPerUnit);
  registry.addSheet(sheet, image);
  registry.addAnimation(animation, { underneath: true });
}
