import { levelsFromLdtk } from "../assets/ldtk";
import type { MazeData } from "../types";
import { CLASSIC_LEVEL_ID, mazeFromLevel } from "./levels";

/** A maze the player can choose: the built-in classic one, or a level file. */
export interface LevelEntry {
  /** How the game knows it: "classic", or "file:<level id>". Replays and practice records use it. */
  key: string;
  /** For people. */
  name: string;
  /** The file it came from (none for the built-in maze). */
  file?: string;
  /** The maze to play; null for the built-in classic maze. Missing when the level can't be played. */
  maze?: MazeData | null;
  /** Why it can't be played. */
  errors?: string[];
}

export const BUILT_IN: LevelEntry = {
  key: CLASSIC_LEVEL_ID,
  name: "Classic (built in)",
  maze: null,
};

/** One level as an entry: its maze, or why it can't be played. */
function levelEntry(raw: unknown, file: string): LevelEntry {
  const level = raw as { id?: unknown; name?: unknown };
  const id = typeof level?.id === "string" ? level.id : file;
  const base = typeof level?.name === "string" ? level.name : id;
  const name = id === CLASSIC_LEVEL_ID ? `${base} (edited copy)` : base;
  const { maze, errors } = mazeFromLevel(raw);
  return maze ? { key: `file:${id}`, name, file, maze } : { key: `file:${id}`, name, file, errors };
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

/**
 * The mazes there are: the built-in classic maze, and every level in the game's `assets/levels/`
 * folder (LDtk projects, or the Studio's level files; read by game/assetFolders.ts, again whenever a file
 * changes in dev builds). A level that can't be played is listed with its reasons.
 */
export class LevelLibrary {
  private list: LevelEntry[] = [BUILT_IN];
  private listeners = new Set<() => void>();

  public get entries(): readonly LevelEntry[] {
    return this.list;
  }

  public get(key: string): LevelEntry | undefined {
    return this.list.find((e) => e.key === key);
  }

  /** The level files (path → parsed JSON, or an LDtk project's text), read into entries. */
  public setFiles(files: Record<string, unknown>): void {
    const entries: LevelEntry[] = Object.entries(files)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([path, raw]) => {
        const file = path.split("/").pop() ?? path;
        return file.endsWith(".ldtk") ? ldtkEntries(raw as string, file) : [levelEntry(raw, file)];
      });
    this.list = [BUILT_IN, ...entries];
    for (const listener of this.listeners) listener();
  }

  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** The game's mazes. */
export const levelLibrary = new LevelLibrary();
