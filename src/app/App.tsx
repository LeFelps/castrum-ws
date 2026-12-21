import * as React from "react";
import { strudelEngine, type PlaybackSnapshot } from "@/audio/strudel-engine";
import { castrumApi, isElectronRuntime } from "@/bridge/castrum-api";
import { NewProjectDialog } from "@/app/NewProjectDialog";
import { UnsavedChangesDialog } from "@/app/UnsavedChangesDialog";
import { AppTitleBar } from "@/components/AppTitleBar";
import { ExportAudioDialog } from "@/features/export/ExportAudioDialog";
import { LauncherView } from "@/features/launcher/LauncherView";
import { ProjectOverview } from "@/features/project/ProjectOverview";
import { QuickSwitcherModal } from "@/features/workstation/QuickSwitcherModal";
import { WorkstationView } from "@/features/workstation/WorkstationView";
import { useProjectStore } from "@/stores/project-store";
import { useTrackHistoryStore } from "@/stores/track-history-store";

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function App() {
  const {
    project,
    projectDir,
    git,
    saveError,
    saving,
    tracks,
    samples,
    selectedTrackId,
    dirtyTrackIds,
    loadRecentProjects,
    openProject,
    createProject,
    selectTrack,
    saveTrack,
    saveAllDirty,
    discardDirty,
    updateProject,
    closeProject,
  } = useProjectStore();

  const { past, future, resetForTrack, clearHistory, commitEdit, undo, redo } =
    useTrackHistoryStore();

  const [playback, setPlayback] = React.useState<PlaybackSnapshot>(() =>
    strudelEngine.getSnapshot()
  );
  const [monitorVolume, setMonitorVolume] = React.useState(0.85);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [newProjectOpen, setNewProjectOpen] = React.useState(false);
  const [pendingAction, setPendingAction] = React.useState<{
    label: string;
    run: () => void;
  } | null>(null);

  React.useEffect(() => {
    if (!git?.message || git.warnings?.length) return;
    const timer = window.setTimeout(() => {
      if (useProjectStore.getState().git === git) {
        useProjectStore.setState({ git: { branch: git.branch } });
      }
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [git]);

  const selectedTrack = React.useMemo(
    () => tracks.find((t) => t.id === selectedTrackId) ?? null,
    [tracks, selectedTrackId]
  );

  React.useEffect(() => strudelEngine.subscribe(setPlayback), []);
  React.useEffect(() => {
    if (!projectDir) void loadRecentProjects();
  }, [loadRecentProjects, projectDir]);

  React.useEffect(() => {
    resetForTrack(selectedTrackId);
  }, [selectedTrackId, resetForTrack]);

  // Sync live audio engine edits & custom project samples
  React.useEffect(() => {
    if (selectedTrack) {
      strudelEngine.syncTrackEdits(selectedTrack);
    }
  }, [selectedTrack]);

  React.useEffect(() => {
    if (playback.isReady && samples.samples.length > 0) {
      void strudelEngine.syncProjectSamples(samples);
    }
  }, [playback.isReady, samples]);

  // Sync native window title with dirty indicator
  React.useEffect(() => {
    const dirtyPrefix = dirtyTrackIds.size > 0 ? "● " : "";
    if (project && selectedTrack) {
      void castrumApi.setWindowTitle(
        `${dirtyPrefix}${selectedTrack.title} — ${project.name} — Castrum WS`
      );
    } else if (project) {
      void castrumApi.setWindowTitle(`${dirtyPrefix}${project.name} — Castrum WS`);
    } else {
      void castrumApi.setWindowTitle("Castrum WS");
    }
  }, [project, selectedTrack, dirtyTrackIds]);

  // Debounced crash-recovery snapshot while dirty (10s)
  React.useEffect(() => {
    if (!projectDir || !selectedTrack || !dirtyTrackIds.has(selectedTrack.id)) {
      return;
    }
    const timer = window.setTimeout(() => {
      void castrumApi.writeRecoverySnapshot(projectDir, selectedTrack);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [projectDir, selectedTrack, dirtyTrackIds]);

  const guardDirty = React.useCallback(
    (label: string, run: () => void) => {
      if (useProjectStore.getState().saving) return;
      if (dirtyTrackIds.size > 0) {
        setPendingAction({ label, run });
      } else {
        run();
      }
    },
    [dirtyTrackIds]
  );

  const handleOpenProject = React.useCallback(() => {
    guardDirty("opening another project", () => {
      void (async () => {
        const dir = await castrumApi.pickDirectory("Open Castrum WS Project Folder");
        if (!dir) return;
        strudelEngine.stop();
        await openProject(dir);
      })();
    });
  }, [guardDirty, openProject]);

  const handleNewProject = React.useCallback(() => {
    guardDirty("creating a new project", () => {
      setNewProjectOpen(true);
    });
  }, [guardDirty]);

  const handleDiscardAll = React.useCallback(async () => {
    if (dirtyTrackIds.size === 0) return;
    await discardDirty();
    clearHistory();
  }, [dirtyTrackIds, discardDirty, clearHistory]);

  const handleReloadWindow = React.useCallback(() => {
    guardDirty("reloading the window", () => {
      strudelEngine.stop();
      void castrumApi.reloadWindow();
    });
  }, [guardDirty]);

  // Electron native menu actions
  React.useEffect(() => {
    return castrumApi.onMenuAction((action) => {
      if (action === "new-project") {
        handleNewProject();
      } else if (action === "open-project") {
        handleOpenProject();
      } else if (action === "reload") {
        handleReloadWindow();
      } else if (action === "save") {
        if (selectedTrackId) void saveTrack(selectedTrackId);
        else void saveAllDirty();
      } else if (action === "undo") {
        undo();
      } else if (action === "redo") {
        redo();
      } else if (action === "quick-switcher" && project) {
        setQuickSwitcherOpen(true);
      } else if (action === "export" && project) {
        setExportOpen(true);
      }
    });
  }, [
    selectedTrackId,
    project,
    handleNewProject,
    handleOpenProject,
    handleReloadWindow,
    saveTrack,
    saveAllDirty,
    undo,
    redo,
  ]);

  // Global DAW keyboard shortcuts
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (selectedTrackId) void saveTrack(selectedTrackId);
        else void saveAllDirty();
        return;
      }
      if (mod && e.key.toLowerCase() === "k" && project) {
        e.preventDefault();
        setQuickSwitcherOpen((v) => !v);
        return;
      }
      if (mod && e.key.toLowerCase() === "e" && project) {
        e.preventDefault();
        setExportOpen(true);
        return;
      }

      if (isEditableElement(e.target)) return;

      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }

      if (e.code === "Space" && selectedTrack) {
        e.preventDefault();
        if (playback.mode !== "stopped" && playback.trackId === selectedTrack.id) {
          strudelEngine.stop();
        } else {
          void strudelEngine.playTrack(selectedTrack);
        }
        return;
      }

      // 1-9: toggle layer enabled (Shift+1-9: Solo)
      if (selectedTrack && !mod && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const layer = selectedTrack.layers[idx];
        if (!layer) return;
        e.preventDefault();
        if (e.shiftKey) {
          void strudelEngine.playSolo(selectedTrack, idx);
        } else {
          commitEdit(selectedTrack.id, (t) => ({
            ...t,
            layers: t.layers.map((l, i) =>
              i === idx ? { ...l, enabled: !l.enabled } : l
            ),
          }));
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    project,
    selectedTrack,
    selectedTrackId,
    playback.mode,
    playback.trackId,
    saveTrack,
    saveAllDirty,
    commitEdit,
    undo,
    redo,
  ]);

  // Guard window close when dirty
  React.useEffect(() => {
    if (isElectronRuntime()) {
      return castrumApi.onCloseRequested(() => {
        if (useProjectStore.getState().saving) return;
        if (dirtyTrackIds.size > 0) {
          setPendingAction({
            label: "closing Castrum WS",
            run: () => {
              strudelEngine.stop();
              void castrumApi.confirmClose();
            },
          });
        } else {
          strudelEngine.stop();
          void castrumApi.confirmClose();
        }
      });
    }
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyTrackIds.size > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirtyTrackIds]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background text-foreground">
      <AppTitleBar
        branch={git?.branch}
        projectName={project?.name ?? null}
        trackTitle={selectedTrack?.title ?? null}
        dirtyCount={dirtyTrackIds.size}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        hasProject={project !== null}
        onNewProject={handleNewProject}
        onOpenProject={handleOpenProject}
        onSave={() => {
          if (selectedTrackId) void saveTrack(selectedTrackId);
          else void saveAllDirty();
        }}
        onExport={() => {
          if (project) setExportOpen(true);
        }}
        onUndo={undo}
        onRedo={redo}
        onDiscardAll={() => void handleDiscardAll()}
        onQuickSwitcher={() => {
          if (project) setQuickSwitcherOpen(true);
        }}
        onReloadWindow={handleReloadWindow}
        onInstallUpdate={() => guardDirty("restarting to update Castrum WS", () => {
          if (useProjectStore.getState().dirtyTrackIds.size) return;
          strudelEngine.stop();
          void castrumApi.installUpdate();
        })}
      />

      {project && (saveError || saving || git?.message) && (
        <div role="status" className="flex items-center justify-center gap-3 bg-muted px-4 py-1 text-xs">
          {saving ? "Saving project…" : saveError || git?.message}
          {!saving && saveError && git && <button className="underline" onClick={() => void saveAllDirty()}>Retry</button>}
          {!saving && !saveError && git?.warnings?.length ? <span>Over 10 MB: {git.warnings.join(", ")}</span> : null}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-hidden">
        {!project ? (
          <LauncherView />
        ) : selectedTrack ? (
          <WorkstationView
            track={selectedTrack}
            groups={project.groups}
            customSamples={samples}
            versioned={!!git}
            isDirty={dirtyTrackIds.has(selectedTrack.id)}
            dirtyCount={dirtyTrackIds.size}
            playback={playback}
            monitorVolume={monitorVolume}
            onBackToProject={() => {
              strudelEngine.stop();
              selectTrack(null);
            }}
            onSaveTrack={() => void saveTrack(selectedTrack.id)}
            onDiscardAll={() => void handleDiscardAll()}
            onOpenQuickSwitcher={() => setQuickSwitcherOpen(true)}
            onOpenExportDialog={() => setExportOpen(true)}
            onChangeMonitorVolume={(vol) => {
              setMonitorVolume(vol);
              strudelEngine.setMonitorVolume(vol);
            }}
          />
        ) : (
          <ProjectOverview
            onRequestCloseProject={() =>
              guardDirty("switching projects", () => {
                strudelEngine.stop();
                closeProject();
              })
            }
            onDiscardAll={() => void handleDiscardAll()}
            onOpenBatchExport={() => setExportOpen(true)}
          />
        )}
      </div>

      {project && projectDir && (
        <ExportAudioDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          projectDir={projectDir}
          project={project}
          tracks={tracks}
          activeTrack={selectedTrack}
          onSaveExportConfig={(exportCfg) => updateProject({ export: exportCfg })}
        />
      )}

      {project && (
        <QuickSwitcherModal
          open={quickSwitcherOpen}
          onOpenChange={setQuickSwitcherOpen}
          tracks={tracks}
          groups={project.groups}
          activeTrackId={selectedTrackId}
          onSelectTrack={(id) => {
            strudelEngine.stop();
            selectTrack(id);
          }}
        />
      )}

      <NewProjectDialog
        open={newProjectOpen}
        onOpenChange={setNewProjectOpen}
        onCreate={async (dirPath, name, description) => {
          strudelEngine.stop();
          await createProject(dirPath, { name, description });
        }}
      />

      <UnsavedChangesDialog
        open={pendingAction !== null}
        dirtyCount={dirtyTrackIds.size}
        actionLabel={pendingAction?.label ?? "continuing"}
        onSaveAndContinue={async () => {
          await saveAllDirty();
          const current = useProjectStore.getState();
          if (current.saving || current.saveError || current.dirtyTrackIds.size) {
            setPendingAction(null);
            return;
          }
          const fn = pendingAction?.run;
          setPendingAction(null);
          fn?.();
        }}
        onDiscardAndContinue={async () => {
          await discardDirty();
          clearHistory();
          const fn = pendingAction?.run;
          setPendingAction(null);
          fn?.();
        }}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
