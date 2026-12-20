import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow, ipcMain, Menu, shell } from "electron";
import { registerAudioExportIpc } from "./ipc/audio-export";
import { registerProjectFsIpc } from "./ipc/project-fs";
import { registerSamplesFsIpc } from "./ipc/samples-fs";
import {
  registerMediaProtocolHandler,
  registerMediaSchemePrivileges,
} from "./services/protocol";

registerMediaSchemePrivileges();

interface WindowBounds {
  width: number;
  height: number;
  x?: number;
  y?: number;
}

const DEFAULT_BOUNDS: WindowBounds = { width: 1380, height: 880 };

function getWindowStatePath(): string {
  return path.join(app.getPath("userData"), "window-state.json");
}

function loadWindowBounds(): WindowBounds {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<WindowBounds>;
    if (
      typeof parsed.width === "number" &&
      typeof parsed.height === "number" &&
      parsed.width >= 800 &&
      parsed.height >= 560
    ) {
      return {
        width: parsed.width,
        height: parsed.height,
        x: typeof parsed.x === "number" ? parsed.x : undefined,
        y: typeof parsed.y === "number" ? parsed.y : undefined,
      };
    }
  } catch {
    // Use defaults on first launch
  }
  return DEFAULT_BOUNDS;
}

function saveWindowBounds(win: BrowserWindow): void {
  if (win.isMinimized() || win.isMaximized()) return;
  try {
    const bounds = win.getBounds();
    fs.mkdirSync(path.dirname(getWindowStatePath()), { recursive: true });
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(bounds, null, 2), "utf8");
  } catch {
    // Ignore persistence errors
  }
}

function sendMenuAction(win: BrowserWindow | null, action: string): void {
  if (win && !win.isDestroyed()) {
    win.webContents.send("castrum:menu-action", action);
  }
}

function buildAppMenu(getMainWindow: () => BrowserWindow | null): Menu {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: "File",
      submenu: [
        {
          label: "New Project...",
          accelerator: "CmdOrCtrl+Shift+N",
          click: () => sendMenuAction(getMainWindow(), "new-project"),
        },
        {
          label: "Open Project Folder...",
          accelerator: "CmdOrCtrl+O",
          click: () => sendMenuAction(getMainWindow(), "open-project"),
        },
        { type: "separator" },
        {
          label: "Save",
          accelerator: "CmdOrCtrl+S",
          click: () => sendMenuAction(getMainWindow(), "save"),
        },
        {
          label: "Export Audio / Stems...",
          accelerator: "CmdOrCtrl+E",
          click: () => sendMenuAction(getMainWindow(), "export"),
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        {
          label: "Undo",
          accelerator: "CmdOrCtrl+Z",
          click: () => sendMenuAction(getMainWindow(), "undo"),
        },
        {
          label: "Redo",
          accelerator: "CmdOrCtrl+Shift+Z",
          click: () => sendMenuAction(getMainWindow(), "redo"),
        },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        {
          label: "Quick Switcher",
          accelerator: "CmdOrCtrl+K",
          click: () => sendMenuAction(getMainWindow(), "quick-switcher"),
        },
        { type: "separator" },
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { role: "togglefullscreen" },
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}

let mainWindow: BrowserWindow | null = null;

function createMainWindow(): BrowserWindow {
  const bounds = loadWindowBounds();
  const win = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: "#1b1815",
    title: "Castrum WS",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.once("ready-to-show", () => {
    win.show();
  });

  win.on("close", () => {
    saveWindowBounds(win);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void win.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  return win;
}

function registerCoreIpc(): void {
  ipcMain.handle("castrum:app-info", () => ({
    name: "Castrum WS",
    version: app.getVersion(),
    platform: process.platform,
    electronVersion: process.versions.electron,
    userDataPath: app.getPath("userData"),
  }));

  ipcMain.handle("castrum:open-external", async (_event, url: string) => {
    if (typeof url === "string" && (url.startsWith("https://") || url.startsWith("http://"))) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle("castrum:window:set-title", (_event, title: string) => {
    if (mainWindow && !mainWindow.isDestroyed() && typeof title === "string") {
      mainWindow.setTitle(title);
    }
  });
}

app.whenReady().then(() => {
  registerMediaProtocolHandler();
  registerCoreIpc();
  registerProjectFsIpc(() => mainWindow);
  registerSamplesFsIpc(() => mainWindow);
  registerAudioExportIpc();
  Menu.setApplicationMenu(buildAppMenu(() => mainWindow));
  mainWindow = createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
