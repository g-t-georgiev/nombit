/** Built-in 32-step wavetable names provided by SoundEngine. */
export type BuiltinWaveName = "soft" | "buzz" | "rasp" | "pulse";

/** Any built-in wavetable name or a custom wave key declared in `customWaves`. */
export type WaveRef = BuiltinWaveName | (string & {});

/** A 32-step (or custom-length) 4-bit wavetable with integer sample levels 0-15. */
export type WaveTable = readonly number[];

/** One linear-ramp frequency point: seconds from event start, frequency in Hz. */
export type SweepPoint = readonly [offsetSec: number, hz: number];

/** Piecewise-linear frequency curve fed into `SoundEngine.tone()`. */
export type SoundSweep = readonly SweepPoint[];

/** LFO shapes supported by `SoundEngine` continuous looping sirens/tones. */
export type LfoShape = "triangle" | "sawtooth_up" | "sawtooth_down" | "sine" | "square";

/**
 * Links a recorded or authored sound back to a simulation/display frame rate
 * (such as the arcade's 60.606 Hz or the 60 Hz simulation base).
 */
export interface SoundTimingBasis {
  fpsBasis: number;
  durationFrames?: number;
  lockToFps?: boolean;
}

export interface SoundAssetBase {
  version: 1;
  id: string;
  name: string;
  /** Optional custom 4-bit (0-15) wavetables referenced by tracks or loop carrier. */
  customWaves?: Record<string, WaveTable>;
  /** Frame-rate metadata captured or configured by the external analyzer. */
  timing?: SoundTimingBasis;
}

export interface SoundSequenceEvent {
  /** Delay from sequence start in seconds (may overlap other events/tracks). */
  delaySec?: number;
  /** Frame offset at `timing.fpsBasis`, used if `delaySec` is omitted. */
  delayFrames?: number;
  /** Piecewise-linear frequency points: [[offsetSec, hz], ...]. */
  sweep: SoundSweep;
  /** Optional per-event gain override (0-1); falls back to track `level`. */
  level?: number;
  /** Optional per-event waveform override; falls back to track `wave`. */
  wave?: WaveRef;
  /** Optional click-free release ramp duration in seconds (default 0.01). */
  releaseSec?: number;
}

export interface SoundSequenceTrack {
  id: string;
  name?: string;
  wave: WaveRef;
  level: number;
  events: readonly SoundSequenceEvent[];
}

/**
 * Discrete, multi-sweep, or polyphonic overlapping sound cue (e.g. intro tune,
 * death sound, extra life dual-voice beeps, alternating chomp).
 */
export interface SoundSequenceAsset extends SoundAssetBase {
  kind: "sequence";
  durationSec: number;
  /** Whether the sound is intended to stretch/fit a caller-provided target duration. */
  scalable?: boolean;
  tracks: readonly SoundSequenceTrack[];
}

export interface SoundLfoConfig {
  shape: LfoShape;
  loHz: number;
  hiHz: number;
  /** LFO modulation cycles per second (Hz). Optional if `periodSec` or `framesPerCycle` is set. */
  rateHz?: number;
  /** Duration of one LFO cycle in seconds. Optional if `rateHz` or `framesPerCycle` is set. */
  periodSec?: number;
  /** Number of frames per cycle at `timing.fpsBasis` (e.g. 25 frames @ 60.606 Hz). */
  framesPerCycle?: number;
}

export interface SoundPatternLoopConfig {
  periodSec?: number;
  framesPerCycle?: number;
  tracks: readonly SoundSequenceTrack[];
}

/**
 * Continuous looping sound: either an LFO-swept carrier (sirens) or a
 * repeating multi-track loop pattern synced to a period / frame count.
 */
export interface SoundLoopAsset extends SoundAssetBase {
  kind: "loop";
  wave: WaveRef;
  level: number;
  loopMode: "lfo" | "pattern";
  lfo?: SoundLfoConfig;
  pattern?: SoundPatternLoopConfig;
}

export type SoundAsset = SoundSequenceAsset | SoundLoopAsset;

export interface PlayAudioDataOptions {
  /** Override sequence total duration in seconds (stretches/compresses events & sweeps). */
  targetDurationSec?: number;
  /** Explicit playback speed multiplier (> 0). */
  playbackRate?: number;
  /** Sequences: starts this far into the sound, in its own (unscaled) seconds (default 0). */
  startAtSec?: number;
  /** Active simulation FPS (e.g. one of `DEFAULT_FPS_BASES`) for FPS-locked assets. */
  targetFps?: number;
  /** Gain multiplier applied to track/loop levels (default 1). */
  level?: number;
  /** Playback group tag used for stopping/replacing active instances (defaults to `asset.id`). */
  tag?: string;
  /** Stop any currently active playback sharing `tag` before starting (default `true`). */
  replaceTag?: boolean;
}

/** How a loaded sound is played (`SoundEngine.play`). */
export interface PlayOptions {
  /** What it plays on: `stop(channel)` ends all of one. Default: the sound's key. */
  channel?: string;
  /** Ends what plays on its channel first. Default: they sound together. */
  replace?: boolean;
  /** Starts this far in, in seconds as heard at the speed it is played at. */
  from?: number;
  /** How fast, 1 being as written; the notes keep their pitch. */
  rate?: number;
  /** Stretched or squeezed to last this long, in place of `rate`. */
  seconds?: number;
  /** How loud, times the sound's own level. */
  level?: number;
}

export interface AudioPlaybackHandle {
  readonly id: string;
  readonly kind: SoundAsset["kind"];
  readonly tag: string;
  readonly active: boolean;
  stop: () => void;
  finished: Promise<void>;
}

export interface SoundAssetValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Frame rates of the sound format itself, whatever speed a game runs at: 60 for a sound that
 * names none (`timing.fpsBasis`), and the arcade screen's own.
 */
export const DEFAULT_FPS_BASES = {
  sim: 60,
  arcade: 60.606_06,
} as const;

/**
 * Built-in 32-step, 4-bit wavetables (values 0-15) used by `SoundEngine`.
 * Exported so external capture/analysis tools can match recorded timbres against presets.
 */
export const BUILTIN_WAVES: Record<BuiltinWaveName, readonly number[]> = {
  /** Rounded tone: sine quantized to 16 levels. */
  soft: Array.from({ length: 32 }, (_, i) =>
    Math.round(7.5 + 7.5 * Math.sin((i / 32) * 2 * Math.PI))
  ),
  /** Reedy, buzzy tone (intro bass, death wobble, coin): lopsided triangle. */
  buzz: Array.from({ length: 32 }, (_, i) =>
    i < 12 ? Math.round((i / 11) * 15) : Math.round(15 - ((i - 12) / 19) * 15)
  ),
  /** Rough, nasal tone (chomp): stepped saw with a notch. */
  rasp: Array.from({ length: 32 }, (_, i) =>
    i < 4 ? 15 : i < 8 ? 3 : i < 20 ? Math.round(15 - ((i - 8) / 11) * 12) : i < 24 ? 12 : 0
  ),
  /** Hollow pulse for beeps (extra life). */
  pulse: Array.from({ length: 32 }, (_, i) => (i < 10 ? 15 : i < 14 ? 8 : 0)),
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function validateTracks(tracks: unknown, prefix: string, errors: string[]): void {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    errors.push(`${prefix} must be a non-empty array.`);
    return;
  }
  tracks.forEach((track, ti) => {
    const tPath = `${prefix}[${ti}]`;
    if (!isRecord(track)) {
      errors.push(`${tPath} must be an object.`);
      return;
    }
    if (typeof track.id !== "string" || track.id.length === 0) {
      errors.push(`${tPath}.id must be a non-empty string.`);
    }
    if (typeof track.wave !== "string" || track.wave.length === 0) {
      errors.push(`${tPath}.wave must be a non-empty string.`);
    }
    if (!isFiniteNonNegative(track.level) || track.level > 1) {
      errors.push(`${tPath}.level must be a finite number in [0, 1].`);
    }
    if (!Array.isArray(track.events) || track.events.length === 0) {
      errors.push(`${tPath}.events must be a non-empty array.`);
      return;
    }
    track.events.forEach((evt, ei) => {
      const ePath = `${tPath}.events[${ei}]`;
      if (!isRecord(evt)) {
        errors.push(`${ePath} must be an object.`);
        return;
      }
      if (evt.delaySec !== undefined && !isFiniteNonNegative(evt.delaySec)) {
        errors.push(`${ePath}.delaySec must be >= 0.`);
      }
      if (evt.delayFrames !== undefined && !isFiniteNonNegative(evt.delayFrames)) {
        errors.push(`${ePath}.delayFrames must be >= 0.`);
      }
      if (evt.level !== undefined && (!isFiniteNonNegative(evt.level) || evt.level > 1)) {
        errors.push(`${ePath}.level must be a finite number in [0, 1].`);
      }
      if (!Array.isArray(evt.sweep) || evt.sweep.length === 0) {
        errors.push(`${ePath}.sweep must be a non-empty array of [offsetSec, hz] pairs.`);
        return;
      }
      evt.sweep.forEach((pt, pi) => {
        if (
          !Array.isArray(pt) ||
          pt.length !== 2 ||
          !isFiniteNonNegative(pt[0]) ||
          !isFinitePositive(pt[1])
        ) {
          errors.push(`${ePath}.sweep[${pi}] must be [offsetSec >= 0, hz > 0].`);
        }
      });
    });
  });
}

/** Validates an untrusted JSON object against the `SoundAsset` contract. */
export function validateSoundAsset(raw: unknown): SoundAssetValidationResult {
  const errors: string[] = [];
  if (!isRecord(raw)) {
    return { valid: false, errors: ["SoundAsset must be a JSON object."] };
  }
  if (raw.version !== 1) errors.push("version must be 1.");
  if (typeof raw.id !== "string" || raw.id.length === 0) {
    errors.push("id must be a non-empty string.");
  }
  if (typeof raw.name !== "string" || raw.name.length === 0) {
    errors.push("name must be a non-empty string.");
  }

  if (raw.timing !== undefined) {
    if (!isRecord(raw.timing) || !isFinitePositive(raw.timing.fpsBasis)) {
      errors.push("timing.fpsBasis must be a positive finite number.");
    }
  }

  if (raw.customWaves !== undefined) {
    if (!isRecord(raw.customWaves)) {
      errors.push("customWaves must be an object mapping wave names to step arrays.");
    } else {
      for (const [waveName, table] of Object.entries(raw.customWaves)) {
        if (
          !Array.isArray(table) ||
          table.length < 2 ||
          table.some((v) => typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 15)
        ) {
          errors.push(`customWaves.${waveName} must be an array (>= 2) of numbers in [0, 15].`);
        }
      }
    }
  }

  if (raw.kind === "sequence") {
    if (!isFinitePositive(raw.durationSec)) {
      errors.push("sequence.durationSec must be a positive finite number.");
    }
    validateTracks(raw.tracks, "tracks", errors);
  } else if (raw.kind === "loop") {
    if (typeof raw.wave !== "string" || raw.wave.length === 0) {
      errors.push("loop.wave must be a non-empty string.");
    }
    if (!isFiniteNonNegative(raw.level) || raw.level > 1) {
      errors.push("loop.level must be a finite number in [0, 1].");
    }
    if (raw.loopMode === "lfo") {
      if (!isRecord(raw.lfo)) {
        errors.push("loop.lfo is required when loopMode is 'lfo'.");
      } else {
        const validShapes = ["triangle", "sawtooth_up", "sawtooth_down", "sine", "square"];
        if (typeof raw.lfo.shape !== "string" || !validShapes.includes(raw.lfo.shape)) {
          errors.push(`loop.lfo.shape must be one of: ${validShapes.join(", ")}.`);
        }
        if (!isFinitePositive(raw.lfo.loHz) || !isFinitePositive(raw.lfo.hiHz)) {
          errors.push("loop.lfo.loHz and hiHz must be positive finite numbers.");
        }
        const hasTiming =
          isFinitePositive(raw.lfo.rateHz) ||
          isFinitePositive(raw.lfo.periodSec) ||
          (isFinitePositive(raw.lfo.framesPerCycle) &&
            isRecord(raw.timing) &&
            isFinitePositive(raw.timing.fpsBasis));
        if (!hasTiming) {
          errors.push(
            "loop.lfo requires positive rateHz, periodSec, or framesPerCycle with timing.fpsBasis."
          );
        }
      }
    } else if (raw.loopMode === "pattern") {
      if (!isRecord(raw.pattern)) {
        errors.push("loop.pattern is required when loopMode is 'pattern'.");
      } else {
        const hasPeriod =
          isFinitePositive(raw.pattern.periodSec) ||
          (isFinitePositive(raw.pattern.framesPerCycle) &&
            isRecord(raw.timing) &&
            isFinitePositive(raw.timing.fpsBasis));
        if (!hasPeriod) {
          errors.push(
            "loop.pattern requires positive periodSec or framesPerCycle with timing.fpsBasis."
          );
        }
        validateTracks(raw.pattern.tracks, "pattern.tracks", errors);
      }
    } else {
      errors.push("loop.loopMode must be 'lfo' or 'pattern'.");
    }
  } else {
    errors.push("kind must be 'sequence' or 'loop'.");
  }

  return { valid: errors.length === 0, errors };
}

export function isSoundAsset(raw: unknown): raw is SoundAsset {
  return validateSoundAsset(raw).valid;
}

/** Parses a JSON string or raw object into a validated `SoundAsset`, throwing on invalid data. */
export function parseSoundAsset(input: unknown): SoundAsset {
  const parsed: unknown = typeof input === "string" ? JSON.parse(input) : input;
  const result = validateSoundAsset(parsed);
  if (!result.valid) {
    throw new Error(`Invalid SoundAsset: ${result.errors.join(" ")}`);
  }
  return parsed as SoundAsset;
}

/** Computes the time-scaling factor to apply to sequence event delays and sweeps. */
export function resolveSequenceTimeScale(
  asset: SoundSequenceAsset,
  options: PlayAudioDataOptions = {}
): number {
  const playbackRate =
    options.playbackRate !== undefined &&
    Number.isFinite(options.playbackRate) &&
    options.playbackRate > 0
      ? options.playbackRate
      : 1;

  if (
    options.targetDurationSec !== undefined &&
    Number.isFinite(options.targetDurationSec) &&
    options.targetDurationSec > 0 &&
    asset.durationSec > 0
  ) {
    return options.targetDurationSec / asset.durationSec / playbackRate;
  }

  let fpsScale = 1;
  if (
    options.targetFps !== undefined &&
    Number.isFinite(options.targetFps) &&
    options.targetFps > 0 &&
    asset.timing &&
    asset.timing.fpsBasis > 0 &&
    (asset.timing.lockToFps ?? true)
  ) {
    fpsScale = asset.timing.fpsBasis / options.targetFps;
  }

  return fpsScale / playbackRate;
}

/** Computes effective LFO cycle rate (Hz) and period (s) after playbackRate and FPS scaling. */
export function resolveLoopTiming(
  asset: SoundLoopAsset,
  options: PlayAudioDataOptions = {}
): { rateHz: number; periodSec: number } {
  const playbackRate =
    options.playbackRate !== undefined &&
    Number.isFinite(options.playbackRate) &&
    options.playbackRate > 0
      ? options.playbackRate
      : 1;

  let fpsMultiplier = 1;
  if (
    options.targetFps !== undefined &&
    Number.isFinite(options.targetFps) &&
    options.targetFps > 0 &&
    asset.timing &&
    asset.timing.fpsBasis > 0 &&
    (asset.timing.lockToFps ?? true)
  ) {
    fpsMultiplier = options.targetFps / asset.timing.fpsBasis;
  }

  const speedScale = playbackRate * fpsMultiplier;
  const fpsBasis = asset.timing?.fpsBasis;

  let basePeriodSec = 1;
  if (asset.loopMode === "lfo" && asset.lfo) {
    if (asset.lfo.rateHz && asset.lfo.rateHz > 0) {
      basePeriodSec = 1 / asset.lfo.rateHz;
    } else if (asset.lfo.periodSec && asset.lfo.periodSec > 0) {
      basePeriodSec = asset.lfo.periodSec;
    } else if (asset.lfo.framesPerCycle && asset.lfo.framesPerCycle > 0 && fpsBasis) {
      basePeriodSec = asset.lfo.framesPerCycle / fpsBasis;
    }
  } else if (asset.loopMode === "pattern" && asset.pattern) {
    if (asset.pattern.periodSec && asset.pattern.periodSec > 0) {
      basePeriodSec = asset.pattern.periodSec;
    } else if (asset.pattern.framesPerCycle && asset.pattern.framesPerCycle > 0 && fpsBasis) {
      basePeriodSec = asset.pattern.framesPerCycle / fpsBasis;
    }
  }

  const periodSec = basePeriodSec / speedScale;
  return {
    periodSec,
    rateHz: 1 / periodSec,
  };
}

/** Resolves an event's unscaled delay in seconds from `delaySec` or `delayFrames`. */
export function resolveEventDelaySec(
  event: SoundSequenceEvent,
  fpsBasis: number = DEFAULT_FPS_BASES.sim
): number {
  if (event.delaySec !== undefined) return event.delaySec;
  if (event.delayFrames !== undefined && fpsBasis > 0) {
    return event.delayFrames / fpsBasis;
  }
  return 0;
}

/**
 * Convenience class wrapper for working with `SoundAsset` JSON data in code:
 * parses/validates payloads, inspects timing against an FPS basis, and serializes cleanly.
 */
export class SoundAssetModel {
  public readonly data: SoundAsset;

  constructor(input: string | SoundAsset) {
    this.data = parseSoundAsset(input);
  }

  public get id(): string {
    return this.data.id;
  }

  public get kind(): SoundAsset["kind"] {
    return this.data.kind;
  }

  public toJSON(): SoundAsset {
    return this.data;
  }

  public stringify(pretty = true): string {
    return JSON.stringify(this.data, null, pretty ? 2 : undefined);
  }

  public effectiveTiming(options: PlayAudioDataOptions = {}): {
    durationSec?: number;
    rateHz?: number;
    periodSec?: number;
  } {
    if (this.data.kind === "sequence") {
      const scale = resolveSequenceTimeScale(this.data, options);
      return { durationSec: this.data.durationSec * scale };
    }
    return resolveLoopTiming(this.data, options);
  }
}
