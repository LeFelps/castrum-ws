import * as React from "react";
import { strudelEngine, type PlaybackSnapshot } from "@/audio/strudel-engine";
import { castrumApi } from "@/bridge/castrum-api";
import { UnsavedChangesDialog } from "@/app/UnsavedChangesDialog";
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
    tracks,
    samples,
    selectedTrackId,
    dirtyTrackIds,
    loadRecentProjects,
    selectTrack,
    saveTrack,
    saveAllDirty,
    discardDirty,
    updateProject,
    closeProject,
  } = useProjectStore();

  const { resetForTrack, commitEdit, undo, redo } = useTrackHistoryStore();

  const [playback, setPlayback] = React.useState<PlaybackSnapshot>(() =>
    strudelEngine.getSnapshot()
  );
  const [monitorVolume, setMonitorVolume] = React.useState(0.85);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [pendingAction, setPendingAction] = React.useState<{
    label: string;
    run: () => void;
  } | null>(null);

  const selectedTrack = React.useMemo(
    () => tracks.find((t) => t.id === selectedTrackId) ?? null,
    [tracks, selectedTrackId]
  );

  React.useEffect(() => strudelEngine.subscribe(setPlayback), []);
  React.useEffect(() => {
    void loadRecentProjects();
  }, [loadRecentProjects]);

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

  // Electron native menu actions
  React.useEffect(() => {
    return castrumApi.onMenuAction((action) => {
      if (action === "save") {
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
  }, [selectedTrackId, project, saveTrack, saveAllDirty, undo, redo]);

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
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyTrackIds.size > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirtyTrackIds]);

  const guardDirty = (label: string, run: () => void) => {
    if (dirtyTrackIds.size > 0) {
      setPendingAction({ label, run });
    } else {
      run();
    }
  };

  if (!project) {
    return <LauncherView />;
  }

  return (
    <>
      {selectedTrack ? (
        <WorkstationView
          track={selectedTrack}
          groups={project.groups}
          customSamples={samples}
          isDirty={dirtyTrackIds.has(selectedTrack.id)}
          playback={playback}
          monitorVolume={monitorVolume}
          onBackToProject={() => {
            strudelEngine.stop();
            selectTrack(null);
          }}
          onSaveTrack={() => void saveTrack(selectedTrack.id)}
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
          onOpenBatchExport={() => setExportOpen(true)}
        />
      )}

      {projectDir && (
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

      <UnsavedChangesDialog
        open={pendingAction !== null}
        dirtyCount={dirtyTrackIds.size}
        actionLabel={pendingAction?.label ?? "continuing"}
        onSaveAndContinue={async () => {
          await saveAllDirty();
          const fn = pendingAction?.run;
          setPendingAction(null);
          fn?.();
        }}
        onDiscardAndContinue={async () => {
          await discardDirty();
          const fn = pendingAction?.run;
          setPendingAction(null);
          fn?.();
        }}
        onCancel={() => setPendingAction(null)}
      />
    </>
  );
}
