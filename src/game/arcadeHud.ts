import type GameEngine from "./GameEngine";
import { type FruitName, RENDER_TILE_SIZE as T, arcadeFont } from "./constants";
import { CLIP } from "../assets/skin";
import { drawClip } from "./render/skinDraw";
import { levelRow } from "./levelTable";
import { type HudAnchor, type HudAnchorName, hudOf, rowStart } from "./hudAnchors";

/**
 * The arcade's score and status texts, drawn in the maze's blank rows like the original screen
 * (plan T13): 1UP and HIGH SCORE with their scores in the top two rows, spare lives and the
 * recent levels' fruit in the bottom two. Text sits on the tile grid, one character per tile.
 * Where each goes is the level's (its HudAnchor entities, hudAnchors.ts); the arcade's places are
 * the default.
 */
export const HUD_LAYOUT = {
  maxLivesShown: 5,
  maxFruitShown: 7,
  /**
   * 1UP blinks from a game's PLAYER ONE on, through deaths and level clears, toggling this often
   * (frames; seen on footage of the original).
   */
  oneUpBlinkFrames: 16,
} as const;

/** One tile in level pixels; the HUD's icons are two tiles wide. */
const TILE_PX = 8;
const ICON_PX = 2 * TILE_PX;
const S = T / TILE_PX; // level pixels to canvas pixels

const TEXT = "#ffffff";
const PAUSED_COLOR = "#00ffff";
/** Emulogic at one tile (16 px): the arcade's one character per tile. */
const FONT = arcadeFont(T);

/** An anchor's place, or null when it isn't drawn in this pass (another layer's). */
type Hud = (name: HudAnchorName) => HudAnchor | null;

/** Draws `text` one character per tile, lined up on `at` as its align says (null: not now). */
function drawText(ctx: CanvasRenderingContext2D, text: string, at: HudAnchor | null): void {
  if (!at) return;
  const left = rowStart(at, text.length, TILE_PX);
  for (let i = 0; i < text.length; i++) {
    ctx.fillText(text[i], (left + i * TILE_PX + TILE_PX / 2) * S, at.y * S + 1);
  }
}

/** A score as the arcade shows it: at least "00". */
export function formatScore(score: number): string {
  return score === 0 ? "00" : String(score);
}

/**
 * Lives shown at the bottom, up to the display limit: the spare lives, beyond the one being
 * played. During a new game's PLAYER ONE stage, before the player appears, the life about to be
 * played is still shown (3 icons, then 2 as the actors appear; seen on footage of the original).
 */
/** The HUD's fruit icons are a little smaller than the fruit in the maze. */
const HUD_FRUIT_SCALE = 0.8;

export function livesShown(lives: number, beforeFirstLife = false): number {
  return Math.max(0, Math.min(HUD_LAYOUT.maxLivesShown, beforeFirstLife ? lives : lives - 1));
}

/** The fruit icons for a level, oldest first: the last up to 7 levels' fruit. */
export function fruitShown(level: number): FruitName[] {
  const first = Math.max(1, level - HUD_LAYOUT.maxFruitShown + 1);
  const out: FruitName[] = [];
  for (let l = first; l <= level; l++) out.push(levelRow(l).fruit);
  return out;
}

/**
 * The arcade HUD in the maze's blank rows. `scoreRows: false` leaves out the top two rows (1UP,
 * HIGH SCORE and the scores), as through an intermission. `credits` replaces the lives and the
 * fruit at the bottom with that text, as in the attract loop ("CREDIT 0", or "FREE PLAY").
 * `twoUp` adds the 2UP label alone (the attract loop, as on the original); `players` gives a
 * two-player game's scores and whose turn it is (that player's label blinks).
 */
export function renderArcadeHud(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  {
    scoreRows = true,
    credits,
    demo,
    twoUp = false,
    players,
    only,
  }: {
    scoreRows?: boolean;
    credits?: string;
    /** The attract demo: its score shows as 00, 1UP doesn't blink, and this high score shows. */
    demo?: { highScore: number };
    twoUp?: boolean;
    players?: { current: 1 | 2; scores: [number, number] };
    /** Just these anchors (the ones on the layer being drawn); absent, all of them. */
    only?: ReadonlySet<HudAnchorName>;
  } = {}
): void {
  ctx.save();
  ctx.font = FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = TEXT;
  const anchors = hudOf(engine.maze);
  /** Where an anchor's text or icons go, or null when it isn't drawn in this pass. */
  const hud: Hud = (name) => (only && !only.has(name) ? null : anchors[name]);
  if (scoreRows) renderScoreRows(ctx, engine, hud, demo, twoUp, players);
  if (credits === undefined) renderBottomRows(ctx, engine, hud);
  else drawText(ctx, credits, hud("credits"));
  ctx.restore();
}

function renderScoreRows(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  hud: Hud,
  demo: { highScore: number } | undefined,
  twoUp: boolean,
  players: { current: 1 | 2; scores: [number, number] } | undefined
): void {
  const L = HUD_LAYOUT;

  // Top: 1UP (and 2UP), the playing player's blinking through a game (steady before it starts,
  // after it ends and while paused), and HIGH SCORE; scores right-aligned underneath
  const blinkOff =
    !demo &&
    engine.phase !== "MENU" &&
    engine.phase !== "GAME_OVER" &&
    !engine.paused &&
    Math.floor(engine.tick / L.oneUpBlinkFrames) % 2 === 1;
  const current = players?.current ?? 1;
  if (!(blinkOff && current === 1)) drawText(ctx, "1UP", hud("oneUpLabel"));
  if (twoUp || players) {
    if (!(blinkOff && current === 2)) drawText(ctx, "2UP", hud("twoUpLabel"));
  }
  // PAUSED (not an arcade text): where 2UP is in a two-player game, it moves to its own place
  if (engine.playState === "PAUSED") {
    ctx.fillStyle = PAUSED_COLOR;
    drawText(ctx, "PAUSED", hud(players ? "pausedTwoPlayers" : "paused"));
    ctx.fillStyle = TEXT;
  }
  drawText(ctx, "HIGH SCORE", hud("highScoreLabel"));
  drawText(ctx, formatScore(demo ? 0 : (players?.scores[0] ?? engine.score)), hud("oneUpScore"));
  drawText(ctx, formatScore(demo ? demo.highScore : engine.highScore), hud("highScore"));
  if (players) drawText(ctx, formatScore(players.scores[1]), hud("twoUpScore"));
}

function renderBottomRows(ctx: CanvasRenderingContext2D, engine: GameEngine, hud: Hud): void {
  // Spare lives as 2x2-tile player icons (bottom left on the arcade)
  const livesAt = hud("lives");
  if (livesAt) {
    const lives = livesShown(engine.lives, engine.phase === "PLAYER_ONE");
    const left = rowStart(livesAt, lives, ICON_PX);
    for (let i = 0; i < lives; i++) {
      drawClip(ctx, CLIP.life, {}, (left + i * ICON_PX + ICON_PX / 2) * S, livesAt.y * S);
    }
  }

  // The recent levels' fruit, the oldest rightmost and the newest leftmost (bottom right)
  const rackAt = hud("fruitRack");
  if (rackAt) {
    const fruit = fruitShown(engine.level);
    const left = rowStart(rackAt, fruit.length, ICON_PX);
    fruit.forEach((name, i) => {
      const x = left + (fruit.length - 1 - i) * ICON_PX + ICON_PX / 2;
      drawClip(ctx, CLIP.fruit(name), {}, x * S, rackAt.y * S, { scale: HUD_FRUIT_SCALE });
    });
  }
}
