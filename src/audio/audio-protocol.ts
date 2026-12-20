import type { LoopRange } from "@/audio/strudel-compiler";
import type {
  PlaybackSnapshot,
  PlaybackTelemetry,
} from "@/audio/strudel-engine-local";
import type { PatternSection } from "@/types/pattern-builder";
import type { ProjectSamplesManifest } from "@/types/project";
import type { MasterBusConfig, TrackDocument, TrackLayer } from "@/types/track";

export type AudioCommand =
  | { type: "ensureInitialized" }
  | { type: "syncProjectSamples"; manifest: ProjectSamplesManifest }
  | { type: "setMonitorVolume"; vol: number }
  | { type: "applyMasterBusConfig"; config: MasterBusConfig }
  | { type: "setLoopRange"; range: LoopRange }
  | { type: "stop" }
  | { type: "playTrack"; track: TrackDocument }
  | { type: "playSolo"; track: TrackDocument; layerIndex: number }
  | { type: "playCustomLayers"; track: TrackDocument; layerIndices: number[] }
  | {
      type: "playSectionPreview";
      track: TrackDocument;
      layerIndex: number;
      section: PatternSection;
      allSections: PatternSection[];
    }
  | { type: "playCumulative"; track: TrackDocument; upToIndex: number }
  | { type: "setAdaptiveIntensity"; track: TrackDocument; intensityPct: number }
  | { type: "playEscalation"; track: TrackDocument }
  | { type: "syncTrackEdits"; track: TrackDocument }
  | { type: "auditionToken"; token: string; layer: TrackLayer };

export type AudioEvent =
  | {
      type: "snapshot";
      snapshot: PlaybackSnapshot;
      previewLayer: TrackLayer | null;
    }
  | {
      type: "telemetry";
      telemetry: PlaybackTelemetry;
      cps: number;
      waveforms: Record<number, Float32Array>;
    };
