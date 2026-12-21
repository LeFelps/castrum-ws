import type { EarthyAccent, SavedCustomPattern, TrackDocument } from "./track";

export interface ProjectGroup {
  id: string;
  label: string;
  description?: string;
  accent: EarthyAccent;
}

export type AudioExportFormat = "ogg" | "wav";
export type FullMixFormat = "ogg" | "wav" | "mp3";

export interface ExportConfig {
  targetDir: string;
  format: AudioExportFormat;
  oggQuality: number; // 0..10 (default 6)
  alsoExportWav: boolean;
  exportFullMix: boolean;
  fullMixFormat: FullMixFormat;
  applyMasterEqToStems: boolean;
  sampleRate: 44100 | 48000;
  manifestFile: string;
  tailWrapMode: "two-pass";
}

export interface CastrumProject {
  schemaVersion: 1;
  name: string;
  description: string;
  defaultBpm: number;
  defaultLoopBars: number;
  groups: ProjectGroup[];
  export: ExportConfig;
  metadata?: Record<string, string>;
}

export type CustomSampleKind = "oneshot" | "chromatic";

export interface CustomSampleEntry {
  id: string;
  label: string;
  file: string; // relative path inside <project>/samples/
  kind: CustomSampleKind;
  /** Used when kind === "chromatic" (e.g. "c4") */
  rootNote?: string;
}

export interface ProjectSamplesManifest {
  preview?: boolean;
  schemaVersion: 1;
  samples: CustomSampleEntry[];
}

export interface RecentProjectEntry {
  git?: "castrum" | "external";
  path: string;
  name: string;
  lastOpenedAt: number;
}

export interface RecoverySnapshot {
  trackId: string;
  savedAt: number;
  track: TrackDocument;
}

export interface LoadedProject {
  git?: GitState;
  projectDir: string;
  project: CastrumProject;
  tracks: TrackDocument[];
  patterns: SavedCustomPattern[];
  samples: ProjectSamplesManifest;
  recoverySnapshots: RecoverySnapshot[];
}

export const DEFAULT_EXPORT_CONFIG: ExportConfig = {
  targetDir: "./exports",
  format: "ogg",
  oggQuality: 6,
  alsoExportWav: false,
  exportFullMix: false,
  fullMixFormat: "ogg",
  applyMasterEqToStems: false,
  sampleRate: 48000,
  manifestFile: "soundtrack-manifest.json",
  tailWrapMode: "two-pass",
};

export function createDefaultProject(name: string): CastrumProject {
  return {
    schemaVersion: 1,
    name: name.trim() || "Untitled Project",
    description: "",
    defaultBpm: 132,
    defaultLoopBars: 4,
    groups: [
      { id: "main", label: "Main Tracks", accent: "sage" },
      { id: "sketches", label: "Sketches & Ideas", accent: "ochre" },
    ],
    export: { ...DEFAULT_EXPORT_CONFIG },
  };
}

export interface GitAuthor {
  name: string;
  email: string;
}

export interface GitState {
  branch: string;
  message?: string;
  warnings?: string[];
}
