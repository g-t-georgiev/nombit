import { SoundBank } from "../../audio/SoundBank";
import { SoundEngine } from "../../audio/SoundEngine";
import { onSoundSaved, type SavedSound } from "../../audio/soundFiles";
import type { SirenState } from "../simEvents";
import { CuePlayer } from "./CuePlayer";
import { IntermissionTune, type TunePlace } from "./IntermissionTune";
import { SirenController } from "./SirenController";
import { START_VOLUME, type SoundEvent } from "./soundTable";

/** The key and channel a saved sound is tried out on, and how long a loop is heard. */
const SAVED = "saved";
const SAVED_LOOP_MS = 2000;

/**
 * The game's sound: what happens in the game goes in, and the engine is told what to play. The
 * choices are in `soundTable.ts`; the engine (`src/audio/`) knows nothing of the game.
 */
export class GameSound {
  public readonly siren: SirenController;
  public readonly tune: IntermissionTune;
  private readonly cues: CuePlayer;
  private readonly bank: SoundBank;

  constructor(private readonly engine: SoundEngine = new SoundEngine()) {
    engine.setVolume(START_VOLUME);
    this.bank = new SoundBank(engine);
    this.cues = new CuePlayer(engine);
    this.siren = new SirenController(engine);
    this.tune = new IntermissionTune(engine);
  }

  /** Something happened: plays its sound, if it has one. */
  public happened(event: SoundEvent): void {
    this.cues.play(event);
  }

  /** What goes on in the background this frame: the siren, and an intermission's tune. */
  public follow(siren: SirenState, tune: TunePlace | null): void {
    this.siren.follow(siren);
    this.tune.follow(tune);
  }

  /** Ends the siren and the tune; a short sound plays out. */
  public quiet(): void {
    this.siren.stop();
    this.tune.stop();
  }

  /** The player's sound option, which the game's settings own (`settings.soundEnabled`). */
  public setEnabled(enabled: boolean): void {
    if (!enabled) this.quiet();
    this.engine.setEnabled(enabled);
  }

  /** The sound set chosen, or null for the game's own sounds. */
  public get soundSet(): string | null {
    return this.bank.set;
  }

  /**
   * Chooses a sound set by its name (`soundSets`), or the game's own sounds (null). What a set
   * lacks, or a set there isn't, is the game's own. The siren and the intermission's tune change
   * over at once if theirs is another now; a short sound already playing plays out.
   */
  public chooseSet(name: string | null): void {
    const changed = this.bank.choose(name);
    this.siren.soundsChanged(changed);
    this.tune.soundsChanged(changed);
  }

  /**
   * Lets a sound be heard whose file was just saved (dev builds): once, a loop for two seconds.
   * The siren or the intermission's tune playing now changes to its new sound instead.
   */
  public saved({ sound }: SavedSound): void {
    const changed = this.bank.refresh();
    if (!sound) return; // taken away from its set: the game's own is heard from the next time on
    if (this.siren.soundsChanged(changed) || this.tune.soundsChanged(changed)) return;
    this.engine.load(SAVED, sound);
    const { stop } = this.engine.play(SAVED, { replace: true });
    if (sound.kind === "loop") setTimeout(stop, SAVED_LOOP_MS);
  }
}

/** The app's own, on the page's audio. */
const appSound = new GameSound();
if (import.meta.hot) onSoundSaved((saved) => appSound.saved(saved));

export default appSound;
