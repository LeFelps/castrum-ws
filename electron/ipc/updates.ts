import fs from "node:fs";
import path from "node:path";
import { app, ipcMain, shell, type BrowserWindow } from "electron";
import { autoUpdater } from "electron-updater";
import { releasePage, Updates } from "../services/updates";

export function registerUpdates(getWindow: () => BrowserWindow | null) {
  const file = path.join(app.getPath("userData"), "update-channel");
  const version = app.getVersion();
  let nightly = version.includes("-nightly.");
  try {
    nightly = fs.readFileSync(file, "utf8").trim() === "nightly";
  } catch {
    // First launch uses the channel of the installed package.
  }
  const enabled = app.isPackaged && (process.platform !== "linux" || !!process.env.APPIMAGE);
  const updates = new Updates(
    autoUpdater, version, nightly ? "nightly" : "stable", enabled, process.platform === "darwin",
    (state) => getWindow()?.webContents.send("updates:changed", state),
    (channel) => fs.writeFileSync(file, channel),
  );
  ipcMain.handle("updates:state", () => updates.state);
  ipcMain.handle("updates:check", (event, channel) => {
    if (event.sender === getWindow()?.webContents) void updates.check(channel);
  });
  ipcMain.handle("updates:install", (event) => {
    if (event.sender !== getWindow()?.webContents) return;
    if (updates.state.status === "manual") return shell.openExternal(releasePage(updates.state.channel));
    updates.install();
  });
  if (enabled) {
    void updates.check();
    setInterval(() => void updates.check(), 6 * 60 * 60 * 1000).unref();
  }
}
