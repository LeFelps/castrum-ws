import { projectEdit } from "../services/project-git";
import { BrowserWindow, dialog, ipcMain } from "electron";
import {
  importCustomSample,
  removeCustomSample,
  type ImportSampleOptions,
} from "../services/project-storage";

export function registerSamplesFsIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle("castrum:samples:pick-file", async () => {
    const win = getMainWindow();
    const opts: Electron.OpenDialogOptions = {
      title: "Import Custom Audio Sample (.wav / .ogg)",
      filters: [{ name: "Audio Samples", extensions: ["wav", "ogg"] }],
      properties: ["openFile"],
    };
    const result = win
      ? await dialog.showOpenDialog(win, opts)
      : await dialog.showOpenDialog(opts);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(
    "castrum:samples:import",
    async (
      _event,
      projectDir: string,
      sourceFilePath: string,
      options: ImportSampleOptions
    ) => {
      return projectEdit(projectDir, () => importCustomSample(projectDir, sourceFilePath, options));
    }
  );

  ipcMain.handle(
    "castrum:samples:remove",
    async (_event, projectDir: string, sampleId: string) => {
      return projectEdit(projectDir, () => removeCustomSample(projectDir, sampleId));
    }
  );
}
