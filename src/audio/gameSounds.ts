import coinJson from "./sounds/coin.sound.json";
import deathJson from "./sounds/death.sound.json";
import eatFruitJson from "./sounds/eat-fruit.sound.json";
import eatEnemyJson from "./sounds/eat-enemy.sound.json";
import extraLifeJson from "./sounds/extra-life.sound.json";
import intermission1Json from "./sounds/intermission-1.sound.json";
import introJson from "./sounds/intro.sound.json";
import sirenEyesJson from "./sounds/siren-eyes.sound.json";
import sirenFrightenedJson from "./sounds/siren-frightened.sound.json";
import sirenNormal0Json from "./sounds/siren-normal-0.sound.json";
import sirenNormal1Json from "./sounds/siren-normal-1.sound.json";
import sirenNormal2Json from "./sounds/siren-normal-2.sound.json";
import sirenNormal3Json from "./sounds/siren-normal-3.sound.json";
import sirenNormal4Json from "./sounds/siren-normal-4.sound.json";
import wakaKaJson from "./sounds/waka-ka.sound.json";
import wakaWaJson from "./sounds/waka-wa.sound.json";
import { parseSoundAsset, type SoundLoopAsset, type SoundSequenceAsset } from "./SoundAsset";

function asSequence(raw: unknown): SoundSequenceAsset {
  const asset = parseSoundAsset(raw);
  if (asset.kind !== "sequence") {
    throw new Error(`Expected sequence SoundAsset for '${asset.id}', got '${asset.kind}'.`);
  }
  return asset;
}

function asLoop(raw: unknown): SoundLoopAsset {
  const asset = parseSoundAsset(raw);
  if (asset.kind !== "loop") {
    throw new Error(`Expected loop SoundAsset for '${asset.id}', got '${asset.kind}'.`);
  }
  return asset;
}

/**
 * Validated built-in `.sound.json` data assets driving all game SFX, tunes, and siren stages.
 */
export const GAME_SOUNDS = {
  intro: asSequence(introJson),
  /** The intermissions' tunes, by the intermission's number. */
  intermissions: { 1: asSequence(intermission1Json) } as Readonly<
    Record<number, SoundSequenceAsset | undefined>
  >,
  wakaWa: asSequence(wakaWaJson),
  wakaKa: asSequence(wakaKaJson),
  eatEnemy: asSequence(eatEnemyJson),
  eatFruit: asSequence(eatFruitJson),
  death: asSequence(deathJson),
  coin: asSequence(coinJson),
  extraLife: asSequence(extraLifeJson),
  sirenNormal: [
    asLoop(sirenNormal0Json),
    asLoop(sirenNormal1Json),
    asLoop(sirenNormal2Json),
    asLoop(sirenNormal3Json),
    asLoop(sirenNormal4Json),
  ] as readonly SoundLoopAsset[],
  sirenFrightened: asLoop(sirenFrightenedJson),
  sirenEyes: asLoop(sirenEyesJson),
} as const;
