import { contextBridge, ipcRenderer } from "electron";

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

export interface CastrumBridge {
  getAppInfo: () => Promise<AppInfo>;
  openExternal: (url: string) => Promise<void>;
  onMenuAction: (handler: (action: MenuAction) => void) => () => void;
}

const api: CastrumBridge = {
  getAppInfo: () => ipcRenderer.invoke("castrum:app-info"),
  openExternal: (url: string) => ipcRenderer.invoke("castrum:open-external", url),
  onMenuAction: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, action: MenuAction) => {
      handler(action);
    };
    ipcRenderer.on("castrum:menu-action", listener);
    return () => {
      ipcRenderer.removeListener("castrum:menu-action", listener);
    };
  },
};

contextBridge.exposeInMainWorld("castrum", api);
