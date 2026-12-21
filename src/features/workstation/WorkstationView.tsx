import * as React from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  ArrowLeft,
  Code2,
  Download,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Settings,
  Undo2,
} from "lucide-react";
import { strudelEngine, type PlaybackSnapshot } from "@/audio/strudel-engine";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StrudelCodeDialog } from "@/features/export/StrudelCodeDialog";
import { LayerEditorCard } from "@/features/layer-card/LayerEditorCard";
import { PatternStudioDialog } from "@/features/pattern-studio/PatternStudioDialog";
import { useProjectStore } from "@/stores/project-store";
import { useTrackHistoryStore } from "@/stores/track-history-store";
import type { ProjectGroup, ProjectSamplesManifest } from "@/types/project";
import {
  createDefaultLayer,
  type TrackDocument,
  type TrackLayer,
} from "@/types/track";
import { AdaptiveIntensityBar } from "./AdaptiveIntensityBar";
import { MasterBusDrawer } from "./MasterBusDrawer";
import { TransportFooter } from "./TransportFooter";
import { TrackSettingsSheet } from "./TrackSettingsSheet";

interface WorkstationViewProps {
  track: TrackDocument;
  groups: ProjectGroup[];
  customSamples: ProjectSamplesManifest;
  versioned: boolean;
  isDirty: boolean;
  dirtyCount: number;
  playback: PlaybackSnapshot;
  monitorVolume: number;
  onBackToProject: () => void;
  onSaveTrack: () => void;
  onDiscardAll: () => void;
  onOpenQuickSwitcher: () => void;
  onOpenExportDialog?: () => void;
  onChangeMonitorVolume: (vol: number) => void;
}

export function WorkstationView({
  track,
  groups,
  customSamples,
  versioned,
  isDirty,
  dirtyCount,
  playback,
  monitorVolume,
  onBackToProject,
  onSaveTrack,
  onDiscardAll,
  onOpenQuickSwitcher,
  onOpenExportDialog,
  onChangeMonitorVolume,
}: WorkstationViewProps) {
  const { patterns, saveCustomPattern, deleteCustomPattern } =
    useProjectStore();
  const { past, future, commitEdit, previewEdit, commitPreview, undo, redo } =
    useTrackHistoryStore();

  const trackRef = React.useRef(track);
  trackRef.current = track;

  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(new Set());
  const [draggingLayerId, setDraggingLayerId] = React.useState<string | null>(null);
  const [studioLayerId, setStudioLayerId] = React.useState<string | null>(null);
  const [masterBusOpen, setMasterBusOpen] = React.useState(false);
  const [intensityOpen, setIntensityOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [codeOpen, setCodeOpen] = React.useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const isThisTrackPlaying =
    playback.mode !== "stopped" && playback.trackId === track.id;

  const commitTrackPatch = (patch: Partial<TrackDocument>) => {
    commitEdit(track.id, (t) => ({ ...t, ...patch }));
  };

  const updateLayerPreview = (layerId: string, patch: Partial<TrackLayer>) => {
    previewEdit(track.id, (t) => ({
      ...t,
      layers: t.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
    }));
  };

  const updateLayerCommit = (layerId: string, patch?: Partial<TrackLayer>) => {
    if (patch) {
      commitEdit(track.id, (t) => ({
        ...t,
        layers: t.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
      }));
    } else {
      commitPreview();
    }
  };

  const handleAddLayer = () => {
    commitEdit(track.id, (t) => ({
      ...t,
      layers: [...t.layers, createDefaultLayer(t.layers.length)],
    }));
  };

  const handleDuplicateLayer = (index: number) => {
    commitEdit(track.id, (t) => {
      const src = t.layers[index];
      if (!src) return t;
      const clone: TrackLayer = {
        ...structuredClone(src),
        id: `layer-${Date.now().toString(36)}-${t.layers.length}`,
        name: `${src.name} (Copy)`,
      };
      const next = [...t.layers];
      next.splice(index + 1, 0, clone);
      return { ...t, layers: next };
    });
  };

  const handleDeleteLayer = (index: number) => {
    commitEdit(track.id, (t) => ({
      ...t,
      layers: t.layers.filter((_, i) => i !== index),
    }));
  };

  const handleLayerDragStart = (event: DragStartEvent) => {
    setDraggingLayerId(String(event.active.id));
  };

  const handleLayerDragEnd = (event: DragEndEvent) => {
    setDraggingLayerId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = track.layers.findIndex((l) => l.id === active.id);
    const newIdx = track.layers.findIndex((l) => l.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    commitEdit(track.id, (t) => ({
      ...t,
      layers: arrayMove(t.layers, oldIdx, newIdx),
    }));
  };

  const studioLayer = track.layers.find((l) => l.id === studioLayerId) ?? null;
  const studioLayerIdx = studioLayer
    ? track.layers.findIndex((l) => l.id === studioLayer.id)
    : -1;
  const draggingLayer = track.layers.find((l) => l.id === draggingLayerId) ?? null;

  return (
    <div className="flex h-full flex-col overflow-hidden studio-grain">
      {/* Top Workstation Header */}
      <header className="shrink-0 border-b border-border/80 bg-card px-4 py-2">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Button size="sm" variant="ghost" onClick={onBackToProject}>
              <ArrowLeft className="h-4 w-4" />
              Project
            </Button>

            <Input
              value={track.title}
              onChange={(e) => commitTrackPatch({ title: e.target.value })}
              className="h-8 w-56 border-transparent bg-transparent text-sm font-semibold hover:border-border focus:border-ring focus:bg-background/60"
            />

            {isDirty && (
              <span className="text-xs font-medium text-[#d9be8b]">● Unsaved</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              disabled={past.length === 0}
              onClick={undo}
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              disabled={future.length === 0}
              onClick={redo}
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={onOpenQuickSwitcher}
              title="Quick Switcher (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5" />
              Ctrl+K
            </Button>

            <Button size="sm" variant="outline" onClick={() => setCodeOpen(true)}>
              <Code2 className="h-3.5 w-3.5 text-primary" />
              Code
            </Button>

            {onOpenExportDialog && (
              <Button size="sm" variant="outline" onClick={onOpenExportDialog}>
                <Download className="h-3.5 w-3.5" />
                Export
              </Button>
            )}

            <Button
              size="icon"
              variant="outline"
              className="h-8 w-8"
              onClick={() => setSettingsOpen(true)}
              title="Track Settings & Metadata"
            >
              <Settings className="h-3.5 w-3.5" />
            </Button>

            {dirtyCount > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="border-destructive/40 text-destructive hover:bg-destructive/15 hover:text-destructive"
                onClick={onDiscardAll}
                title="Discard all unsaved changes and reload from disk"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Discard All
              </Button>
            )}

            <Button
              size="sm"
              disabled={!versioned && !isDirty}
              onClick={onSaveTrack}
              title={versioned ? "Save and commit project (Ctrl+S)" : "Save Track (Ctrl+S)"}
            >
              <Save className="h-3.5 w-3.5" />
              {versioned ? "Save & Commit" : "Save"}
            </Button>
          </div>
        </div>
      </header>

      {/* Scrollable Sortable Layer Rack (@dnd-kit) */}
      <main className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto max-w-6xl space-y-3">
          {playback.error && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs text-destructive-foreground">
              {playback.error}
            </div>
          )}

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleLayerDragStart}
            onDragEnd={handleLayerDragEnd}
          >
            <SortableContext
              items={track.layers.map((l) => l.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-3">
                {track.layers.map((layer, index) => {
                  const isPlayingLayer =
                    studioLayerId === null &&
                    isThisTrackPlaying &&
                    playback.activeLayerIndices.includes(index);
                  const isSoloLayer =
                    isThisTrackPlaying &&
                    playback.mode === "solo" &&
                    playback.soloLayerIndices.includes(index);

                  return (
                    <LayerEditorCard
                      key={layer.id}
                      layer={layer}
                      index={index}
                      collapsed={collapsedIds.has(layer.id)}
                      isPlayingLayer={isPlayingLayer}
                      isSoloLayer={isSoloLayer}
                      adaptiveEnabled={track.adaptive.enabled}
                      customSamples={customSamples}
                      onToggleCollapse={() =>
                        setCollapsedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(layer.id)) next.delete(layer.id);
                          else next.add(layer.id);
                          return next;
                        })
                      }
                      onPreviewUpdate={(patch) => updateLayerPreview(layer.id, patch)}
                      onCommitUpdate={(patch) => updateLayerCommit(layer.id, patch)}
                      onPlaySolo={() =>
                        void strudelEngine.playSolo(trackRef.current, index)
                      }
                      onPlayCumulative={() =>
                        void strudelEngine.playCumulative(trackRef.current, index)
                      }
                      onStop={() => strudelEngine.stop()}
                      onDuplicate={() => handleDuplicateLayer(index)}
                      onDelete={() => handleDeleteLayer(index)}
                      onOpenPatternStudio={() => setStudioLayerId(layer.id)}
                    />
                  );
                })}
              </div>
            </SortableContext>

            <DragOverlay>
              {draggingLayer ? (
                <div className="rounded-xl border border-primary bg-card/95 px-4 py-2.5 text-xs font-semibold shadow-xl">
                  {draggingLayer.name}
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full border-dashed py-5"
            onClick={handleAddLayer}
          >
            <Plus className="h-4 w-4" />
            Add Layer
          </Button>
        </div>
      </main>

      {/* Collapsible Visual Adaptive Intensity Bar (only when Adaptive Mode is on & expanded) */}
      {track.adaptive.enabled && intensityOpen && (
        <AdaptiveIntensityBar
          track={track}
          playback={playback}
          onCollapse={() => setIntensityOpen(false)}
          onPlayEscalation={() => void strudelEngine.playEscalation(track)}
          onPlayFullMix={() => void strudelEngine.playTrack(track)}
          onScrubIntensity={(pct) => void strudelEngine.setAdaptiveIntensity(track, pct)}
          onChangeStepSeconds={(stepSeconds) =>
            commitTrackPatch({ adaptive: { ...track.adaptive, stepSeconds } })
          }
        />
      )}

      {/* Bottom Transport Footer */}
      <TransportFooter
        track={track}
        playback={playback}
        monitorVolume={monitorVolume}
        onPlay={() => void strudelEngine.playTrack(track)}
        onStop={() => strudelEngine.stop()}
        onChangeMonitorVolume={onChangeMonitorVolume}
        onCommitTrackPatch={commitTrackPatch}
        onOpenMasterBus={() => setMasterBusOpen(true)}
        showIntensityToggle={track.adaptive.enabled}
        intensityOpen={intensityOpen}
        onToggleIntensity={() => setIntensityOpen((v) => !v)}
      />

      {/* Drawers & Modals */}
      <MasterBusDrawer
        open={masterBusOpen}
        onOpenChange={setMasterBusOpen}
        config={track.masterBus}
        isPlaying={isThisTrackPlaying}
        onPreviewChange={(patch) =>
          previewEdit(track.id, (t) => ({
            ...t,
            masterBus: { ...t.masterBus, ...patch },
          }))
        }
        onCommitChange={(patch) => {
          if (patch) {
            commitEdit(track.id, (t) => ({
              ...t,
              masterBus: { ...t.masterBus, ...patch },
            }));
          } else {
            commitPreview();
          }
        }}
      />

      <TrackSettingsSheet
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        track={track}
        groups={groups}
        onCommitPatch={commitTrackPatch}
      />

      <StrudelCodeDialog
        open={codeOpen}
        onOpenChange={setCodeOpen}
        track={track}
      />

      {studioLayer && (
        <PatternStudioDialog
          open={true}
          onOpenChange={(next) => !next && setStudioLayerId(null)}
          layer={studioLayer}
          allLayers={track.layers}
          layerIndex={Math.max(0, studioLayerIdx)}
          trackId={track.id}
          bpm={track.bpm}
          musicalKey={track.musicalKey}
          playback={playback}
          savedCustomPatterns={patterns}
          onChangePattern={(pattern, patternName, studioSections) =>
            updateLayerCommit(studioLayer.id, {
              pattern,
              patternName: patternName ?? studioLayer.patternName,
              studioSections,
              studioSectionsPattern: pattern,
            })
          }
          onSaveCustomPattern={(name, pattern) =>
            void saveCustomPattern(name, studioLayer.mode, pattern)
          }
          onDeleteCustomPattern={(id) => void deleteCustomPattern(id)}
          onPlayCustomLayers={(indices) =>
            void strudelEngine.playCustomLayers(track, indices)
          }
          onPlaySection={(section, allSections) =>
            void strudelEngine.playSectionPreview(
              track,
              Math.max(0, studioLayerIdx),
              section,
              allSections
            )
          }
          onStop={() => strudelEngine.stop()}
        />
      )}
    </div>
  );
}
