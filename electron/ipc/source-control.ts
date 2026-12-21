import { app, BrowserWindow, ipcMain, safeStorage } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import git from "isomorphic-git";
import type { Apply, CloudRequest } from "../../src/types/source-control";
import { GitHub } from "../services/github";
import { projectEdit, projectWrite } from "../services/project-git";
import { status, apply, detail, readVersion, repo, settings } from "../services/revisions";
import { setPreviewDir } from "../services/protocol";

export function registerSourceControl(window: () => BrowserWindow | null) {
  const file = path.join(app.getPath("userData"), "github.credentials");
  let session: string | undefined;
  const secure = () =>
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text");
  const github = new GitHub(
    {
      async load() {
        if (session) return session;
        if (!secure()) return;
        try {
          return safeStorage.decryptString(await fs.readFile(file));
        } catch {
          return;
        }
      },
      async save(token) {
        session = token;
        await fs.rm(file, { force: true });
        if (!token || !secure()) return false;
        await fs.writeFile(file, safeStorage.encryptString(token), { mode: 0o600 });
        return true;
      },
    },
    process.env.CASTRUM_GITHUB_CLIENT_ID || process.env.CASTRUM_BUILD_CLIENT,
  );
  const verify = (e: Electron.IpcMainInvokeEvent) => {
    if (e.sender !== window()?.webContents || e.senderFrame !== e.sender.mainFrame)
      throw new Error("Main window required.");
  };
  ipcMain.handle("castrum:sc:status", (e, dir: string, full: boolean) => {
    verify(e);
    return projectWrite(dir, () => status(dir, full));
  });
  ipcMain.handle("castrum:sc:detail", async (e, dir: string, oid: string) => {
    verify(e);
    await settings(dir);
    return detail(dir, oid);
  });
  ipcMain.handle("castrum:sc:preview", async (e, dir: string, oid: string) => {
    verify(e);
    await settings(dir);
    const v = await readVersion(dir, oid, true);
    const folder = path.join(app.getPath("sessionData"), "castrum-preview");
    await fs.mkdir(folder, { recursive: true });
    const samples = [];
    for (const { oid: id, ...s } of v.samples) {
      const file = id + path.extname(s.file);
      const { blob } = await git.readBlob({ ...repo(dir), oid: id });
      await fs.writeFile(path.join(folder, file), blob);
      samples.push({ ...s, file });
    }
    setPreviewDir(folder);
    return { schemaVersion: 1, samples, preview: true };
  });
  ipcMain.handle("castrum:sc:apply", (e, dir: string, action: Apply) => {
    verify(e);
    return projectEdit(dir, () => apply(dir, action));
  });
  ipcMain.handle("castrum:sc:cloud", (e, req: CloudRequest) => {
    verify(e);
    return req.dir ? projectWrite(req.dir, () => github.run(req)) : github.run(req);
  });
}
