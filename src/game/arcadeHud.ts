import type GameEngine from "./GameEngine";
import { type FruitName, RENDER_TILE_SIZE as T, arcadeFont } from "./constants";
import { CLIP } from "../assets/skin";
import { drawClip } from "./render/skinDraw";
import { levelRow } from "./levelTable";

/**
 * The arcade's score and status texts, drawn in the maze's blank rows like the original screen
 * (plan T13): 1UP and HIGH SCORE with their scores in the top two rows, spare lives and the
 * recent levels' fruit in the bottom two. Text sits on the tile grid, one character per tile.
 *
 * Placement follows the arcade screen as commonly reproduced (lives at the bottom left, fruit at
 * the bottom right drawn leftward two tiles at a time); the exact columns are constants here so
 * they are easy to adjust against footage.
 */
export const HUD_LAYOUT = {
  /** Row 0: labels. */
  labelRow: 0,
  oneUpCol: 3,
  highScoreLabelCol: 9,
  /** 2UP: shown in the attract loop and in a two-player game (measured on footage). */
  twoUpCol: 22,
  /** Row 1: scores, right-aligned to these columns (inclusive). */
  scoreRow: 1,
  oneUpScoreEndCol: 6,
  highScoreEndCol: 16,
  twoUpScoreEndCol: 25,
  /** Rows 34-35: 2x2-tile icons. */
  iconRow: 34,
  livesStartCol: 2,
  maxLivesShown: 5,
  /**
   * The oldest shown fruit's left column; newer ones go leftward, two tiles each (on the
   * original the first level's cherry stays at the right: seen on footage).
   */
  fruitEndCol: 24,
  maxFruitShown: 7,
  /**
   * PAUSED (not an arcade text): top right, where it never covers the fruit or an actor. With
   * 2UP there (a two-player game), the bottom row between the lives and the fruit instead.
   */
  pausedCol: 21,
  pausedRow: 0,
  pausedColTwoUp: 11,
  pausedRowTwoUp: 35,
  /**
   * 1UP blinks from a game's PLAYER ONE on, through deaths and level clears, toggling this often
   * (frames; seen on footage of the original.
   */
  oneUpBlinkFrames: 16,
} as const;

const TEXT = "#ffffff";
const PAUSED_COLOR = "#00ffff";
/** Emulogic at one tile (16 px): the arcade's one character per tile. */
const FONT = arcadeFont(T);

/** Draws `text` one character per tile, starting at tile `col` of `row`. */
function drawTiles(ctx: CanvasRenderingContext2D, text: string, col: number, row: number): void {
  for (let i = 0; i < text.length; i++) {
    ctx.fillText(text[i], (col + i) * T + T / 2, row * T + T / 2 + 1);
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
  }: {
    scoreRows?: boolean;
    credits?: string;
    /** The attract demo: its score shows as 00, 1UP doesn't blink, and this high score shows. */
    demo?: { highScore: number };
    twoUp?: boolean;
    players?: { current: 1 | 2; scores: [number, number] };
  } = {}
): void {
  ctx.save();
  ctx.font = FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = TEXT;
  if (scoreRows) renderScoreRows(ctx, engine, demo, twoUp, players);
  if (credits === undefined) renderBottomRows(ctx, engine);
  else drawTiles(ctx, credits, HUD_LAYOUT.livesStartCol, HUD_LAYOUT.iconRow + 1);
  ctx.restore();
}

function renderScoreRows(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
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
  if (!(blinkOff && current === 1)) drawTiles(ctx, "1UP", L.oneUpCol, L.labelRow);
  if (twoUp || players) {
    if (!(blinkOff && current === 2)) drawTiles(ctx, "2UP", L.twoUpCol, L.labelRow);
  }
  if (engine.playState === "PAUSED") {
    ctx.fillStyle = PAUSED_COLOR;
    if (players) drawTiles(ctx, "PAUSED", L.pausedColTwoUp, L.pausedRowTwoUp);
    else drawTiles(ctx, "PAUSED", L.pausedCol, L.pausedRow);
    ctx.fillStyle = TEXT;
  }
  drawTiles(ctx, "HIGH SCORE", L.highScoreLabelCol, L.labelRow);
  const score = formatScore(demo ? 0 : (players?.scores[0] ?? engine.score));
  drawTiles(ctx, score, L.oneUpScoreEndCol - score.length + 1, L.scoreRow);
  const high = formatScore(demo ? demo.highScore : engine.highScore);
  drawTiles(ctx, high, L.highScoreEndCol - high.length + 1, L.scoreRow);
  if (players) {
    const second = formatScore(players.scores[1]);
    drawTiles(ctx, second, L.twoUpScoreEndCol - second.length + 1, L.scoreRow);
  }
}

function renderBottomRows(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
  const L = HUD_LAYOUT;
  // Bottom left: spare lives as 2x2-tile the player icons facing left
  const iconY = (L.iconRow + 1) * T;
  for (let i = 0; i < livesShown(engine.lives, engine.phase === "PLAYER_ONE"); i++) {
    drawClip(ctx, CLIP.life, { index: 0 }, (L.livesStartCol + i * 2 + 1) * T, iconY);
  }

  // Bottom right: the recent levels' fruit, oldest at the right and the newest at the left
  fruitShown(engine.level).forEach((name, i) => {
    const col = L.fruitEndCol - i * 2;
    drawClip(ctx, CLIP.fruit(name), { index: 0 }, (col + 1) * T, iconY, { scale: HUD_FRUIT_SCALE });
  });
}
