/// <reference types="node" />
import { existsSync, readFileSync, readdirSync } from "node:fs";
import type { SoundSequenceAsset } from "@gs2d/sound-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { SoundPlayer, type SoundAsset } from "../../src/audio/SoundPlayer";
import { onSoundSaved, reloadSounds, soundFor, soundSets } from "../../src/audio/soundFiles";
import { ARCADE_REFRESH_HZ } from "../../src/game/constants";
import { FirstIntermission } from "../../src/game/intermissions/FirstIntermission";
import { IntermissionController } from "../../src/game/intermissions/IntermissionController";
import { SECOND_INTERMISSION_SCRIPT } from "../../src/game/intermissions/SecondIntermission";
import { GameSound } from "../../src/game/sound/GameSound";
import { START_VOLUME, TUNES } from "../../src/game/sound/soundTable";
import { AudioLog, loggedEngine, settled } from "../soundLog";

/** One of the game's own sounds that is a tune or an effect, not a loop. */
const sequence = (key: string) => soundFor(key) as SoundSequenceAsset;
const tuneOf = (number: number) => sequence(TUNES.keys[number]!);

/** The game's sound on a stand-in for the page's audio, its sounds loaded. */
async function gameSound() {
  const log = new AudioLog();
  const engine = loggedEngine(log);
  const sound = new GameSound(new SoundPlayer(() => engine));
  await settled();
  /** The keys that began since the last look, and those cut off. */
  const heard = () => {
    const line = log.take() ?? "";
    return {
      began: [...line.matchAll(/play (\S+)/g)].map((m) => m[1]),
      cut: /cut ([^,]+)/.exec(line)?.[1].split(" ") ?? [],
      line,
    };
  };
  return { log, engine, sound, heard };
}

const read = (key: string, dir = "assets/sounds") =>
  JSON.parse(readFileSync(`${dir}/${key}.sound.json`, "utf8")) as SoundAsset;

/** What the dev server gives for a path; other paths aren't there. */
const served = new Map<string, unknown>();
function serve() {
  vi.stubGlobal(
    "fetch",
    vi.fn((path: string) =>
      Promise.resolve(
        served.has(path) ? Response.json(served.get(path)) : new Response("", { status: 404 })
      )
    )
  );
}
async function put(path: string, sound: unknown) {
  served.set(`/${path}`, sound);
  await reloadSounds([path]);
  await settled();
}

describe("The sound player", () => {
  it("plays only what was loaded: a wrong key is a mistake, not an address to fetch", async () => {
    const player = new SoundPlayer(() => loggedEngine(new AudioLog()));
    await player.load("coin", read("coin"));
    expect(player.play("coin")?.state).toBe("playing");
    expect(() => player.play("coins")).toThrow('"coins"');
  });

  it("off, it ends what plays and plays nothing", async () => {
    const player = new SoundPlayer(() => loggedEngine(new AudioLog()));
    await player.load("coin", read("coin"));
    const coin = player.play("coin")!;
    player.setEnabled(false);
    expect(coin.state).toBe("ended");
    expect(player.play("coin")).toBeNull();
    expect(player.wake()).toBe(false);
    player.setEnabled(true);
    expect(player.play("coin")?.state).toBe("playing");
  });

  it("asks a held clock to run, and leaves a running one alone", () => {
    const log = new AudioLog();
    const engine = loggedEngine(log);
    const unlock = vi.spyOn(engine, "unlock");
    const player = new SoundPlayer(() => engine);
    expect(player.wake()).toBe(true);
    expect(unlock).not.toHaveBeenCalled();
    log.state = "suspended";
    expect(player.wake()).toBe(true);
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(player.clock.running).toBe(false);
  });

  it("without audio (a server, a test) everything is silently nothing", async () => {
    const player = new SoundPlayer(() => null);
    await player.load("coin", read("coin"));
    player.setFrameRate(30);
    expect(player.play("coin")).toBeNull();
    expect(player.wake()).toBe(false);
    expect(player.clock).toEqual({ time: 0, running: false });
    player.stop();
  });
});

describe("The game's sound", () => {
  it("begins at its volume, and tells the engine the game's speed", async () => {
    const { engine, sound } = await gameSound();
    expect(engine.volume).toBe(START_VOLUME);
    sound.setFrameRate(30);
    expect(engine.frameRate).toBe(30);
    sound.setFrameRate(0); // a game that stands still: the engine takes no such rate
    expect(engine.frameRate).toBe(30);
  });

  it("held, the game's short sounds wait where they are; a coin's plays on", async () => {
    const { log, sound, heard } = await gameSound();
    sound.happened("NIBBLE_DIED");
    sound.happened("COIN");
    log.now += 0.1;
    heard();
    sound.hold(true);
    sound.hold(true); // told on every frame
    expect(heard().line).toBe("hold death");
    log.now += 60;
    sound.happened("FRUIT_EATEN"); // by a frame stepped by hand
    expect(heard().began).toEqual(["eat-fruit"]);
    sound.hold(false);
    expect(heard().line).toBe("go on with death");
    log.now += 1.3;
    sound.cutOff();
    expect(heard().cut).toEqual(["death"]); // it had 0.1 s left
  });

  it("stepped by hand, only what waited ends", async () => {
    const { sound, heard } = await gameSound();
    sound.happened("INTRO");
    sound.hold(true);
    heard();
    sound.stepped();
    expect(heard().cut).toEqual(["intro"]);
    sound.happened("NIBBLE_DIED");
    heard();
    sound.stepped();
    sound.hold(false);
    expect(heard().line).toBe("");
  });

  it("the chomp alternates, and leaves out one that comes too soon", async () => {
    const { log, sound, heard } = await gameSound();
    log.now = 1;
    sound.happened("DOT_EATEN");
    expect(heard().began).toEqual(["waka-wa"]);
    log.now += 0.05;
    sound.happened("DOT_EATEN");
    expect(heard().began).toEqual([]);
    log.now += 0.02;
    sound.happened("ENERGIZER_EATEN");
    expect(heard().began).toEqual(["waka-ka"]);
  });

  it("the siren changes with its state, and the same one is left alone", async () => {
    const { sound, heard } = await gameSound();
    sound.siren.follow({ kind: "NORMAL", stage: 0 });
    sound.siren.follow({ kind: "NORMAL", stage: 0 });
    expect(heard()).toMatchObject({ began: ["siren-normal-0"], cut: [] });
    sound.siren.follow({ kind: "FRIGHTENED" });
    expect(heard()).toMatchObject({ began: ["siren-frightened"], cut: ["siren-normal-0"] });
    expect(sound.siren.state).toEqual({ kind: "FRIGHTENED" });
    sound.siren.follow({ kind: "OFF" });
    expect(heard()).toMatchObject({ began: [], cut: ["siren-frightened"] });
    expect(sound.siren.state).toEqual({ kind: "OFF" });
  });
});

describe("The intermission's tune", () => {
  const tune = tuneOf(1);
  const scene = new FirstIntermission();
  const notesOf = (sound: SoundSequenceAsset) =>
    sound.tracks.flatMap((t) =>
      t.events.map((e) => ({
        voice: t.id,
        from: e.delaySec!,
        to: e.delaySec! + e.sweep.at(-1)![0],
      }))
    );
  const notes = notesOf(tune);

  it.each([
    [1, 2],
    [2, 5],
    [3, 9],
  ])("#%i is as long as its scene, on the arcade chip's three voices", (number, level) => {
    const tune = tuneOf(number);
    const scene = new IntermissionController().after(level)!;
    const notes = notesOf(tune);
    expect(scene.number).toBe(number);
    expect(tune.durationSec).toBeCloseTo(scene.frames / ARCADE_REFRESH_HZ, 2);
    expect(Math.max(...notes.map((n) => n.to))).toBeLessThan(tune.durationSec);
    expect(tune.tracks).toHaveLength(3);
    for (const { id } of tune.tracks) {
      // One note at a time in each voice
      const own = notes.filter((n) => n.voice === id).sort((a, b) => a.from - b.from);
      own.slice(1).forEach((n, i) => expect(n.from).toBeGreaterThanOrEqual(own[i].to));
    }
  });

  it("turns with the scene: a breath once Vex has left, the stomp as the giant comes on", () => {
    const enters = (who: string) =>
      Array.from({ length: scene.frames }, (_, f) => f).find((f) =>
        scene.actorsAt(f).some((a) => a.who === who)
      )! / ARCADE_REFRESH_HZ;
    // Quiet just before the second half, whose first note comes as blue Vex is on his way
    const half = tune.durationSec / 2;
    expect(notes.some((n) => n.to > half - 0.45 && n.from < half - 0.01)).toBe(false);
    expect(enters("BLUE_VEX")).toBeLessThan(half);
    // The bass's first long note of the second half
    const stomp = notes.find((n) => n.voice === "bass" && n.from > half && n.to - n.from > 0.25)!;
    expect(Math.abs(stomp.from - enters("GIANT_NIBBLE"))).toBeLessThan(0.2);
  });

  it("#2 and #3 are the same tune, with their own endings", () => {
    const opening = (n: number) =>
      tuneOf(n).tracks.map((t) => t.events.filter((e) => e.delaySec! < 5.2));
    expect(opening(2)).toEqual(opening(1));
    expect(opening(3)).toEqual(opening(1));
    // The second one falls as the flame tears, and moves with Vex's looks
    for (const { at } of SECOND_INTERMISSION_SCRIPT.looks) {
      const near = notesOf(tuneOf(2)).some((n) => Math.abs(n.from - at) < 0.05);
      expect(near, `${at}`).toBe(true);
    }
  });

  it("starts once, from the scene's place, and only again when they drift apart", async () => {
    const { log, sound, heard } = await gameSound();
    const at = (atSec: number, rate = 1) => sound.tune.follow({ number: 1, atSec, rate });
    at(0);
    expect(heard().began).toEqual(["intermission-1"]);
    for (let i = 1; i <= 60; i++) {
      log.now += 1 / 60;
      at(i / 60);
    }
    expect(heard().line).toBe(""); // in step: left alone
    at(6); // the scene jumped (a rewind, a hidden tab)
    expect(heard().line).toContain("from 6");
    sound.setFrameRate(2 * ARCADE_REFRESH_HZ);
    at(3, 2); // twice the speed: 3 s of the scene are heard in 1.5
    expect(heard().line).toContain("from 1.5");
    sound.tune.stop();
    expect(sound.tune.playing).toBeNull();
    expect(heard().cut).toEqual(["intermission-1"]);
  });

  it("goes on through other game speeds without starting again", async () => {
    const { log, sound, heard } = await gameSound();
    let atSec = 0;
    for (const rate of [1, 0.5, 2, 0.1, 1.5]) {
      sound.setFrameRate(rate * ARCADE_REFRESH_HZ);
      for (let i = 0; i < 40; i++) {
        sound.tune.follow({ number: 1, atSec, rate });
        atSec += rate / 60;
        log.now += 1 / 60;
      }
    }
    expect(heard().began).toEqual(["intermission-1"]);
  });

  it("waits for a tune that isn't read yet, and then starts it at the scene's place", async () => {
    const { log, engine, sound } = await gameSound();
    const playback = { state: "loading" as "loading" | "playing", stop() {} };
    const play = vi.spyOn(engine, "play").mockReturnValue(playback);
    const follow = (from: number, to: number) => {
      for (let i = from; i < to; i++) {
        log.now += 1 / 60;
        sound.tune.follow({ number: 1, atSec: i / 60, rate: 1 });
      }
    };
    follow(0, 60);
    expect(play).toHaveBeenCalledTimes(1);
    playback.state = "playing"; // from the start, while the scene is a second further
    follow(60, 120);
    expect(play).toHaveBeenCalledTimes(2);
    expect(play.mock.lastCall![1]!.from).toBeCloseTo(1, 1);
  });
});

describe("A sound saved while the game runs (dev builds)", () => {
  const own = (key: string) => `assets/sounds/${key}.sound.json`;
  const saved = (key: string) => ({ ...read(key), name: "Saved again" });
  const KEYS = ["coin", "siren-normal-2", "siren-eyes", "intermission-1"];

  beforeEach(serve);

  afterEach(async () => {
    onSoundSaved(() => {});
    for (const key of KEYS) await put(own(key), read(key));
    served.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("takes the place of the old one and is heard once, however often it is announced", async () => {
    const listener = vi.fn();
    onSoundSaved(listener);
    await put(own("coin"), saved("coin"));
    await put(own("coin"), saved("coin"));
    expect(sequence("coin")).toEqual(saved("coin"));
    expect(listener.mock.calls).toEqual([[{ key: "coin", set: null, sound: saved("coin") }]]);
  });

  it("says why a file can't be used and keeps the old sound; other files are not its business", async () => {
    const listener = vi.fn();
    onSoundSaved(listener);
    await expect(put(own("coin"), { ...read("coin"), tracks: "none" })).rejects.toThrow(
      own("coin")
    );
    await expect(put(own("coin"), read("siren-eyes"))).rejects.toThrow("needs a sequence");
    expect(sequence("coin")).toEqual(read("coin"));
    expect(listener).not.toHaveBeenCalled();

    vi.mocked(fetch).mockClear();
    await reloadSounds(["assets/sprites/font.sheet.json", "assets/sounds/notes.txt"]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("plays a loop for two seconds, but changes the siren that is playing", async () => {
    vi.useFakeTimers();
    const { sound, heard } = await gameSound();
    onSoundSaved((s) => sound.saved(s));
    await put(own("siren-eyes"), saved("siren-eyes"));
    expect(heard().began).toEqual(["saved"]);
    vi.advanceTimersByTime(1900);
    expect(heard().cut).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(heard().cut).toEqual(["saved"]);

    sound.siren.follow({ kind: "NORMAL", stage: 2 });
    heard();
    await put(own("siren-normal-2"), saved("siren-normal-2"));
    expect(heard()).toMatchObject({ began: ["siren-normal-2"], cut: ["siren-normal-2"] });
    vi.advanceTimersByTime(5000);
    expect(heard().line).toBe("");
  });

  it("starts the intermission's tune again in its scene, not over it", async () => {
    const { sound, heard } = await gameSound();
    onSoundSaved((s) => sound.saved(s));
    sound.tune.follow({ number: 1, atSec: 0, rate: 1 });
    heard();
    await put(own("intermission-1"), saved("intermission-1"));
    expect(heard()).toMatchObject({ began: [], cut: ["intermission-1"] });
    sound.tune.follow({ number: 1, atSec: 1, rate: 1 });
    expect(heard().line).toContain("from 1");
  });
});

describe("A skin's sounds", () => {
  const inSet = (set: string, key: string) => `skins/${set}/assets/sounds/${key}.sound.json`;
  const other = (key: string) => ({ ...read(key), name: "Another" });

  beforeEach(serve);

  afterEach(async () => {
    const paths = [...served.keys()].map((path) => path.slice(1));
    served.clear();
    await reloadSounds(paths); // files taken away
    expect(soundSets().filter((set) => set.startsWith("test-"))).toEqual([]);
    onSoundSaved(() => {});
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("those the game ships replace sounds it has, of the same kind and in the same time", () => {
    const skins = readdirSync("skins").filter((id) => existsSync(`skins/${id}/assets/sounds`));
    for (const id of skins) {
      for (const file of readdirSync(`skins/${id}/assets/sounds`)) {
        const sound = read(file.replace(".sound.json", ""), `skins/${id}/assets/sounds`);
        const own = read(sound.id);
        expect(file).toBe(`${sound.id}.sound.json`);
        expect(sound.kind, `${id}/${file}`).toBe(own.kind);
        // A picture goes with it: it lasts as many of the game's frames
        if (own.kind === "sequence" && own.timing) {
          expect(sound, `${id}/${file}`).toMatchObject({
            durationSec: own.durationSec,
            timing: own.timing,
          });
        }
      }
    }
    expect(soundSets()).toEqual(skins.sort());
  });

  it("plays a set's sounds once chosen, and the game's own for what it lacks", async () => {
    await put(inSet("test-a", "coin"), other("coin"));
    expect(soundSets()).toContain("test-a");
    const { sound, heard } = await gameSound();
    const coin = async (set: string | null) => {
      sound.chooseSet(set);
      await settled();
      sound.happened("COIN");
      return heard().line;
    };
    const own = await coin(null);
    const theirs = await coin("test-a");
    expect(sound.soundSet).toBe("test-a");
    expect(theirs).not.toBe(own);
    expect(await coin("no such set")).toBe(own);
    // Chosen one right after the other: the last one counts
    sound.chooseSet(null);
    expect(await coin("test-a")).toBe(theirs);
    sound.chooseSet("test-a");
    expect(await coin(null)).toBe(own);
  });

  it("changes the siren over, and leaves alone one that is the same in both", async () => {
    await put(inSet("test-a", "siren-normal-2"), other("siren-normal-2"));
    const { sound, heard } = await gameSound();
    const choose = async (set: string | null) => {
      sound.chooseSet(set);
      await settled();
      return heard();
    };
    expect((await choose("test-a")).line).toBe(""); // nothing was playing: nothing starts
    sound.siren.follow({ kind: "NORMAL", stage: 1 });
    heard();
    expect((await choose(null)).line).toBe("");
    sound.siren.follow({ kind: "NORMAL", stage: 2 });
    heard();
    expect(await choose("test-a")).toMatchObject({
      began: ["siren-normal-2"],
      cut: ["siren-normal-2"],
    });
    expect(sound.siren.state).toEqual({ kind: "NORMAL", stage: 2 });
  });

  it("starts an intermission's tune again in its scene when the set has another", async () => {
    await put(inSet("test-a", "intermission-1"), other("intermission-1"));
    const { sound } = await gameSound();
    const at = (number: number, atSec: number) => sound.tune.follow({ number, atSec, rate: 1 });
    at(2, 0);
    sound.chooseSet("test-a");
    await settled();
    expect(sound.tune.playing).toBe(2);
    at(1, 0);
    sound.chooseSet(null);
    await settled();
    expect(sound.tune.playing).toBeNull();
    at(1, 1);
    expect(sound.tune.playing).toBe(1);
  });

  it("says when a sound can't be played, and goes on with the old one", async () => {
    await put(inSet("test-a", "siren-eyes"), other("siren-eyes"));
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const { engine, sound, heard } = await gameSound();
    sound.siren.follow({ kind: "EYES" });
    heard();
    vi.spyOn(engine, "load").mockRejectedValueOnce(new Error("no"));
    sound.chooseSet("test-a");
    await settled();
    expect(said.mock.calls[0][0]).toContain("siren-eyes");
    expect(heard().line).toBe("");
  });

  it("says why a set's file can't be used; the game's own sound stays", async () => {
    const coin = inSet("test-a", "coin");
    await expect(put(inSet("test-a", "boing"), read("coin"))).rejects.toThrow('no sound "boing"');
    await expect(put(coin, read("siren-eyes"))).rejects.toThrow("needs a sequence");
    await expect(put(coin, {})).rejects.toThrow("skins/test-a/assets/sounds/coin");
    expect(soundSets()).not.toContain("test-a");
    expect(sequence("coin")).toEqual(read("coin"));
  });

  it("a saved set's file is heard once, or changes the siren playing if its set is chosen", async () => {
    vi.useFakeTimers();
    const { sound, heard } = await gameSound();
    onSoundSaved((s) => sound.saved(s));
    sound.chooseSet("test-a");
    sound.siren.follow({ kind: "EYES" });
    heard();
    await put(inSet("test-a", "siren-eyes"), other("siren-eyes"));
    await put(inSet("test-a", "siren-eyes"), other("siren-eyes"));
    expect(heard()).toMatchObject({ began: ["siren-eyes"], cut: ["siren-eyes"] });

    // Another set's plays over it, for two seconds
    await put(inSet("test-b", "siren-eyes"), other("siren-eyes"));
    expect(heard()).toMatchObject({ began: ["saved"], cut: [] });
    vi.advanceTimersByTime(2100);
    expect(heard().cut).toEqual(["saved"]);
  });
});
