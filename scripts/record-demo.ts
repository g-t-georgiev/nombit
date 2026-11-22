/// <reference types="node" />
//   vp run demo:record
//
// A short game played by a simple bot, recorded as a replay and shipped as
// src/game/cabinet/demo.json. The bot only makes the recording; the demo itself is the replay, so
// it plays the same every time, as the original's does. Re-record after a rules change (the demo
// test says so when the replay no longer plays as recorded).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import GameEngine from "../src/game/GameEngine";
import { recordReplay } from "../src/game/replay";
import { Pacman } from "../src/core/Pacman";
import { PHASE_FRAMES } from "../src/game/RoundSequencer";
import type { Direction } from "../src/types";

export const DEMO_FILE = "src/game/cabinet/demo.json";

/** After the death: the empty maze for this long before the intro comes back (the original: 2.5 s). */
const AFTER_DEATH_TICKS = 100;
/** The bot stops dodging after this many ticks, so the demo ends within about a minute. */
const BRAVE_AFTER_TICKS = 1800;
const MAX_TICKS = 4800;

const STEPS: Array<[Direction, number, number]> = [
  ["UP", 0, -1],
  ["DOWN", 0, 1],
  ["LEFT", -1, 0],
  ["RIGHT", 1, 0],
];

/**
 * The bot: a breadth-first search from Pac-Man's tile to the nearest tile worth going to (a blue
 * ghost close by, else a dot or an energizer), never through a tile next to a ghost that can
 * catch him (until it stops dodging). Returns the first step of that path.
 */
function choose(engine: GameEngine, dodge: boolean): Direction | null {
  const maze = engine.maze;
  const pac = engine.pacman.tileCoord;
  const wrap = (c: number) => (c + maze.width) % maze.width;
  const ghosts = Object.values(engine.ghosts).filter((g) => g.location === "ACTIVE");
  const danger = new Set<string>();
  if (dodge) {
    for (const g of ghosts) {
      if (g.frightened) continue;
      const { col, row } = g.tileCoord;
      for (let dc = -2; dc <= 2; dc++)
        for (let dr = -2; dr <= 2; dr++)
          if (Math.abs(dc) + Math.abs(dr) <= 2) danger.add(`${wrap(col + dc)},${row + dr}`);
    }
  }
  const blue = new Set(
    ghosts.filter((g) => g.frightened).map((g) => `${wrap(g.tileCoord.col)},${g.tileCoord.row}`)
  );

  const start = `${wrap(pac.col)},${pac.row}`;
  const first = new Map<string, Direction>([[start, "NONE"]]);
  const queue: Array<[number, number, number]> = [[wrap(pac.col), pac.row, 0]];
  while (queue.length > 0) {
    const [col, row, dist] = queue.shift()!;
    const key = `${col},${row}`;
    if (key !== start) {
      const tile = maze.tiles[row]?.[col];
      const fruit = engine.fruit?.active && row === engine.fruit.row && (col === 13 || col === 14);
      const worth =
        (blue.has(key) && dist <= 10) || fruit || tile === "DOT" || tile === "ENERGIZER";
      if (worth) return first.get(key)!;
    }
    for (const [dir, dc, dr] of STEPS) {
      const c = wrap(col + dc);
      const r = row + dr;
      const next = `${c},${r}`;
      if (first.has(next) || !Pacman.isOpen(c, r, maze) || danger.has(next)) continue;
      first.set(next, key === start ? dir : first.get(key)!);
      queue.push([c, r, dist + 1]);
    }
  }
  return null; // boxed in: keep going
}

/** A demo's start: level 1 from its READY, one life. */
function freshStart(): GameEngine {
  const engine = new GameEngine("PACMAN", 0);
  engine.initGame("PACMAN", 1);
  engine.lives = 1;
  engine.enterPhase("READY", PHASE_FRAMES.READY);
  engine.drainEvents();
  return engine;
}

/** The bot as a replay input function: a new direction only when it changes. */
function botInput(engine: GameEngine): () => Direction | null {
  const startTick = engine.tick;
  let last: Direction | null = null;
  return () => {
    if (engine.phase !== "PLAYING") return null;
    const dir = choose(engine, engine.tick - startTick < BRAVE_AFTER_TICKS);
    if (!dir || dir === "NONE" || dir === last) return null;
    last = dir;
    return dir;
  };
}

/**
 * Records the demo: level 1 from READY, one life, until Pac-Man is caught, then the empty maze.
 * Two passes with the same (deterministic) bot: the first finds how long that is and what
 * happens, the second records exactly that many frames.
 */
export function recordDemo() {
  const probe = freshStart();
  const input = botInput(probe);
  const counts: Record<string, number> = {};
  let overAt: number | null = null;
  let ticks = 0;
  for (; ticks < MAX_TICKS; ticks++) {
    const dir = input();
    if (dir) probe.setInputDirection(dir);
    probe.update();
    for (const e of probe.drainEvents()) counts[e.type] = (counts[e.type] ?? 0) + 1;
    if (probe.phase === "GAME_OVER" && overAt === null) overAt = ticks;
    if (overAt !== null && ticks - overAt >= AFTER_DEATH_TICKS) break;
  }
  if (overAt === null)
    throw new Error(
      `the bot never got caught: ${JSON.stringify(counts)} phase ${probe.phase} level ${probe.level} dots ${probe.dotsRemaining} lives ${probe.lives}`
    );
  const engine = freshStart();
  const replay = recordReplay(engine, ticks + 1, botInput(engine));
  return { replay, counts, seconds: (ticks + 1) / 60.606, score: probe.score };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { replay, counts, seconds, score } = recordDemo();
  writeFileSync(DEMO_FILE, JSON.stringify(replay));
  console.log(`Recorded ${DEMO_FILE}: ${seconds.toFixed(1)} s, score ${score}`);
  console.log(
    ["DOT_EATEN", "ENERGIZER_EATEN", "GHOST_EATEN", "FRUIT_EATEN", "PACMAN_DIED"]
      .map((k) => `${k} ${counts[k] ?? 0}`)
      .join(", ")
  );
}
