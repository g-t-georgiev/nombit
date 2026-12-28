/**
 * What is wrong with the drawings (a sheet that can't be read, a clip no sheet has), for the
 * notices on the page: the game's own, and the skin's in use. Set each time they are read
 * (game/assetFolders.ts, game/skinLibrary.ts).
 */
export interface ArtProblems {
  of: "game" | "skin";
  /** Their folder, from the repository's root. */
  path: string;
  errors: readonly string[];
}

let problems: readonly ArtProblems[] = [];
const listeners = new Set<() => void>();

export function setArtProblems(of: ArtProblems["of"], path: string, errors: string[]): void {
  const others = problems.filter((p) => p.of !== of);
  const next = errors.length > 0 ? [...others, { of, path, errors }] : others;
  if (JSON.stringify(next) === JSON.stringify(problems)) return;
  problems = next;
  for (const listener of listeners) listener();
}

export const artProblems = (): readonly ArtProblems[] => problems;

export function onArtProblems(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
