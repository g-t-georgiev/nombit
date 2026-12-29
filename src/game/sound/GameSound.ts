import { SoundBank } from "../../audio/SoundBank";
import { SoundPlayer, type SoundAsset } from "../../audio/SoundPlayer";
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
 * The game's sound: what happens in the game goes in, and the player is told what to play. The
 * choices are in `soundTable.ts`; the player (`src/audio/`) knows nothing of the game.
 */
export class GameSound {
  public readonly siren: SirenController;
  public readonly tune: IntermissionTune;
  private readonly cues: CuePlayer;
  private readonly bank: SoundBank;

  /** The saved sound being tried out. */
  private trying: SoundAsset | null = null;

  constructor(private readonly player: SoundPlayer = new SoundPlayer()) {
    player.setVolume(START_VOLUME);
    this.cues = new CuePlayer(player);
    this.siren = new SirenController(player);
    this.tune = new IntermissionTune(player);
    this.bank = new SoundBank(player, (key) => {
      this.siren.soundChanged(key);
      this.tune.soundChanged(key);
    });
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

  /**
   * The game is held (a pause, a panel, a rewind), or goes on: its short sounds wait with it. A
   * coin's doesn't.
   */
  public hold(held: boolean): void {
    this.cues.hold(held);
  }

  /** The game is elsewhere (a rewind, a new game, a replay): the short sounds of before end. */
  public cutOff(): void {
    this.cues.cutOff();
  }

  /** The held game goes on by frames stepped by hand: the short sounds that waited end. */
  public stepped(): void {
    this.cues.stepped();
  }

  /** Ends the siren and the tune; a short sound plays out. */
  public quiet(): void {
    this.siren.stop();
    this.tune.stop();
  }

  /** How many frames the game runs a second: the sounds that belong to a picture keep to it. */
  public setFrameRate(framesPerSecond: number): void {
    this.player.setFrameRate(framesPerSecond);
  }

  /** The player's sound option, which the game's settings own (`settings.soundEnabled`). */
  public setEnabled(enabled: boolean): void {
    if (!enabled) this.quiet();
    this.player.setEnabled(enabled);
  }

  /** The sound set chosen, or null for the game's own sounds. */
  public get soundSet(): string | null {
    return this.bank.set;
  }

  /**
   * Chooses a sound set by its name (`soundSets`), or the game's own sounds (null). What a set
   * lacks, or a set there isn't, is the game's own. The siren and the intermission's tune change
   * over as soon as their other sound is ready; a short sound already playing plays out.
   */
  public chooseSet(name: string | null): void {
    this.bank.choose(name);
  }

  /**
   * Lets a sound be heard whose file was just saved (dev builds): once, a loop for two seconds.
   * The siren or the intermission's tune playing now changes to its new sound instead.
   */
  public saved({ key, sound }: SavedSound): void {
    // Taken away from its set: the game's own is heard from the next time on
    const others = this.bank.refresh(sound !== null);
    if (!sound || (others.has(key) && (this.siren.plays(key) || this.tune.plays(key)))) return;
    this.tryOut(sound).catch((error: unknown) => {
      console.error(`The sound "${key}" can't be played:`, error);
    });
  }

  private async tryOut(sound: SoundAsset): Promise<void> {
    this.trying = sound;
    await this.player.load(SAVED, sound);
    if (this.trying !== sound) return; // another was saved meanwhile
    const playback = this.player.play(SAVED, { channel: SAVED, replace: true });
    if (sound.kind === "loop") setTimeout(() => playback?.stop(), SAVED_LOOP_MS);
  }
}

/** The app's own, on the page's audio. */
const appSound = new GameSound();
if (import.meta.hot) onSoundSaved((saved) => appSound.saved(saved));

export default appSound;
