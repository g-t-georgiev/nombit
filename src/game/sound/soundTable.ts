import { soundFor } from "../../audio/soundFiles";
import type { SimEvent, SirenState } from "../simEvents";

/**
 * Which sound is for what: the whole choice of the game's sounds, as data. A key is the name of a
 * file in `src/audio/sounds/` (or a sound set's); a channel is what a sound shares with those it
 * may replace. The sounds of the original (sirens, chomp, eating, death, extra life) were measured
 * on footage of it; the start tune and the intermissions' are our own.
 *
 * Whether a sound follows the game's speed is in its file: the start tune, the death, an enemy or
 * a fruit eaten and the intermissions' tunes belong to a picture shown for some of the game's
 * frames, and have a `timing` in them.
 */

/** A short sound for something that happens. */
export interface Cue {
  /** Played in turn, one each time. */
  keys: readonly [string, ...string[]];
  channel: string;
  /** Whether it cuts off what still plays on its channel. */
  replace: boolean;
  /** Not again within this long, in seconds of the audio's clock. */
  minGapSec?: number;
}

/** What can be heard once: the simulation's events, and a coin (the cabinet's, not the game's). */
export type SoundEvent = SimEvent["type"] | "COIN";

/** One half of the chomp per dot: falling ("wa"), then rising ("ka"). With turbo, no pile-up. */
const CHOMP: Cue = {
  keys: ["waka-wa", "waka-ka"],
  channel: "waka",
  replace: false,
  minGapSec: 0.06,
};

export const CUES: Partial<Record<SoundEvent, Cue>> = {
  DOT_EATEN: CHOMP,
  ENERGIZER_EATEN: CHOMP,
  ENEMY_EATEN: { keys: ["eat-enemy"], channel: "eat-enemy", replace: false },
  FRUIT_EATEN: { keys: ["eat-fruit"], channel: "eat-fruit", replace: false },
  EXTRA_LIFE: { keys: ["extra-life"], channel: "extra-life", replace: true },
  NIBBLE_DIED: { keys: ["death"], channel: "death", replace: true },
  /** A new start cuts off a tune still playing. */
  INTRO: { keys: ["intro"], channel: "intro", replace: true },
  COIN: { keys: ["coin"], channel: "coin", replace: false },
};

/** The channels of the short sounds that belong to the game: all but the coin's, the cabinet's. */
export const GAME_CHANNELS: ReadonlySet<string> = new Set(
  Object.values(CUES)
    .filter((cue) => cue !== CUES.COIN)
    .map((cue) => cue.channel)
);

/** The background siren, a loop; the normal one by stage (`siren.ts`). */
export const SIRENS = {
  channel: "siren",
  NORMAL: [
    "siren-normal-0",
    "siren-normal-1",
    "siren-normal-2",
    "siren-normal-3",
    "siren-normal-4",
  ],
  FRIGHTENED: "siren-frightened",
  EYES: "siren-eyes",
} as const;

/** The key of the siren for a state; null for none. A stage past the last is the last. */
export function sirenKey(state: SirenState): string | null {
  if (state.kind === "OFF") return null;
  if (state.kind !== "NORMAL") return SIRENS[state.kind];
  return SIRENS.NORMAL[Math.max(0, Math.min(SIRENS.NORMAL.length - 1, state.stage))];
}

/** The intermissions' tunes, by the intermission's number. */
export const TUNES = {
  channel: "intermission",
  keys: { 1: "intermission-1", 2: "intermission-2", 3: "intermission-3" } as Readonly<
    Record<number, string | undefined>
  >,
} as const;

/** The volume the game starts with. */
export const START_VOLUME = 0.5;

// The game can't do without its sounds: say so when it starts, not when one is first needed
function need(kind: "sequence" | "loop", keys: Iterable<string | undefined>): void {
  for (const key of keys) {
    if (key !== undefined && soundFor(key)?.kind !== kind) {
      throw new Error(`The game needs a ${kind} sound "${key}".`);
    }
  }
}
need(
  "sequence",
  Object.values(CUES).flatMap((cue) => cue.keys)
);
need("sequence", Object.values(TUNES.keys));
need("loop", [...SIRENS.NORMAL, SIRENS.FRIGHTENED, SIRENS.EYES]);
