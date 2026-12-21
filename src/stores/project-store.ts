import { create } from "zustand";
import {
  castrumApi,
  type CreateProjectRequest,
  type ImportSampleRequest,
} from "@/bridge/castrum-api";
import type {
  CastrumProject,
  LoadedProject,
  GitAuthor,
  GitState,
  ProjectGroup,
  ProjectSamplesManifest,
  RecentProjectEntry,
  RecoverySnapshot,
} from "@/types/project";
import {
  createDefaultTrack,
  type SavedCustomPattern,
  type TrackDocument,
} from "@/types/track";

function slugifyTrackId(title: string, existingIds: Set<string>): string {
  const base =
    title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "track";
  if (!existingIds.has(base)) return base;
  let n = 2;
  while (existingIds.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

interface ProjectState {
  git?: GitState;
  saving: boolean;
  saveError: string | null;
  persistTrack: (trackId: string) => Promise<void>;
  projectDir: string | null;
  project: CastrumProject | null;
  tracks: TrackDocument[];
  patterns: SavedCustomPattern[];
  samples: ProjectSamplesManifest;
  recoverySnapshots: RecoverySnapshot[];
  recentProjects: RecentProjectEntry[];
  selectedTrackId: string | null;
  dirtyTrackIds: Set<string>;
  trackRevisions: Record<string, number>;
  projectDirty: boolean;
  isLoading: boolean;
  error: string | null;

  loadRecentProjects: () => Promise<void>;
  openProject: (dirPath: string) => Promise<void>;
  createProject: (dirPath: string, options: CreateProjectRequest) => Promise<void>;
  importLegacyProject: (
    targetDir: string,
    legacyJsonPath: string,
    projectName?: string
  ) => Promise<void>;
  closeProject: () => void;

  selectTrack: (trackId: string | null) => void;
  updateTrackLocal: (trackId: string, updater: (t: TrackDocument) => TrackDocument) => void;
  saveTrack: (trackId: string) => Promise<void>;
  saveAllDirty: (author?: GitAuthor) => Promise<void>;
  discardDirty: (trackId?: string) => Promise<void>;
  createTrack: (title: string, groupId: string | null) => Promise<TrackDocument>;
  duplicateTrack: (trackId: string) => Promise<TrackDocument | null>;
  deleteTrack: (trackId: string) => Promise<void>;

  updateProject: (patch: Partial<CastrumProject>) => Promise<void>;
  updateGroups: (groups: ProjectGroup[]) => Promise<void>;
  saveCustomPattern: (name: string, mode: "notes" | "drums", pattern: string) => Promise<void>;
  deleteCustomPattern: (id: string) => Promise<void>;
  importSample: (sourceFilePath: string, opts: ImportSampleRequest) => Promise<void>;
  removeSample: (sampleId: string) => Promise<void>;

  restoreRecoverySnapshot: (trackId: string) => Promise<void>;
  dismissRecoverySnapshot: (trackId: string) => Promise<void>;
  clearError: () => void;
}

function applyLoadedProject(loaded: LoadedProject) {
  return {
    git: loaded.git,
    saving: false,
    saveError: null,
    projectDir: loaded.projectDir,
    project: loaded.project,
    tracks: loaded.tracks,
    patterns: loaded.patterns,
    samples: loaded.samples,
    recoverySnapshots: loaded.recoverySnapshots,
    selectedTrackId: null,
    dirtyTrackIds: new Set<string>(),
    trackRevisions: {},
    projectDirty: false,
    isLoading: false,
    error: null,
  };
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  saving: false,
  saveError: null,
  projectDir: null,
  project: null,
  tracks: [],
  patterns: [],
  samples: { schemaVersion: 1, samples: [] },
  recoverySnapshots: [],
  recentProjects: [],
  selectedTrackId: null,
  dirtyTrackIds: new Set<string>(),
  trackRevisions: {},
  projectDirty: false,
  isLoading: false,
  error: null,

  loadRecentProjects: async () => {
    try {
      const recentProjects = await castrumApi.listRecentProjects();
      set({ recentProjects });
    } catch {
      // Non-fatal in web preview
    }
  },

  openProject: async (dirPath) => {
    set({ isLoading: true, error: null });
    try {
      const loaded = await castrumApi.openProject(dirPath);
      set(applyLoadedProject(loaded));
      void get().loadRecentProjects();
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  createProject: async (dirPath, options) => {
    set({ isLoading: true, error: null });
    try {
      const loaded = await castrumApi.createProject(dirPath, options);
      set(applyLoadedProject(loaded));
      void get().loadRecentProjects();
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  importLegacyProject: async (targetDir, legacyJsonPath, projectName) => {
    set({ isLoading: true, error: null });
    try {
      const loaded = await castrumApi.importLegacyProject(
        targetDir,
        legacyJsonPath,
        projectName
      );
      set(applyLoadedProject(loaded));
      void get().loadRecentProjects();
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  closeProject: () => {
    set({
      git: undefined,
      saving: false,
      saveError: null,
      projectDir: null,
      project: null,
      tracks: [],
      patterns: [],
      samples: { schemaVersion: 1, samples: [] },
      recoverySnapshots: [],
      selectedTrackId: null,
      dirtyTrackIds: new Set<string>(),
      trackRevisions: {},
      projectDirty: false,
      error: null,
    });
  },

  selectTrack: (trackId) => set({ selectedTrackId: trackId }),

  updateTrackLocal: (trackId, updater) => {
    const state = get();
    const tracks = state.tracks.map((t) => (t.id === trackId ? updater(t) : t));
    const dirtyTrackIds = new Set(state.dirtyTrackIds);
    dirtyTrackIds.add(trackId);
    const nextRev = (state.trackRevisions[trackId] ?? 0) + 1;
    set({
      tracks,
      dirtyTrackIds,
      trackRevisions: { ...state.trackRevisions, [trackId]: nextRev },
    });
  },

  saveTrack: async (trackId) => {
    if (get().git) return get().saveAllDirty();
    await get().persistTrack(trackId);
  },

  persistTrack: async (trackId) => {
    const { projectDir, tracks, trackRevisions } = get();
    if (!projectDir) return;
    const track = tracks.find((t) => t.id === trackId);
    if (!track) return;
    const revAtStart = trackRevisions[trackId] ?? 0;
    const saved = await castrumApi.saveTrack(projectDir, track);

    const latest = get();
    if (latest.projectDir !== projectDir) return;
    const revNow = latest.trackRevisions[trackId] ?? 0;
    if (revNow !== revAtStart) {
      // User continued editing while save was in flight: preserve newer edits and keep track dirty
      set({
        recoverySnapshots: latest.recoverySnapshots.filter((r) => r.trackId !== trackId),
      });
      return;
    }

    const nextDirty = new Set(latest.dirtyTrackIds);
    nextDirty.delete(trackId);
    set({
      tracks: latest.tracks.map((t) => (t.id === trackId ? saved : t)),
      dirtyTrackIds: nextDirty,
      recoverySnapshots: latest.recoverySnapshots.filter((r) => r.trackId !== trackId),
    });
  },

  saveAllDirty: async (author) => {
    const { projectDir, project, projectDirty, dirtyTrackIds, git, saving } = get();
    if (!projectDir || saving) return;
    set({ saving: true, saveError: null });
    let persisted = false;
    try {
      if (project && projectDirty) {
        const savedProject = await castrumApi.saveProjectConfig(projectDir, project);
        if (get().projectDir !== projectDir) return;
        set({ project: savedProject, projectDirty: false });
      }
      for (const trackId of dirtyTrackIds) {
        if (get().projectDir !== projectDir) return;
        await get().persistTrack(trackId);
      }
      persisted = true;
      if (git || author) {
        const result = await castrumApi.commitProject(projectDir, author);
        if (get().projectDir === projectDir) set({ git: result });
      }
    } catch (error) {
      if (get().projectDir !== projectDir) return;
      const detail = error instanceof Error ? error.message : String(error);
      const reason = persisted ? "Saved locally, but Git did not commit. " : "Save failed. ";
      set({ saveError: reason + detail });
      if (author) {
        const loaded = await castrumApi.openProject(projectDir).catch(() => null);
        if (loaded?.git && get().projectDir === projectDir) set({ git: loaded.git });
      }
    } finally {
      if (get().projectDir === projectDir) set({ saving: false });
    }
  },

  discardDirty: async (trackId) => {
    const { projectDir, dirtyTrackIds } = get();
    if (!projectDir) return;
    const idsToClear = trackId ? [trackId] : Array.from(dirtyTrackIds);
    for (const id of idsToClear) {
      await castrumApi.clearRecoverySnapshot(projectDir, id);
    }
    const reloaded = await castrumApi.openProject(projectDir);
    const prevSelected = get().selectedTrackId;
    set({
      ...applyLoadedProject(reloaded),
      selectedTrackId: reloaded.tracks.some((t) => t.id === prevSelected)
        ? prevSelected
        : null,
    });
  },

  createTrack: async (title, groupId) => {
    const { projectDir, tracks, project } = get();
    if (!projectDir) throw new Error("No active project");
    const existingIds = new Set(tracks.map((t) => t.id));
    const id = slugifyTrackId(title, existingIds);
    const base = createDefaultTrack(id, title.trim() || "Untitled Track", groupId);
    const track: TrackDocument = {
      ...base,
      bpm: project?.defaultBpm ?? base.bpm,
      loopBars: project?.defaultLoopBars ?? base.loopBars,
    };
    const saved = await castrumApi.saveTrack(projectDir, track);
    set({ tracks: [...get().tracks, saved] });
    return saved;
  },

  duplicateTrack: async (trackId) => {
    const { projectDir, tracks } = get();
    if (!projectDir) return null;
    const source = tracks.find((t) => t.id === trackId);
    if (!source) return null;
    const existingIds = new Set(tracks.map((t) => t.id));
    const nextTitle = `${source.title} (Copy)`;
    const id = slugifyTrackId(nextTitle, existingIds);
    const clone: TrackDocument = {
      ...structuredClone(source),
      id,
      title: nextTitle,
    };
    const saved = await castrumApi.saveTrack(projectDir, clone);
    set({ tracks: [...get().tracks, saved] });
    return saved;
  },

  deleteTrack: async (trackId) => {
    const { projectDir, selectedTrackId, dirtyTrackIds } = get();
    if (!projectDir) return;
    await castrumApi.deleteTrack(projectDir, trackId);
    const nextDirty = new Set(dirtyTrackIds);
    nextDirty.delete(trackId);
    set({
      tracks: get().tracks.filter((t) => t.id !== trackId),
      selectedTrackId: selectedTrackId === trackId ? null : selectedTrackId,
      dirtyTrackIds: nextDirty,
    });
  },

  updateProject: async (patch) => {
    const { projectDir, project } = get();
    if (!projectDir || !project) return;
    const next = { ...project, ...patch };
    const saved = await castrumApi.saveProjectConfig(projectDir, next);
    set({ project: saved, projectDirty: false });
  },

  updateGroups: async (groups) => {
    await get().updateProject({ groups });
  },

  saveCustomPattern: async (name, mode, pattern) => {
    const { projectDir, patterns } = get();
    if (!projectDir) return;
    const entry: SavedCustomPattern = {
      id: `pat-${Date.now().toString(36)}`,
      name: name.trim() || "Custom Pattern",
      mode,
      pattern,
      createdAt: Date.now(),
    };
    const next = [entry, ...patterns];
    set({ patterns: next });
    await castrumApi.savePatternLibrary(projectDir, next);
  },

  deleteCustomPattern: async (id) => {
    const { projectDir, patterns } = get();
    if (!projectDir) return;
    const next = patterns.filter((p) => p.id !== id);
    set({ patterns: next });
    await castrumApi.savePatternLibrary(projectDir, next);
  },

  importSample: async (sourceFilePath, opts) => {
    const { projectDir } = get();
    if (!projectDir) return;
    const samples = await castrumApi.importSample(projectDir, sourceFilePath, opts);
    set({ samples });
  },

  removeSample: async (sampleId) => {
    const { projectDir } = get();
    if (!projectDir) return;
    const { tracks, patterns, git } = get();
    if (git) {
      const uses = (value: string) => value.split(/[^a-zA-Z0-9_-]+/).includes(sampleId);
      const track = tracks.find(t => t.layers.some(layer =>
        layer.instrument === sampleId || uses(layer.pattern) || uses(layer.customCode) ||
        uses(JSON.stringify(layer.savedModePatterns ?? {}))));
      if (track) throw new Error("Sample is used by " + track.title);
      const pattern = patterns.find(p => uses(p.pattern));
      if (pattern) throw new Error("Sample is used by " + pattern.name);
    }
    const samples = await castrumApi.removeSample(projectDir, sampleId);
    set({ samples });
  },

  restoreRecoverySnapshot: async (trackId) => {
    const snap = get().recoverySnapshots.find((r) => r.trackId === trackId);
    if (!snap) return;
    const exists = get().tracks.some((t) => t.id === trackId);
    const nextTracks = exists
      ? get().tracks.map((t) => (t.id === trackId ? snap.track : t))
      : [...get().tracks, snap.track];
    const nextDirty = new Set(get().dirtyTrackIds);
    nextDirty.add(trackId);
    set({
      tracks: nextTracks,
      dirtyTrackIds: nextDirty,
      recoverySnapshots: get().recoverySnapshots.filter((r) => r.trackId !== trackId),
      selectedTrackId: trackId,
    });
  },

  dismissRecoverySnapshot: async (trackId) => {
    const { projectDir } = get();
    if (projectDir) {
      await castrumApi.clearRecoverySnapshot(projectDir, trackId);
    }
    set({
      recoverySnapshots: get().recoverySnapshots.filter((r) => r.trackId !== trackId),
    });
  },

  clearError: () => set({ error: null }),
}));
