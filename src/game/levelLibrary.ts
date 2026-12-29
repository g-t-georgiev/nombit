import { type LevelRef, levelsFromLdtk } from "@gs2d/contracts";
import type { MazeData } from "../types";
import { CLASSIC_LEVEL_ID, mazeFromLevel } from "./levels";

/**
 * The file the game's own maze comes from, in `assets/levels/`: its level called `classic`, else
 * its first one. The game's code also holds the arcade's maze (mazes.ts), for the demo, replays
 * and tests, and to play on in development while this file can't be used (`pickMaze`).
 */
export const DEFAULT_LEVEL_FILE = "maze.ldtk";

/**
 * The choice of the game's own maze where the skin has one in its place. Otherwise a choice is a
 * maze's key, and "classic" the maze played by default, whichever that is.
 */
const OWN_CHOICE = "own";

/** A maze the player can choose: the game's own, or another level of its or the skin's files. */
export interface LevelEntry {
  /** How the game knows it: "classic" (its own maze), "file:<level id>" or "skin:<id>:<level id>". */
  key: string;
  /** For people. */
  name: string;
  /** The file it comes from, from the repository's root. */
  file: string;
  /** Its name in that file (LDtk's identifier); none when the file itself can't be read. */
  level?: string;
  /** The maze to play; missing when the level can't be played. */
  maze?: MazeData;
  /** Why it can't be played. */
  errors?: string[];
}

/** The key of a level in a file, or of a file that can't be read. */
function keyOf(file: string, id: string): string {
  const skin = /^skins\/([^/]+)\//.exec(file)?.[1];
  return skin === undefined ? `file:${id}` : `skin:${skin}:${id}`;
}

const nameOf = (file: string): string => file.split("/").pop() ?? file;

/** One level as an entry: its maze, or why it can't be played. */
function levelEntry(raw: unknown, file: string): LevelEntry {
  const level = raw as { id?: unknown; name?: unknown };
  const id = typeof level?.id === "string" ? level.id : nameOf(file);
  const name = typeof level?.name === "string" ? level.name : id;
  return { key: keyOf(file, id), name, file, level: id, ...mazeFromLevel(raw) };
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
    const name = nameOf(file);
    entries.push({ key: keyOf(file, name), name, file, errors: read.errors });
  }
  return entries;
}

/** Every level in the files (path → parsed JSON, or an LDtk project's text). */
const readEntries = (files: Record<string, unknown>): LevelEntry[] =>
  Object.entries(files)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([path, raw]) => {
      const file = path.replace(/^\//, "");
      return file.endsWith(".ldtk") ? ldtkEntries(raw as string, file) : [levelEntry(raw, file)];
    });

/** The maze to play by default among a folder's: the default file's. */
function defaultOf(entries: LevelEntry[]): LevelEntry | undefined {
  const inFile = entries.filter((e) => nameOf(e.file) === DEFAULT_LEVEL_FILE);
  // A level that couldn't be read must not make another one the default unnoticed
  return (
    inFile.find((e) => e.level === CLASSIC_LEVEL_ID) ?? inFile.find((e) => e.errors) ?? inFile[0]
  );
}

const NO_MAZE: LevelEntry = {
  key: CLASSIC_LEVEL_ID,
  name: DEFAULT_LEVEL_FILE,
  file: `assets/levels/${DEFAULT_LEVEL_FILE}`,
  errors: ["The file is missing, or has no levels."],
};

/**
 * The mazes there are: every level in the game's `assets/levels/` folder (LDtk projects, or the
 * Studio's older level files; read by game/assetFolders.ts, again whenever a file changes in dev
 * builds) and in that of the skin in use. The one played by default is first: the skin's own (its
 * `maze.ldtk`), else the game's. A level that can't be played is listed with its reasons.
 */
export class LevelLibrary {
  private files: Record<string, unknown> = {};
  private skinFiles: Record<string, unknown> = {};
  private list: LevelEntry[] = [];
  private listeners = new Set<() => void>();
  /** The game's own maze, whatever the skin. */
  public own: LevelEntry = NO_MAZE;

  public get entries(): readonly LevelEntry[] {
    return this.list;
  }

  public get(key: string): LevelEntry | undefined {
    return this.list.find((e) => e.key === key);
  }

  /** The maze a choice means (`choiceOf`); for one that is gone, the one played by default. */
  public chosen(choice: string): LevelEntry {
    if (choice === OWN_CHOICE) return this.own;
    const found = choice === CLASSIC_LEVEL_ID ? undefined : this.get(choice);
    return found ?? this.list[0] ?? this.own;
  }

  /** The choice to keep for a maze. The one played by default is kept as that: a skin's follows. */
  public choiceOf(entry: LevelEntry): string {
    if (entry.key === this.list[0]?.key) return CLASSIC_LEVEL_ID;
    return entry.key === this.own.key ? OWN_CHOICE : entry.key;
  }

  /** The game's level files (path → parsed JSON, or an LDtk project's text). */
  public setFiles(files: Record<string, unknown>): void {
    this.files = files;
    this.read();
  }

  /** The LDtk files of the skin in use, in place of the last one's. */
  public setSkinFiles(files: Record<string, unknown>): void {
    const none = [files, this.skinFiles].every((f) => Object.keys(f).length === 0);
    this.skinFiles = files;
    if (!none) this.read();
  }

  /** One level file as it is now (its path from the repository's root), the others kept. */
  public setFile(file: string, raw: unknown): void {
    const path = `/${file}`;
    if (path in this.skinFiles) this.setSkinFiles({ ...this.skinFiles, [path]: raw });
    else this.setFiles({ ...this.files, [path]: raw });
  }

  private read(): void {
    const ofGame = readEntries(this.files);
    const ofSkin = readEntries(this.skinFiles);
    const own = defaultOf(ofGame);
    this.own = own ? { ...own, key: CLASSIC_LEVEL_ID } : NO_MAZE;
    const skins = defaultOf(ofSkin);
    this.list = [
      ...(skins ? [skins] : []),
      this.own,
      ...ofSkin.filter((e) => e !== skins),
      ...ofGame.filter((e) => e !== own),
    ];
    for (const listener of this.listeners) listener();
  }

  /** The level the Studio means by a file and a name; throws why when it can't be played. */
  public find({ file, level }: LevelRef): LevelEntry & { maze: MazeData } {
    const inFile = this.list.filter((e) => e.file === file);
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
 * The maze to play for a choice (`LevelLibrary.chosen`). One that can't be played, a skin's too,
 * gives the game's own maze, with the problem to report. When the game's own maze can't be
 * played, `fallback` (development builds) plays the built-in one so work can go on; a production
 * build has no substitute, and doesn't start (App.tsx).
 */
export function pickMaze(library: LevelLibrary, choice: string, fallback: boolean): MazeChoice {
  const problemOf = (e: LevelEntry, instead: MazeProblem["instead"]): MazeProblem => ({
    path: e.file,
    name: e.name,
    errors: e.errors ?? [],
    instead,
  });
  const { own } = library;
  if (!own.maze) {
    const problem = problemOf(own, fallback ? "built-in" : null);
    return { id: CLASSIC_LEVEL_ID, maze: null, problem };
  }
  const chosen = library.chosen(choice);
  if (chosen.maze) return { id: chosen.key, maze: chosen.maze, problem: null };
  return { id: own.key, maze: own.maze, problem: problemOf(chosen, "default") };
}

/** How the Studio names an entry's level (null: its file can't be read). */
export const levelRef = (entry: LevelEntry | undefined): LevelRef | null =>
  entry?.level === undefined ? null : { file: entry.file, level: entry.level };

/** The game's mazes. */
export const levelLibrary = new LevelLibrary();
