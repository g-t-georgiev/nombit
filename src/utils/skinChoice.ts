import { PREF_SKIN, loadPreference, savePreference } from "./preferences";

/** The part of the page's address that names a skin: `?skin=moss`. */
const PARAMETER = "skin";

/**
 * The skin to open the page with: the one in its address, for this visit, else the one last
 * chosen in Options. An id there is no skin for doesn't count. Null: the game's own look.
 */
export function skinToOpen(has: (id: string) => boolean): string | null {
  const inAddress = new URLSearchParams(location.search).get(PARAMETER);
  const saved = loadPreference<string>(PREF_SKIN);
  return [inAddress, saved].find((id) => typeof id === "string" && has(id)) ?? null;
}

/** Keeps a choice made in Options: in this browser, and in the address, so that it can be shared. */
export function keepSkin(id: string | null): void {
  savePreference(PREF_SKIN, id);
  const url = new URL(location.href);
  if (id === null) url.searchParams.delete(PARAMETER);
  else url.searchParams.set(PARAMETER, id);
  history.replaceState(null, "", url);
}
