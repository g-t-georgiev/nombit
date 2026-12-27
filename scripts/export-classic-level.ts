/// <reference types="node" />
// Writes the built-in classic maze as a level in Game Studio 2D's contract (`.level.json`):
//   vp run level:export [-- <out dir>]          (default: exports/levels/)
//
// A reference for the contract; new mazes are drawn in LDtk. The game still reads these files: put
// one in assets/levels/ and choose it in Options. Checked with the Studio's validator,
// and read back into exactly the built-in maze, before it is written.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { validateLevel } from "../src/assets/contracts";
import { getMazeData } from "../src/game/mazes";
import { CLASSIC_LEVEL_ID, levelFromMaze, mazeFromLevel } from "../src/game/levels";

const outDir = resolve(process.argv.slice(2).find((a) => a !== "--") ?? "exports/levels");
const level = levelFromMaze(getMazeData(), CLASSIC_LEVEL_ID, "Classic");

const check = validateLevel(level);
if (!check.valid) throw new Error(`The level isn't valid:\n- ${check.errors.join("\n- ")}`);
const read = mazeFromLevel(level);
if (!read.maze || !isDeepStrictEqual(read.maze, getMazeData())) {
  throw new Error(`The level doesn't read back into the built-in maze: ${read.errors?.join("; ")}`);
}

mkdirSync(outDir, { recursive: true });
const file = join(outDir, `${level.id}.level.json`);
// Cells on one line per row, as Levels writes number lists compactly
writeFileSync(file, `${JSON.stringify(level, null, 2)}\n`);
console.log(`Wrote ${file} (${level.columns} × ${level.rows}, ${level.entities?.length} entities)`);
