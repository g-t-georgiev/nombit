import { expect, it } from "vite-plus/test";
import { SoundPlayer } from "../../src/audio/SoundPlayer";
import { soundFor, soundKeys } from "../../src/audio/soundFiles";
import { STRETCHED } from "../../src/game/sound/soundTable";

/** The unit tests stand in for the engine; here the real one plays every sound of the game. */
it("the shared engine plays every sound of the game, at once when it is ready", async () => {
  const player = new SoundPlayer();
  for (const key of soundKeys()) {
    const sound = soundFor(key)!;
    await player.load(key, sound);
    const playback = player.play(key)!;
    expect(playback.state, key).toBe("playing");
    playback.stop();
  }
  for (const [key, seconds] of STRETCHED) {
    await player.prepare(key, { seconds });
    expect(player.play(key, { seconds })!.state).toBe("playing");
  }
  // At another speed: a moment later, unless it was made ready
  const late = player.play("intermission-1", { rate: 0.5, from: 2 })!;
  expect([late.state, late.position]).toEqual(["loading", null]);
  await expect.poll(() => late.state).toBe("playing");
  await player.prepare("intermission-1", { rate: 2 });
  expect(player.play("intermission-1", { rate: 2 })!.state).toBe("playing");
  player.setEnabled(false);
  expect(late.state).toBe("ended");
});
