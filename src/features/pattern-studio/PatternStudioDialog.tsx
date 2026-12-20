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
import { Play, Plus, Square } from "lucide-react";
import {
  buildToolboxItems,
  compileSectionsToMini,
  createBarDivisions,
  createBlockFromToken,
  nextBuilderId,
  parseMiniToSections,
} from "@/audio/pattern-builder/grid-compiler";
import { strudelEngine } from "@/audio/strudel-engine";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BarGridEditor } from "./BarGridEditor";
import { ToolboxSidebar } from "./ToolboxSidebar";
import type { ProjectSamplesManifest } from "@/types/project";
import type {
  PatternBlock,
  PatternSection,
  SectionCombineMode,
} from "@/types/pattern-builder";
import type { TrackLayer } from "@/types/track";

interface PatternStudioDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layer: TrackLayer;
  musicalKey: string;
  customSamples: ProjectSamplesManifest;
  isPlaying: boolean;
  onPlayPreview: () => void;
  onStopPreview: () => void;
  onCommitPattern: (pattern: string, sections: PatternSection[]) => void;
}

export function PatternStudioDialog({
  open,
  onOpenChange,
  layer,
  musicalKey,
  customSamples,
  isPlaying,
  onPlayPreview,
  onStopPreview,
  onCommitPattern,
}: PatternStudioDialogProps) {
  const toolbox = React.useMemo(
    () => buildToolboxItems(layer.mode, musicalKey, customSamples),
    [layer.mode, musicalKey, customSamples]
  );

  const [sections, setSections] = React.useState<PatternSection[]>([]);
  const [activeTab, setActiveTab] = React.useState<SectionCombineMode>("alternate");
  const [brushToken, setBrushToken] = React.useState<string>(
    layer.mode === "drums" ? "bd" : "d4"
  );
  const [dragLabel, setDragLabel] = React.useState<string | null>(null);

  const initializedForRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) {
      initializedForRef.current = null;
      return;
    }
    if (initializedForRef.current === layer.id) return;
    initializedForRef.current = layer.id;

    const initial =
      layer.studioSections &&
      layer.studioSections.length > 0 &&
      layer.studioSectionsPattern === layer.pattern
        ? structuredClone(layer.studioSections)
        : parseMiniToSections(layer.pattern, layer.mode);
    setSections(initial);
    setActiveTab(initial[0]?.combineMode ?? "alternate");
    setBrushToken(layer.mode === "drums" ? "bd" : "d4");
  }, [open, layer]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const compiledMini = React.useMemo(
    () => compileSectionsToMini(sections),
    [sections]
  );

  const updateSections = (updater: (prev: PatternSection[]) => PatternSection[]) => {
    setSections((prev) => {
      const next = updater(prev);
      const mini = compileSectionsToMini(next);
      onCommitPattern(mini, next);
      return next;
    });
  };

  const handlePaintSlot = (
    sectionId: string,
    divIndex: number,
    slotIndex: number,
    token = brushToken
  ) => {
    void strudelEngine.auditionToken(token, layer);
    updateSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        const divisions = (sec.divisions ?? createBarDivisions(4, 1)).map((d, dIdx) => {
          if (dIdx !== divIndex) return d;
          const slots = [...d.slots];
          slots[slotIndex] = createBlockFromToken(token, layer.mode);
          return { ...d, slots };
        });
        return { ...sec, editorMode: "grid", divisions };
      })
    );
  };

  const handleClearSlot = (
    sectionId: string,
    divIndex: number,
    slotIndex: number
  ) => {
    updateSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId || !sec.divisions) return sec;
        const divisions = sec.divisions.map((d, dIdx) => {
          if (dIdx !== divIndex) return d;
          const slots = [...d.slots];
          slots[slotIndex] = null;
          return { ...d, slots };
        });
        return { ...sec, divisions };
      })
    );
  };

  const handleExtendHoldSlot = (
    sectionId: string,
    divIndex: number,
    slotIndex: number
  ) => {
    handlePaintSlot(sectionId, divIndex, slotIndex + 1, "_");
  };

  const handleAddSection = () => {
    const count = sections.filter((s) => s.combineMode === activeTab).length;
    const newSec: PatternSection = {
      id: nextBuilderId("sec"),
      name:
        activeTab === "alternate"
          ? `Bar ${count + 1}`
          : activeTab === "stack"
            ? `Lane ${count + 1}`
            : `Part ${count + 1}`,
      accent: layer.color,
      enabled: true,
      combineMode: activeTab,
      repeats: 1,
      speed: 1,
      reverse: false,
      dropChance: 0,
      stutterEnd: false,
      editorMode: "grid",
      divisions: createBarDivisions(4, 1),
      blocks: [],
    };
    updateSections((prev) => [...prev, newSec]);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as
      | { type: "toolbox"; token: string; item?: { label: string } }
      | { type: "slot-node"; block?: PatternBlock }
      | undefined;
    if (data?.type === "toolbox") {
      setDragLabel(data.item?.label ?? data.token);
    } else if (data?.type === "slot-node") {
      setDragLabel(data.block?.label ?? null);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDragLabel(null);
    const { active, over } = event;
    if (!over) return;

    const overData = over.data.current as
      | { type: "slot"; sectionId: string; divIndex: number; slotIndex: number }
      | undefined;
    if (overData?.type !== "slot") return;

    const activeData = active.data.current as
      | { type: "toolbox"; token: string }
      | {
          type: "slot-node";
          sectionId: string;
          divIndex: number;
          slotIndex: number;
          block: PatternBlock;
        }
      | undefined;

    if (activeData?.type === "toolbox") {
      handlePaintSlot(
        overData.sectionId,
        overData.divIndex,
        overData.slotIndex,
        activeData.token
      );
      return;
    }

    if (activeData?.type === "slot-node") {
      if (
        activeData.sectionId === overData.sectionId &&
        activeData.divIndex === overData.divIndex &&
        activeData.slotIndex === overData.slotIndex
      ) {
        return;
      }

      // Move / swap nodes cleanly without shifting any other slot timing
      updateSections((prev) => {
        let displaced: PatternBlock | null = null;
        for (const sec of prev) {
          if (sec.id === overData.sectionId && sec.divisions) {
            displaced =
              sec.divisions[overData.divIndex]?.slots[overData.slotIndex] ?? null;
          }
        }
        return prev.map((sec) => {
          if (
            sec.id !== activeData.sectionId &&
            sec.id !== overData.sectionId
          ) {
            return sec;
          }
          const divisions = (sec.divisions ?? []).map((d, dIdx) => {
            const slots = [...d.slots];
            if (sec.id === activeData.sectionId && dIdx === activeData.divIndex) {
              slots[activeData.slotIndex] = displaced;
            }
            if (sec.id === overData.sectionId && dIdx === overData.divIndex) {
              slots[overData.slotIndex] = activeData.block;
            }
            return { ...d, slots };
          });
          return { ...sec, divisions };
        });
      });
    }
  };

  const tabSections = sections.filter((s) => s.combineMode === activeTab);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[84vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-border px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
            <DialogTitle className="text-base">
              Pattern Studio — {layer.name}
            </DialogTitle>
            <div className="flex items-center gap-2">
              {isPlaying ? (
                <Button size="sm" variant="destructive" onClick={onStopPreview}>
                  <Square className="h-3.5 w-3.5" />
                  Stop
                </Button>
              ) : (
                <Button size="sm" onClick={onPlayPreview}>
                  <Play className="h-3.5 w-3.5" />
                  Preview Layer
                </Button>
              )}
            </div>
          </div>
        </DialogHeader>

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <ToolboxSidebar
              items={toolbox}
              activeBrushToken={brushToken}
              onSelectBrush={(item) => {
                setBrushToken(item.token);
                void strudelEngine.auditionToken(item.token, layer);
              }}
            />

            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              {/* Combine Mode Tabs */}
              <div className="flex items-center justify-between border-b border-border/70 bg-card/40 px-4 py-2">
                <div className="flex items-center gap-1">
                  {(
                    [
                      ["alternate", "Bars (<...>)"],
                      ["stack", "Stacked Lanes (,)"],
                      ["sequence", "Chained Parts"],
                    ] as const
                  ).map(([modeKey, label]) => {
                    const count = sections.filter(
                      (s) => s.combineMode === modeKey
                    ).length;
                    return (
                      <Button
                        key={modeKey}
                        type="button"
                        size="sm"
                        variant={activeTab === modeKey ? "default" : "ghost"}
                        className="h-7 text-xs"
                        onClick={() => setActiveTab(modeKey)}
                      >
                        {label} ({count})
                      </Button>
                    );
                  })}
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={handleAddSection}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add {activeTab === "alternate" ? "Bar" : activeTab === "stack" ? "Lane" : "Part"}
                </Button>
              </div>

              {/* Grid Bars */}
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {tabSections.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border py-12 text-xs text-muted-foreground">
                    <span>No bars in this tab yet.</span>
                    <Button size="sm" variant="outline" onClick={handleAddSection}>
                      <Plus className="h-3.5 w-3.5" />
                      Add Bar
                    </Button>
                  </div>
                ) : (
                  tabSections.map((sec) => (
                    <BarGridEditor
                      key={sec.id}
                      section={sec}
                      mode={layer.mode}
                      onChangeSection={(nextSec) =>
                        updateSections((prev) =>
                          prev.map((s) => (s.id === sec.id ? nextSec : s))
                        )
                      }
                      onPaintSlot={(dIdx, sIdx) =>
                        handlePaintSlot(sec.id, dIdx, sIdx)
                      }
                      onClearSlot={(dIdx, sIdx) =>
                        handleClearSlot(sec.id, dIdx, sIdx)
                      }
                      onExtendHoldSlot={(dIdx, sIdx) =>
                        handleExtendHoldSlot(sec.id, dIdx, sIdx)
                      }
                      onDeleteSection={
                        sections.length > 1
                          ? () =>
                              updateSections((prev) =>
                                prev.filter((s) => s.id !== sec.id)
                              )
                          : undefined
                      }
                    />
                  ))
                )}
              </div>

              {/* Live Compiled Mini-Notation Preview */}
              <div className="shrink-0 border-t border-border/70 bg-background/60 px-4 py-2 font-mono text-[11px] text-muted-foreground">
                <span className="mr-2 text-primary">Mini:</span>
                <span className="text-foreground/90">{compiledMini || "~"}</span>
              </div>
            </div>
          </div>

          <DragOverlay>
            {dragLabel ? (
              <div className="rounded-md border border-primary bg-card px-3 py-1.5 text-xs font-semibold shadow-lg">
                {dragLabel}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>

        <DialogFooter className="shrink-0 border-t border-border px-5 py-2.5">
          <Button size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
