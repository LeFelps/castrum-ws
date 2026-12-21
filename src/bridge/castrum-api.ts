import type {
  AppInfo,
  CastrumBridge,
  CreateProjectRequest,
  ImportSampleRequest,
  MenuAction,
} from "../../electron/preload";

export type {
  AppInfo,
  CastrumBridge,
  CreateProjectRequest,
  ImportSampleRequest,
  MenuAction,
};

declare global {
  interface Window {
    castrum?: CastrumBridge;
  }
}

export function isElectronRuntime(): boolean {
  return typeof window !== "undefined" && typeof window.castrum !== "undefined";
}

function requireElectron(feature: string): never {
  throw new Error(`${feature} requires the Castrum WS desktop runtime.`);
}

export const castrumApi: CastrumBridge = {
  sourceStatus: (dir,full)=>window.castrum?.sourceStatus(dir,full)??requireElectron("Source Control"),
  sourceDetail: (dir,oid)=>window.castrum?.sourceDetail(dir,oid)??requireElectron("Source Control"),
  sourcePreview: (dir,oid)=>window.castrum?.sourcePreview(dir,oid)??requireElectron("Source Control"),
  sourceApply: (dir,action)=>window.castrum?.sourceApply(dir,action)??requireElectron("Source Control"),
  github: (request)=>window.castrum?.github(request)??requireElectron("GitHub"),
  canEnableGit: (dir) => window.castrum?.canEnableGit(dir) ?? Promise.resolve(false),
  gitIdentity: (dir) => window.castrum?.gitIdentity(dir) ?? requireElectron("gitIdentity"),
  commitProject: (dir, author) => window.castrum?.commitProject(dir, author) ?? requireElectron("commitProject"),
  getUpdateState: async () => window.castrum?.getUpdateState() ??
    { status: "disabled", channel: "stable", version: "web" },
  checkUpdates: async (channel) => window.castrum?.checkUpdates(channel),
  installUpdate: async () => window.castrum?.installUpdate(),
  onUpdate: (handler) => window.castrum?.onUpdate(handler) ?? (() => {}),
  getAppInfo: async () => {
    if (window.castrum) return window.castrum.getAppInfo();
    return {
      name: "Castrum WS",
      version: "0.2.0-web",
      platform: "linux",
      electronVersion: "none",
      userDataPath: "",
    };
  },
  openExternal: async (url) => {
    if (window.castrum) return window.castrum.openExternal(url);
    window.open(url, "_blank", "noopener,noreferrer");
  },
  setWindowTitle: async (title) => {
    if (window.castrum) return window.castrum.setWindowTitle(title);
    document.title = title;
  },
  confirmClose: async () => {
    if (window.castrum?.confirmClose) return window.castrum.confirmClose();
    window.close();
  },
  minimizeWindow: async () => {
    if (window.castrum?.minimizeWindow) return window.castrum.minimizeWindow();
  },
  toggleMaximizeWindow: async () => {
    if (window.castrum?.toggleMaximizeWindow) {
      return window.castrum.toggleMaximizeWindow();
    }
    return false;
  },
  isWindowMaximized: async () => {
    if (window.castrum?.isWindowMaximized) {
      return window.castrum.isWindowMaximized();
    }
    return false;
  },
  closeWindow: async () => {
    if (window.castrum?.closeWindow) return window.castrum.closeWindow();
    window.close();
  },
  toggleDevTools: async () => {
    if (window.castrum?.toggleDevTools) return window.castrum.toggleDevTools();
  },
  reloadWindow: async () => {
    if (window.castrum?.reloadWindow) return window.castrum.reloadWindow();
    window.location.reload();
  },
  onCloseRequested: (handler) => {
    if (window.castrum?.onCloseRequested) return window.castrum.onCloseRequested(handler);
    return () => {};
  },
  onMaximizedChanged: (handler) => {
    if (window.castrum?.onMaximizedChanged) {
      return window.castrum.onMaximizedChanged(handler);
    }
    return () => {};
  },
  onMenuAction: (handler) => {
    if (window.castrum) return window.castrum.onMenuAction(handler);
    return () => {};
  },

  listRecentProjects: async () => {
    if (window.castrum) return window.castrum.listRecentProjects();
    return [];
  },
  pickDirectory: async (title) => {
    if (window.castrum) return window.castrum.pickDirectory(title);
    return null;
  },
  pickLegacyJson: async () => {
    if (window.castrum) return window.castrum.pickLegacyJson();
    return null;
  },
  createProject: async (dirPath, options) => {
    if (window.castrum) return window.castrum.createProject(dirPath, options);
    requireElectron("createProject");
  },
  openProject: async (dirPath) => {
    if (window.castrum) return window.castrum.openProject(dirPath);
    requireElectron("openProject");
  },
  importLegacyProject: async (targetDir, legacyJsonPath, projectName) => {
    if (window.castrum) {
      return window.castrum.importLegacyProject(
        targetDir,
        legacyJsonPath,
        projectName
      );
    }
    requireElectron("importLegacyProject");
  },
  saveProjectConfig: async (projectDir, project) => {
    if (window.castrum) return window.castrum.saveProjectConfig(projectDir, project);
    requireElectron("saveProjectConfig");
  },
  saveTrack: async (projectDir, track) => {
    if (window.castrum) return window.castrum.saveTrack(projectDir, track);
    requireElectron("saveTrack");
  },
  deleteTrack: async (projectDir, trackId) => {
    if (window.castrum) return window.castrum.deleteTrack(projectDir, trackId);
    requireElectron("deleteTrack");
  },
  savePatternLibrary: async (projectDir, patterns) => {
    if (window.castrum) return window.castrum.savePatternLibrary(projectDir, patterns);
    requireElectron("savePatternLibrary");
  },
  writeRecoverySnapshot: async (projectDir, track) => {
    if (window.castrum) return window.castrum.writeRecoverySnapshot(projectDir, track);
  },
  clearRecoverySnapshot: async (projectDir, trackId) => {
    if (window.castrum) return window.castrum.clearRecoverySnapshot(projectDir, trackId);
  },
  pickSampleFile: async () => {
    if (window.castrum) return window.castrum.pickSampleFile();
    return null;
  },
  importSample: async (projectDir, sourceFilePath, options) => {
    if (window.castrum) {
      return window.castrum.importSample(projectDir, sourceFilePath, options);
    }
    requireElectron("importSample");
  },
  removeSample: async (projectDir, sampleId) => {
    if (window.castrum) return window.castrum.removeSample(projectDir, sampleId);
    requireElectron("removeSample");
  },
  checkFfmpeg: async () => {
    if (window.castrum) return window.castrum.checkFfmpeg();
    return { available: false, ffmpegVersion: null };
  },
  computeTrackHash: async (track, exportConfig) => {
    if (window.castrum) return window.castrum.computeTrackHash(track, exportConfig);
    return `${track.id}-${track.bpm}-${track.loopBars}`;
  },
  readManifest: async (projectDir, exportConfig) => {
    if (window.castrum) return window.castrum.readManifest(projectDir, exportConfig);
    return null;
  },
  writeTrackAudio: async (req) => {
    if (window.castrum) return window.castrum.writeTrackAudio(req);
    requireElectron("writeTrackAudio");
  },
  writeManifest: async (projectDir, exportConfig, manifest) => {
    if (window.castrum) {
      return window.castrum.writeManifest(projectDir, exportConfig, manifest);
    }
    requireElectron("writeManifest");
  },
};
