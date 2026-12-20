import type { DraggableAttributes } from "@dnd-kit/core";
import type { SyntheticListenerMap } from "@dnd-kit/core/dist/hooks/utilities";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  GripVertical,
  Layers,
  Play,
  Square,
  Trash2,
} from "lucide-react";
import { ACCENT_COLORS, ROLE_META } from "@/data/instruments";
import { TrackWaveform } from "@/components/TrackWaveform";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { TrackLayer } from "@/types/track";

interface LayerHeaderProps {
  layer: TrackLayer;
  index: number;
  collapsed: boolean;
  isPlayingLayer: boolean;
  isSoloLayer: boolean;
  adaptiveEnabled: boolean;
  dragAttributes?: DraggableAttributes;
  dragListeners?: SyntheticListenerMap;
  onToggleCollapse: () => void;
  onUpdate: (patch: Partial<TrackLayer>) => void;
  onPlaySolo: () => void;
  onPlayCumulative: () => void;
  onStop: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function LayerHeader({
  layer,
  index,
  collapsed,
  isPlayingLayer,
  isSoloLayer,
  adaptiveEnabled,
  dragAttributes,
  dragListeners,
  onToggleCollapse,
  onUpdate,
  onPlaySolo,
  onPlayCumulative,
  onStop,
  onDuplicate,
  onDelete,
}: LayerHeaderProps) {
  const accent = ACCENT_COLORS[layer.color];

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          {...dragAttributes}
          {...dragListeners}
          aria-label="Drag to reorder layer"
          className="cursor-grab rounded p-1 text-muted-foreground/70 hover:bg-accent hover:text-foreground active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="rounded p-0.5 text-muted-foreground hover:text-foreground"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>

        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: accent.hex }}
        />

        <input
          type="text"
          value={layer.name}
          onChange={(e) => onUpdate({ name: e.target.value })}
          className="min-w-[110px] max-w-[220px] rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-semibold hover:border-border focus:border-ring focus:bg-background/60 focus:outline-none"
        />

        <Badge variant="outline" className="text-[10px]">
          {ROLE_META[layer.role].short}
        </Badge>

        {adaptiveEnabled && (
          <Badge variant="secondary" className="font-mono text-[10px]">
            ≥{layer.adaptive.unlockThreshold}%
          </Badge>
        )}
      </div>

      <div className="flex items-center gap-2">
        <TrackWaveform
          analyzerId={index + 1}
          accentHex={accent.hex}
          isActive={isPlayingLayer}
        />

        <Switch
          checked={layer.enabled}
          onCheckedChange={(enabled) => onUpdate({ enabled })}
          aria-label="Enable layer"
        />

        <Button
          type="button"
          size="sm"
          variant={isSoloLayer ? "default" : "outline"}
          className="h-7 px-2 text-[11px]"
          onClick={isSoloLayer ? onStop : onPlaySolo}
          title="Solo this layer"
        >
          {isSoloLayer ? (
            <Square className="h-3 w-3" />
          ) : (
            <Play className="h-3 w-3" />
          )}
          Solo
        </Button>

        {adaptiveEnabled && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            onClick={onPlayCumulative}
            title={`Play layers 1..${index + 1}`}
          >
            <Layers className="h-3 w-3" />
            1–{index + 1}
          </Button>
        )}

        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-7 w-7"
          onClick={onDuplicate}
          title="Duplicate layer"
        >
          <Copy className="h-3.5 w-3.5" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-7 w-7 text-muted-foreground hover:text-destructive"
          onClick={onDelete}
          title="Delete layer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
