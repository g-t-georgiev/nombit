import {
  BUILTIN_WAVES,
  DEFAULT_FPS_BASES,
  SoundAssetModel,
  parseSoundAsset,
  resolveEventDelaySec,
  resolveLoopTiming,
  resolveSequenceTimeScale,
  type AudioPlaybackHandle,
  type PlayAudioDataOptions,
  type PlayOptions,
  type SoundAsset,
  type SoundSequenceTrack,
  type WaveRef,
  type WaveTable,
} from "./SoundAsset";

export {
  BUILTIN_WAVES,
  DEFAULT_FPS_BASES,
  SoundAssetModel,
  isSoundAsset,
  parseSoundAsset,
  resolveEventDelaySec,
  resolveLoopTiming,
  resolveSequenceTimeScale,
  validateSoundAsset,
} from "./SoundAsset";
export type {
  AudioPlaybackHandle,
  BuiltinWaveName,
  LfoShape,
  PlayAudioDataOptions,
  PlayOptions,
  SoundAsset,
  SoundAssetBase,
  SoundAssetValidationResult,
  SoundLfoConfig,
  SoundLoopAsset,
  SoundPatternLoopConfig,
  SoundSequenceAsset,
  SoundSequenceEvent,
  SoundSequenceTrack,
  SoundSweep,
  SoundTimingBasis,
  SweepPoint,
  WaveRef,
  WaveTable,
} from "./SoundAsset";

const WAVES = BUILTIN_WAVES;
type WaveName = keyof typeof WAVES;

/** One frequency point of a sweep: seconds from the sound's start, Hz. */
type Sweep = Array<[number, number]>;

/** What is left of a sweep after its first `by` seconds (empty when nothing is). */
function cutSweep(sweep: Sweep, by: number): Sweep {
  const next = sweep.findIndex(([at]) => at > by);
  if (next < 0) return [];
  if (next === 0) return sweep.map(([at, hz]) => [at - by, hz]);
  const [t0, hz0] = sweep[next - 1];
  const [t1, hz1] = sweep[next];
  const now = hz0 + ((hz1 - hz0) * (by - t0)) / (t1 - t0);
  return [[0, now], ...sweep.slice(next).map(([at, hz]): [number, number] => [at - by, hz])];
}

interface ScheduledToneNodes {
  osc: OscillatorNode;
  gain: GainNode;
}

/** Harmonics of a wave's staircase: well past the table's own 16, where its grit comes from. */
const WAVE_HARMONICS = 64;
/** The middle of a 4-bit table's 0-15. */
const WAVE_MIDDLE = 7.5;
/** How long a note takes to fade at its end, unless it says so itself: no click. */
const RELEASE_SEC = 0.01;
/** A repeating pattern is written this far ahead of the audio's clock, and looked at this often. */
const PATTERN_AHEAD_SEC = 0.12;
const PATTERN_CHECK_MS = 25;

/**
 * Makes sounds with Web Audio from `SoundAsset` data. The arcade used a 3-voice wavetable chip
 * (32-step, 4-bit waveforms); this approximates its character with small wavetables and pitch
 * sweeps. No samples.
 *
 * It knows nothing of the game: it loads sounds by key and plays them on channels. Which sound
 * belongs to what, and when, is decided in `game/sound/`. A test keeps game code out of here.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled: boolean = true;
  private volume: number = 1;
  private waves = new Map<string, PeriodicWave>();
  private customWaveTables = new Map<string, WaveTable>();
  /** The sounds to play by key. */
  private readonly loaded = new Map<string, SoundAsset>();
  private activeAudioData = new Map<string, Set<{ stop: () => void }>>();

  constructor(private readonly createAudioContext?: () => AudioContext | null) {}

  private initCtx() {
    if (!this.ctx) {
      let created: AudioContext | null = null;
      if (this.createAudioContext) {
        created = this.createAudioContext();
      } else if (typeof window !== "undefined") {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtxCtor) created = new AudioCtxCtor();
      }

      if (created) {
        this.ctx = created;
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
    }

    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  /** Registers a custom 4-bit (0-15) wavetable under `name` for use by `SoundAsset` data. */
  public registerWave(name: string, table: WaveTable): void {
    if (!name || table.length < 2) return;
    this.customWaveTables.set(
      name,
      table.map((v) => Math.max(0, Math.min(15, v)))
    );
    this.waves.delete(name);
  }

  /**
   * The PeriodicWave for a 32-step table (its Fourier series, first 16 harmonics). A sound's own
   * tables (`customWaves`) come first, and are only its own: another sound's wave of the same
   * name stays what it is.
   */
  private wave(name: WaveRef, own?: Record<string, WaveTable>): PeriodicWave {
    const ownTable = own && Object.hasOwn(own, name) ? own[name] : undefined;
    const key = ownTable ? `own:${ownTable.join()}` : name;
    const cached = this.waves.get(key);
    if (cached) return cached;
    const table: WaveTable =
      ownTable ??
      this.customWaveTables.get(name) ??
      (name in WAVES ? WAVES[name as WaveName] : undefined) ??
      WAVES.soft;
    const n = table.length;
    // The chip plays the table as a staircase (each step held), and the hard steps are where
    // its grit comes from: take the staircase's own Fourier series, well past the table's 16
    // smooth harmonics.
    const harmonics = WAVE_HARMONICS;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let k = 1; k <= harmonics; k++) {
      const w = 2 * Math.PI * k;
      for (let i = 0; i < n; i++) {
        const v = (table[i] - WAVE_MIDDLE) / WAVE_MIDDLE;
        const t0 = i / n;
        const t1 = (i + 1) / n;
        real[k] += (2 * v * (Math.sin(w * t1) - Math.sin(w * t0))) / w;
        imag[k] += (2 * v * (Math.cos(w * t0) - Math.cos(w * t1))) / w;
      }
    }
    const periodic = this.ctx!.createPeriodicWave(real, imag);
    this.waves.set(key, periodic);
    return periodic;
  }

  private scheduleToneNodes(
    wave: PeriodicWave,
    sweep: Sweep,
    level: number,
    delay = 0,
    releaseSec = RELEASE_SEC
  ): ScheduledToneNodes | null {
    if (!this.ctx || !this.masterGain || sweep.length === 0) return null;
    const t0 = this.ctx.currentTime + delay;
    const end = t0 + sweep[sweep.length - 1][0];
    const rel = Math.max(0, Math.min(releaseSec, Math.max(0, end - t0)));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.setPeriodicWave(wave);
    osc.frequency.setValueAtTime(sweep[0][1], t0);
    for (const [at, hz] of sweep.slice(1)) osc.frequency.linearRampToValueAtTime(hz, t0 + at);
    gain.gain.setValueAtTime(level, t0);
    gain.gain.setValueAtTime(level, Math.max(t0, end - rel));
    gain.gain.linearRampToValueAtTime(0, end);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t0);
    osc.stop(end + 0.01);
    return { osc, gain };
  }

  private ready(): boolean {
    this.initCtx();
    return !!this.ctx && this.enabled && !!this.masterGain;
  }

  /** Sound on or off. Off ends everything that plays, so nothing comes back halfway. */
  public setEnabled(enabled: boolean) {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(enabled ? this.volume : 0, this.ctx.currentTime);
    }
    if (!enabled) {
      this.stopAllAudioData();
    }
  }

  public setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx && this.enabled) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  public getEnabled() {
    return this.enabled;
  }

  public getVolume() {
    return this.volume;
  }

  /**
   * Puts a sound under a key, to be played by it. Under a key in use, the next `play` has the new
   * sound; what plays already goes on.
   */
  public load(key: string, sound: SoundAsset): void {
    this.loaded.set(key, sound);
  }

  /** Takes a sound away; what plays of it goes on. */
  public unload(key: string): void {
    this.loaded.delete(key);
  }

  /**
   * Plays the sound loaded under `key`. While the sound is off, or can't be had, the playback
   * returned isn't `active`. Throws when nothing is loaded there: that is a mistake in the game.
   */
  public play(key: string, options: PlayOptions = {}): AudioPlaybackHandle {
    const sound = this.loaded.get(key);
    if (!sound) throw new Error(`No sound is loaded as "${key}".`);
    const { channel = key, replace = false, from = 0, rate, seconds, level } = options;
    const speed: PlayAudioDataOptions =
      seconds === undefined ? { playbackRate: rate } : { targetDurationSec: seconds };
    // `startAtSec` counts in the sound's own seconds, `from` in seconds as heard
    const stretch = sound.kind === "sequence" ? resolveSequenceTimeScale(sound, speed) : 1;
    return this.playAudioData(sound, {
      tag: channel,
      replaceTag: replace,
      startAtSec: from / stretch,
      level,
      ...speed,
    });
  }

  /** Ends what plays on a channel, or everything. */
  public stop(channel?: string): void {
    this.stopAudioData(channel);
  }

  /**
   * Gets the audio going: makes it when there is none yet, and asks the browser to let it run,
   * which it does only after the first click or key on the page. Cheap, so ask again whenever
   * something should be heard. Returns whether sounds can be played (false: off, or no audio).
   */
  public wake(): boolean {
    return this.ready();
  }

  /**
   * The audio's own clock: its seconds, and whether it runs (a browser holds it at 0 before the
   * first click). At 0 while there is no audio.
   */
  public get clock(): { time: number; running: boolean } {
    return { time: this.ctx?.currentTime ?? 0, running: this.ctx?.state === "running" };
  }

  /**
   * Plays a portable `SoundAsset` (JSON data or `SoundAssetModel`) produced by code or the
   * external audio analyzer. Supports polyphonic/overlapping sequence tracks as well as
   * continuous LFO and pattern loops with optional FPS alignment (`targetFps`, `targetDurationSec`).
   */
  public playAudioData(
    input: SoundAsset | SoundAssetModel | string,
    options: PlayAudioDataOptions = {}
  ): AudioPlaybackHandle {
    const asset: SoundAsset =
      input instanceof SoundAssetModel ? input.data : parseSoundAsset(input);
    const tag = options.tag ?? asset.id;
    if (options.replaceTag ?? true) {
      this.stopAudioData(tag);
    }

    if (!this.ready() || !this.ctx || !this.masterGain) {
      return {
        id: asset.id,
        kind: asset.kind,
        tag,
        active: false,
        stop: () => {},
        finished: Promise.resolve(),
      };
    }

    if (asset.kind === "sequence") {
      return this.playSequenceAsset(asset, tag, options);
    }
    return this.playLoopAsset(asset, tag, options);
  }

  /** Stops all active `playAudioData` playbacks matching `tag` (or all if omitted). */
  public stopAudioData(tag?: string): void {
    if (tag === undefined) {
      this.stopAllAudioData();
      return;
    }
    const entries = this.activeAudioData.get(tag);
    if (!entries) return;
    for (const entry of Array.from(entries)) {
      entry.stop();
    }
    this.activeAudioData.delete(tag);
  }

  /** Stops every currently active `playAudioData` sequence or loop. */
  public stopAllAudioData(): void {
    for (const tag of Array.from(this.activeAudioData.keys())) {
      this.stopAudioData(tag);
    }
  }

  private registerActiveEntry(tag: string, entry: { stop: () => void }): void {
    let bucket = this.activeAudioData.get(tag);
    if (!bucket) {
      bucket = new Set();
      this.activeAudioData.set(tag, bucket);
    }
    bucket.add(entry);
  }

  private unregisterActiveEntry(tag: string, entry: { stop: () => void }): void {
    const bucket = this.activeAudioData.get(tag);
    if (!bucket) return;
    bucket.delete(entry);
    if (bucket.size === 0) {
      this.activeAudioData.delete(tag);
    }
  }

  private scheduleTracks(
    tracks: readonly SoundSequenceTrack[],
    baseOffsetSec: number,
    timeScale: number,
    levelScale: number,
    fpsBasis: number,
    activeNodes: Set<ScheduledToneNodes>,
    waves?: Record<string, WaveTable>
  ): number {
    let maxEndSec = 0;
    for (const track of tracks) {
      for (const evt of track.events) {
        // Below 0, the event began before the place the sound starts from: play what is left of it
        const from = baseOffsetSec + resolveEventDelaySec(evt, fpsBasis) * timeScale;
        const delay = Math.max(0, from);
        const whole: Sweep = evt.sweep.map(([at, hz]) => [at * timeScale, hz]);
        const scaledSweep = from < 0 ? cutSweep(whole, -from) : whole;
        if (scaledSweep.length === 0) continue;
        const level = Math.max(0, Math.min(1, (evt.level ?? track.level) * levelScale));
        const releaseSec = (evt.releaseSec ?? RELEASE_SEC) * timeScale;
        const nodes = this.scheduleToneNodes(
          this.wave(evt.wave ?? track.wave, waves),
          scaledSweep,
          level,
          delay,
          releaseSec
        );
        if (nodes) {
          activeNodes.add(nodes);
          nodes.osc.onended = () => {
            activeNodes.delete(nodes);
          };
        }
        const eventEnd = delay - baseOffsetSec + scaledSweep[scaledSweep.length - 1][0];
        if (eventEnd > maxEndSec) maxEndSec = eventEnd;
      }
    }
    return maxEndSec;
  }

  private stopScheduledNodes(nodes: Iterable<ScheduledToneNodes>): void {
    for (const item of nodes) {
      try {
        item.osc.stop();
        item.osc.disconnect();
      } catch {
        // ignore already stopped
      }
      try {
        item.gain.disconnect();
      } catch {
        // ignore
      }
    }
  }

  private playSequenceAsset(
    asset: Extract<SoundAsset, { kind: "sequence" }>,
    tag: string,
    options: PlayAudioDataOptions
  ): AudioPlaybackHandle {
    const timeScale = resolveSequenceTimeScale(asset, options);
    const levelScale = options.level ?? 1;
    const skippedSec = Math.max(0, options.startAtSec ?? 0) * timeScale;
    const fpsBasis = asset.timing?.fpsBasis ?? DEFAULT_FPS_BASES.sim;
    const activeNodes = new Set<ScheduledToneNodes>();

    const eventsEndSec = this.scheduleTracks(
      asset.tracks,
      -skippedSec,
      timeScale,
      levelScale,
      fpsBasis,
      activeNodes,
      asset.customWaves
    );
    const totalDurationSec = Math.max(asset.durationSec * timeScale, eventsEndSec) - skippedSec;

    let isActive = true;
    let settled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let resolveFinished!: () => void;
    const finished = new Promise<void>((resolve) => {
      resolveFinished = resolve;
    });

    const entry = {
      stop: () => {
        if (settled) return;
        settled = true;
        isActive = false;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        this.stopScheduledNodes(activeNodes);
        activeNodes.clear();
        this.unregisterActiveEntry(tag, entry);
        resolveFinished();
      },
    };

    this.registerActiveEntry(tag, entry);

    timerId = setTimeout(
      () => {
        if (settled) return;
        settled = true;
        isActive = false;
        timerId = null;
        activeNodes.clear();
        this.unregisterActiveEntry(tag, entry);
        resolveFinished();
      },
      Math.max(0, totalDurationSec * 1000)
    );

    return {
      id: asset.id,
      kind: asset.kind,
      tag,
      get active() {
        return isActive;
      },
      stop: entry.stop,
      finished,
    };
  }

  private playLoopAsset(
    asset: Extract<SoundAsset, { kind: "loop" }>,
    tag: string,
    options: PlayAudioDataOptions
  ): AudioPlaybackHandle {
    const ctx = this.ctx!;
    const masterGain = this.masterGain!;
    const level = Math.max(0, Math.min(1, asset.level * (options.level ?? 1)));
    const { rateHz, periodSec } = resolveLoopTiming(asset, options);

    let isActive = true;
    let settled = false;
    let resolveFinished!: () => void;
    const finished = new Promise<void>((resolve) => {
      resolveFinished = resolve;
    });

    if (asset.loopMode === "lfo" && asset.lfo) {
      const { shape, loHz, hiHz } = asset.lfo;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      const gain = ctx.createGain();

      osc.setPeriodicWave(this.wave(asset.wave, asset.customWaves));
      lfo.type = shape === "sawtooth_up" || shape === "sawtooth_down" ? "sawtooth" : shape;
      const falling = shape === "sawtooth_down";

      osc.frequency.setValueAtTime((loHz + hiHz) / 2, now);
      depth.gain.setValueAtTime(((hiHz - loHz) / 2) * (falling ? -1 : 1), now);
      lfo.frequency.setValueAtTime(rateHz, now);
      gain.gain.setValueAtTime(level, now);

      lfo.connect(depth);
      depth.connect(osc.frequency);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      lfo.start(now);

      const entry = {
        stop: () => {
          if (settled) return;
          settled = true;
          isActive = false;
          for (const node of [osc, lfo]) {
            try {
              node.stop();
              node.disconnect();
            } catch {
              // ignore
            }
          }
          for (const node of [depth, gain]) {
            try {
              node.disconnect();
            } catch {
              // ignore
            }
          }
          this.unregisterActiveEntry(tag, entry);
          resolveFinished();
        },
      };

      this.registerActiveEntry(tag, entry);

      return {
        id: asset.id,
        kind: asset.kind,
        tag,
        get active() {
          return isActive;
        },
        stop: entry.stop,
        finished,
      };
    }

    // Pattern loop: sample-accurate Web Audio lookahead scheduler
    const pattern = asset.pattern!;
    const fpsBasis = asset.timing?.fpsBasis ?? DEFAULT_FPS_BASES.sim;
    const rawPeriodSec =
      pattern.periodSec ?? (pattern.framesPerCycle ? pattern.framesPerCycle / fpsBasis : periodSec);
    const timeScale = rawPeriodSec > 0 ? periodSec / rawPeriodSec : 1;
    const levelScale = options.level ?? 1;
    const activeNodes = new Set<ScheduledToneNodes>();

    let nextCycleTime = ctx.currentTime;
    const scheduleCycle = (cycleTime: number) => {
      const offsetSec = Math.max(0, cycleTime - ctx.currentTime);
      this.scheduleTracks(
        pattern.tracks,
        offsetSec,
        timeScale,
        levelScale,
        fpsBasis,
        activeNodes,
        asset.customWaves
      );
    };

    scheduleCycle(nextCycleTime);
    nextCycleTime += periodSec;

    const lookaheadTimer = setInterval(() => {
      if (settled) return;
      while (nextCycleTime < ctx.currentTime + PATTERN_AHEAD_SEC) {
        scheduleCycle(nextCycleTime);
        nextCycleTime += periodSec;
      }
    }, PATTERN_CHECK_MS);

    const entry = {
      stop: () => {
        if (settled) return;
        settled = true;
        isActive = false;
        clearInterval(lookaheadTimer);
        this.stopScheduledNodes(activeNodes);
        activeNodes.clear();
        this.unregisterActiveEntry(tag, entry);
        resolveFinished();
      },
    };

    this.registerActiveEntry(tag, entry);

    return {
      id: asset.id,
      kind: asset.kind,
      tag,
      get active() {
        return isActive;
      },
      stop: entry.stop,
      finished,
    };
  }
}
