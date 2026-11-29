import { ACTIONS, type Action } from "./actions";
import { loadPreference, savePreference } from "../utils/preferences";

/**
 * The keyboard's bindings: the keys of each action (any number, usually one or two). Saved in
 * this browser; every action can be remapped except Back's Escape, which every panel needs.
 */
export type KeyBindings = Record<Action, string[]>;

export const DEFAULT_KEYS: KeyBindings = {
  UP: ["ArrowUp", "w"],
  DOWN: ["ArrowDown", "s"],
  LEFT: ["ArrowLeft", "a"],
  RIGHT: ["ArrowRight", "d"],
  CONFIRM: ["Enter"],
  BACK: ["Escape"],
  START_1P: ["1"],
  START_2P: ["2"],
  COIN: ["5"],
  PAUSE: [" "],
  TURBO: ["t"],
  LEARN: ["l"],
  PRACTICE: ["p"],
  OPTIONS: [],
  REWIND: ["r"],
};

/**
 * Keys that can't be bound: Escape (Back, fixed), Tab (moving through a page), and the dev
 * builds' F1, `.` and `>` (debug overlay, frame stepping).
 */
export const RESERVED_KEYS = new Set(["Escape", "Tab", "F1", ".", ">"]);

const PREF_KEYS = "game.controls.keys";
/** Before actions: the movement keys alone, two per direction. Read once, into the above. */
const PREF_OLD_MOVE_KEYS = "game.keyBindings";

/** Single characters compare case-insensitively (W = w); named keys as they are. */
export function normalizeKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}

export function actionForKey(bindings: KeyBindings, key: string): Action | null {
  const k = normalizeKey(key);
  for (const action of ACTIONS) if (bindings[action].includes(k)) return action;
  return null;
}

/**
 * Adds `key` to `action`. A key bound elsewhere moves here, so one key never means two actions.
 * Reserved keys are refused (returns null). The bindings given are left as they are.
 */
export function bindKey(bindings: KeyBindings, action: Action, key: string): KeyBindings | null {
  if (RESERVED_KEYS.has(key)) return null;
  const k = normalizeKey(key);
  const next = cloneKeys(bindings);
  for (const a of ACTIONS) next[a] = next[a].filter((b) => b !== k);
  next[action].push(k);
  return next;
}

/** Removes `key` from `action` (Back keeps its Escape). */
export function unbindKey(bindings: KeyBindings, action: Action, key: string): KeyBindings {
  const next = cloneKeys(bindings);
  if (!(action === "BACK" && key === "Escape"))
    next[action] = next[action].filter((b) => b !== key);
  return next;
}

export function cloneKeys(bindings: KeyBindings): KeyBindings {
  const next = {} as KeyBindings;
  for (const a of ACTIONS) next[a] = [...bindings[a]];
  return next;
}

/**
 * The saved bindings: every action read, an action missing or damaged gets its defaults (and
 * Back always has Escape). Movement keys saved before actions existed are kept.
 */
export function loadKeys(): KeyBindings {
  const saved = loadPreference<Partial<Record<Action, unknown>>>(PREF_KEYS);
  const next = cloneKeys(DEFAULT_KEYS);
  if (saved) {
    for (const a of ACTIONS) {
      const keys = saved[a];
      if (Array.isArray(keys) && keys.every((k) => typeof k === "string")) {
        next[a] = keys.filter((k) => k !== "");
      }
    }
  } else {
    const old = loadPreference<Record<string, unknown>>(PREF_OLD_MOVE_KEYS);
    for (const a of ["UP", "DOWN", "LEFT", "RIGHT"] as const) {
      const keys = old?.[a];
      if (Array.isArray(keys) && keys.every((k) => typeof k === "string")) {
        next[a] = keys.filter((k) => k !== "");
      }
    }
  }
  if (!next.BACK.includes("Escape")) next.BACK.unshift("Escape");
  return next;
}

export function saveKeys(bindings: KeyBindings): void {
  savePreference(PREF_KEYS, bindings);
}

/** How a key is shown in the options. */
export function keyLabel(key: string): string {
  const names: Record<string, string> = {
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    " ": "Space",
  };
  return names[key] ?? (key.length === 1 ? key.toUpperCase() : key);
}
