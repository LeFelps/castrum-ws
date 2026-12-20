import type { AudioCommand, AudioEvent } from "@/audio/audio-protocol";
import type { LoopRange } from "@/audio/strudel-compiler";
import {
  LocalStrudelEngine,
  type PlaybackMode,
  type PlaybackSnapshot,
  type PlaybackTelemetry,
} from "@/audio/strudel-engine-local";
import { isElectronRuntime } from "@/bridge/castrum-api";
import type { PatternSection } from "@/types/pattern-builder";
import type { ProjectSamplesManifest } from "@/types/project";
import type { MasterBusConfig, TrackDocument, TrackLayer } from "@/types/track";

export type { PlaybackMode, PlaybackSnapshot, PlaybackTelemetry };

type SnapshotListener = (snapshot: PlaybackSnapshot) => void;

const EMPTY_TELEMETRY: PlaybackTelemetry = {
  cycle: 0,
  bar: 1,
  beat: 1,
  elapsedSec: 0,
  intensityPct: 100,
  layerGains: {},
  masterMeter: {
    peakL: 0,
    peakR: 0,
    rmsL: 0,
    rmsR: 0,
    clipping: false,
  },
};

/**
 * Lightweight UI-side proxy that forwards all Strudel audio commands to the
 * dedicated hidden Electron audio process over a direct MessagePort channel.
 * Zero audio scheduling, zero evaluate(), and zero WebAudio nodes run on the UI thread!
 */
class RemoteStrudelEngineProxy {
  private port: MessagePort | null = null;
  private pendingCommands: AudioCommand[] = [];
  private listeners = new Set<SnapshotListener>();

  private monitorVolume = 0.85;
  private previewLayer: TrackLayer | null = null;
  private lastTelemetry: PlaybackTelemetry = EMPTY_TELEMETRY;
  private lastTelemetryAtMs = 0;
  private lastCps = 0.5;
  private activeLoopBars = 4;
  private waveforms: Record<number, Float32Array> = {};

  private snapshot: PlaybackSnapshot = {
    mode: "stopped",
    trackId: null,
    activeLayerIndices: [],
    soloLayerIndices: [],
    mutedLayerIndices: [],
    previewSectionId: null,
    intensityPct: 100,
    loopRange: { enabled: false, startBar: 1, endBar: 4 },
    isReady: false,
    samplesLoaded: false,
    error: null,
  };

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("message", (event) => {
        if (event.data === "castrum:audio-port" && event.ports[0]) {
          this.attachPort(event.ports[0]);
        }
      });
    }
  }

  private attachPort(port: MessagePort): void {
    if (this.port) {
      try {
        this.port.close();
      } catch {
        // Ignore
      }
    }
    this.port = port;
    this.port.onmessage = (event: MessageEvent<AudioEvent>) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "snapshot") {
        this.snapshot = msg.snapshot;
        this.previewLayer = msg.previewLayer;
        if (msg.snapshot.mode === "stopped") {
          this.waveforms = {};
          this.lastTelemetry = {
            ...EMPTY_TELEMETRY,
            intensityPct: msg.snapshot.intensityPct,
          };
          this.lastTelemetryAtMs = 0;
        }
        for (const listener of this.listeners) {
          listener(this.snapshot);
        }
      } else if (msg.type === "telemetry") {
        this.lastTelemetry = msg.telemetry;
        this.lastTelemetryAtMs = performance.now();
        this.lastCps = msg.cps;
        this.waveforms = msg.waveforms;
      }
    };
    this.port.start();

    // Flush any queued commands sent before the port attached
    if (this.pendingCommands.length > 0) {
      const queued = this.pendingCommands.splice(0, this.pendingCommands.length);
      for (const cmd of queued) {
        this.port.postMessage(cmd);
      }
    }
  }

  private send(cmd: AudioCommand): void {
    if (this.port) {
      this.port.postMessage(cmd);
    } else {
      // Keep queue bounded while waiting for port handshake
      if (this.pendingCommands.length > 32) {
        this.pendingCommands.shift();
      }
      this.pendingCommands.push(cmd);
    }
  }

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
    return null;
  }

  getPreviewLayer(): TrackLayer | null {
    return this.previewLayer;
  }

  async ensureInitialized(): Promise<void> {
    this.send({ type: "ensureInitialized" });
  }

  async syncProjectSamples(manifest: ProjectSamplesManifest): Promise<void> {
    this.send({ type: "syncProjectSamples", manifest });
  }

  setMonitorVolume(vol: number): void {
    this.monitorVolume = Math.max(0, Math.min(1.2, vol));
    this.send({ type: "setMonitorVolume", vol: this.monitorVolume });
  }

  getMonitorVolume(): number {
    return this.monitorVolume;
  }

  applyMasterBusConfig(config: MasterBusConfig): void {
    this.send({ type: "applyMasterBusConfig", config });
  }

  setLoopRange(range: LoopRange): void {
    this.snapshot = { ...this.snapshot, loopRange: range };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
    this.send({ type: "setLoopRange", range });
  }

  stop(): void {
    this.send({ type: "stop" });
  }

  async playTrack(track: TrackDocument): Promise<void> {
    this.activeLoopBars = Math.max(1, track.loopBars);
    this.lastCps = track.bpm / 60 / 4;
    this.send({ type: "playTrack", track });
  }

  async playSolo(track: TrackDocument, layerIndex: number): Promise<void> {
    this.activeLoopBars = Math.max(1, track.loopBars);
    this.lastCps = track.bpm / 60 / 4;
    this.send({ type: "playSolo", track, layerIndex });
  }

  async playCustomLayers(
    track: TrackDocument,
    layerIndices: number[]
  ): Promise<void> {
    this.activeLoopBars = Math.max(1, track.loopBars);
    this.lastCps = track.bpm / 60 / 4;
    this.send({ type: "playCustomLayers", track, layerIndices });
  }

  async playSectionPreview(
    track: TrackDocument,
    layerIndex: number,
    section: PatternSection,
    allSections: PatternSection[]
  ): Promise<void> {
    this.activeLoopBars = Math.max(1, track.loopBars);
    this.lastCps = track.bpm / 60 / 4;
    this.send({
      type: "playSectionPreview",
      track,
      layerIndex,
      section,
      allSections,
    });
  }

  async playCumulative(track: TrackDocument, upToIndex: number): Promise<void> {
    this.activeLoopBars = Math.max(1, track.loopBars);
    this.lastCps = track.bpm / 60 / 4;
    this.send({ type: "playCumulative", track, upToIndex });
  }

  async setAdaptiveIntensity(
    track: TrackDocument,
    intensityPct: number
  ): Promise<void> {
    this.activeLoopBars = Math.max(1, track.loopBars);
    this.lastCps = track.bpm / 60 / 4;
    this.send({ type: "setAdaptiveIntensity", track, intensityPct });
  }

  async playEscalation(track: TrackDocument): Promise<void> {
    this.activeLoopBars = Math.max(1, track.loopBars);
    this.lastCps = track.bpm / 60 / 4;
    this.send({ type: "playEscalation", track });
  }

  syncTrackEdits(track: TrackDocument): void {
    if (this.snapshot.mode === "stopped" || this.snapshot.trackId !== track.id) {
      return;
    }
    this.activeLoopBars = Math.max(1, track.loopBars);
    this.lastCps = track.bpm / 60 / 4;
    this.send({ type: "syncTrackEdits", track });
  }

  getCurrentCycle(): number {
    if (this.snapshot.mode === "stopped" || this.lastTelemetryAtMs === 0) {
      return 0;
    }
    // Smooth 60fps local interpolation between 30fps telemetry packets
    const dtSec = Math.min(
      0.15,
      Math.max(0, (performance.now() - this.lastTelemetryAtMs) / 1000)
    );
    return Math.max(0, this.lastTelemetry.cycle + dtSec * this.lastCps);
  }

  getTelemetry(): PlaybackTelemetry {
    if (this.snapshot.mode === "stopped") {
      return {
        ...EMPTY_TELEMETRY,
        intensityPct: this.snapshot.intensityPct,
      };
    }
    const cycle = this.getCurrentCycle();
    const totalBars = Math.max(1, this.activeLoopBars);
    const wrappedCycle = cycle % totalBars;
    const bar = Math.floor(wrappedCycle) + 1;
    const beat = Math.floor((wrappedCycle % 1) * 4) + 1;
    return {
      ...this.lastTelemetry,
      cycle,
      bar,
      beat,
    };
  }

  getLayerWaveform(analyzerId: number): Float32Array | null {
    return this.waveforms[analyzerId] ?? null;
  }

  async auditionToken(token: string, layer: TrackLayer): Promise<void> {
    this.send({ type: "auditionToken", token, layer });
  }
}

export const strudelEngine: LocalStrudelEngine | RemoteStrudelEngineProxy =
  isElectronRuntime()
    ? new RemoteStrudelEngineProxy()
    : new LocalStrudelEngine();
