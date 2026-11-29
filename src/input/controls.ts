import { useSyncExternalStore } from "react";
import { type KeyBindings, DEFAULT_KEYS, cloneKeys, loadKeys, saveKeys } from "./keyboard";
import {
  type PadBindings,
  type PadSnapshot,
  type SavedPads,
  PadReader,
  loadPads,
  padBindingsFor,
  padModelKey,
  savePads,
} from "./gamepad";
import { loadPreference, savePreference } from "../utils/preferences";

const PREF_PAD_PER_PLAYER = "game.controls.padPerPlayer";

/**
 * The controls in one place: the keyboard's bindings, each controller model's, and whether each
 * player has their own pad. Saved in this browser. The game's input reads it every event; the
 * Options panel changes it. While the panel binds by pressing (`capturing`), the game ignores
 * the pads, so the press only binds.
 */
export class Controls {
  public keys: KeyBindings;
  public pads: SavedPads;
  /**
   * Two-player games: the first pad steers for player one, the second for player two. Off (the
   * default), any pad steers whoever is playing, as turns allow.
   */
  public padPerPlayer: boolean;
  public capturing = false;
  public readonly reader = new PadReader();
  private listeners = new Set<() => void>();
  private version = 0;

  constructor(load = true) {
    this.keys = load ? loadKeys() : cloneKeys(DEFAULT_KEYS);
    this.pads = load ? loadPads() : {};
    this.padPerPlayer = load ? loadPreference<boolean>(PREF_PAD_PER_PLAYER) === true : false;
  }

  /** Reads everything again from this browser's storage (when the page mounts). */
  public reload(): void {
    this.keys = loadKeys();
    this.pads = loadPads();
    this.padPerPlayer = loadPreference<boolean>(PREF_PAD_PER_PLAYER) === true;
    this.capturing = false;
    this.changed();
  }

  public bindingsOf = (pad: Pick<PadSnapshot, "id" | "mapping">): PadBindings =>
    padBindingsFor(pad, this.pads);

  public setKeys(keys: KeyBindings): void {
    this.keys = keys;
    saveKeys(keys);
    this.changed();
  }

  /** Saves a controller model's bindings; null goes back to its built-in profile. */
  public setPad(pad: Pick<PadSnapshot, "id" | "mapping">, bindings: PadBindings | null): void {
    const pads = { ...this.pads };
    if (bindings) pads[padModelKey(pad)] = bindings;
    else delete pads[padModelKey(pad)];
    this.pads = pads;
    savePads(pads);
    this.changed();
  }

  public setPadPerPlayer(on: boolean): void {
    this.padPerPlayer = on;
    savePreference(PREF_PAD_PER_PLAYER, on);
    this.changed();
  }

  public setCapturing(on: boolean): void {
    this.capturing = on;
    this.changed();
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  public getVersion = (): number => this.version;

  private changed(): void {
    this.version++;
    for (const l of this.listeners) l();
  }
}

/** The page's controls. */
export const controls = new Controls();

/** Re-renders a component when the controls change; returns them. */
export function useControls(): Controls {
  useSyncExternalStore(controls.subscribe, controls.getVersion);
  return controls;
}
