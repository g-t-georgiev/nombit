/// <reference types="node" />
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ARCADE_REFRESH_HZ, SIM_FPS } from "../../src/game/constants";
import {
  onSoundSaved,
  reloadSounds,
  soundFor,
  soundSets,
  type SavedSound,
} from "../../src/audio/soundFiles";
import { GameSound } from "../../src/game/sound/GameSound";
import { SIRENS, TUNES } from "../../src/game/sound/soundTable";
import { IntermissionController } from "../../src/game/intermissions/IntermissionController";
import { SECOND_INTERMISSION_SCRIPT } from "../../src/game/intermissions/SecondIntermission";
import { FirstIntermission } from "../../src/game/intermissions/FirstIntermission";
import {
  BUILTIN_WAVES,
  SoundAssetModel,
  SoundEngine,
  isSoundAsset,
  parseSoundAsset,
  resolveLoopTiming,
  resolveSequenceTimeScale,
  validateSoundAsset,
  type SoundLoopAsset,
  type SoundSequenceAsset,
} from "../../src/audio/SoundEngine";

/** One of the game's own sounds that is a tune or an effect, not a loop. */
const sequence = (key: string) => soundFor(key) as SoundSequenceAsset;
const tuneOf = (number: number) => sequence(TUNES.keys[number]!);

interface RecordedOsc {
  type: OscillatorType;
  wave: PeriodicWave | null;
  freqSet: Array<{ value: number; time: number }>;
  freqRamps: Array<{ value: number; time: number }>;
  startedAt: number[];
  stoppedAt: number[];
  stoppedCount: number;
  disconnectedCount: number;
  onended: (() => void) | null;
}

interface RecordedGain {
  gainSet: Array<{ value: number; time: number }>;
  gainRamps: Array<{ value: number; time: number }>;
  disconnectedCount: number;
}

function createMockAudioContext() {
  const oscs: RecordedOsc[] = [];
  const gains: RecordedGain[] = [];
  const periodicWaves: PeriodicWave[] = [];
  let now = 10;

  const ctx = {
    get currentTime() {
      return now;
    },
    state: "running" as AudioContextState,
    destination: {} as AudioDestinationNode,
    resume: vi.fn(() => Promise.resolve()),
    createPeriodicWave: vi.fn((real: Float32Array, imag: Float32Array) => {
      const wave = { real, imag } as unknown as PeriodicWave;
      periodicWaves.push(wave);
      return wave;
    }),
    createGain: vi.fn(() => {
      const rec: RecordedGain = {
        gainSet: [],
        gainRamps: [],
        disconnectedCount: 0,
      };
      gains.push(rec);
      const gainParam = {
        setValueAtTime: (value: number, time: number) => {
          rec.gainSet.push({ value, time });
        },
        linearRampToValueAtTime: (value: number, time: number) => {
          rec.gainRamps.push({ value, time });
        },
      };
      return {
        gain: gainParam,
        connect: vi.fn(),
        disconnect: vi.fn(() => {
          rec.disconnectedCount++;
        }),
      } as unknown as GainNode;
    }),
    createOscillator: vi.fn(() => {
      const rec: RecordedOsc = {
        type: "sine",
        wave: null,
        freqSet: [],
        freqRamps: [],
        startedAt: [],
        stoppedAt: [],
        stoppedCount: 0,
        disconnectedCount: 0,
        onended: null,
      };
      oscs.push(rec);
      const osc = {
        get type() {
          return rec.type;
        },
        set type(value: OscillatorType) {
          rec.type = value;
        },
        frequency: {
          setValueAtTime: (value: number, time: number) => {
            rec.freqSet.push({ value, time });
          },
          linearRampToValueAtTime: (value: number, time: number) => {
            rec.freqRamps.push({ value, time });
          },
        },
        setPeriodicWave: (wave: PeriodicWave) => {
          rec.wave = wave;
        },
        connect: vi.fn(),
        disconnect: vi.fn(() => {
          rec.disconnectedCount++;
        }),
        start: (when = 0) => {
          rec.startedAt.push(when);
        },
        stop: (when?: number) => {
          rec.stoppedCount++;
          if (when !== undefined) rec.stoppedAt.push(when);
        },
        get onended() {
          return rec.onended;
        },
        set onended(fn: (() => void) | null) {
          rec.onended = fn;
        },
      };
      return osc as unknown as OscillatorNode;
    }),
  } as unknown as AudioContext;

  return {
    ctx,
    oscs,
    gains,
    periodicWaves,
    advanceTime: (sec: number) => {
      now += sec;
    },
  };
}

const INTRO_FIXTURE: SoundSequenceAsset = {
  version: 1,
  id: "intro-test",
  name: "Test Intro",
  kind: "sequence",
  durationSec: 2.0,
  scalable: true,
  timing: {
    fpsBasis: SIM_FPS,
    durationFrames: 120,
    lockToFps: true,
  },
  customWaves: {
    warmSquare: Array.from({ length: 32 }, (_, i) => (i < 16 ? 14 : 1)),
  },
  tracks: [
    {
      id: "melody",
      name: "Melody",
      wave: "soft",
      level: 0.16,
      events: [
        {
          delaySec: 0,
          sweep: [
            [0, 493.88],
            [0.2, 493.88],
          ],
        },
        {
          delaySec: 0.25,
          sweep: [
            [0, 987.77],
            [0.2, 987.77],
          ],
        },
      ],
    },
    {
      id: "bass",
      name: "Bass",
      wave: "warmSquare",
      level: 0.12,
      events: [
        {
          delayFrames: 0,
          sweep: [
            [0, 123.47],
            [0.45, 123.47],
          ],
        },
      ],
    },
  ],
};

const SIREN_LFO_FIXTURE: SoundLoopAsset = {
  version: 1,
  id: "siren-normal-0",
  name: "Normal Siren Stage 0",
  kind: "loop",
  wave: "soft",
  level: 0.07,
  loopMode: "lfo",
  timing: {
    fpsBasis: ARCADE_REFRESH_HZ,
    lockToFps: true,
  },
  lfo: {
    shape: "triangle",
    loHz: 440,
    hiHz: 1000,
    framesPerCycle: 25,
  },
};

describe("SoundAsset & SoundEngine.playAudioData", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("validates sequence and loop assets and rejects malformed JSON", () => {
    expect(isSoundAsset(INTRO_FIXTURE)).toBe(true);
    expect(isSoundAsset(SIREN_LFO_FIXTURE)).toBe(true);

    const model = new SoundAssetModel(JSON.stringify(INTRO_FIXTURE));
    expect(model.id).toBe("intro-test");
    expect(model.kind).toBe("sequence");
    expect(parseSoundAsset(model.stringify(false))).toEqual(INTRO_FIXTURE);

    const invalid = validateSoundAsset({
      version: 2,
      id: "",
      kind: "loop",
      loopMode: "lfo",
      level: 2,
      wave: "soft",
      lfo: { shape: "unknown", loHz: -10, hiHz: 500 },
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThanOrEqual(4);
    expect(() => parseSoundAsset("{bad json")).toThrow();
  });

  it("computes FPS-linked scaling for 60.606 Hz vs 60 Hz", () => {
    const seqScale = resolveSequenceTimeScale(INTRO_FIXTURE, {
      targetFps: ARCADE_REFRESH_HZ,
    });
    expect(seqScale).toBeCloseTo(SIM_FPS / ARCADE_REFRESH_HZ, 6);

    const stretched = resolveSequenceTimeScale(INTRO_FIXTURE, {
      targetDurationSec: 4.0,
    });
    expect(stretched).toBeCloseTo(2.0, 6);

    const loopBase = resolveLoopTiming(SIREN_LFO_FIXTURE);
    expect(loopBase.periodSec).toBeCloseTo(25 / ARCADE_REFRESH_HZ, 6);
    expect(loopBase.rateHz).toBeCloseTo(ARCADE_REFRESH_HZ / 25, 6);

    const loopAt60 = resolveLoopTiming(SIREN_LFO_FIXTURE, { targetFps: SIM_FPS });
    expect(loopAt60.rateHz).toBeCloseTo(SIM_FPS / 25, 6);
  });

  it("plays overlapping polyphonic sequence tracks with custom wavetables and time stretching", async () => {
    vi.useFakeTimers();
    const mock = createMockAudioContext();
    const engine = new SoundEngine(() => mock.ctx);

    // Target duration 4.0s doubles the 2.0s fixture
    const handle = engine.playAudioData(INTRO_FIXTURE, { targetDurationSec: 4.0 });
    expect(handle.active).toBe(true);
    expect(handle.kind).toBe("sequence");
    // 2 melody events + 1 bass event = 3 oscillators
    expect(mock.oscs).toHaveLength(3);
    // Built-in "soft" + custom "warmSquare" => 2 PeriodicWaves created
    expect(mock.periodicWaves).toHaveLength(2);

    // Melody event 2 started at 0.25 * 2 = 0.50s after t=10
    expect(mock.oscs[1].startedAt[0]).toBeCloseTo(10.5, 5);
    expect(mock.oscs[1].freqSet[0]).toEqual({ value: 987.77, time: 10.5 });
    // Bass event started at t=10 with duration 0.45 * 2 = 0.90s
    expect(mock.oscs[2].startedAt[0]).toBeCloseTo(10.0, 5);
    expect(mock.oscs[2].stoppedAt[0]).toBeCloseTo(10.91, 5);

    let finishedResolved = false;
    const donePromise = handle.finished.then(() => {
      finishedResolved = true;
    });
    await vi.advanceTimersByTimeAsync(4000);
    await donePromise;

    expect(finishedResolved).toBe(true);
    expect(handle.active).toBe(false);
  });

  it("replaces active sequence by tag or allows overlaps when replaceTag is false", () => {
    vi.useFakeTimers();
    const mock = createMockAudioContext();
    const engine = new SoundEngine(() => mock.ctx);

    const first = engine.playAudioData(INTRO_FIXTURE, { tag: "intro" });
    expect(mock.oscs).toHaveLength(3);

    const second = engine.playAudioData(INTRO_FIXTURE, { tag: "intro" });
    // First 3 oscillators immediately cancelled (scheduled stop + cancel stop + disconnect)
    expect(first.active).toBe(false);
    expect(
      mock.oscs.slice(0, 3).every((o) => o.stoppedCount === 2 && o.disconnectedCount === 1)
    ).toBe(true);
    expect(second.active).toBe(true);

    // Now allow overlapping triggers with replaceTag: false
    const third = engine.playAudioData(INTRO_FIXTURE, { tag: "intro", replaceTag: false });
    expect(second.active).toBe(true);
    expect(third.active).toBe(true);

    engine.stopAudioData("intro");
    expect(second.active).toBe(false);
    expect(third.active).toBe(false);
  });

  it("plays LFO loops (including sawtooth_down) and stops on handle.stop() or setEnabled(false)", async () => {
    const mock = createMockAudioContext();
    const engine = new SoundEngine(() => mock.ctx);

    const eyesLoop: SoundLoopAsset = {
      version: 1,
      id: "eyes-loop",
      name: "Eyes Siren",
      kind: "loop",
      wave: "soft",
      level: 0.06,
      loopMode: "lfo",
      lfo: {
        shape: "sawtooth_down",
        loHz: 600,
        hiHz: 2650,
        rateHz: 3.8,
      },
    };

    const handle = engine.playAudioData(eyesLoop);
    expect(handle.active).toBe(true);
    expect(mock.oscs).toHaveLength(2); // carrier + LFO
    const [carrier, lfo] = mock.oscs;
    expect(lfo.type).toBe("sawtooth");
    expect(carrier.freqSet[0].value).toBeCloseTo((600 + 2650) / 2, 5);
    expect(lfo.freqSet[0].value).toBeCloseTo(3.8, 5);
    // Negative depth for sawtooth_down: gains[0] is masterGain, gains[1] is depth, gains[2] is loopGain
    expect(mock.gains[1].gainSet[0].value).toBeCloseTo(-((2650 - 600) / 2), 5);

    handle.stop();
    await handle.finished;
    expect(handle.active).toBe(false);
    expect(carrier.stoppedCount).toBe(1);
    expect(lfo.stoppedCount).toBe(1);

    // Muting via setEnabled(false) stops active LFO loop automatically
    const sirenHandle = engine.playAudioData(SIREN_LFO_FIXTURE);
    expect(sirenHandle.active).toBe(true);
    engine.setEnabled(false);
    await sirenHandle.finished;
    expect(sirenHandle.active).toBe(false);
  });

  it("schedules repeating pattern loops via lookahead and cleans up on stop", async () => {
    vi.useFakeTimers();
    const mock = createMockAudioContext();
    const engine = new SoundEngine(() => mock.ctx);

    const patternLoop: SoundLoopAsset = {
      version: 1,
      id: "waka-loop",
      name: "Chomp Loop",
      kind: "loop",
      wave: "rasp",
      level: 0.2,
      loopMode: "pattern",
      timing: {
        fpsBasis: SIM_FPS,
      },
      pattern: {
        periodSec: 0.2,
        tracks: [
          {
            id: "chomp",
            wave: "rasp",
            level: 0.2,
            events: [
              {
                delaySec: 0,
                sweep: [
                  [0, 1090],
                  [0.08, 530],
                ],
              },
            ],
          },
        ],
      },
    };

    const handle = engine.playAudioData(patternLoop);
    expect(mock.oscs).toHaveLength(1);

    // Advance mock audio clock and interval timer to trigger next cycle lookahead
    mock.advanceTime(0.15);
    await vi.advanceTimersByTimeAsync(50);
    expect(mock.oscs.length).toBeGreaterThanOrEqual(2);

    handle.stop();
    await handle.finished;
    expect(handle.active).toBe(false);
  });

  it("returns an inactive resolved handle when AudioContext is unavailable or sound is disabled", async () => {
    const headless = new SoundEngine();
    const handle = headless.playAudioData(INTRO_FIXTURE);
    expect(handle.active).toBe(false);
    await expect(handle.finished).resolves.toBeUndefined();
  });

  it("plays a loaded sound by its key: channels, replacing, speed and place", () => {
    vi.useFakeTimers();
    const mock = createMockAudioContext();
    const engine = new SoundEngine(() => mock.ctx);
    const tone = (hz: number): SoundSequenceAsset => ({
      ...INTRO_FIXTURE,
      durationSec: 2,
      timing: undefined,
      tracks: [
        {
          id: "a",
          wave: "soft",
          level: 0.1,
          events: [
            {
              sweep: [
                [0, hz],
                [2, hz + 200],
              ],
            },
          ],
        },
      ],
    });
    const heard = () => mock.oscs.at(-1)!.freqSet[0].value;
    expect(() => engine.play("a")).toThrow('"a"');
    engine.load("a", tone(100));
    engine.load("b", tone(500));

    const first = engine.play("a", { channel: "x" });
    const second = engine.play("b", { channel: "x" });
    expect([first.active, second.active]).toEqual([true, true]); // together
    const other = engine.play("a");
    engine.play("b", { channel: "x", replace: true });
    expect([first.active, second.active, other.active]).toEqual([false, false, true]);
    engine.stop("x");
    expect(other.active).toBe(true); // on its own channel, named after its key
    engine.stop();
    expect(other.active).toBe(false);

    // Half a second as heard is a second of a sound played twice as fast, or squeezed into one
    engine.play("a", { rate: 2, from: 0.5 });
    expect(heard()).toBeCloseTo(200);
    engine.play("a", { seconds: 1, from: 0.5 });
    expect(heard()).toBeCloseTo(200);
    expect(mock.oscs.at(-1)!.freqRamps[0].time).toBeCloseTo(mock.ctx.currentTime + 0.5);

    // Loaded again: what plays goes on, the next one is the new sound
    const old = engine.play("a");
    engine.load("a", tone(900));
    expect(old.active).toBe(true);
    engine.play("a");
    expect(heard()).toBe(900);

    engine.setEnabled(false);
    expect(old.active).toBe(false);
    expect(engine.wake()).toBe(false);
    expect(engine.play("a").active).toBe(false);
    engine.unload("a");
    expect(() => engine.play("a")).toThrow();
  });

  it("tells its clock, which stands still until the browser lets it run", () => {
    const mock = createMockAudioContext();
    const engine = new SoundEngine(() => mock.ctx);
    expect(engine.clock).toEqual({ time: 0, running: false });
    (mock.ctx as { state: AudioContextState }).state = "suspended";
    expect(engine.wake()).toBe(true);
    expect(mock.ctx.resume).toHaveBeenCalledTimes(1);
    expect(engine.clock).toEqual({ time: mock.ctx.currentTime, running: false });
    (mock.ctx as { state: AudioContextState }).state = "running";
    expect(engine.clock.running).toBe(true);
    expect(new SoundEngine(() => null).wake()).toBe(false);
  });

  it("keeps docs/sound-asset.schema.json, docs/SOUND_ASSET_SPEC.md, and BUILTIN_WAVES in sync", () => {
    const schema = JSON.parse(readFileSync("docs/sound-asset.schema.json", "utf8")) as {
      $defs?: Record<string, unknown>;
    };
    expect(schema.$defs).toHaveProperty("SoundSequenceAsset");
    expect(schema.$defs).toHaveProperty("SoundLoopAsset");

    const specMd = readFileSync("docs/SOUND_ASSET_SPEC.md", "utf8");
    const jsonBlocks = [...specMd.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]);
    expect(jsonBlocks.length).toBeGreaterThanOrEqual(4);

    // Block 1 documents BUILTIN_WAVES exactly
    const documentedWaves = JSON.parse(jsonBlocks[0]) as Record<string, number[]>;
    expect(documentedWaves).toEqual(BUILTIN_WAVES);

    // Remaining JSON asset blocks validate as SoundAsset
    const assetBlocks = jsonBlocks.slice(1);
    for (const raw of assetBlocks) {
      expect(() => parseSoundAsset(raw)).not.toThrow();
    }
  });

  it("loads the game's .sound.json files and routes SoundEngine cues and sirens through playAudioData", async () => {
    vi.useFakeTimers();
    expect(SIRENS.NORMAL).toHaveLength(5);
    expect(sequence("intro").tracks).toHaveLength(3);
    expect(sequence("death").tracks).toHaveLength(2);
    expect(sequence("extra-life").tracks[0].events).toHaveLength(22);

    const mock = createMockAudioContext();
    const sound = new GameSound(new SoundEngine(() => mock.ctx));

    // Intro: a note is an oscillator (21 melody + 8 harmony + 23 bass)
    const notes = sequence("intro").tracks.reduce((n, track) => n + track.events.length, 0);
    expect(notes).toBe(52);
    sound.happened("INTRO");
    expect(mock.oscs).toHaveLength(notes);
    await vi.advanceTimersByTimeAsync(4100);

    // Alternating waka with 0.06s debounce
    sound.happened("DOT_EATEN");
    expect(mock.oscs).toHaveLength(notes + 1);
    expect(mock.oscs[notes].freqSet[0].value).toBe(1090);
    sound.happened("DOT_EATEN"); // ignored within 0.06s
    expect(mock.oscs).toHaveLength(notes + 1);
    mock.advanceTime(0.08);
    sound.happened("DOT_EATEN");
    expect(mock.oscs).toHaveLength(notes + 2);
    expect(mock.oscs[notes + 1].freqSet[0].value).toBe(410);

    // Siren stages 0 -> 4 -> FRIGHTENED -> EYES -> NONE
    sound.siren.follow({ kind: "NORMAL", stage: 0 });
    expect(sound.siren.state).toEqual({ kind: "NORMAL", stage: 0 });
    expect(mock.oscs).toHaveLength(notes + 4); // +2 (carrier + triangle LFO)
    expect(mock.oscs[notes + 3].type).toBe("triangle");
    expect(mock.oscs[notes + 3].freqSet[0].value).toBeCloseTo(1 / 0.42, 5);

    sound.siren.follow({ kind: "NORMAL", stage: 4 });
    expect(sound.siren.state).toEqual({ kind: "NORMAL", stage: 4 });
    // Previous stage0 carrier+LFO stopped
    expect(mock.oscs[notes + 2].stoppedCount).toBe(1);
    expect(mock.oscs[notes + 3].stoppedCount).toBe(1);
    expect(mock.oscs[notes + 5].freqSet[0].value).toBeCloseTo(1 / 0.27, 5);

    sound.siren.follow({ kind: "FRIGHTENED" });
    expect(sound.siren.state).toEqual({ kind: "FRIGHTENED" });
    expect(mock.oscs[notes + 7].type).toBe("sawtooth");
    expect(mock.oscs[notes + 7].freqSet[0].value).toBeCloseTo(7.5, 5);

    sound.siren.follow({ kind: "EYES" });
    expect(sound.siren.state).toEqual({ kind: "EYES" });

    // Death: the siren has ended, wobble + 2 chirps (3 oscillators)
    const beforeDeathCount = mock.oscs.length;
    sound.siren.follow({ kind: "OFF" }); // as the runner does when the enemies freeze
    sound.happened("NIBBLE_DIED");
    expect(sound.siren.state).toEqual({ kind: "OFF" });
    expect(mock.oscs).toHaveLength(beforeDeathCount + 3);
    await vi.advanceTimersByTimeAsync(1500);

    // Remaining cues
    sound.happened("ENEMY_EATEN");
    sound.happened("FRUIT_EATEN");
    sound.happened("COIN");
    const beforeExtra = mock.oscs.length;
    sound.happened("EXTRA_LIFE");
    expect(mock.oscs).toHaveLength(beforeExtra + 44);
  });
});

describe("The intermission's tune", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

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

  it("starts once, from the scene's place, and only again when they drift apart", () => {
    vi.useFakeTimers();
    const mock = createMockAudioContext();
    const start = mock.ctx.currentTime;
    const sound = new GameSound(new SoundEngine(() => mock.ctx));
    sound.tune.follow({ number: 1, atSec: 0, rate: 1 });
    expect(mock.oscs).toHaveLength(notes.length);
    for (let i = 1; i <= 60; i++) {
      mock.advanceTime(1 / 60);
      sound.tune.follow({ number: 1, atSec: i / 60, rate: 1 });
    }
    expect(mock.oscs).toHaveLength(notes.length); // in step: left alone

    // The scene jumped (a rewind, a hidden tab): only what is left of the tune plays
    sound.tune.follow({ number: 1, atSec: 6, rate: 1 });
    const later = notes.filter((n) => n.to > 6);
    expect(mock.oscs).toHaveLength(notes.length + later.length);
    expect(Math.min(...mock.oscs.slice(notes.length).map((o) => o.startedAt[0]))).toBeCloseTo(
      start + 1,
      2
    );

    // Twice the speed: started again, twice as fast
    const before = mock.oscs.length;
    sound.tune.follow({ number: 1, atSec: 0, rate: 2 });
    expect(mock.oscs[before + 1].startedAt[0]).toBeCloseTo(start + 1 + notes[1].from / 2, 3);

    sound.tune.stop();
    expect(sound.tune.playing).toBeNull();
    expect(mock.oscs.slice(before).every((o) => o.stoppedCount === 2)).toBe(true);
  });

  it("a sound may start in the middle of a note: the rest of its sweep plays", () => {
    vi.useFakeTimers();
    const mock = createMockAudioContext();
    const start = mock.ctx.currentTime;
    const engine = new SoundEngine(() => mock.ctx);
    const slide: SoundSequenceAsset = {
      ...INTRO_FIXTURE,
      timing: undefined,
      tracks: [
        {
          id: "a",
          wave: "soft",
          level: 0.1,
          events: [
            {
              sweep: [
                [0, 100],
                [1, 200],
              ],
            },
          ],
        },
      ],
    };
    engine.playAudioData(slide, { startAtSec: 0.25 });
    expect(mock.oscs[0].freqSet[0].value).toBeCloseTo(125);
    expect(mock.oscs[0].freqRamps[0]).toEqual({ value: 200, time: start + 0.75 });
  });
});

describe("A sound saved while the game runs (dev builds)", () => {
  const COIN = "src/audio/sounds/coin.sound.json";
  const read = (path: string) => JSON.parse(readFileSync(path, "utf8")) as SoundSequenceAsset;
  const serve = (body: unknown) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json(body)))
    );

  const SIREN = "src/audio/sounds/siren-normal-2.sound.json";
  const EYES = "src/audio/sounds/siren-eyes.sound.json";
  const TUNE = "src/audio/sounds/intermission-1.sound.json";
  /** Saves a file with something else in it. */
  const save = (path: string) => {
    serve({ ...read(path), label: "saved again" });
    return reloadSounds([path]);
  };

  afterEach(async () => {
    onSoundSaved(() => {});
    for (const path of [COIN, SIREN, EYES, TUNE]) {
      serve(read(path));
      await reloadSounds([path]);
    }
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("takes the place of the old one and is heard once, however often it is announced", async () => {
    const heard = vi.fn();
    onSoundSaved(heard);
    const label = "saved again";
    serve({ ...read(COIN), label });
    await reloadSounds([COIN]);
    await reloadSounds([COIN]);
    const saved = { ...read(COIN), label };
    expect(sequence("coin")).toEqual(saved);
    expect(heard.mock.calls).toEqual([[{ key: "coin", set: null, sound: saved }]]);
  });

  it("says why a file can't be used and keeps the old sound; other files are not its business", async () => {
    const heard = vi.fn();
    onSoundSaved(heard);
    serve({ ...read(COIN), tracks: "none" });
    await expect(reloadSounds([COIN])).rejects.toThrow(COIN);
    serve(read("src/audio/sounds/siren-eyes.sound.json"));
    await expect(reloadSounds([COIN])).rejects.toThrow("needs a sequence");
    expect(sequence("coin")).toEqual(read(COIN));
    expect(heard).not.toHaveBeenCalled();

    serve({});
    await reloadSounds(["assets/sprites/font.sheet.json", "src/audio/sounds/notes.txt"]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("plays a loop for two seconds, but changes the siren that is playing", async () => {
    vi.useFakeTimers();
    const mock = createMockAudioContext();
    const sound = new GameSound(new SoundEngine(() => mock.ctx));
    onSoundSaved((saved) => sound.saved(saved));
    await save(EYES);
    const preview = mock.oscs.length;
    expect(preview).toBeGreaterThan(0);
    vi.advanceTimersByTime(1900);
    expect(mock.oscs.every((o) => o.stoppedCount === 0)).toBe(true);
    vi.advanceTimersByTime(200);
    expect(mock.oscs.every((o) => o.stoppedCount > 0)).toBe(true);

    sound.siren.follow({ kind: "NORMAL", stage: 2 });
    const first = mock.oscs.slice(preview);
    await save(SIREN);
    expect(first.every((o) => o.stoppedCount > 0)).toBe(true);
    expect(sound.siren.state).toEqual({ kind: "NORMAL", stage: 2 });
    vi.advanceTimersByTime(5000);
    expect(mock.oscs.slice(preview + first.length).every((o) => o.stoppedCount === 0)).toBe(true);
  });

  it("starts the intermission's tune again in its scene, not over it", async () => {
    const mock = createMockAudioContext();
    const sound = new GameSound(new SoundEngine(() => mock.ctx));
    sound.tune.follow({ number: 1, atSec: 0, rate: 1 });
    const notes = mock.oscs.length;
    onSoundSaved((saved) => sound.saved(saved));
    await save(TUNE);
    expect(sound.tune.playing).toBeNull();
    expect(mock.oscs).toHaveLength(notes);
    sound.tune.follow({ number: 1, atSec: 1, rate: 1 });
    expect(sound.tune.playing).toBe(1);
  });
});

describe("Sound sets", () => {
  const OWN = "src/audio/sounds";
  const SETS = "src/audio/sets";
  const read = (name: string) =>
    JSON.parse(readFileSync(`${OWN}/${name}.sound.json`, "utf8")) as Record<string, unknown>;
  /** A made-up set's files, as the dev server gives them. */
  const served = new Map<string, unknown>();
  const put = (set: string, name: string, sound: unknown) => {
    const path = `${SETS}/${set}/${name}.sound.json`;
    served.set(`/${path}`, sound);
    return reloadSounds([path]);
  };

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) =>
        Promise.resolve(
          served.has(path) ? Response.json(served.get(path)) : new Response("", { status: 404 })
        )
      )
    );
  });

  afterEach(async () => {
    const paths = [...served.keys()].map((path) => path.slice(1));
    served.clear();
    await reloadSounds(paths); // files taken away
    expect(soundSets().filter((set) => set.startsWith("test-"))).toEqual([]);
    onSoundSaved(() => {});
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("the sets the game ships replace sounds it has, with sounds of the same kind", () => {
    const folders = existsSync(SETS) ? readdirSync(SETS) : [];
    for (const set of folders) {
      for (const file of readdirSync(`${SETS}/${set}`)) {
        const sound = parseSoundAsset(readFileSync(`${SETS}/${set}/${file}`, "utf8"));
        expect(file).toBe(`${sound.id}.sound.json`);
        expect(sound.kind, `${set}/${file}`).toBe(read(sound.id).kind);
      }
    }
    expect(soundSets()).toEqual(folders.sort());
  });

  it("plays a set's sounds once chosen, and the game's own for what it lacks", async () => {
    const tone = [
      [0, 123],
      [0.1, 123],
    ];
    const tracks = [{ id: "a", wave: "soft", level: 0.1, events: [{ sweep: tone }] }];
    await put("test-a", "coin", { ...read("coin"), tracks });
    expect(soundSets()).toContain("test-a");

    const mock = createMockAudioContext();
    const sound = new GameSound(new SoundEngine(() => mock.ctx));
    const first = (play: () => void) => {
      const from = mock.oscs.length;
      play();
      return mock.oscs[from].freqSet[0].value;
    };
    const ownCoin = first(() => sound.happened("COIN"));
    const ownFruit = first(() => sound.happened("FRUIT_EATEN"));
    expect(ownCoin).not.toBe(123);

    sound.chooseSet("test-a");
    expect(sound.soundSet).toBe("test-a");
    expect(first(() => sound.happened("COIN"))).toBe(123);
    expect(first(() => sound.happened("FRUIT_EATEN"))).toBe(ownFruit);

    sound.chooseSet("no such set");
    expect(first(() => sound.happened("COIN"))).toBe(ownCoin);
    sound.chooseSet(null);
    expect(first(() => sound.happened("COIN"))).toBe(ownCoin);
  });

  it("changes the siren over at once, and leaves alone one that is the same in both", async () => {
    await put("test-a", "siren-normal-2", { ...read("siren-normal-2"), level: 0.01 });
    const mock = createMockAudioContext();
    const sound = new GameSound(new SoundEngine(() => mock.ctx));
    sound.chooseSet("test-a");
    expect(mock.oscs).toHaveLength(0); // nothing was playing: nothing starts

    sound.siren.follow({ kind: "NORMAL", stage: 1 });
    const same = mock.oscs.length;
    sound.chooseSet(null);
    expect(mock.oscs).toHaveLength(same);

    sound.siren.follow({ kind: "NORMAL", stage: 2 });
    const before = mock.oscs.length;
    sound.chooseSet("test-a");
    expect(mock.oscs.slice(0, before).every((o) => o.stoppedCount > 0)).toBe(true);
    expect(mock.oscs.slice(before)).toHaveLength(before - same);
    expect(mock.oscs.slice(before).every((o) => o.stoppedCount === 0)).toBe(true);
    expect(sound.siren.state).toEqual({ kind: "NORMAL", stage: 2 });
  });

  it("starts an intermission's tune again in its scene when the set has another", async () => {
    await put("test-a", "intermission-1", { ...read("intermission-1"), name: "Another" });
    vi.useFakeTimers();
    const mock = createMockAudioContext();
    const sound = new GameSound(new SoundEngine(() => mock.ctx));
    sound.tune.follow({ number: 2, atSec: 0, rate: 1 });
    sound.chooseSet("test-a");
    expect(sound.tune.playing).toBe(2);
    sound.tune.follow({ number: 1, atSec: 0, rate: 1 });
    sound.chooseSet(null);
    expect(sound.tune.playing).toBeNull();
    sound.tune.follow({ number: 1, atSec: 1, rate: 1 });
    expect(sound.tune.playing).toBe(1);
  });

  it("keeps a sound's own waves to itself, even under a built-in wave's name", async () => {
    const square = Array.from({ length: 32 }, (_, i) => (i < 16 ? 15 : 0));
    const waves = { soft: square, buzz: square, rasp: square, pulse: square };
    await put("test-a", "coin", { ...read("coin"), customWaves: waves });
    const mock = createMockAudioContext();
    const sound = new GameSound(new SoundEngine(() => mock.ctx));
    const wave = () => {
      const from = mock.oscs.length;
      sound.happened("COIN");
      return mock.oscs[from].wave;
    };
    const own = wave();
    sound.chooseSet("test-a");
    expect(wave()).not.toBe(own);
    sound.chooseSet(null);
    expect(wave()).toBe(own);
  });

  it("says why a set's file can't be used; the game's own sound stays", async () => {
    await expect(put("test-a", "boing", read("coin"))).rejects.toThrow('no sound "boing"');
    await expect(put("test-a", "coin", read("siren-eyes"))).rejects.toThrow("needs a sequence");
    await expect(put("test-a", "coin", {})).rejects.toThrow("sets/test-a/coin");
    expect(soundSets()).not.toContain("test-a");
    expect(sequence("coin")).toEqual(read("coin"));
  });

  it("a saved set's file is heard once, or changes the siren playing if its set is chosen", async () => {
    vi.useFakeTimers();
    const mock = createMockAudioContext();
    const sound = new GameSound(new SoundEngine(() => mock.ctx));
    const heard = vi.fn((saved: SavedSound) => sound.saved(saved));
    onSoundSaved(heard);
    sound.chooseSet("test-a");
    sound.siren.follow({ kind: "EYES" });
    const before = mock.oscs.length;
    const eyes = { ...read("siren-eyes"), level: 0.01 };
    await put("test-a", "siren-eyes", eyes);
    await put("test-a", "siren-eyes", eyes);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(mock.oscs.slice(0, before).every((o) => o.stoppedCount > 0)).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(mock.oscs.slice(before).every((o) => o.stoppedCount === 0)).toBe(true);

    // Another set's plays over it, for two seconds
    const siren = mock.oscs.length;
    await put("test-b", "siren-eyes", eyes);
    expect(mock.oscs.length).toBeGreaterThan(siren);
    vi.advanceTimersByTime(2100);
    expect(mock.oscs.slice(siren).every((o) => o.stoppedCount > 0)).toBe(true);
    expect(mock.oscs.slice(before, siren).every((o) => o.stoppedCount === 0)).toBe(true);
  });
});
