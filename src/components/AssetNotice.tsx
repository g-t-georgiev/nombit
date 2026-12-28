import React, { useEffect, useState, useSyncExternalStore } from "react";
import { artProblems, onArtProblems } from "../assets/artProblems";
import type { MazeProblem } from "../game/levelLibrary";

/** Something in the game's asset folders that can't be used. */
interface Problem {
  title: string;
  /** The file or folder, from the repository's root. */
  path: string;
  errors: readonly string[];
  /** What the game does about it. */
  outcome: string;
}

function mazeNotice({ path, name, errors, instead }: MazeProblem): Problem {
  const outcome =
    instead === "built-in"
      ? "Playing the built-in maze as a fallback until the file is fixed."
      : instead === "default"
        ? `"${name}" can't be played: playing the game's default maze instead.`
        : "The game can't start without it.";
  return { title: "The maze file can't be used", path, errors, outcome };
}

/** Reasons shown in a notice; the console has them all. */
const SHOWN = 3;

/** One notice: it stays until it is closed or its problem is gone, and comes back for a new one. */
const Notice: React.FC<{ problem: Problem | null }> = ({ problem }) => {
  // By its contents: reading the files again makes a new object for the same problem
  const id = problem ? JSON.stringify(problem) : null;
  const [closed, setClosed] = useState<string | null>(null);

  useEffect(() => {
    if (id === null) {
      setClosed(null); // fixed: the same problem coming back is news again
      return;
    }
    const { title, path, errors, outcome } = JSON.parse(id) as Problem;
    console.error(`${path}: ${title}. ${outcome}\n${errors.map((e) => `- ${e}`).join("\n")}`);
  }, [id]);

  if (!problem || closed === id) return null;
  const more = problem.errors.length - SHOWN;
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-500/70 bg-neutral-950/95 p-3 shadow-2xl font-mono text-left text-xs text-neutral-200 flex flex-col gap-1.5"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-bold text-red-300">{problem.title}</span>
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
      <span className="text-amber-300 leading-snug">{problem.outcome}</span>
    </div>
  );
};

/**
 * What can't be used in the game's asset folders, over everything else on the page, in the top
 * right corner: the maze file, the drawings, and the skin's in use. In dev builds the game reads the files again
 * whenever they are saved, so a notice goes once its file is fixed. The console gets every reason.
 */
export const AssetNotices: React.FC<{ maze: MazeProblem | null }> = ({ maze }) => {
  const art = useSyncExternalStore(onArtProblems, artProblems);
  return (
    <div className="fixed top-3 right-3 z-[100] w-[min(24rem,calc(100vw-1.5rem))] flex flex-col gap-2 pointer-events-none [&>*]:pointer-events-auto">
      <Notice problem={maze && mazeNotice(maze)} />
      {art.map(({ of, path, errors }) => (
        <Notice
          key={of}
          problem={{
            title: of === "skin" ? "Some of the skin can't be used" : "Some drawings can't be used",
            path,
            errors,
            outcome:
              of === "skin"
                ? "The game's own is used in its place."
                : "What has no drawing doesn't show in the game.",
          }}
        />
      ))}
    </div>
  );
};
