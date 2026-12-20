import * as React from "react";
import { ArrowLeft, Save } from "lucide-react";
import { castrumApi } from "@/bridge/castrum-api";
import { UnsavedChangesDialog } from "@/app/UnsavedChangesDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LauncherView } from "@/features/launcher/LauncherView";
import { ProjectOverview } from "@/features/project/ProjectOverview";
import { useProjectStore } from "@/stores/project-store";

export function App() {
  const {
    project,
    projectDir,
    tracks,
    selectedTrackId,
    dirtyTrackIds,
    loadRecentProjects,
    selectTrack,
    updateTrackLocal,
    saveTrack,
    saveAllDirty,
    discardDirty,
    closeProject,
  } = useProjectStore();

  const [pendingAction, setPendingAction] = React.useState<{
    label: string;
    run: () => void;
  } | null>(null);

  const selectedTrack = React.useMemo(
    () => tracks.find((t) => t.id === selectedTrackId) ?? null,
    [tracks, selectedTrackId]
  );

  React.useEffect(() => {
    void loadRecentProjects();
  }, [loadRecentProjects]);

  // Keep native window title synced with active project/track + dirty dot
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

  // Debounced crash-recovery snapshot while dirty (every 10s)
  React.useEffect(() => {
    if (!projectDir || !selectedTrack || !dirtyTrackIds.has(selectedTrack.id)) {
      return;
    }
    const timer = window.setTimeout(() => {
      void castrumApi.writeRecoverySnapshot(projectDir, selectedTrack);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [projectDir, selectedTrack, dirtyTrackIds]);

  // Handle Electron menu actions (Ctrl+S, etc.)
  React.useEffect(() => {
    return castrumApi.onMenuAction((action) => {
      if (action === "save") {
        if (selectedTrackId) {
          void saveTrack(selectedTrackId);
        } else {
          void saveAllDirty();
        }
      }
    });
  }, [selectedTrackId, saveTrack, saveAllDirty]);

  // Guard browser/Electron window unload when dirty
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
        <div className="flex h-full flex-col studio-grain">
          <header className="flex items-center justify-between border-b border-border bg-card px-4 py-2.5">
            <div className="flex items-center gap-3">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => selectTrack(null)}
              >
                <ArrowLeft className="h-4 w-4" />
                Project
              </Button>
              <Input
                value={selectedTrack.title}
                onChange={(e) =>
                  updateTrackLocal(selectedTrack.id, (t) => ({
                    ...t,
                    title: e.target.value,
                  }))
                }
                className="h-8 w-64 text-sm font-semibold"
              />
              {dirtyTrackIds.has(selectedTrack.id) && (
                <span className="text-xs text-[#d9be8b]">● Unsaved</span>
              )}
            </div>
            <Button
              size="sm"
              disabled={!dirtyTrackIds.has(selectedTrack.id)}
              onClick={() => void saveTrack(selectedTrack.id)}
            >
              <Save className="h-3.5 w-3.5" />
              Save (Ctrl+S)
            </Button>
          </header>
          <main className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">
            Track workstation editor will be wired in Phase 3 ({selectedTrack.layers.length} layers loaded).
          </main>
        </div>
      ) : (
        <ProjectOverview
          onRequestCloseProject={() =>
            guardDirty("switching projects", () => closeProject())
          }
        />
      )}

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
