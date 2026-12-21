import icon from "../build/icon.png?asset";
import fs from "node:fs";
import path from "node:path";
import { registerUpdates } from "./ipc/updates";
import { app, autoUpdater, BrowserWindow, ipcMain, Menu, MessageChannelMain, shell } from "electron";
import { registerAudioExportIpc } from "./ipc/audio-export";
import { registerSourceControl } from "./ipc/source-control";
import { registerProjectFsIpc } from "./ipc/project-fs";
import { registerSamplesFsIpc } from "./ipc/samples-fs";
import {
  registerMediaProtocolHandler,
  registerMediaSchemePrivileges,
} from "./services/protocol";

// Prevent Linux Fontconfig 2.15+ conf.d / FC_FONTATIONS warning spam in Electron child processes
if (process.platform === "linux") {
  delete process.env.FC_FONTATIONS;
  if (!process.env.FONTCONFIG_FILE) {
    const cleanFontConf = path.resolve(app.getAppPath(), "resources/linux-fonts.conf");
    if (fs.existsSync(cleanFontConf)) {
      process.env.FONTCONFIG_FILE = cleanFontConf;
    }
  }
}

// Allow hidden background audio process to start WebAudio without a click inside it
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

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
          accelerator: "CmdOrCtrl+Y",
          click: () => sendMenuAction(getMainWindow(), "redo"),
        },
        {
          label: "Redo (Alt)",
          accelerator: "CmdOrCtrl+Shift+Z",
          visible: false,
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
        {
          label: "Reload",
          accelerator: "CmdOrCtrl+R",
          click: () => sendMenuAction(getMainWindow(), "reload"),
        },
        {
          label: "Force Reload",
          accelerator: "CmdOrCtrl+Shift+R",
          click: () => sendMenuAction(getMainWindow(), "reload"),
        },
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
let audioWindow: BrowserWindow | null = null;
let mainWindowLoaded = false;
let audioWindowLoaded = false;
let allowWindowClose = false;

function connectAudioBridge(): void {
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    !audioWindow ||
    audioWindow.isDestroyed() ||
    !mainWindowLoaded ||
    !audioWindowLoaded
  ) {
    return;
  }
  const { port1, port2 } = new MessageChannelMain();
  mainWindow.webContents.postMessage("castrum:audio-port", null, [port1]);
  audioWindow.webContents.postMessage("castrum:audio-port", null, [port2]);
}

function createAudioWindow(): BrowserWindow {
  audioWindowLoaded = false;
  const win = new BrowserWindow({
    show: false,
    width: 320,
    height: 200,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  win.webContents.on("did-finish-load", () => {
    audioWindowLoaded = true;
    connectAudioBridge();
  });

  win.on("closed", () => {
    audioWindowLoaded = false;
    if (audioWindow === win) {
      audioWindow = null;
    }
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    const audioUrl = new URL(
      "audio-host.html",
      process.env.ELECTRON_RENDERER_URL.endsWith("/")
        ? process.env.ELECTRON_RENDERER_URL
        : `${process.env.ELECTRON_RENDERER_URL}/`
    ).toString();
    void win.loadURL(audioUrl);
  } else {
    void win.loadFile(path.join(__dirname, "../renderer/audio-host.html"));
  }

  return win;
}

function createMainWindow(): BrowserWindow {
  const bounds = loadWindowBounds();
  const win = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: "#16110e",
    title: "Castrum WS",
    frame: false,
    autoHideMenuBar: true,
    icon,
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

  win.setMenuBarVisibility(false);

  win.on("maximize", () => {
    win.webContents.send("castrum:window:maximized-changed", true);
  });

  win.on("unmaximize", () => {
    win.webContents.send("castrum:window:maximized-changed", false);
  });

  win.on("close", (event) => {
    saveWindowBounds(win);
    if (allowWindowClose || win.webContents.isDestroyed()) {
      return;
    }
    event.preventDefault();
    win.webContents.send("castrum:window:close-requested");
  });

  mainWindowLoaded = false;
  win.webContents.on("did-finish-load", () => {
    mainWindowLoaded = true;
    connectAudioBridge();
  });

  win.on("closed", () => {
    allowWindowClose = false;
    mainWindowLoaded = false;
    if (mainWindow === win) {
      mainWindow = null;
    }
    if (audioWindow && !audioWindow.isDestroyed()) {
      audioWindow.destroy();
      audioWindow = null;
    }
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

  ipcMain.handle("castrum:window:confirm-close", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      allowWindowClose = true;
      mainWindow.close();
    }
  });

  ipcMain.handle("castrum:window:minimize", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize();
    }
  });

  ipcMain.handle("castrum:window:toggle-maximize", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
      } else {
        mainWindow.maximize();
      }
      return mainWindow.isMaximized();
    }
    return false;
  });

  ipcMain.handle("castrum:window:is-maximized", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      return mainWindow.isMaximized();
    }
    return false;
  });

  ipcMain.handle("castrum:window:close", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close();
    }
  });

  ipcMain.handle("castrum:window:toggle-devtools", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.toggleDevTools();
    }
  });

  ipcMain.handle("castrum:window:reload", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.reload();
    }
  });
}

app.whenReady().then(() => {
  app.dock?.setIcon(icon);
  registerMediaProtocolHandler();
  registerCoreIpc();
  registerUpdates(() => mainWindow);
  autoUpdater.on("before-quit-for-update", () => {
    allowWindowClose = true;
  });
  registerProjectFsIpc(() => mainWindow);
  registerSourceControl(() => mainWindow);
  registerSamplesFsIpc(() => mainWindow);
  registerAudioExportIpc();
  Menu.setApplicationMenu(buildAppMenu(() => mainWindow));
  audioWindow = createAudioWindow();
  mainWindow = createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      audioWindow = createAudioWindow();
      mainWindow = createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
