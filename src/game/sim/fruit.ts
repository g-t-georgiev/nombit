import type GameEngine from "../GameEngine";
import { FRUIT_EXTRA_FRAMES, FRUIT_MIN_FRAMES } from "../constants";
import { getFruitDataPerLevel } from "../levelTable";
import { DEFAULT_SPAWN_CANDIDATES } from "../constants";
import type { MazeData, TileCoord } from "../../types";

/** The left one of the fruit's two tiles: it is drawn, and eaten, on their seam. */
export function fruitSpot(maze: MazeData): TileCoord {
  return (maze.fruitSpawn?.candidates ?? DEFAULT_SPAWN_CANDIDATES.FRUIT)[0];
}

/** The bonus fruit (plan M1: this lived in GameEngine). It appears after 70 and 170 dots. */
export function checkFruitSpawn(engine: GameEngine): void {
  if (engine.dotsEatenThisLevel === 70 || engine.dotsEatenThisLevel === 170) spawnFruit(engine);
}

/** Puts this level's fruit on the maze's fruit spot for 9-10 s (the time from the sim's own stream). */
export function spawnFruit(engine: GameEngine): void {
  const fruitMeta = getFruitDataPerLevel(engine.level);
  engine.fruit = {
    name: fruitMeta.name,
    points: fruitMeta.points,
    // Its two tiles' left one, from the maze (13, 20 on the arcade, below the house)
    col: fruitSpot(engine.maze).col,
    row: fruitSpot(engine.maze).row,
    active: true,
    duration: FRUIT_MIN_FRAMES + engine.simRandom.nextInt(FRUIT_EXTRA_FRAMES),
    color: fruitMeta.color,
    symbol: fruitMeta.symbol,
  };
}

/** One play frame of the fruit: its time runs out. */
export function updateFruit(engine: GameEngine): void {
  const fruit = engine.fruit;
  if (!fruit || !fruit.active) return;
  fruit.duration--;
  if (fruit.duration <= 0) fruit.active = false;
}
