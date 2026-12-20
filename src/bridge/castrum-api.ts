import type { AppInfo, CastrumBridge, MenuAction } from "../../electron/preload";

export type { AppInfo, CastrumBridge, MenuAction };

declare global {
  interface Window {
    castrum?: CastrumBridge;
  }
}

export function isElectronRuntime(): boolean {
  return typeof window !== "undefined" && typeof window.castrum !== "undefined";
}

export const castrumApi: CastrumBridge = {
  getAppInfo: async () => {
    if (window.castrum) {
      return window.castrum.getAppInfo();
    }
    return {
      name: "Castrum WS",
      version: "0.1.0-web",
      platform: "linux",
      electronVersion: "none",
      userDataPath: "",
    };
  },
  openExternal: async (url: string) => {
    if (window.castrum) {
      return window.castrum.openExternal(url);
    }
    window.open(url, "_blank", "noopener,noreferrer");
  },
  onMenuAction: (handler) => {
    if (window.castrum) {
      return window.castrum.onMenuAction(handler);
    }
    return () => {};
  },
};
