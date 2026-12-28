/// <reference types="node" />
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { soundFor, soundKeys } from "../../src/audio/soundFiles";
import { CUES, SIRENS, TUNES, sirenKey } from "../../src/game/sound/soundTable";
import { ARCADE_REFRESH_HZ } from "../../src/game/constants";
import { GAME_START_FRAMES, PHASE_FRAMES } from "../../src/game/RoundSequencer";
import { SIREN_STAGE_SHARE_EATEN } from "../../src/game/siren";

describe("The sound player and the game are apart", () => {
  it("nothing in src/audio/ takes anything from the game", () => {
    for (const file of readdirSync("src/audio").filter((f) => f.endsWith(".ts"))) {
      const code = readFileSync(`src/audio/${file}`, "utf8");
      const from = [...code.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)].map((m) => m[1]);
      expect(
        from.filter((path) => !path.startsWith("./") && path !== "@gs2d/sound-engine"),
        file
      ).toEqual([]);
    }
  });

  it("the player itself knows no file, set or key", () => {
    const code = readFileSync("src/audio/SoundPlayer.ts", "utf8");
    expect(code).not.toMatch(/soundFiles|SoundBank/);
    for (const key of soundKeys()) expect(code).not.toContain(`= "${key}"`);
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

  it("the start tune and the death last as long as what is seen with them", () => {
    for (const [key, frames] of [
      ["intro", GAME_START_FRAMES],
      ["death", PHASE_FRAMES.DEATH_ANIM],
    ] as const) {
      const sound = soundFor(key)!;
      if (sound.kind !== "sequence") throw new Error(`${key} is a loop`);
      expect(sound.timing?.durationFrames, key).toBe(frames);
      expect(sound.durationSec, key).toBeCloseTo(frames / ARCADE_REFRESH_HZ, 3);
      const ends = sound.tracks.flatMap((track) =>
        track.events.map(({ delaySec = 0, sweep }) => delaySec + sweep[sweep.length - 1][0])
      );
      // Its last note ends with the picture, and not after it
      const gap = sound.durationSec - Math.max(...ends);
      expect(gap, key).toBeGreaterThanOrEqual(-0.001);
      expect(gap, key).toBeLessThan(0.03);
    }
  });
});
