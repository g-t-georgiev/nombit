import type { SoundAsset, SoundPlayer } from "./SoundPlayer";
import { soundFor, soundKeys } from "./soundFiles";

/**
 * Keeps a player loaded with the right sound under every key: the chosen set's, or the game's own
 * where the set has none. So `player.play("coin")` is always the coin to be heard now.
 */
export class SoundBank {
  /** The sound set chosen, or null for the game's own sounds. */
  public set: string | null = null;
  private readonly loaded = new Map<string, SoundAsset>();

  constructor(
    private readonly player: SoundPlayer,
    /** The keys always played stretched to a length, which is then made ready with the sound. */
    private readonly lengths: ReadonlyMap<string, number>,
    /** Another sound is ready under a key. What plays goes on: start it again if it should change. */
    private readonly changed: (key: string) => void
  ) {
    this.refresh(false);
  }

  /** Chooses a set by its name; one there isn't is the game's own sounds. */
  public choose(set: string | null): void {
    this.set = set;
    this.refresh();
  }

  /**
   * Loads the sounds that are others now (another set, a file saved) and returns their keys.
   * `changed` is told of each once it is ready, unless `tell` is off.
   */
  public refresh(tell = true): ReadonlySet<string> {
    const others = new Set<string>();
    for (const key of soundKeys()) {
      const sound = soundFor(key, this.set)!;
      if (this.loaded.get(key) === sound) continue;
      this.loaded.set(key, sound);
      others.add(key);
      void this.load(key, sound, tell);
    }
    return others;
  }

  private async load(key: string, sound: SoundAsset, tell: boolean): Promise<void> {
    try {
      await this.player.load(key, sound);
      const seconds = this.lengths.get(key);
      if (seconds !== undefined) await this.player.prepare(key, { seconds });
      // Of two sounds loaded one after the other, only the later one counts
      if (tell && this.loaded.get(key) === sound) this.changed(key);
    } catch (error) {
      if (this.loaded.get(key) === sound) this.loaded.delete(key); // tried again next time
      console.error(`The sound "${key}" can't be played:`, error);
    }
  }
}
