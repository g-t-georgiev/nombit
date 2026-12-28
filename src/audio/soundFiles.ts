import { parseSoundAsset, type SoundAsset } from "@gs2d/sound-engine";

/**
 * The sound files there are, by key: a file's name without its ending ("coin"). The game's own
 * are in `sounds/`; a skin's are in its own folder (`skins/<id>/sounds/`), a sound set with other
 * sounds under the same keys, named by the skin's id.
 * What each is for is the game's business (`game/sound/soundTable.ts`).
 */

/** A sound's file from the repository's root: the game's own, or a skin's (its id). */
const SOUND_FILE = /^(?:src\/audio|skins\/([^/]+))\/sounds\/([^/]+)\.sound\.json$/;

// The game's own first: a set's sound is checked against the one it replaces
const files = {
  ...import.meta.glob("./sounds/*.sound.json", { eager: true, import: "default" }),
  ...import.meta.glob("/skins/*/sounds/*.sound.json", { eager: true, import: "default" }),
};

type Sounds = Map<string, SoundAsset>;

/** A sound's file was saved while the game runs (dev builds), or a set's taken away (null). */
export interface SavedSound {
  key: string;
  /** The set it belongs to, or null for the game's own. */
  set: string | null;
  sound: SoundAsset | null;
}

/** Kept in dev builds when Vite runs this module again. */
interface Kept {
  sounds?: Sounds;
  sets?: Map<string, Sounds>;
  saved?: (saved: SavedSound) => void;
}
const kept: Kept = (import.meta.hot?.data as Kept | undefined) ?? {};
/** The game's own sounds, by key. */
const sounds: Sounds = (kept.sounds ??= new Map<string, SoundAsset>());
/** The sound sets by name, each with only the sounds that are different in it. */
const sets: Map<string, Sounds> = (kept.sets ??= new Map<string, Sounds>());

/**
 * Puts what a sound's file says now in place of what was read before, and tells who listens when
 * it is another sound. Throws why when the file can't be used, and the sound stays as it was.
 */
function putSound(set: string | undefined, key: string, raw: unknown): void {
  const read = parseSoundAsset(raw);
  const own = sounds.get(key);
  if (set !== undefined && !own) throw new Error(`The game has no sound "${key}".`);
  if (own && read.kind !== own.kind) {
    throw new Error(`The game needs a ${own.kind} for "${key}", and this is a ${read.kind}.`);
  }
  let into = sounds;
  if (set !== undefined) {
    into = sets.get(set) ?? new Map();
    sets.set(set, into);
  }
  if (JSON.stringify(read) === JSON.stringify(into.get(key))) return;
  into.set(key, read);
  kept.saved?.({ key, set: set ?? null, sound: read });
}

/** Takes a sound out of a set: the game's own is heard again. A set left empty goes too. */
function dropFromSet(set: string, key: string): void {
  if (!sets.get(set)?.delete(key)) return;
  if (sets.get(set)?.size === 0) sets.delete(set);
  kept.saved?.({ key, set, sound: null });
}

const paths = new Set<string>();
for (const [file, raw] of Object.entries(files)) {
  const path = file.startsWith("./") ? file.replace("./", "src/audio/") : file.slice(1);
  paths.add(path);
  const [, set, name] = SOUND_FILE.exec(path)!;
  try {
    putSound(set, name, raw);
  } catch (error) {
    // The game can't do without its own sounds when it starts. A set's that can't be used, or
    // any saved while the game runs, leaves the others alone
    if (set === undefined && !kept.saved) throw error;
    console.error(`${path}:`, error);
  }
}
// Run again after a set's file was taken away
for (const [set, own] of sets) {
  for (const name of own.keys()) {
    if (!paths.has(`skins/${set}/sounds/${name}.sound.json`)) dropFromSet(set, name);
  }
}

/** The names of the sound sets there are. */
export const soundSets = (): string[] => [...sets.keys()].sort();

/** The keys of the game's sounds. */
export const soundKeys = (): string[] => [...sounds.keys()];

/** The sound under a key: a set's, if one is given and has it, or else the game's own. */
export function soundFor(key: string, set: string | null = null): SoundAsset | undefined {
  return (set === null ? undefined : sets.get(set)?.get(key)) ?? sounds.get(key);
}

/** What to do with a sound saved while the game runs (dev builds): the game plays it. */
export function onSoundSaved(listener: (saved: SavedSound) => void): void {
  kept.saved = listener;
}

/**
 * The Studio wrote these files (paths from the repository's root): reads the sounds among them
 * again, the sets' too. Vite's hot update brings the same change, so whichever is second finds
 * nothing new, and a sound is heard once. Throws why a file can't be used, for the Studio to show.
 */
export async function reloadSounds(paths: string[]): Promise<void> {
  const problems: string[] = [];
  for (const path of paths) {
    const match = SOUND_FILE.exec(path);
    if (!match) continue;
    const [, set, name] = match;
    const response = await fetch(`/${path}`, { cache: "no-store" });
    // A file taken away: the dev server answers with the page, or not at all
    if (!response.ok || response.headers.get("Content-Type")?.includes("html")) {
      if (set !== undefined) dropFromSet(set, name);
      continue;
    }
    try {
      putSound(set, name, await response.json());
    } catch (error) {
      problems.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (problems.length > 0) throw new Error(problems.join(" "));
}

// In dev builds a saved sound runs this module again instead of reloading the page
if (import.meta.hot) import.meta.hot.accept();
