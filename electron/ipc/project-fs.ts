import {remember} from "../services/worktree";
import fs from "node:fs/promises";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain } from "electron";
import type { CastrumProject, GitAuthor, RecentProjectEntry } from "../../src/types/project";
import type { SavedCustomPattern, TrackDocument } from "../../src/types/track";
import {
  atomicWriteJson,
  clearRecoverySnapshot,
  createProjectOnDisk,
  deleteTrackFile,
  importLegacyWorkstationFile,
  loadProjectFromDisk,
  SAMPLES_DIR,
  savePatternLibrary,
  saveProjectConfig,
  saveTrackFile,
  writeRecoverySnapshot,
  type CreateProjectOptions,
} from "../services/project-storage";
import { setActiveProjectSamplesDir } from "../services/protocol";
import { canEnableGit, commitProject, gitIdentity, projectEdit, recentProjectGit } from "../services/project-git";

const MAX_RECENT_PROJECTS = 12;

function getRecentProjectsPath(): string {
  return path.join(app.getPath("userData"), "recent-projects.json");
}

async function readRecentProjects(): Promise<RecentProjectEntry[]> {
  try {
    const raw = await fs.readFile(getRecentProjectsPath(), "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentProjectEntry =>
        typeof item?.path === "string" &&
        typeof item?.name === "string" &&
        typeof item?.lastOpenedAt === "number"
    );
  } catch {
    return [];
  }
}

async function recordRecentProject(projectDir: string, name: string): Promise<RecentProjectEntry[]> {
  const existing = await readRecentProjects();
  const normalized = path.resolve(projectDir);
  const next: RecentProjectEntry[] = [
    { path: normalized, name, lastOpenedAt: Date.now() },
    ...existing.filter((entry) => path.resolve(entry.path) !== normalized),
  ].slice(0, MAX_RECENT_PROJECTS);
  await atomicWriteJson(getRecentProjectsPath(), next);
  return next;
}

export function registerProjectFsIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle("castrum:git:available", (_event, dir: string) => canEnableGit(dir));
  ipcMain.handle("castrum:git:identity", (_event, dir: string) => gitIdentity(dir));
  ipcMain.handle("castrum:git:commit", (_event, dir: string, author?: GitAuthor) =>
    projectEdit(dir, () => commitProject(dir, author)));
  ipcMain.handle("castrum:project:list-recent", async () => {
    const entries = await readRecentProjects();
    return Promise.all(entries.map(async (entry) => ({
      ...entry,
      git: await recentProjectGit(entry.path),
    })));
  });

  ipcMain.handle("castrum:project:pick-directory", async (_event, title?: string) => {
    const win = getMainWindow();
    const opts: Electron.OpenDialogOptions = {
      title: title || "Select Project Folder",
      properties: ["openDirectory", "createDirectory"],
    };
    const result = win
      ? await dialog.showOpenDialog(win, opts)
      : await dialog.showOpenDialog(opts);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle("castrum:project:pick-legacy-json", async () => {
    const win = getMainWindow();
    const opts: Electron.OpenDialogOptions = {
      title: "Select Legacy Workstation JSON Export",
      filters: [{ name: "JSON Files", extensions: ["json"] }],
      properties: ["openFile"],
    };
    const result = win
      ? await dialog.showOpenDialog(win, opts)
      : await dialog.showOpenDialog(opts);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(
    "castrum:project:create",
    async (_event, dirPath: string, options: CreateProjectOptions) => {
      const loaded = await createProjectOnDisk(dirPath, options);
      setActiveProjectSamplesDir(path.join(loaded.projectDir, SAMPLES_DIR));
      await recordRecentProject(loaded.projectDir, loaded.project.name);
      return loaded;
    }
  );

  ipcMain.handle("castrum:project:open", async (_event, dirPath: string) => {
    const loaded = await loadProjectFromDisk(dirPath);
    if(loaded.git)await remember(loaded.projectDir);
    setActiveProjectSamplesDir(path.join(loaded.projectDir, SAMPLES_DIR));
    await recordRecentProject(loaded.projectDir, loaded.project.name);
    return loaded;
  });

  ipcMain.handle(
    "castrum:project:import-legacy",
    async (_event, targetDir: string, legacyJsonPath: string, projectName?: string) => {
      const loaded = await importLegacyWorkstationFile(
        targetDir,
        legacyJsonPath,
        projectName
      );
      setActiveProjectSamplesDir(path.join(loaded.projectDir, SAMPLES_DIR));
      await recordRecentProject(loaded.projectDir, loaded.project.name);
      return loaded;
    }
  );

  ipcMain.handle(
    "castrum:project:save-config",
    async (_event, projectDir: string, project: CastrumProject) => {
      const saved = await projectEdit(projectDir, () => saveProjectConfig(projectDir, project));
      await recordRecentProject(projectDir, saved.name);
      return saved;
    }
  );

  ipcMain.handle(
    "castrum:track:save",
    async (_event, projectDir: string, track: TrackDocument) => {
      return projectEdit(projectDir, () => saveTrackFile(projectDir, track));
    }
  );

  ipcMain.handle(
    "castrum:track:delete",
    async (_event, projectDir: string, trackId: string) => {
      await projectEdit(projectDir, () => deleteTrackFile(projectDir, trackId));
    }
  );

  ipcMain.handle(
    "castrum:patterns:save",
    async (_event, projectDir: string, patterns: SavedCustomPattern[]) => {
      await projectEdit(projectDir, () => savePatternLibrary(projectDir, patterns));
    }
  );

  ipcMain.handle(
    "castrum:recovery:write",
    async (_event, projectDir: string, track: TrackDocument) => {
      await writeRecoverySnapshot(projectDir, track);
    }
  );

  ipcMain.handle(
    "castrum:recovery:clear",
    async (_event, projectDir: string, trackId: string) => {
      await clearRecoverySnapshot(projectDir, trackId);
    }
  );
}
