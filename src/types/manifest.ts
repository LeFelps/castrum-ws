import type { AudioExportFormat, FullMixFormat } from "./project";
import type { LayerRole } from "./track";

export interface StemManifestEntry {
  index: number;
  id: string;
  name: string;
  role: LayerRole;
  file: string;
  wavFile?: string;
  defaultGain: number;
  peakDbfs: number;
  stageLabel: string;
  unlockThreshold: number;
  fadeInSec: number;
}

export interface TrackManifestEntry {
  id: string;
  title: string;
  group: string | null;
  tags: string[];
  bpm: number;
  musicalKey: string;
  loopBars: number;
  loopDurationSec: number;
  sampleCount: number;
  format: AudioExportFormat;
  fullMixFile?: string;
  fullMixFormat?: FullMixFormat;
  contentHash: string;
  adaptive: {
    enabled: boolean;
    parameterName: string;
    stepSeconds: number;
  };
  stems: StemManifestEntry[];
  metadata: Record<string, string>;
}

export interface SoundtrackManifest {
  schemaVersion: 1;
  generator: "castrum-ws";
  projectName: string;
  generatedAt: string;
  sampleRate: 44100 | 48000;
  tracks: Record<string, TrackManifestEntry>;
}
