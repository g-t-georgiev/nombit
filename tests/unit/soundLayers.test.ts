/// <reference types="node" />
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { SoundEngine } from "../../src/audio/SoundEngine";
import { soundFor, soundKeys } from "../../src/audio/soundFiles";
import { GameSound } from "../../src/game/sound/GameSound";
import { CUES, SIRENS, START_VOLUME, TUNES, sirenKey } from "../../src/game/sound/soundTable";
import { SIREN_STAGE_SHARE_EATEN } from "../../src/game/siren";
import { DEFAULT_FPS_BASES } from "../../src/audio/SoundAsset";

describe("The sound engine and the game are apart", () => {
  it("nothing in src/audio/ takes anything from the game", () => {
    for (const file of readdirSync("src/audio").filter((f) => f.endsWith(".ts"))) {
      const code = readFileSync(`src/audio/${file}`, "utf8");
      const from = [...code.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)].map((m) => m[1]);
      expect(
        from.filter((path) => !path.startsWith("./")),
        file
      ).toEqual([]);
    }
  });

  it("the engine itself knows no file, set or key", () => {
    const code = readFileSync("src/audio/SoundEngine.ts", "utf8");
    expect(code).not.toMatch(/soundFiles|SoundBank/);
    for (const key of soundKeys()) expect(code).not.toContain(`"${key}"`);
  });

  it("the format's frame rate is its own: 60 when a sound names none", () => {
    expect(DEFAULT_FPS_BASES).toEqual({ sim: 60, arcade: 60.606_06 });
  });
});

describe("The table of the game's sounds", () => {
  const used = [
    ...Object.values(CUES).flatMap((cue) => cue.keys),
    ...Object.values(TUNES.keys),
    ...SIRENS.NORMAL,
    SIRENS.FRIGHTENED,
    SIRENS.EYES,
  ].filter((key) => key !== undefined);

  it("uses every sound file there is, and only those", () => {
    expect([...new Set(used)].sort()).toEqual(soundKeys().sort());
    expect(used.every((key) => soundFor(key))).toBe(true);
  });

  it("has a siren for every stage; one past the last is the last", () => {
    expect(SIRENS.NORMAL).toHaveLength(SIREN_STAGE_SHARE_EATEN.length + 1);
    expect(sirenKey({ kind: "NORMAL", stage: 3 })).toBe("siren-normal-3");
    expect(sirenKey({ kind: "NORMAL", stage: 9 })).toBe("siren-normal-4");
    expect(sirenKey({ kind: "OFF" })).toBeNull();
  });

  it("the game gives the engine its volume", () => {
    const engine = new SoundEngine(() => null);
    expect(engine.getVolume()).toBe(1);
    new GameSound(engine);
    expect(engine.getVolume()).toBe(START_VOLUME);
  });
});
