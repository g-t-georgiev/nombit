import type { SoundEngine } from "./SoundEngine";
import type { SoundAsset } from "./SoundAsset";
import { soundFor, soundKeys } from "./soundFiles";

/**
 * Keeps an engine loaded with the right sound under every key: the chosen set's, or the game's own
 * where the set has none. So `engine.play("coin")` is always the coin to be heard now.
 */
export class SoundBank {
  /** The sound set chosen, or null for the game's own sounds. */
  public set: string | null = null;
  private readonly loaded = new Map<string, SoundAsset>();

  constructor(private readonly engine: SoundEngine) {
    this.refresh();
  }

  /** Chooses a set by its name; one there isn't is the game's own sounds. See `refresh`. */
  public choose(set: string | null): ReadonlySet<string> {
    this.set = set;
    return this.refresh();
  }

  /**
   * Loads the sounds that are others now (another set, a file saved) and returns their keys. What
   * plays already goes on: whether to start it again is for whoever plays it.
   */
  public refresh(): ReadonlySet<string> {
    const changed = new Set<string>();
    for (const key of soundKeys()) {
      const sound = soundFor(key, this.set)!;
      if (this.loaded.get(key) === sound) continue;
      this.loaded.set(key, sound);
      this.engine.load(key, sound);
      changed.add(key);
    }
    return changed;
  }
}
