import * as React from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Code2, SlidersHorizontal, Sparkles } from "lucide-react";
import { ACCENT_COLORS } from "@/data/instruments";
import { TrackWaveform } from "@/components/TrackWaveform";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LayerCodeTab } from "./LayerCodeTab";
import { LayerHeader } from "./LayerHeader";
import { LayerModulationTab } from "./LayerModulationTab";
import { LayerSoundTab } from "./LayerSoundTab";
import type { ProjectSamplesManifest } from "@/types/project";
import type { TrackLayer } from "@/types/track";

interface LayerEditorCardProps {
  layer: TrackLayer;
  index: number;
  collapsed: boolean;
  isPlayingLayer: boolean;
  isSoloLayer: boolean;
  adaptiveEnabled: boolean;
  customSamples: ProjectSamplesManifest;
  onToggleCollapse: () => void;
  onPreviewUpdate: (patch: Partial<TrackLayer>) => void;
  onCommitUpdate: (patch?: Partial<TrackLayer>) => void;
  onPlaySolo: () => void;
  onPlayCumulative: () => void;
  onStop: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onOpenPatternStudio: () => void;
}

export const LayerEditorCard = React.memo(function LayerEditorCard({
  layer,
  index,
  collapsed,
  isPlayingLayer,
  isSoloLayer,
  adaptiveEnabled,
  customSamples,
  onToggleCollapse,
  onPreviewUpdate,
  onCommitUpdate,
  onPlaySolo,
  onPlayCumulative,
  onStop,
  onDuplicate,
  onDelete,
  onOpenPatternStudio,
}: LayerEditorCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: layer.id });

  const accent = ACCENT_COLORS[layer.color];
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    borderColor: isPlayingLayer ? accent.border : undefined,
    opacity: isDragging ? 0.55 : layer.enabled ? 1 : 0.65,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="rounded-xl border border-border bg-card/90 shadow-xs transition-colors"
    >
      <LayerHeader
        layer={layer}
        index={index}
        collapsed={collapsed}
        isPlayingLayer={isPlayingLayer}
        isSoloLayer={isSoloLayer}
        adaptiveEnabled={adaptiveEnabled}
        dragAttributes={attributes}
        dragListeners={listeners}
        onToggleCollapse={onToggleCollapse}
        onUpdate={(patch) => onCommitUpdate(patch)}
        onPlaySolo={onPlaySolo}
        onPlayCumulative={onPlayCumulative}
        onStop={onStop}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
      />

      <div className="border-t border-border/50 px-3.5 py-2.5">
        <TrackWaveform
          layer={layer}
          analyzerId={index + 1}
          isActive={isPlayingLayer}
          liveMultiplier={isPlayingLayer ? 1 : 0}
        />
      </div>

      {!collapsed && (
        <div className="border-t border-border/60 px-4 py-3">
          <Tabs defaultValue="sound" className="w-full">
            <TabsList className="mb-3 h-8">
              <TabsTrigger value="sound" className="gap-1.5 text-xs">
                <SlidersHorizontal className="h-3 w-3" />
                Sound &amp; Pattern
              </TabsTrigger>
              <TabsTrigger value="mod" className="gap-1.5 text-xs">
                <Sparkles className="h-3 w-3" />
                Modulation{adaptiveEnabled ? " & Stage" : ""}
              </TabsTrigger>
              <TabsTrigger value="code" className="gap-1.5 text-xs">
                <Code2 className="h-3 w-3" />
                Strudel Code
              </TabsTrigger>
            </TabsList>

            <TabsContent value="sound">
              <LayerSoundTab
                layer={layer}
                customSamples={customSamples}
                onPreviewUpdate={onPreviewUpdate}
                onCommitUpdate={onCommitUpdate}
                onOpenPatternStudio={onOpenPatternStudio}
              />
            </TabsContent>

            <TabsContent value="mod">
              <LayerModulationTab
                layer={layer}
                adaptiveEnabled={adaptiveEnabled}
                onCommitUpdate={(patch) => onCommitUpdate(patch)}
              />
            </TabsContent>

            <TabsContent value="code">
              <LayerCodeTab
                layer={layer}
                onCommitUpdate={(patch) => onCommitUpdate(patch)}
              />
            </TabsContent>
          </Tabs>
        </div>
      )}
    </div>
  );
}, (prev, next) =>
  prev.layer === next.layer &&
  prev.index === next.index &&
  prev.collapsed === next.collapsed &&
  prev.isPlayingLayer === next.isPlayingLayer &&
  prev.isSoloLayer === next.isSoloLayer &&
  prev.adaptiveEnabled === next.adaptiveEnabled &&
  prev.customSamples === next.customSamples
);
