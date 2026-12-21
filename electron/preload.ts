import type { Apply, Status, Detail, Outcome, CloudRequest, CloudResult } from "../src/types/source-control";
import type { UpdateChannel, UpdateState } from "./services/updates";
import { contextBridge, ipcRenderer } from "electron";
import type { SoundtrackManifest } from "../src/types/manifest";
import type {
  CastrumProject,
  GitAuthor,
  GitState,
  CustomSampleKind,
  ExportConfig,
  LoadedProject,
  ProjectSamplesManifest,
  RecentProjectEntry,
} from "../src/types/project";
import type { SavedCustomPattern, TrackDocument } from "../src/types/track";
import type {
  WriteTrackAudioRequest,
  WrittenTrackAudioResult,
} from "./ipc/audio-export";
import type { FfmpegStatus } from "./services/ffmpeg";

export interface AppInfo {
  name: string;
  version: string;
  platform: NodeJS.Platform;
  electronVersion: string;
  userDataPath: string;
}

export type MenuAction =
  | "new-project"
  | "open-project"
  | "save"
  | "export"
  | "undo"
  | "redo"
  | "quick-switcher"
  | "reload";

export interface CreateProjectRequest {
  name: string;
  description?: string;
  includeGdIgnore?: boolean;
  createStarterTrack?: boolean;
}

export interface ImportSampleRequest {
  id?: string;
  label?: string;
  kind: CustomSampleKind;
  rootNote?: string;
}

export interface CastrumBridge {
  sourceStatus: (dir:string, full?:boolean)=>Promise<Status>;
  sourceDetail: (dir:string, oid:string)=>Promise<Detail>;
  sourcePreview: (dir:string, oid:string)=>Promise<ProjectSamplesManifest>;
  sourceApply: (dir:string, action:Apply)=>Promise<Outcome>;
  github: (request:CloudRequest)=>Promise<CloudResult>;
  canEnableGit: (dir: string) => Promise<boolean>;
  gitIdentity: (dir: string) => Promise<GitAuthor>;
  commitProject: (dir: string, author?: GitAuthor) => Promise<GitState>;
  getUpdateState: () => Promise<UpdateState>;
  checkUpdates: (channel?: UpdateChannel) => Promise<void>;
  installUpdate: () => Promise<void>;
  onUpdate: (handler: (state: UpdateState) => void) => () => void;
  getAppInfo: () => Promise<AppInfo>;
  openExternal: (url: string) => Promise<void>;
  setWindowTitle: (title: string) => Promise<void>;
  confirmClose: () => Promise<void>;
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<boolean>;
  isWindowMaximized: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  toggleDevTools: () => Promise<void>;
  reloadWindow: () => Promise<void>;
  onCloseRequested: (handler: () => void) => () => void;
  onMaximizedChanged: (handler: (maximized: boolean) => void) => () => void;
  onMenuAction: (handler: (action: MenuAction) => void) => () => void;

  // Project & Track Filesystem
  listRecentProjects: () => Promise<RecentProjectEntry[]>;
  pickDirectory: (title?: string) => Promise<string | null>;
  pickLegacyJson: () => Promise<string | null>;
  createProject: (
    dirPath: string,
    options: CreateProjectRequest
  ) => Promise<LoadedProject>;
  openProject: (dirPath: string) => Promise<LoadedProject>;
  importLegacyProject: (
    targetDir: string,
    legacyJsonPath: string,
    projectName?: string
  ) => Promise<LoadedProject>;
  saveProjectConfig: (
    projectDir: string,
    project: CastrumProject
  ) => Promise<CastrumProject>;
  saveTrack: (projectDir: string, track: TrackDocument) => Promise<TrackDocument>;
  deleteTrack: (projectDir: string, trackId: string) => Promise<void>;
  savePatternLibrary: (
    projectDir: string,
    patterns: SavedCustomPattern[]
  ) => Promise<void>;
  writeRecoverySnapshot: (projectDir: string, track: TrackDocument) => Promise<void>;
  clearRecoverySnapshot: (projectDir: string, trackId: string) => Promise<void>;

  // Project Custom Samples
  pickSampleFile: () => Promise<string | null>;
  importSample: (
    projectDir: string,
    sourceFilePath: string,
    options: ImportSampleRequest
  ) => Promise<ProjectSamplesManifest>;
  removeSample: (
    projectDir: string,
    sampleId: string
  ) => Promise<ProjectSamplesManifest>;

  // Audio Export & Manifest
  checkFfmpeg: () => Promise<FfmpegStatus>;
  computeTrackHash: (
    track: TrackDocument,
    exportConfig: ExportConfig
  ) => Promise<string>;
  readManifest: (
    projectDir: string,
    exportConfig: ExportConfig
  ) => Promise<SoundtrackManifest | null>;
  writeTrackAudio: (
    req: WriteTrackAudioRequest
  ) => Promise<WrittenTrackAudioResult>;
  writeManifest: (
    projectDir: string,
    exportConfig: ExportConfig,
    manifest: SoundtrackManifest
  ) => Promise<string>;
}

const api: CastrumBridge = {
  sourceStatus: (dir,full=true)=>ipcRenderer.invoke("castrum:sc:status",dir,full),
  sourceDetail: (dir,oid)=>ipcRenderer.invoke("castrum:sc:detail",dir,oid),
  sourcePreview: (dir,oid)=>ipcRenderer.invoke("castrum:sc:preview",dir,oid),
  sourceApply: (dir,action)=>ipcRenderer.invoke("castrum:sc:apply",dir,action),
  github: (request)=>ipcRenderer.invoke("castrum:sc:cloud",request),
  canEnableGit: (dir) => ipcRenderer.invoke("castrum:git:available", dir),
  gitIdentity: (dir) => ipcRenderer.invoke("castrum:git:identity", dir),
  commitProject: (dir, author) => ipcRenderer.invoke("castrum:git:commit", dir, author),
  getUpdateState: () => ipcRenderer.invoke("updates:state"),
  checkUpdates: (channel) => ipcRenderer.invoke("updates:check", channel),
  installUpdate: () => ipcRenderer.invoke("updates:install"),
  onUpdate: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, state: UpdateState) => handler(state);
    ipcRenderer.on("updates:changed", listener);
    return () => ipcRenderer.removeListener("updates:changed", listener);
  },
  getAppInfo: () => ipcRenderer.invoke("castrum:app-info"),
  openExternal: (url) => ipcRenderer.invoke("castrum:open-external", url),
  setWindowTitle: (title) => ipcRenderer.invoke("castrum:window:set-title", title),
  confirmClose: () => ipcRenderer.invoke("castrum:window:confirm-close"),
  minimizeWindow: () => ipcRenderer.invoke("castrum:window:minimize"),
  toggleMaximizeWindow: () => ipcRenderer.invoke("castrum:window:toggle-maximize"),
  isWindowMaximized: () => ipcRenderer.invoke("castrum:window:is-maximized"),
  closeWindow: () => ipcRenderer.invoke("castrum:window:close"),
  toggleDevTools: () => ipcRenderer.invoke("castrum:window:toggle-devtools"),
  reloadWindow: () => ipcRenderer.invoke("castrum:window:reload"),
  onCloseRequested: (handler) => {
    const listener = () => {
      handler();
    };
    ipcRenderer.on("castrum:window:close-requested", listener);
    return () => ipcRenderer.removeListener("castrum:window:close-requested", listener);
  },
  onMaximizedChanged: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) => {
      handler(Boolean(maximized));
    };
    ipcRenderer.on("castrum:window:maximized-changed", listener);
    return () => ipcRenderer.removeListener("castrum:window:maximized-changed", listener);
  },
  onMenuAction: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, action: MenuAction) => {
      handler(action);
    };
    ipcRenderer.on("castrum:menu-action", listener);
    return () => {
      ipcRenderer.removeListener("castrum:menu-action", listener);
    };
  },

  listRecentProjects: () => ipcRenderer.invoke("castrum:project:list-recent"),
  pickDirectory: (title) => ipcRenderer.invoke("castrum:project:pick-directory", title),
  pickLegacyJson: () => ipcRenderer.invoke("castrum:project:pick-legacy-json"),
  createProject: (dirPath, options) =>
    ipcRenderer.invoke("castrum:project:create", dirPath, options),
  openProject: (dirPath) => ipcRenderer.invoke("castrum:project:open", dirPath),
  importLegacyProject: (targetDir, legacyJsonPath, projectName) =>
    ipcRenderer.invoke(
      "castrum:project:import-legacy",
      targetDir,
      legacyJsonPath,
      projectName
    ),
  saveProjectConfig: (projectDir, project) =>
    ipcRenderer.invoke("castrum:project:save-config", projectDir, project),
  saveTrack: (projectDir, track) =>
    ipcRenderer.invoke("castrum:track:save", projectDir, track),
  deleteTrack: (projectDir, trackId) =>
    ipcRenderer.invoke("castrum:track:delete", projectDir, trackId),
  savePatternLibrary: (projectDir, patterns) =>
    ipcRenderer.invoke("castrum:patterns:save", projectDir, patterns),
  writeRecoverySnapshot: (projectDir, track) =>
    ipcRenderer.invoke("castrum:recovery:write", projectDir, track),
  clearRecoverySnapshot: (projectDir, trackId) =>
    ipcRenderer.invoke("castrum:recovery:clear", projectDir, trackId),

  pickSampleFile: () => ipcRenderer.invoke("castrum:samples:pick-file"),
  importSample: (projectDir, sourceFilePath, options) =>
    ipcRenderer.invoke("castrum:samples:import", projectDir, sourceFilePath, options),
  removeSample: (projectDir, sampleId) =>
    ipcRenderer.invoke("castrum:samples:remove", projectDir, sampleId),

  checkFfmpeg: () => ipcRenderer.invoke("castrum:export:check-ffmpeg"),
  computeTrackHash: (track, exportConfig) =>
    ipcRenderer.invoke("castrum:export:compute-hash", track, exportConfig),
  readManifest: (projectDir, exportConfig) =>
    ipcRenderer.invoke("castrum:export:read-manifest", projectDir, exportConfig),
  writeTrackAudio: (req) =>
    ipcRenderer.invoke("castrum:export:write-track-audio", req),
  writeManifest: (projectDir, exportConfig, manifest) =>
    ipcRenderer.invoke(
      "castrum:export:write-manifest",
      projectDir,
      exportConfig,
      manifest
    ),
};

contextBridge.exposeInMainWorld("castrum", api);

// Forward the native MessagePort connecting UI <-> dedicated hidden audio process
ipcRenderer.on("castrum:audio-port", (event) => {
  const [port] = event.ports;
  if (port) {
    window.postMessage("castrum:audio-port", "*", [port]);
  }
});
