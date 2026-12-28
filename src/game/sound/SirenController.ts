import type { SoundPlayer } from "../../audio/SoundPlayer";
import type { SirenState } from "../simEvents";
import { SIRENS, sirenKey } from "./soundTable";

/** Keeps the background siren the one the game wants (`siren.ts` says which that is). */
export class SirenController {
  private playing: { key: string; state: SirenState } | null = null;

  constructor(private readonly player: SoundPlayer) {}

  /** The siren playing now (for tests and debugging). */
  public get state(): SirenState {
    return this.playing?.state ?? { kind: "OFF" };
  }

  /** Called every frame: switches at once to another siren, and leaves the same one alone. */
  public follow(state: SirenState): void {
    const key = sirenKey(state);
    if (key === null) return this.stop();
    if (!this.player.wake() || key === this.playing?.key) return;
    this.start(key, state);
  }

  public stop(): void {
    this.playing = null;
    this.player.stop(SIRENS.channel);
  }

  /** Whether the siren playing is the sound under this key. */
  public plays(key: string): boolean {
    return this.playing?.key === key;
  }

  /** Another sound is ready under a key: starts the siren again if it is its. */
  public soundChanged(key: string): void {
    if (this.playing?.key === key) this.start(key, this.playing.state);
  }

  private start(key: string, state: SirenState): void {
    const playback = this.player.play(key, { channel: SIRENS.channel, replace: true });
    this.playing = playback && { key, state };
  }
}
