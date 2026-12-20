import { contextBridge, ipcRenderer } from "electron";
import type {
  CastrumProject,
  CustomSampleKind,
  LoadedProject,
  ProjectSamplesManifest,
  RecentProjectEntry,
} from "../src/types/project";
import type { SavedCustomPattern, TrackDocument } from "../src/types/track";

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
  | "quick-switcher";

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
  getAppInfo: () => Promise<AppInfo>;
  openExternal: (url: string) => Promise<void>;
  setWindowTitle: (title: string) => Promise<void>;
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
}

const api: CastrumBridge = {
  getAppInfo: () => ipcRenderer.invoke("castrum:app-info"),
  openExternal: (url) => ipcRenderer.invoke("castrum:open-external", url),
  setWindowTitle: (title) => ipcRenderer.invoke("castrum:window:set-title", title),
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
};

contextBridge.exposeInMainWorld("castrum", api);
