import React, { useEffect, useState } from "react";
import type { MazeProblem } from "../game/levelLibrary";

const INSTEAD: Record<"built-in" | "default", string> = {
  "built-in": "Playing the built-in maze as a fallback until the file is fixed.",
  default: "Playing the game's default maze instead.",
};

/** Reasons shown in the notice; the console has them all. */
const SHOWN = 3;

/**
 * A maze file that can't be used: a notice over everything else on the page, in the top right
 * corner. It stays until it is closed or the file is fixed (in dev builds the game reads the file
 * again whenever it is saved), and comes back for a new problem. The console gets every reason.
 */
export const MazeNotice: React.FC<{ problem: MazeProblem | null }> = ({ problem }) => {
  // By its contents: reading the files again makes a new object for the same problem
  const id = problem ? JSON.stringify(problem) : null;
  const [closed, setClosed] = useState<string | null>(null);

  useEffect(() => {
    if (id === null) {
      setClosed(null); // fixed: the same problem coming back is news again
      return;
    }
    const { path, name, errors, instead } = JSON.parse(id) as MazeProblem;
    console.error(
      `${path}: the maze "${name}" can't be used. ${instead ? INSTEAD[instead] : "The game can't start."}\n${errors.map((e) => `- ${e}`).join("\n")}`
    );
  }, [id]);

  if (!problem || closed === id) return null;
  const more = problem.errors.length - SHOWN;
  return (
    <div
      role="alert"
      className="fixed top-3 right-3 z-[100] w-[min(24rem,calc(100vw-1.5rem))] rounded-xl border border-red-500/70 bg-neutral-950/95 p-3 shadow-2xl font-mono text-left text-xs text-neutral-200 flex flex-col gap-1.5"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-bold text-red-300">The maze file can&apos;t be used</span>
        <button
          onClick={() => setClosed(id)}
          aria-label="Close this notice"
          className="shrink-0 -mt-1 -mr-1 px-2 py-0.5 rounded text-neutral-400 hover:text-white hover:bg-neutral-800"
        >
          ×
        </button>
      </div>
      <span className="text-neutral-400 break-all">{problem.path}</span>
      <ul className="list-disc pl-4 text-[11px] leading-snug break-words max-h-40 overflow-y-auto">
        {problem.errors.slice(0, SHOWN).map((e) => (
          <li key={e}>{e}</li>
        ))}
        {more > 0 && <li>and {more} more (see the console)</li>}
      </ul>
      <span className="text-amber-300 leading-snug">
        {problem.instead ? INSTEAD[problem.instead] : "The game can't start without it."}
      </span>
    </div>
  );
};
