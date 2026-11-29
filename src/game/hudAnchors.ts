import type { MazeData } from "../types";

/**
 * Where the screen's texts and HUD icons go: anchors a level places, one entity type per anchor
 * (`Message`, `OneUpScore`, ...; agreed with Game Studio 2D, whose Levels tool gives each type
 * its box, pivot and snapping, and one per level). An anchor is a point in the level's pixels; a
 * level that leaves one out gets the arcade's place for it (`ARCADE_HUD`). Nothing here is worked
 * out from the maze (the house, the fruit): a level lays out its screen as it likes.
 *
 * Texts are one character per tile (8 px), as on the arcade. Each type's `align` (fixed per type)
 * says which point of the text the anchor is: its left edge, its center, or its right edge (scores
 * grow to the left). For the icon rows (lives, the fruit rack), left means the row grows rightward
 * from the anchor, right leftward; the oldest fruit is always the rightmost.
 */
export const HUD_ANCHORS = [
  "oneUpLabel",
  "highScoreLabel",
  "twoUpLabel",
  "oneUpScore",
  "highScore",
  "twoUpScore",
  "paused",
  "pausedTwoPlayers",
  "lives",
  "fruitRack",
  "credits",
  "playerLabel",
  "message",
  "replay",
] as const;

export type HudAnchorName = (typeof HUD_ANCHORS)[number];
export type HudAlign = "left" | "center" | "right";

export interface HudAnchor {
  /** The anchor point, in the level's pixels (8 per tile); y is the text's or icons' middle. */
  x: number;
  y: number;
  align: HudAlign;
}

/**
 * Each anchor's entity type in a level, and its box there: width in cells (the longest text, or
 * icons two cells each), and 2 cells tall for the icon rows.
 */
export const HUD_ENTITIES: Record<HudAnchorName, { type: string; cells: number; tall?: true }> = {
  oneUpLabel: { type: "OneUpLabel", cells: 3 },
  highScoreLabel: { type: "HighScoreLabel", cells: 10 },
  twoUpLabel: { type: "TwoUpLabel", cells: 3 },
  oneUpScore: { type: "OneUpScore", cells: 7 },
  highScore: { type: "HighScore", cells: 7 },
  twoUpScore: { type: "TwoUpScore", cells: 7 },
  paused: { type: "Paused", cells: 6 },
  pausedTwoPlayers: { type: "PausedTwoPlayers", cells: 6 },
  lives: { type: "Lives", cells: 10, tall: true },
  fruitRack: { type: "FruitRack", cells: 14, tall: true },
  credits: { type: "Credits", cells: 9 },
  playerLabel: { type: "PlayerLabel", cells: 10 },
  message: { type: "Message", cells: 14 },
  replay: { type: "Replay", cells: 8 },
};

/** What each anchor places, for the docs and the Studio. */
export const HUD_ANCHOR_INFO: Record<HudAnchorName, string> = {
  oneUpLabel: "1UP (player one's label, blinking during their turn)",
  highScoreLabel: "HIGH SCORE",
  twoUpLabel: "2UP (the attract loop and two-player games)",
  oneUpScore: "Player one's score",
  highScore: "The high score",
  twoUpScore: "Player two's score",
  paused: "PAUSED",
  pausedTwoPlayers: "PAUSED in a two-player game (2UP takes its place)",
  lives: "The spare lives",
  fruitRack: "The recent levels' fruit",
  credits: "FREE PLAY or CREDIT n, in place of the lives and fruit outside a game",
  playerLabel: "PLAYER ONE or PLAYER TWO, as a turn starts",
  message: "READY!, GAME OVER, DEMO PLAY, LEVEL CLEARED!",
  replay: "The marker while a replay is watched",
};

const tile = (col: number) => col * 8;
const rowMiddle = (row: number) => row * 8 + 4;

/**
 * The arcade's placements (rows 0-1 above the maze, 34-35 below; the board's texts on rows 14 and
 * 20, around the enemy house, centered on its door).
 */
export const ARCADE_HUD: Record<HudAnchorName, HudAnchor> = {
  oneUpLabel: { x: tile(3), y: rowMiddle(0), align: "left" },
  highScoreLabel: { x: tile(9), y: rowMiddle(0), align: "left" },
  twoUpLabel: { x: tile(22), y: rowMiddle(0), align: "left" },
  oneUpScore: { x: tile(7), y: rowMiddle(1), align: "right" },
  highScore: { x: tile(17), y: rowMiddle(1), align: "right" },
  twoUpScore: { x: tile(26), y: rowMiddle(1), align: "right" },
  paused: { x: tile(21), y: rowMiddle(0), align: "left" },
  pausedTwoPlayers: { x: tile(11), y: rowMiddle(35), align: "left" },
  lives: { x: tile(2), y: tile(35), align: "left" },
  fruitRack: { x: tile(26), y: tile(35), align: "right" },
  credits: { x: tile(2), y: rowMiddle(35), align: "left" },
  playerLabel: { x: tile(14), y: rowMiddle(14), align: "center" },
  message: { x: tile(14), y: rowMiddle(20), align: "center" },
  replay: { x: tile(14), y: tile(35), align: "center" },
};

/** A maze's anchors: its own, else the arcade's. */
export function hudOf(maze: Pick<MazeData, "hud">): Record<HudAnchorName, HudAnchor> {
  return maze.hud ? { ...ARCADE_HUD, ...maze.hud } : ARCADE_HUD;
}

/** Where a row of `count` items `width` apart starts (its left edge) for an anchor. */
export function rowStart(anchor: HudAnchor, count: number, width: number): number {
  const total = count * width;
  return anchor.align === "left"
    ? anchor.x
    : anchor.align === "right"
      ? anchor.x - total
      : anchor.x - total / 2;
}
