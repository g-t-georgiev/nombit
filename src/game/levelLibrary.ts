import { levelsFromLdtk } from "../assets/ldtk";
import type { LevelRef } from "../assets/studioLink";
import type { MazeData } from "../types";
import { CLASSIC_LEVEL_ID, mazeFromLevel } from "./levels";

/**
 * The file the game's own maze comes from, in `assets/levels/`: its level called `classic`, else
 * its first one. The game's code also holds the arcade's maze (mazes.ts), for the demo, replays
 * and tests, and to play on in development while this file can't be used (`pickMaze`).
 */
export const DEFAULT_LEVEL_FILE = "maze.ldtk";

/** Where the level files are, from the repository's root. */
const LEVEL_DIR = "assets/levels/";

/** A maze the player can choose: the game's own, or another level in `assets/levels/`. */
export interface LevelEntry {
  /** How the game knows it: "classic" (its own maze), or "file:<level id>". */
  key: string;
  /** For people. */
  name: string;
  /** The file it comes from. */
  file: string;
  /** Its name in that file (LDtk's identifier); none when the file itself can't be read. */
  level?: string;
  /** The maze to play; missing when the level can't be played. */
  maze?: MazeData;
  /** Why it can't be played. */
  errors?: string[];
}

/** One level as an entry: its maze, or why it can't be played. */
function levelEntry(raw: unknown, file: string): LevelEntry {
  const level = raw as { id?: unknown; name?: unknown };
  const id = typeof level?.id === "string" ? level.id : file;
  const name = typeof level?.name === "string" ? level.name : id;
  return { key: `file:${id}`, name, file, level: id, ...mazeFromLevel(raw) };
}

/** An LDtk project's levels as entries, and one for what couldn't be read of it. */
function ldtkEntries(text: string, file: string): LevelEntry[] {
  let read: ReturnType<typeof levelsFromLdtk>;
  try {
    read = levelsFromLdtk(JSON.parse(text));
  } catch (error) {
    read = { levels: [], errors: [`It isn't valid JSON: ${String(error)}`], skipped: [] };
  }
  const entries = read.levels.map((level) => levelEntry(level, file));
  if (read.errors.length > 0) {
    entries.push({ key: `file:${file}`, name: file, file, errors: read.errors });
  }
  return entries;
}

/** The game's own maze among the default file's entries (or why there is none). */
function defaultEntry(entries: LevelEntry[]): LevelEntry {
  const own = entries.filter((e) => e.file === DEFAULT_LEVEL_FILE);
  // A level that couldn't be read must not make another one the game's maze unnoticed
  const found =
    own.find((e) => e.key === `file:${CLASSIC_LEVEL_ID}`) ?? own.find((e) => e.errors) ?? own[0];
  if (found) return found;
  return {
    key: "",
    name: DEFAULT_LEVEL_FILE,
    file: DEFAULT_LEVEL_FILE,
    errors: ["The file is missing, or has no levels."],
  };
}

/**
 * The mazes there are: every level in the game's `assets/levels/` folder (LDtk projects, or the
 * Studio's older level files; read by game/assetFolders.ts, again whenever a file changes in dev
 * builds), the game's own first. A level that can't be played is listed with its reasons.
 */
export class LevelLibrary {
  private files: Record<string, unknown> = {};
  private list: LevelEntry[] = [];
  private listeners = new Set<() => void>();

  public get entries(): readonly LevelEntry[] {
    return this.list;
  }

  public get(key: string): LevelEntry | undefined {
    return this.list.find((e) => e.key === key);
  }

  /** The level files (path → parsed JSON, or an LDtk project's text), read into entries. */
  public setFiles(files: Record<string, unknown>): void {
    this.files = files;
    const entries: LevelEntry[] = Object.entries(files)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([path, raw]) => {
        const file = path.split("/").pop() ?? path;
        return file.endsWith(".ldtk") ? ldtkEntries(raw as string, file) : [levelEntry(raw, file)];
      });
    const own = defaultEntry(entries);
    this.list = [{ ...own, key: CLASSIC_LEVEL_ID }, ...entries.filter((e) => e !== own)];
    for (const listener of this.listeners) listener();
  }

  /** One level file as it is now (its path from the repository's root), the others kept. */
  public setFile(file: string, raw: unknown): void {
    this.setFiles({ ...this.files, [`/${file}`]: raw });
  }

  /** The level the Studio means by a file and a name; throws why when it can't be played. */
  public find({ file, level }: LevelRef): LevelEntry & { maze: MazeData } {
    const inFile = this.list.filter((e) => LEVEL_DIR + e.file === file);
    if (inFile.length === 0) throw new Error(`The game has no level file ${file}.`);
    const found = inFile.find((e) => e.level === level);
    if (found?.maze) return { ...found, maze: found.maze };
    // The level's own reasons; else what the file's reader says of it, or of the whole file
    const ofFile = inFile.flatMap((e) => (e.level === undefined ? (e.errors ?? []) : []));
    const readable = inFile.some((e) => e.level !== undefined);
    const reasons =
      found?.errors ?? ofFile.filter((e) => !readable || e.startsWith(`Level "${level}":`));
    // The reasons alone: the Studio says which level they are about
    const about = `Level "${level}": `;
    if (reasons.length > 0) {
      const alone = reasons
        .map((r) => (r.startsWith(about) ? r.slice(about.length) : r))
        .map((r) => r.charAt(0).toUpperCase() + r.slice(1));
      throw new Error(alone.join(" "));
    }
    throw new Error(`${file} has no level called "${level}".`);
  }

  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** A maze that can't be played, for the notice (components/MazeNotice.tsx) and the console. */
export interface MazeProblem {
  /** The file, from the repository's root. */
  path: string;
  /** The maze's name. */
  name: string;
  errors: string[];
  /** What is played in its place; null: nothing, the game can't start. */
  instead: "built-in" | "default" | null;
}

export interface MazeChoice {
  /** The maze to play and its id; a null maze is the built-in one. */
  id: string;
  maze: MazeData | null;
  problem: MazeProblem | null;
}

/**
 * The maze to play for the chosen `key`. A choice that no longer exists gives the game's own
 * maze; one that can't be played does too, with the problem to report. When the game's own maze
 * can't be played, `fallback` (development builds) plays the built-in one so work can go on; a
 * production build has no substitute, and doesn't start (App.tsx).
 */
export function pickMaze(library: LevelLibrary, key: string, fallback: boolean): MazeChoice {
  const problemOf = (e: LevelEntry, instead: MazeProblem["instead"]): MazeProblem => ({
    path: LEVEL_DIR + e.file,
    name: e.name,
    errors: e.errors ?? [],
    instead,
  });
  const own = library.get(CLASSIC_LEVEL_ID) ?? defaultEntry([]);
  if (!own.maze) {
    const problem = problemOf(own, fallback ? "built-in" : null);
    return { id: CLASSIC_LEVEL_ID, maze: null, problem };
  }
  const chosen = library.get(key) ?? own;
  if (chosen.maze) return { id: chosen.key, maze: chosen.maze, problem: null };
  return { id: CLASSIC_LEVEL_ID, maze: own.maze, problem: problemOf(chosen, "default") };
}

/** How the Studio names an entry's level (null: its file can't be read). */
export const levelRef = (entry: LevelEntry | undefined): LevelRef | null =>
  entry?.level === undefined ? null : { file: LEVEL_DIR + entry.file, level: entry.level };

/** The game's mazes. */
export const levelLibrary = new LevelLibrary();
