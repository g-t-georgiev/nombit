import { parseSoundAsset, type SoundAsset } from "./SoundAsset";
import type { SoundLoopAsset, SoundSequenceAsset } from "./SoundAsset";

/** A sound's file from the repository's root: the game's own, or a sound set's (its folder). */
const SOUND_FILE = /^src\/audio\/(?:sounds|sets\/([^/]+))\/([^/]+)\.sound\.json$/;

// The game's own first: a set's sound is checked against the one it replaces
const files = {
  ...import.meta.glob("./sounds/*.sound.json", { eager: true, import: "default" }),
  ...import.meta.glob("./sets/*/*.sound.json", { eager: true, import: "default" }),
};

type Sounds = Map<string, SoundAsset>;

/** Kept in dev builds when Vite runs this module again: the same sounds, changed in place. */
interface Kept {
  sounds?: Sounds;
  sets?: Map<string, Sounds>;
  saved?: (sound: SoundAsset) => void;
}
const kept: Kept = (import.meta.hot?.data as Kept | undefined) ?? {};
/** The game's sounds, by their file's name without its ending. */
const sounds: Sounds = (kept.sounds ??= new Map<string, SoundAsset>());
/** The sound sets by name, each with only the sounds that are different in it. */
const sets: Map<string, Sounds> = (kept.sets ??= new Map<string, Sounds>());

/**
 * Puts what a sound's file says now in place of what was read before, in the same object, so
 * whoever holds the sound has the new one. Returns the sound, or null when nothing changed;
 * throws why when the file can't be used, and the sound stays as it was.
 */
function putSound(set: string | undefined, name: string, raw: unknown): SoundAsset | null {
  const read = parseSoundAsset(raw);
  const own = sounds.get(name);
  if (set !== undefined && !own) throw new Error(`The game has no sound "${name}".`);
  if (own && read.kind !== own.kind) {
    throw new Error(`The game needs a ${own.kind} for "${name}", and this is a ${read.kind}.`);
  }
  let into = sounds;
  if (set !== undefined) {
    into = sets.get(set) ?? new Map();
    sets.set(set, into);
  }
  const sound = into.get(name);
  if (!sound) {
    const added = { ...read };
    into.set(name, added);
    return added;
  }
  if (JSON.stringify(read) === JSON.stringify(sound)) return null;
  for (const key of Object.keys(sound)) delete (sound as unknown as Record<string, unknown>)[key];
  return Object.assign(sound, read);
}

/** Takes a sound out of a set: the game's own is heard again. A set left empty goes too. */
function dropFromSet(set: string, name: string): void {
  sets.get(set)?.delete(name);
  if (sets.get(set)?.size === 0) sets.delete(set);
}

const paths = new Set<string>();
for (const [file, raw] of Object.entries(files)) {
  const path = file.replace("./", "src/audio/");
  paths.add(path);
  const [, set, name] = SOUND_FILE.exec(path)!;
  try {
    const changed = putSound(set, name, raw);
    if (changed) kept.saved?.(changed);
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
    if (!paths.has(`src/audio/sets/${set}/${name}.sound.json`)) dropFromSet(set, name);
  }
}

/** The names of the sound sets there are. */
export const soundSets = (): string[] => [...sets.keys()].sort();

/** What is heard for one of the game's own sounds with a set chosen: the set's, if it has it. */
export function soundInSet<T extends SoundAsset>(own: T, set: string | null): T {
  const chosen = set === null ? undefined : sets.get(set);
  if (!chosen) return own;
  for (const [name, sound] of sounds) {
    if (sound === own) return (chosen.get(name) as T | undefined) ?? own; // the same kind: putSound
  }
  return own;
}

/** What to do with a sound saved while the game runs (dev builds): SoundEngine plays it. */
export function onSoundSaved(listener: (sound: SoundAsset) => void): void {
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
      const changed = putSound(set, name, await response.json());
      if (changed) kept.saved?.(changed);
    } catch (error) {
      problems.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (problems.length > 0) throw new Error(problems.join(" "));
}

function sequence(name: string): SoundSequenceAsset {
  const asset = sounds.get(name);
  if (asset?.kind !== "sequence") throw new Error(`The game needs a sequence sound "${name}".`);
  return asset;
}

function loop(name: string): SoundLoopAsset {
  const asset = sounds.get(name);
  if (asset?.kind !== "loop") throw new Error(`The game needs a loop sound "${name}".`);
  return asset;
}

/**
 * Validated built-in `.sound.json` data assets driving all game SFX, tunes, and siren stages.
 */
export const GAME_SOUNDS = {
  intro: sequence("intro"),
  /** The intermissions' tunes, by the intermission's number. */
  intermissions: {
    1: sequence("intermission-1"),
    2: sequence("intermission-2"),
    3: sequence("intermission-3"),
  } as Readonly<Record<number, SoundSequenceAsset | undefined>>,
  wakaWa: sequence("waka-wa"),
  wakaKa: sequence("waka-ka"),
  eatEnemy: sequence("eat-enemy"),
  eatFruit: sequence("eat-fruit"),
  death: sequence("death"),
  coin: sequence("coin"),
  extraLife: sequence("extra-life"),
  sirenNormal: [0, 1, 2, 3, 4].map((stage) =>
    loop(`siren-normal-${stage}`)
  ) as readonly SoundLoopAsset[],
  sirenFrightened: loop("siren-frightened"),
  sirenEyes: loop("siren-eyes"),
} as const;

// In dev builds a saved sound runs this module again instead of reloading the page
if (import.meta.hot) import.meta.hot.accept();
