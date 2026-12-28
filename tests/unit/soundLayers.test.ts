/// <reference types="node" />
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { soundFor, soundKeys } from "../../src/audio/soundFiles";
import { CUES, SIRENS, TUNES, sirenKey } from "../../src/game/sound/soundTable";
import { ARCADE_REFRESH_HZ, DEATH_BREAK_FRAMES } from "../../src/game/constants";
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

  /** When the notes of a sound that isn't a loop begin and end, in seconds. */
  const notesOf = (key: string) => {
    const sound = soundFor(key)!;
    if (sound.kind !== "sequence") throw new Error(`${key} is a loop`);
    return sound.tracks
      .flatMap((track) => track.events)
      .map(({ delaySec = 0, sweep }) => [delaySec, delaySec + sweep[sweep.length - 1][0]]);
  };

  it("the start tune's last note ends as play begins", () => {
    expect(soundFor("intro")!.timing?.durationFrames).toBe(GAME_START_FRAMES);
    const ends = Math.max(...notesOf("intro").map(([, end]) => end));
    expect(ends).toBeCloseTo(GAME_START_FRAMES / ARCADE_REFRESH_HZ, 3);
  });

  it("what belongs to a picture follows the game's speed; the siren, chomp, coin and extra life don't", () => {
    const follows = [...soundKeys()].filter((key) => {
      const { timing } = soundFor(key)!;
      return timing && timing.lockToFps !== false;
    });
    const pictures = ["death", "eat-enemy", "eat-fruit", "intro", ...Object.values(TUNES.keys)];
    expect(new Set(follows)).toEqual(new Set(pictures));
  });

  it("Nibble breaks apart on the death's first burst, is a pile on the second, then fragments", () => {
    const [, first, second] = notesOf("death");
    const heard = [first[0], second[0], second[1]].map((sec) => sec * ARCADE_REFRESH_HZ);
    DEATH_BREAK_FRAMES.forEach((frame, i) => {
      expect(Math.abs(frame - heard[i])).toBeLessThanOrEqual(0.5);
    });
    // The sound is shorter than the animation, as measured on footage of the original
    expect(second[1] * ARCADE_REFRESH_HZ).toBeLessThan(PHASE_FRAMES.DEATH_ANIM);
  });
});
