/**
 * What is wrong with the game's drawings (a sheet that can't be read, a clip no sheet has), for
 * the notice on the page. Set each time the asset folders are read (game/assetFolders.ts).
 */
let problems: readonly string[] = [];
const listeners = new Set<() => void>();

export function setArtProblems(next: readonly string[]): void {
  if (next.join("\n") === problems.join("\n")) return;
  problems = next;
  for (const listener of listeners) listener();
}

export const artProblems = (): readonly string[] => problems;

export function onArtProblems(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
