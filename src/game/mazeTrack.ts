import type { MazeData } from "../types";
import { getMazeData, isBuiltInMaze, sameMaze } from "./mazes";
import { CLASSIC_LEVEL_ID } from "./levels";
import type { Replay } from "./replay";

/** A maze in play: its id, and its data as chosen (null: the built-in one). */
export interface MazeInPlay {
  id: string;
  template: MazeData | null;
}

/** Which maze a level starts on, by the number of the frame that starts it. */
export type MazeSource = (tick: number) => MazeInPlay;

/** The entry in force at `tick`: the last one from it or before, else the first. */
function at(entries: ReadonlyArray<[number, MazeInPlay]>, tick: number): MazeInPlay {
  let found = entries[0][1];
  for (const [from, maze] of entries) if (from <= tick) found = maze;
  return found;
}

/**
 * The mazes a recording was played on, and from which frame. A level takes the maze chosen when
 * it starts, which can change between two levels of one game (LDtk saves the file, or another is
 * picked in Options). Rewind and replays start each level on the maze it was played on.
 */
export class MazeTrack {
  private entries: Array<[number, MazeInPlay]>;

  constructor(tick: number, maze: MazeInPlay) {
    this.entries = [[tick, maze]];
  }

  /** Call after every frame, with the maze then in play. */
  public note(tick: number, maze: MazeInPlay): void {
    const last = this.entries[this.entries.length - 1][1];
    if (last.template !== maze.template || last.id !== maze.id) this.entries.push([tick, maze]);
  }

  public readonly mazeAt: MazeSource = (tick) => at(this.entries, tick);

  /** Forgets what is only needed before `tick`. */
  public dropBefore(tick: number): void {
    const now = this.mazeAt(tick);
    this.entries = [[tick, now], ...this.entries.filter(([from]) => from > tick)];
  }

  /** Forgets everything after `tick`. */
  public truncate(tick: number): void {
    this.entries = this.entries.filter(([from], i) => i === 0 || from <= tick);
  }

  /**
   * The mazes of a replay of the frames after `from`: the one it starts on, unless it's just like
   * the built-in one, which every build has, and each later one that differs from the one before.
   */
  public forReplay(from: number): Pick<Replay, "maze" | "laterMazes"> {
    const dataOf = ({ template }: MazeInPlay): MazeData | null =>
      template && !isBuiltInMaze(template) ? structuredClone(template) : null;
    const first = this.mazeAt(from);
    const maze = dataOf(first);
    const laterMazes: NonNullable<Replay["laterMazes"]> = [];
    let before = first.template ?? getMazeData();
    for (const [tick, next] of this.entries) {
      if (tick <= from) continue;
      const now = next.template ?? getMazeData();
      if (!sameMaze(before, now)) laterMazes.push({ tick, id: next.id, data: dataOf(next) });
      before = now;
    }
    return {
      ...(maze && { maze: { id: first.id, data: maze } }),
      ...(laterMazes.length > 0 && { laterMazes }),
    };
  }
}

/** The mazes a replay plays on, by frame. */
export function replayMazes(replay: Pick<Replay, "maze" | "laterMazes" | "start">): MazeSource {
  const entry = (id: string | undefined, template: MazeData | null | undefined): MazeInPlay =>
    template ? { id: id ?? CLASSIC_LEVEL_ID, template } : { id: CLASSIC_LEVEL_ID, template: null };
  const entries: Array<[number, MazeInPlay]> = [
    [replay.start.tick, entry(replay.maze?.id, replay.maze?.data)],
    ...(replay.laterMazes ?? []).map((m): [number, MazeInPlay] => [m.tick, entry(m.id, m.data)]),
  ];
  return (tick) => at(entries, tick);
}
