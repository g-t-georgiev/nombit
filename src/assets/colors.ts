/**
 * The colours of what the game draws without a drawing of its own colour: the texts (white letters
 * drawn in one of these), and the enemies' names and marks. A skin may have others
 * (`colors` in its skin.json, game/skinLibrary.ts).
 */
const OWN = {
  /** Scores, headings and points tables. */
  text: "#ffffff",
  /** The game's name in the attract loop. */
  title: "#ffb8ff",
  /** "PUSH START BUTTON", and what to press. */
  start: "#ffb852",
  /** "BONUS PLAYER FOR 10000 PTS". */
  bonus: "#ffb8ae",
  /** "PLAYER ONE", "1 PLAYER ONLY", "PAUSED", an intermission's title. */
  player: "#00ffff",
  ready: "#ffff00",
  /** "GAME OVER" and "DEMO PLAY". */
  gameOver: "#ff0000",
  cleared: "#00ff88",
  replay: "#ff3b3b",
  /** The points of an eaten enemy, and of a fruit. */
  enemyPoints: "#00ffff",
  fruitPoints: "#ffc4e0",
  /** Each enemy's name in the attract loop, and its marks in the Learn overlays. */
  VEX: "#DC143C",
  LOOM: "#F032E6",
  DRIFT: "#00FFFF",
  MOPE: "#FFA820",
} as const;

export type ColorName = keyof typeof OWN;
export type SkinColors = Partial<Record<ColorName, string>>;

export const COLOR_NAMES = Object.keys(OWN) as ColorName[];

let skinColors: SkinColors = {};

/** The colours of the skin in use (none: the game's own). */
export function setSkinColors(colors: SkinColors): void {
  skinColors = colors;
}

/** A colour by its name: the skin's, or else the game's own. */
export const colorOf = (name: ColorName): string => skinColors[name] ?? OWN[name];
