import { SoundEngine, type PlayOptions } from "@gs2d/sound-engine";
import { expect, it } from "vite-plus/test";
import { SoundPlayer } from "../../src/audio/SoundPlayer";
import { soundFor, soundKeys } from "../../src/audio/soundFiles";

/** The unit tests stand in for the engine; here the real one plays every sound of the game. */
it("the shared engine plays every sound of the game, at once when it is ready", async () => {
  const player = new SoundPlayer();
  for (const key of soundKeys()) {
    await player.load(key, soundFor(key)!);
    const playback = player.play(key)!;
    expect(playback.state, key).toBe("playing");
    playback.stop();
  }
  // At a speed it isn't ready for it starts at once too, and is right a moment later
  player.setFrameRate(20);
  const tune = player.play("intermission-1", { from: 2 })!;
  expect(tune.state).toBe("playing");
  player.setEnabled(false);
  expect(tune.state).toBe("ended");
});

it("the sounds that belong to a picture last as many frames at any speed", async () => {
  const engine = new SoundEngine({ context: new AudioContext() });
  const lasts = (key: string, options?: PlayOptions) => engine.play(key, options).duration!;
  for (const key of ["intro", "death", "intermission-2", "coin", "siren-eyes"]) {
    await engine.load(key, soundFor(key)!);
  }
  const usual = { intro: lasts("intro"), death: lasts("death"), tune: lasts("intermission-2") };
  const others = [lasts("coin"), lasts("siren-eyes")];
  engine.frameRate = 60.60606 / 2;
  expect(lasts("intro")).toBeCloseTo(2 * usual.intro, 2);
  expect(lasts("death")).toBeCloseTo(2 * usual.death, 2);
  expect(lasts("intermission-2")).toBeCloseTo(2 * usual.tune, 2);
  expect([lasts("coin"), lasts("siren-eyes")]).toEqual(others);
  await engine.close();
});
