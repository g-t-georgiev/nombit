import { parseSoundAsset, type SoundAsset } from "./SoundAsset";
import type { SoundLoopAsset, SoundSequenceAsset } from "./SoundAsset";

const SOUND_DIR = "src/audio/sounds/";
const SOUND_EXT = ".sound.json";

const files = import.meta.glob("./sounds/*.sound.json", { eager: true, import: "default" });

/** Kept in dev builds when Vite runs this module again: the same sounds, changed in place. */
interface Kept {
  sounds?: Map<string, SoundAsset>;
  saved?: (sound: SoundAsset) => void;
}
const kept: Kept = (import.meta.hot?.data as Kept | undefined) ?? {};
/** The game's sounds, by their file's name without its ending. */
const sounds: Map<string, SoundAsset> = (kept.sounds ??= new Map<string, SoundAsset>());

/**
 * Puts what a sound's file says now in place of what was read before, in the same object, so
 * whoever holds the sound has the new one. Returns the sound, or null when nothing changed;
 * throws why when the file can't be used, and the sound stays as it was.
 */
function putSound(name: string, raw: unknown): SoundAsset | null {
  const read = parseSoundAsset(raw);
  const sound = sounds.get(name);
  if (!sound) {
    const added = { ...read };
    sounds.set(name, added);
    return added;
  }
  if (read.kind !== sound.kind) {
    throw new Error(`The game needs a ${sound.kind} for "${name}", and this is a ${read.kind}.`);
  }
  if (JSON.stringify(read) === JSON.stringify(sound)) return null;
  for (const key of Object.keys(sound)) delete (sound as unknown as Record<string, unknown>)[key];
  return Object.assign(sound, read);
}

for (const [path, raw] of Object.entries(files)) {
  const name = path.slice(path.lastIndexOf("/") + 1, -SOUND_EXT.length);
  if (!kept.saved) {
    putSound(name, raw);
    continue;
  }
  // A file saved while the game runs: one that can't be used leaves the others alone
  try {
    const changed = putSound(name, raw);
    if (changed) kept.saved(changed);
  } catch (error) {
    console.error(`${SOUND_DIR}${name}${SOUND_EXT}:`, error);
  }
}

/** What to do with a sound saved while the game runs (dev builds): SoundEngine plays it. */
export function onSoundSaved(listener: (sound: SoundAsset) => void): void {
  kept.saved = listener;
}

/**
 * The Studio wrote these files (paths from the repository's root): reads the sounds among them
 * again. Vite's hot update brings the same change, so whichever is second finds nothing new, and
 * a sound is heard once. Throws why a file can't be used, for the Studio to show.
 */
export async function reloadSounds(paths: string[]): Promise<void> {
  const problems: string[] = [];
  for (const path of paths) {
    if (!path.startsWith(SOUND_DIR) || !path.endsWith(SOUND_EXT)) continue;
    const response = await fetch(`/${path}`, { cache: "no-store" });
    // A file taken away: the dev server answers with the page, or not at all
    if (!response.ok || response.headers.get("Content-Type")?.includes("html")) continue;
    try {
      const changed = putSound(
        path.slice(SOUND_DIR.length, -SOUND_EXT.length),
        await response.json()
      );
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
