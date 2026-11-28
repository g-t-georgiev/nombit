/**
 * The default skin: the game's original look, drawn with the Canvas API once at start-up into a
 * sprite sheet in the Studio's contract. Its sprites are named by the art tools' frame naming
 * ("player.move.left/0", "/1", "/2"; a one-frame clip is a sprite with exactly its name), so the
 * game finds its clips by name in it as in any sheet from Packer or Pixel. Everything on the
 * canvas is drawn from sprites; a skin made in the Studio replaces any of these clips without code
 * changes, and what it lacks still comes from here.
 *
 * The sprites are drawn in canvas units (2 per sim pixel) at 2 or 3 sheet pixels each (see
 * sheetPxPerUnit), so the sheet's `scale` (sheet pixels per art pixel, a sim pixel) is 4 or 6. They
 * are the size the game draws them, so the renderer places them 1:1.
 */
import type { SpriteSheetAsset } from "../../assets/contracts";
import { CLIP } from "../../assets/skin";
import type { SkinRegistry } from "../../assets/SkinRegistry";
import type { Direction, EnemyType, GameSettings } from "../../types";
import {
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

/**
 * Sheet pixels per canvas unit: 2 by default; 3 on screens with more device pixels, where the
 * game view (now as large as the window allows) is drawn at up to about 3 pixels per unit.
 */
export function sheetPxPerUnit(devicePixelRatio = 1): number {
  return Math.min(3, Math.max(2, Math.ceil(devicePixelRatio * 1.5)));
}
/**
 * The enemies' body: two drawings, the skirt one way and the other (as the arcade's two sprites),
 * shown ENEMY_BODY_FRAMES game frames each (see clipTiming).
 */
const BODY_DRAWINGS = 2;
/** Where the skirt's wave is in each body drawing (0 to 1 of its cycle). */
const SKIRT = [0.25, 0.75];
/** The death's drawings, spread over the death phase's frames. */
const DEATH_DRAWINGS = 12;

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

/** The drawings, named by the art tools' frame naming: "<clip>/<n>", or the clip's name alone. */
function defaultSkinDrawings(): Drawing[] {
  const drawings: Drawing[] = [];
  const add = (name: string, size: number, draw: Drawing["draw"]) => {
    drawings.push({ name, size, draw });
  };
  const scaled = (scale: number, rotation: number, draw: Drawing["draw"]): Drawing["draw"] => {
    return (ctx) => {
      ctx.scale(scale, scale);
      ctx.rotate(rotation);
      draw(ctx);
    };
  };

  // The player: closed, half and wide open per direction, the death, the intermission's giant
  for (const dir of DIRECTIONS) {
    for (const mouth of [0, 1, 2] as const) {
      add(
        `${CLIP.playerMove(dir)}/${mouth}`,
        28,
        scaled(PLAYER_DRAW_SCALE, ROTATION[dir], (ctx) => drawPlayerBody(ctx, mouth))
      );
    }
  }
  const giant = FIRST_INTERMISSION_SCRIPT.giantPlayer.size;
  for (const dir of ["LEFT", "RIGHT"] as const) {
    for (const mouth of [0, 1, 2] as const) {
      add(
        `${CLIP.playerGiant(dir)}/${mouth}`,
        Math.ceil(28 * giant),
        scaled(PLAYER_DRAW_SCALE * giant, ROTATION[dir], (ctx) => drawPlayerBody(ctx, mouth))
      );
    }
  }
  for (let i = 0; i < DEATH_DRAWINGS; i++) {
    add(
      `${CLIP.playerDeath}/${i}`,
      28,
      scaled(PLAYER_DRAW_SCALE, 0, (ctx) => drawPlayerDeath(ctx, i / DEATH_DRAWINGS))
    );
  }

  // The enemies, in both palettes: each one's colors looking four ways, the frightened looks
  // (two body drawings each, the skirt one way and the other), and the eyes
  for (const colorblind of [false, true]) {
    const settings = { colorblindPalette: colorblind } as GameSettings;
    const variant = colorblind ? ".colorblind" : "";
    for (const type of ENEMIES) {
      const color = enemyBodyColor(type, settings);
      for (const dir of DIRECTIONS) {
        for (let i = 0; i < BODY_DRAWINGS; i++) {
          add(
            `${CLIP.enemyMove(type, dir)}${variant}/${i}`,
            38,
            scaled(ENEMY_DRAW_SCALE, 0, (ctx) => {
              drawEnemyBody(ctx, color, SKIRT[i]);
              drawEnemyEyes(ctx, dir);
            })
          );
        }
      }
    }
    const fright = frightenedColors(settings);
    const looks: Array<[string, string, string, boolean]> = [
      [CLIP.enemyFrightened, fright.body, fright.face, false],
      [CLIP.enemyFrightenedFlash, fright.flashBody, fright.flashFace, false],
      [CLIP.enemyFrightenedEnding, fright.body, fright.face, true],
    ];
    for (const [clip, body, face, outlined] of looks) {
      for (let i = 0; i < BODY_DRAWINGS; i++) {
        add(
          `${clip}${variant}/${i}`,
          38,
          scaled(ENEMY_DRAW_SCALE, 0, (ctx) => {
            drawEnemyBody(ctx, body, SKIRT[i]);
            if (outlined) {
              // Reduced flashing: a steady white outline instead of the white flash
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
            drawFrightenedFace(ctx, face);
          })
        );
      }
    }
  }
  for (const dir of DIRECTIONS) {
    add(
      CLIP.enemyEyes(dir),
      38,
      scaled(ENEMY_DRAW_SCALE, 0, (ctx) => drawEnemyEyes(ctx, dir))
    );
  }

  // The fruit (its emoji), and a spare life for the HUD
  for (const name of Object.keys(FRUIT_CATALOG) as FruitName[]) {
    add(CLIP.fruit(name), 40, (ctx) => {
      ctx.font = `${FRUIT_FONT_PX}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(FRUIT_CATALOG[name].symbol, 0, 0);
    });
  }
  add(CLIP.life, 28, (ctx) => {
    ctx.fillStyle = "#ffff00";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, TILE_SIZE * 0.8, Math.PI + 0.6, Math.PI - 0.6);
    ctx.closePath();
    ctx.fill();
  });

  return drawings;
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

/** Draws the default skin and returns its sheet (in the Studio's contract) and the drawn image. */
export function bakeDefaultSkin(
  makeCanvas: CanvasFactory = pageCanvas,
  pxPerUnit = 2
): {
  sheet: SpriteSheetAsset;
  image: HTMLCanvasElement | OffscreenCanvas;
} {
  const drawings = defaultSkinDrawings();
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
  const { sheet, image } = bakeDefaultSkin(makeCanvas, pxPerUnit);
  registry.addSheet(sheet, image, { underneath: true });
}
