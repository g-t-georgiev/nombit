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

/**
 * The mazes there are: the built-in classic maze, and every level in the game's `assets/levels/`
 * folder (written by the Studio's Levels tool; read by game/assetFolders.ts, again whenever a file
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

  /** The level files (path → parsed JSON), read into entries. */
  public setFiles(files: Record<string, unknown>): void {
    const entries: LevelEntry[] = Object.entries(files)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, raw]) => {
        const file = path.split("/").pop() ?? path;
        const level = raw as { id?: unknown; name?: unknown };
        const id = typeof level?.id === "string" ? level.id : file;
        const base = typeof level?.name === "string" ? level.name : id;
        const name = id === CLASSIC_LEVEL_ID ? `${base} (edited copy)` : base;
        const read = mazeFromLevel(raw);
        return read.maze
          ? { key: `file:${id}`, name, file, maze: read.maze }
          : { key: `file:${id}`, name, file, errors: read.errors };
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
