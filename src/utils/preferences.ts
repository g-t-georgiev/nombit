/**
 * Per-player preferences kept in this browser (rules preset, joystick feel). Storage can be
 * missing or blocked (private windows, previews): every read and write is guarded, and the game
 * falls back to its defaults.
 */
export const PREF_PRESET = "game.rulesPreset";
export const PREF_RELEASE = "game.releaseClearsBuffer";
export const PREF_REDUCED_FLASH = "game.reducedFlash";
export const PREF_COLORBLIND = "game.colorblindPalette";
/** Coin mode (credits, the start screen) instead of free play. */
export const PREF_COIN_MODE = "game.coinMode";
/** The maze chosen in Options (LevelLibrary.choiceOf: "classic" is the one played by default). */
export const PREF_MAZE = "game.maze";
/** The skin chosen in Options (its id), or null for the game's own look and sounds. */
export const PREF_SKIN = "game.skin";

export function loadPreference<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export function savePreference(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable: the choice lasts until the page is closed
  }
}
