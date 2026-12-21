import { SourceControl } from "@/features/source-control/SourceControl";
import {useProjectStore} from "@/stores/project-store";
import type { UpdateState } from "../../electron/services/updates";
import { UpdatePreferences } from "./UpdatePreferences";
import * as React from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Diamond,
  Download,
  FolderOpen,
  FolderPlus,
  HelpCircle,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Terminal,
  Undo2,
  X,
} from "lucide-react";
import logo from "@/assets/castrum.svg";
import { castrumApi } from "@/bridge/castrum-api";
import { usePreferencesStore } from "@/stores/preferences-store";
import { cn } from "@/lib/utils";

interface AppTitleBarProps {
  branch?: string;
  projectName: string | null;
  trackTitle: string | null;
  dirtyCount: number;
  canUndo: boolean;
  canRedo: boolean;
  hasProject: boolean;
  onNewProject: () => void;
  onOpenProject: () => void;
  onSave: () => void;
  onExport: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDiscardAll: () => void;
  onQuickSwitcher: () => void;
  onInstallUpdate: () => void;
  onReloadWindow: () => void;
}

type OpenMenuId = "file" | "edit" | "view" | "preferences" | null;

export function AppTitleBar({
  branch,
  projectName,
  trackTitle,
  dirtyCount,
  canUndo,
  canRedo,
  hasProject,
  onNewProject,
  onOpenProject,
  onSave,
  onExport,
  onUndo,
  onRedo,
  onDiscardAll,
  onQuickSwitcher,
  onInstallUpdate,
  onReloadWindow,
}: AppTitleBarProps) {
  const [update, setUpdate] = React.useState<UpdateState>();
  React.useEffect(() => {
    let initial = true;
    const unsubscribe = castrumApi.onUpdate((state) => {
      initial = false;
      setUpdate(state);
    });
    void castrumApi.getUpdateState().then((state) => {
      if (initial) setUpdate(state);
    });
    return () => {
      initial = false;
      unsubscribe();
    };
  }, []);
  const [openMenu, setOpenMenu] = React.useState<OpenMenuId>(null);
  const [isMaximized, setIsMaximized] = React.useState(false);
  const menuBarRef = React.useRef<HTMLDivElement | null>(null);
  const { showHelperTooltips, toggleHelperTooltips } = usePreferencesStore();

  React.useEffect(() => {
    void castrumApi.isWindowMaximized().then(setIsMaximized);
    return castrumApi.onMaximizedChanged(setIsMaximized);
  }, []);

  React.useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        menuBarRef.current &&
        !menuBarRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  const runAction = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  const dir=useProjectStore(s=>s.projectDir);
  const titleLabel = trackTitle
    ? `${trackTitle} — ${projectName ?? "Castrum WS"}`
    : projectName ?? "Castrum WS";

  return (
    <div
      className="titlebar-drag relative z-50 flex h-9 shrink-0 select-none items-center justify-between border-b border-border bg-card/95 px-2 text-xs text-foreground"
      onDoubleClick={() => void castrumApi.toggleMaximizeWindow()}
    >
      {/* Left: Brand + Integrated App Menus */}
      <div
        ref={menuBarRef}
        className="titlebar-no-drag flex items-center gap-0.5"
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <div className="mr-1.5 flex items-center gap-1.5 px-1.5 text-primary">
          <span
            aria-hidden="true"
            className="size-4 bg-current"
            style={{ mask: `url("${logo}") center / contain no-repeat` }}
          />
          <span className="hidden text-[11px] font-bold tracking-wider uppercase sm:inline">
            Castrum
          </span>
        </div>

        {/* File Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === "file" ? null : "file"))}
            onMouseEnter={() => {
              if (openMenu) setOpenMenu("file");
            }}
            className={cn(
              "rounded px-2.5 py-1 text-xs font-medium transition-colors",
              openMenu === "file"
                ? "bg-accent text-accent-foreground"
                : "text-foreground/85 hover:bg-accent/70 hover:text-foreground"
            )}
          >
            File
          </button>
          {openMenu === "file" && (
            <div className="absolute left-0 top-full z-50 mt-1 w-72 rounded-lg border border-border bg-popover p-1.5 shadow-xl">
              <MenuItem
                icon={<FolderPlus className="h-3.5 w-3.5" />}
                label="New Project..."
                shortcut="Ctrl+Shift+N"
                onClick={() => runAction(onNewProject)}
              />
              <MenuItem
                icon={<FolderOpen className="h-3.5 w-3.5" />}
                label="Open Project Folder..."
                shortcut="Ctrl+O"
                onClick={() => runAction(onOpenProject)}
              />
              <div className="my-1 h-px bg-border" />
              <MenuItem
                icon={<Save className="h-3.5 w-3.5" />}
                label="Save"
                shortcut="Ctrl+S"
                disabled={!hasProject || (!branch && dirtyCount === 0)}
                onClick={() => runAction(onSave)}
              />
              <MenuItem
                icon={<Download className="h-3.5 w-3.5" />}
                label="Export Audio / Stems..."
                shortcut="Ctrl+E"
                disabled={!hasProject}
                onClick={() => runAction(onExport)}
              />
              <div className="my-1 h-px bg-border" />
              <MenuItem
                icon={<X className="h-3.5 w-3.5" />}
                label="Quit"
                shortcut="Ctrl+Q"
                onClick={() => runAction(() => void castrumApi.closeWindow())}
              />
            </div>
          )}
        </div>

        {/* Edit Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === "edit" ? null : "edit"))}
            onMouseEnter={() => {
              if (openMenu) setOpenMenu("edit");
            }}
            className={cn(
              "rounded px-2.5 py-1 text-xs font-medium transition-colors",
              openMenu === "edit"
                ? "bg-accent text-accent-foreground"
                : "text-foreground/85 hover:bg-accent/70 hover:text-foreground"
            )}
          >
            Edit
          </button>
          {openMenu === "edit" && (
            <div className="absolute left-0 top-full z-50 mt-1 w-72 rounded-lg border border-border bg-popover p-1.5 shadow-xl">
              <MenuItem
                icon={<Undo2 className="h-3.5 w-3.5" />}
                label="Undo"
                shortcut="Ctrl+Z"
                disabled={!canUndo}
                onClick={() => runAction(onUndo)}
              />
              <MenuItem
                icon={<Redo2 className="h-3.5 w-3.5" />}
                label="Redo"
                shortcut="Ctrl+Y"
                disabled={!canRedo}
                onClick={() => runAction(onRedo)}
              />
              <div className="my-1 h-px bg-border" />
              <MenuItem
                icon={<RotateCcw className="h-3.5 w-3.5" />}
                label="Discard All Unsaved Changes"
                disabled={dirtyCount === 0}
                danger
                onClick={() => runAction(onDiscardAll)}
              />
            </div>
          )}
        </div>

        {/* View Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === "view" ? null : "view"))}
            onMouseEnter={() => {
              if (openMenu) setOpenMenu("view");
            }}
            className={cn(
              "rounded px-2.5 py-1 text-xs font-medium transition-colors",
              openMenu === "view"
                ? "bg-accent text-accent-foreground"
                : "text-foreground/85 hover:bg-accent/70 hover:text-foreground"
            )}
          >
            View
          </button>
          {openMenu === "view" && (
            <div className="absolute left-0 top-full z-50 mt-1 w-72 rounded-lg border border-border bg-popover p-1.5 shadow-xl">
              <MenuItem
                icon={<Search className="h-3.5 w-3.5" />}
                label="Quick Switcher"
                shortcut="Ctrl+K"
                disabled={!hasProject}
                onClick={() => runAction(onQuickSwitcher)}
              />
              <div className="my-1 h-px bg-border" />
              <MenuItem
                icon={<RefreshCw className="h-3.5 w-3.5" />}
                label="Reload Window"
                shortcut="Ctrl+R"
                onClick={() => runAction(onReloadWindow)}
              />
              <MenuItem
                icon={<Terminal className="h-3.5 w-3.5" />}
                label="Toggle DevTools"
                shortcut="Ctrl+Shift+I"
                onClick={() => runAction(() => void castrumApi.toggleDevTools())}
              />
            </div>
          )}
        </div>

        {/* Preferences Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenMenu((m) => (m === "preferences" ? null : "preferences"))
            }
            onMouseEnter={() => {
              if (openMenu) setOpenMenu("preferences");
            }}
            className={cn(
              "rounded px-2.5 py-1 text-xs font-medium transition-colors",
              openMenu === "preferences"
                ? "bg-accent text-accent-foreground"
                : "text-foreground/85 hover:bg-accent/70 hover:text-foreground"
            )}
          >
            Preferences
            {(update?.status === "ready" || update?.status === "manual") && (
              <span className="ml-1.5 text-primary" title="Update available" aria-label="Update available">●</span>
            )}
          </button>
          {openMenu === "preferences" && (
            <div className="absolute left-0 top-full z-50 mt-1 w-72 rounded-lg border border-border bg-popover p-1.5 shadow-xl">
              <button
                type="button"
                onClick={toggleHelperTooltips}
                className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-[11.5px] text-popover-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <HelpCircle className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>Helper Tooltips</span>
                </span>
                <span
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors",
                    showHelperTooltips
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background/60 text-transparent"
                  )}
                >
                  <Check className="h-3 w-3" />
                </span>
              </button>
              {update && (
                <UpdatePreferences state={update} onInstall={() => runAction(onInstallUpdate)} />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Center: Window Title + Dirty Pill */}
      <div className="pointer-events-none flex min-w-0 items-center gap-2 px-3">
        <span className="truncate text-xs font-medium text-foreground/85">
          {titleLabel}
        </span>
        {dirtyCount > 0 && (
          <span className="shrink-0 rounded-full border border-primary/40 bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
            ● {dirtyCount} unsaved
          </span>
        )}
      </div>

      {branch && dir && <SourceControl key={dir} dir={dir}/>}
      {/* Right: KDE Breeze-style circular window controls */}
      <div
        className="titlebar-no-drag flex items-center gap-1 pr-0.5"
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => void castrumApi.minimizeWindow()}
          aria-label="Minimize"
          title="Minimize"
          className="flex h-6 w-6 items-center justify-center rounded-full text-foreground/75 transition-colors hover:bg-accent hover:text-foreground"
        >
          <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={() => void castrumApi.toggleMaximizeWindow()}
          aria-label={isMaximized ? "Restore" : "Maximize"}
          title={isMaximized ? "Restore" : "Maximize"}
          className="flex h-6 w-6 items-center justify-center rounded-full text-foreground/75 transition-colors hover:bg-accent hover:text-foreground"
        >
          {isMaximized ? (
            <Diamond className="h-2.5 w-2.5" strokeWidth={2.2} />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} />
          )}
        </button>
        <button
          type="button"
          onClick={() => void castrumApi.closeWindow()}
          aria-label="Close"
          title="Close"
          className="flex h-6 w-6 items-center justify-center rounded-full text-foreground/75 transition-colors hover:bg-destructive hover:text-destructive-foreground"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}

function MenuItem({
  icon,
  label,
  shortcut,
  disabled,
  danger,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-full items-center justify-between gap-4 rounded-md px-2.5 py-1.5 text-left text-[11.5px] transition-colors",
        disabled
          ? "cursor-not-allowed opacity-40"
          : danger
            ? "text-destructive hover:bg-destructive/15"
            : "text-popover-foreground hover:bg-accent hover:text-accent-foreground"
      )}
    >
      <span className="flex items-center gap-2 whitespace-nowrap">
        {icon}
        <span>{label}</span>
      </span>
      {shortcut && (
        <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-muted-foreground">
          {shortcut}
        </span>
      )}
    </button>
  );
}
