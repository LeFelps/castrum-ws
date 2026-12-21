import {
  analysers,
  evaluate,
  getAnalyzerData,
  getAudioContext,
  getSuperdoughAudioController,
  hush,
  initAudio,
  initStrudel,
  registerSound,
  setMaxPolyphony,
  superdough,
} from "@strudel/web";
import type { StrudelRepl } from "@strudel/web";
import { getInstrumentById } from "@/data/instruments";
import { MasterBusChain, type MasterMeterReading } from "@/audio/master-bus";
import {
  loadBuiltinOfflineSamples,
  registerProjectCustomSamples,
} from "@/audio/sample-registry";
import {
  buildSingleSectionPreviewLayer,
} from "@/audio/pattern-builder/pattern-builder";
import type { PatternSection } from "@/types/pattern-builder";
import {
  compileTrackCode,
  computeAdaptiveLayerMultipliers,
} from "@/audio/strudel-compiler";
import { createWorkerTimer, type WorkerTimerHandle } from "@/audio/worker-clock";
import type { ProjectSamplesManifest } from "@/types/project";
import {
  DEFAULT_MASTER_BUS,
  type MasterBusConfig,
  type TrackDocument,
  type TrackLayer,
} from "@/types/track";

export type PlaybackMode =
  | "stopped"
  | "playing"
  | "solo"
  | "cumulative"
  | "custom"
  | "escalation"
  | "adaptive_scrub";

export interface PlaybackSnapshot {
  mode: PlaybackMode;
  trackId: string | null;
  activeLayerIndices: number[];
  soloLayerIndices: number[];
  mutedLayerIndices: number[];
  previewSectionId: string | null;
  intensityPct: number;
  isReady: boolean;
  samplesLoaded: boolean;
  error: string | null;
}

export interface PlaybackTelemetry {
  cycle: number;
  bar: number;
  beat: number;
  elapsedSec: number;
  intensityPct: number;
  layerGains: Record<string, number>;
  masterMeter: MasterMeterReading;
}

type SnapshotListener = (snapshot: PlaybackSnapshot) => void;

function safeStop(node: AudioScheduledSourceNode, endTime: number): void {
  try {
    node.stop(endTime);
  } catch {
    // Already stopped
  }
}

function registerFallbackDrumSynths(): void {
  const createNoiseBuffer = (ctx: AudioContext, durationSec: number) => {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  };

  registerSound("bd", (t, _val, onended) => {
    const ctx = getAudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.085);
    gain.gain.setValueAtTime(0.95, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + 0.26);
    osc.onended = () => onended();
    return { node: gain, stop: (end) => safeStop(osc, Math.max(t + 0.02, end)) };
  });

  registerSound("sd", (t, _val, onended) => {
    const ctx = getAudioContext();
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 0.18);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(1400, t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.7, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    noise.connect(hp).connect(gain);
    noise.start(t);
    noise.stop(t + 0.18);
    noise.onended = () => onended();
    return { node: gain, stop: (end) => safeStop(noise, Math.max(t + 0.02, end)) };
  });

  registerSound("hh", (t, _val, onended) => {
    const ctx = getAudioContext();
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 0.055);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(6800, t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.45, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    noise.connect(hp).connect(gain);
    noise.start(t);
    noise.stop(t + 0.055);
    noise.onended = () => onended();
    return { node: gain, stop: (end) => safeStop(noise, Math.max(t + 0.015, end)) };
  });
}

export class LocalStrudelEngine {
  private initPromise: Promise<void> | null = null;
  private repl: StrudelRepl | null = null;
  private audioCtx: AudioContext | null = null;
  private masterBus: MasterBusChain | null = null;
  private workerTimer: WorkerTimerHandle | null = null;
  private listeners = new Set<SnapshotListener>();

  private activeTrack: TrackDocument | null = null;
  private monitorVolume = 0.85;
  private playbackStartMs = 0;
  private escalationStartMs = 0;
  private escalationTimerId: number | null = null;
  private previewGeneration = 0;
  private hotReloadTimerId: number | null = null;
  private lastCompiledCode = "";
  private currentLayerMultipliers: Record<string, number> = {};
  private previewSection: {
    layerIndex: number;
    sectionId: string;
    layer: TrackLayer;
  } | null = null;

  private snapshot: PlaybackSnapshot = {
    mode: "stopped",
    trackId: null,
    activeLayerIndices: [],
    soloLayerIndices: [],
    mutedLayerIndices: [],
    previewSectionId: null,
    intensityPct: 100,
    isReady: false,
    samplesLoaded: false,
    error: null,
  };

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): PlaybackSnapshot {
    return this.snapshot;
  }

  getAudioContext(): AudioContext | null {
    return this.audioCtx;
  }

  getPreviewLayer(): TrackLayer | null {
    return this.previewSection?.layer ?? null;
  }

  getActiveBpm(): number {
    return this.activeTrack?.bpm ?? 120;
  }

  getActiveLayerCount(): number {
    return this.activeTrack?.layers.length ?? 0;
  }

  private restoreMonitorGain(): void {
    if (!this.audioCtx || !this.masterBus) return;
    const now = this.audioCtx.currentTime;
    const param = this.masterBus.monitorGain.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(this.monitorVolume, now + 0.02);
  }

  private fadeOutMaster(): void {
    if (!this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    if (this.masterBus) {
      const param = this.masterBus.monitorGain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(0, now + 0.12);
    }
    try {
      const controller = getSuperdoughAudioController();
      const layerCount = Math.max(1, this.activeTrack?.layers.length ?? 8);
      for (let i = 1; i <= layerCount; i++) {
        const orbit = controller.getOrbit(i);
        orbit.output.gain.cancelScheduledValues(now);
        orbit.output.gain.setTargetAtTime(0, now, 0.03);
      }
    } catch {
      // Ignore if controller not initialized
    }
  }

  private emit(patch: Partial<PlaybackSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private unlockAudioContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === "closed") {
      this.audioCtx = new window.AudioContext();
    }
    if (this.audioCtx.state === "suspended") {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  private spliceMasterBus(config: MasterBusConfig = DEFAULT_MASTER_BUS): void {
    if (!this.audioCtx) return;
    try {
      const controller = getSuperdoughAudioController();
      if (!this.masterBus || this.masterBus.ctx !== this.audioCtx) {
        this.masterBus?.disconnect();
        this.masterBus = new MasterBusChain(this.audioCtx, config, {
          includeGlue: true,
          includeTone: true,
          monitorVolume: this.monitorVolume,
        });
        controller.output.destinationGain.disconnect();
        controller.output.destinationGain.connect(this.masterBus.input);
      } else {
        this.masterBus.applyConfig(config);
      }
    } catch {
      // Fallback safely if superdough controller is not yet created
    }
  }

  async ensureInitialized(): Promise<void> {
    const ctx = this.unlockAudioContext();

    if (this.initPromise) {
      await this.initPromise;
      if (ctx.state === "suspended") await ctx.resume();
      return;
    }

    this.initPromise = (async () => {
      try {
        this.workerTimer = createWorkerTimer();
        this.repl = await initStrudel({
          audioContext: ctx,
          latency: 0.18,
          setInterval: this.workerTimer.setInterval,
          clearInterval: this.workerTimer.clearInterval,
          onEvalError: (err) => {
            const msg = err instanceof Error ? err.message : String(err);
            this.emit({ error: msg });
          },
          prebake: async () => {
            await initAudio();
            setMaxPolyphony(256);
            registerFallbackDrumSynths();
          },
        });

        this.spliceMasterBus(this.activeTrack?.masterBus ?? DEFAULT_MASTER_BUS);
        if (ctx.state === "suspended") await ctx.resume();

        const loaded = await loadBuiltinOfflineSamples();
        this.emit({ isReady: true, samplesLoaded: loaded, error: null });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.emit({ error: `Audio engine init failed: ${msg}` });
        this.initPromise = null;
        throw err;
      }
    })();

    await this.initPromise;
  }

  async syncProjectSamples(manifest: ProjectSamplesManifest): Promise<void> {
    if (!this.snapshot.isReady) return;
    await registerProjectCustomSamples(manifest);
  }

  setMonitorVolume(vol: number): void {
    this.monitorVolume = Math.max(0, Math.min(1.2, vol));
    this.masterBus?.setMonitorVolume(this.monitorVolume);
  }

  getMonitorVolume(): number {
    return this.monitorVolume;
  }

  applyMasterBusConfig(config: MasterBusConfig): void {
    this.masterBus?.applyConfig(config);
  }

  /**
   * Modulates each layer's dedicated Superdough Orbit GainNode directly on the
   * WebAudio thread (zero JS re-eval, zero dropped beats, true smooth fades).
   */
  private applyOrbitGains(
    track: TrackDocument,
    multipliers: Record<string, number>,
    timeConstant = 0.035
  ): void {
    this.currentLayerMultipliers = { ...multipliers };
    if (!this.audioCtx) return;
    try {
      const controller = getSuperdoughAudioController();
      const now = this.audioCtx.currentTime;
      track.layers.forEach((layer, idx) => {
        const orbit = controller.getOrbit(idx + 1);
        const target = Math.max(0, Math.min(1.5, multipliers[layer.id] ?? 0));
        orbit.output.gain.setTargetAtTime(target, now, timeConstant);
      });
    } catch {
      // Ignore before first evaluation
    }
  }

  private clearEscalationTimer(): void {
    if (this.escalationTimerId !== null) {
      window.clearInterval(this.escalationTimerId);
      this.escalationTimerId = null;
    }
  }

  stop(): void {
    this.previewGeneration++;
    this.clearEscalationTimer();
    this.previewSection = null;
    if (this.hotReloadTimerId !== null) {
      window.clearTimeout(this.hotReloadTimerId);
      this.hotReloadTimerId = null;
    }
    this.fadeOutMaster();
    try {
      if (this.snapshot.isReady) {
        hush();
      }
    } catch {
      // Ignore
    }
    this.playbackStartMs = 0;
    this.lastCompiledCode = "";
    this.currentLayerMultipliers = {};
    this.emit({
      mode: "stopped",
      activeLayerIndices: [],
      soloLayerIndices: [],
      previewSectionId: null,
      error: null,
    });
  }

  async playTrack(track: TrackDocument, samples?:ProjectSamplesManifest): Promise<void> {
    const generation=++this.previewGeneration;
    if(samples){
      await this.ensureInitialized();
      if(generation!==this.previewGeneration)return;
      await this.syncProjectSamples(samples);
      if(generation!==this.previewGeneration)return;
    }
    this.clearEscalationTimer();
    this.previewSection = null;
    this.activeTrack = track;
    await this.ensureInitialized();
    this.spliceMasterBus(track.masterBus);
    this.restoreMonitorGain();

    const activeIndices = track.layers
      .map((l, idx) => (l.enabled ? idx : -1))
      .filter((idx) => idx >= 0);

    const mults: Record<string, number> = {};
    track.layers.forEach((l) => {
      mults[l.id] = l.enabled ? 1 : 0;
    });

    this.playbackStartMs = performance.now();
    this.emit({
      mode: "playing",
      trackId: track.id,
      activeLayerIndices: activeIndices,
      soloLayerIndices: [],
      previewSectionId: null,
      intensityPct: 100,
      error: null,
    });

    await this.evaluateAllEnabledLayers(true);
    this.applyOrbitGains(track, mults, 0.02);
  }

  async playSolo(track: TrackDocument, layerIndex: number): Promise<void> {
    this.clearEscalationTimer();
    this.previewSection = null;
    this.activeTrack = track;
    await this.ensureInitialized();
    this.spliceMasterBus(track.masterBus);
    this.restoreMonitorGain();

    const mults: Record<string, number> = {};
    track.layers.forEach((l, idx) => {
      mults[l.id] = idx === layerIndex ? 1 : 0;
    });

    if (this.playbackStartMs === 0) this.playbackStartMs = performance.now();
    this.emit({
      mode: "solo",
      trackId: track.id,
      activeLayerIndices: [layerIndex],
      soloLayerIndices: [layerIndex],
      previewSectionId: null,
      error: null,
    });

    await this.evaluateAllEnabledLayers(true, [layerIndex]);
    this.applyOrbitGains(track, mults, 0.02);
  }

  async playCustomLayers(
    track: TrackDocument,
    layerIndices: number[]
  ): Promise<void> {
    this.clearEscalationTimer();
    this.previewSection = null;
    this.activeTrack = track;
    await this.ensureInitialized();
    this.spliceMasterBus(track.masterBus);
    this.restoreMonitorGain();

    const validIndices = Array.from(
      new Set(layerIndices.filter((i) => i >= 0 && i < track.layers.length))
    ).sort((a, b) => a - b);

    if (validIndices.length === 0) {
      this.stop();
      return;
    }

    const mults: Record<string, number> = {};
    track.layers.forEach((l, idx) => {
      mults[l.id] = validIndices.includes(idx) ? 1 : 0;
    });

    if (this.playbackStartMs === 0) this.playbackStartMs = performance.now();
    this.emit({
      mode: validIndices.length === 1 ? "solo" : "custom",
      trackId: track.id,
      activeLayerIndices: validIndices,
      soloLayerIndices: validIndices.length === 1 ? validIndices : [],
      previewSectionId: null,
      error: null,
    });

    await this.evaluateAllEnabledLayers(true, validIndices);
    this.applyOrbitGains(track, mults, 0.02);
  }

  async playSectionPreview(
    track: TrackDocument,
    layerIndex: number,
    section: PatternSection,
    allSections: PatternSection[]
  ): Promise<void> {
    this.clearEscalationTimer();
    this.activeTrack = track;
    await this.ensureInitialized();
    this.spliceMasterBus(track.masterBus);
    this.restoreMonitorGain();

    const baseLayer = track.layers[layerIndex];
    if (!baseLayer || section.blocks.length === 0) {
      this.stop();
      return;
    }

    const previewLayer = buildSingleSectionPreviewLayer(
      baseLayer,
      section,
      allSections
    );
    this.previewSection = {
      layerIndex,
      sectionId: section.id,
      layer: previewLayer,
    };

    const mults: Record<string, number> = {};
    track.layers.forEach((l, idx) => {
      mults[l.id] = idx === layerIndex ? 1 : 0;
    });

    if (this.playbackStartMs === 0) this.playbackStartMs = performance.now();
    this.emit({
      mode: "solo",
      trackId: track.id,
      activeLayerIndices: [layerIndex],
      soloLayerIndices: [layerIndex],
      previewSectionId: section.id,
      error: null,
    });

    await this.evaluateAllEnabledLayers(true, [layerIndex]);
    this.applyOrbitGains(track, mults, 0.02);
  }

  async playCumulative(track: TrackDocument, upToIndex: number): Promise<void> {
    this.clearEscalationTimer();
    this.previewSection = null;
    this.activeTrack = track;
    await this.ensureInitialized();
    this.spliceMasterBus(track.masterBus);
    this.restoreMonitorGain();

    const activeIndices: number[] = [];
    const mults: Record<string, number> = {};
    track.layers.forEach((l, idx) => {
      const on = idx <= upToIndex && (l.enabled || idx === upToIndex);
      if (on) activeIndices.push(idx);
      mults[l.id] = on ? 1 : 0;
    });

    if (this.playbackStartMs === 0) this.playbackStartMs = performance.now();
    this.emit({
      mode: "cumulative",
      trackId: track.id,
      activeLayerIndices: activeIndices,
      soloLayerIndices: [],
      previewSectionId: null,
      error: null,
    });

    await this.evaluateAllEnabledLayers(true, activeIndices);
    this.applyOrbitGains(track, mults, 0.03);
  }

  /**
   * Live real-time Adaptive Intensity scrubbing (0..100%).
   * Runs entirely on dedicated WebAudio orbits — zero Strudel re-evaluation, zero skipped beats!
   */
  async setAdaptiveIntensity(track: TrackDocument, intensityPct: number): Promise<void> {
    this.clearEscalationTimer();
    const clamped = Math.max(0, Math.min(100, intensityPct));
    this.activeTrack = track;

    const mults = computeAdaptiveLayerMultipliers(track.layers, clamped);
    const activeIndices = track.layers
      .map((l, idx) => ((mults[l.id] ?? 0) > 0.01 ? idx : -1))
      .filter((idx) => idx >= 0);

    const needsRecompile =
      this.snapshot.mode === "stopped" ||
      this.snapshot.trackId !== track.id ||
      this.snapshot.mode === "solo" ||
      this.snapshot.mode === "cumulative";

    if (needsRecompile) {
      this.previewSection = null;
      await this.ensureInitialized();
      this.spliceMasterBus(track.masterBus);
      this.restoreMonitorGain();
      if (this.playbackStartMs === 0) this.playbackStartMs = performance.now();
      this.emit({
        mode: "adaptive_scrub",
        trackId: track.id,
        activeLayerIndices: activeIndices,
        intensityPct: clamped,
        error: null,
      });
      await this.evaluateAllEnabledLayers(false);
      this.applyOrbitGains(track, mults, 0.04);
      return;
    }

    this.applyOrbitGains(track, mults, 0.04);
    this.emit({
      mode: "adaptive_scrub",
      activeLayerIndices: activeIndices,
      intensityPct: clamped,
    });
  }

  /**
   * Smoothly sweeps Adaptive Intensity from 0% -> 100% across enabled layers.
   * Compiles Strudel ONCE, then ramps native WebAudio orbit GainNodes cleanly.
   */
  async playEscalation(track: TrackDocument): Promise<void> {
    this.clearEscalationTimer();
    this.previewSection = null;
    this.activeTrack = track;
    await this.ensureInitialized();
    this.spliceMasterBus(track.masterBus);
    this.restoreMonitorGain();

    const enabledCount = Math.max(1, track.layers.filter((l) => l.enabled).length);
    const totalDurationSec = enabledCount * Math.max(2, track.adaptive.stepSeconds);

    this.escalationStartMs = performance.now();
    this.playbackStartMs = this.escalationStartMs;

    const initialMults = computeAdaptiveLayerMultipliers(track.layers, 0);
    this.emit({
      mode: "escalation",
      trackId: track.id,
      activeLayerIndices: track.layers
        .map((l, idx) => ((initialMults[l.id] ?? 0) > 0.01 ? idx : -1))
        .filter((idx) => idx >= 0),
      intensityPct: 0,
      error: null,
    });

    await this.evaluateAllEnabledLayers(true);
    this.applyOrbitGains(track, initialMults, 0.02);

    // Lightweight audio-thread ramp loop (only emits React snapshot when a new layer unlocks!)
    this.escalationTimerId = window.setInterval(() => {
      if (this.snapshot.mode !== "escalation" || !this.activeTrack) {
        this.clearEscalationTimer();
        return;
      }
      const elapsedSec = (performance.now() - this.escalationStartMs) / 1000;
      const pct = Math.min(100, (elapsedSec / totalDurationSec) * 100);
      const mults = computeAdaptiveLayerMultipliers(this.activeTrack.layers, pct);
      this.applyOrbitGains(this.activeTrack, mults, 0.08);
      const activeIndices = this.activeTrack.layers
        .map((l, idx) => ((mults[l.id] ?? 0) > 0.01 ? idx : -1))
        .filter((idx) => idx >= 0);
      const layersChanged =
        activeIndices.length !== this.snapshot.activeLayerIndices.length ||
        activeIndices.some((v, i) => v !== this.snapshot.activeLayerIndices[i]);
      if (layersChanged || pct >= 100) {
        this.emit({ activeLayerIndices: activeIndices, intensityPct: pct });
      } else {
        this.snapshot = { ...this.snapshot, intensityPct: pct };
      }
      if (pct >= 100) {
        this.clearEscalationTimer();
      }
    }, 33);
  }

  syncTrackEdits(track: TrackDocument): void {
    if (this.snapshot.mode === "stopped" || this.snapshot.trackId !== track.id) {
      return;
    }
    this.activeTrack = track;
    this.masterBus?.applyConfig(track.masterBus);
    this.scheduleHotReload();
  }

  private scheduleHotReload(): void {
    if (this.hotReloadTimerId !== null) {
      window.clearTimeout(this.hotReloadTimerId);
    }
    this.hotReloadTimerId = window.setTimeout(() => {
      this.hotReloadTimerId = null;
      void this.evaluateAllEnabledLayers(false);
    }, 110);
  }

  private async evaluateAllEnabledLayers(
    force = false,
    overrideIndices?: number[]
  ): Promise<void> {
    if (!this.activeTrack || !this.snapshot.isReady) return;
    if (this.audioCtx?.state === "suspended") {
      await this.audioCtx.resume();
    }

    const indices =
      overrideIndices ??
      (this.snapshot.mode === "solo" ||
      this.snapshot.mode === "custom" ||
      this.snapshot.mode === "cumulative"
        ? this.snapshot.activeLayerIndices
        : this.activeTrack.layers
            .map((l, idx) => (l.enabled ? idx : -1))
            .filter((idx) => idx >= 0));

    const effectiveTrack =
      this.previewSection && this.activeTrack
        ? {
            ...this.activeTrack,
            layers: this.activeTrack.layers.map((l, idx) =>
              idx === this.previewSection?.layerIndex
                ? this.previewSection.layer
                : l
            ),
          }
        : this.activeTrack;

    const code = compileTrackCode(effectiveTrack, {
      layerIndices: indices,
      forExport: false,
      samplesLoaded: this.snapshot.samplesLoaded,
      useDedicatedOrbits: true,
    });

    if (!force && code === this.lastCompiledCode) return;
    this.lastCompiledCode = code;

    try {
      await evaluate(code, true);
      if (this.snapshot.error) {
        this.emit({ error: null });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.emit({ error: msg });
    }
  }

  /**
   * Zero-rerender transient telemetry read via requestAnimationFrame in UI leaves.
   */
  getTelemetry(): PlaybackTelemetry {
    const cycle = this.getCurrentCycle();
    const totalBars = Math.max(1, this.activeTrack?.loopBars ?? 4);
    const wrappedCycle = cycle % totalBars;
    const bar = Math.floor(wrappedCycle) + 1;
    const beat = Math.floor((wrappedCycle % 1) * 4) + 1;
    const elapsedSec =
      this.snapshot.mode === "stopped" || this.playbackStartMs === 0
        ? 0
        : (performance.now() - this.playbackStartMs) / 1000;

    return {
      cycle,
      bar,
      beat,
      elapsedSec,
      intensityPct: this.snapshot.intensityPct,
      layerGains: this.currentLayerMultipliers,
      masterMeter: this.masterBus?.readMeter() ?? {
        peakL: 0,
        peakR: 0,
        rmsL: 0,
        rmsR: 0,
        clipping: false,
      },
    };
  }

  getCurrentCycle(): number {
    if (this.snapshot.mode === "stopped" || !this.repl?.scheduler?.started) {
      return 0;
    }
    const rawNow = this.repl.scheduler.now();
    const cps = this.activeTrack ? this.activeTrack.bpm / 60 / 4 : 0.5;
    const baseLatency = this.audioCtx?.baseLatency ?? 0.015;
    const latencyCompSec = 0.02 + baseLatency;
    return Math.max(0, rawNow - latencyCompSec * cps);
  }

  getLayerWaveform(analyzerId: number): Float32Array | null {
    try {
      if (!this.snapshot.isReady || !analysers[analyzerId]) return null;
      return getAnalyzerData("time", analyzerId) ?? null;
    } catch {
      return null;
    }
  }

  async auditionToken(token: string, layer: TrackLayer): Promise<void> {
    const trimmed = token.trim();
    if (!trimmed || trimmed === "~" || trimmed === "-" || trimmed === "_") return;
    await this.ensureInitialized();
    this.restoreMonitorGain();
    const ctx = this.audioCtx ?? getAudioContext();
    if (ctx.state === "suspended") await ctx.resume();

    const baseTime = ctx.currentTime + 0.04;
    const gain = Math.min(1.1, Math.max(0.35, layer.gain));
    const inst = getInstrumentById(layer.instrument);

    const core = trimmed.replace(/\*\d+$/, "").trim();
    const parts =
      core.startsWith("[") && core.endsWith("]")
        ? core.slice(1, -1).split(/[,\s]+/).filter(Boolean)
        : [core];

    for (const part of parts) {
      if (part === "~" || part === "_") continue;
      if (layer.mode === "drums") {
        const [cleanDrum] = part.split(":");
        const bank =
          this.snapshot.samplesLoaded && layer.drumBank && layer.drumBank !== "none"
            ? layer.drumBank
            : undefined;
        void superdough(
          { s: cleanDrum, bank, gain, cutoff: layer.lpf, room: Math.min(0.4, layer.room) },
          baseTime,
          0.24,
          1
        );
      } else {
        void superdough(
          {
            note: part,
            s: inst.synthSource,
            gain,
            cutoff: layer.lpf,
            attack: Math.min(0.18, layer.attack),
            release: Math.min(0.75, Math.max(0.12, layer.release)),
            room: Math.min(0.5, layer.room),
          },
          baseTime,
          0.42,
          1
        );
      }
    }
  }
}
