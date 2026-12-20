import { DELAY_DIVISION_OPTIONS, SPEED_OPTIONS } from "@/data/instruments";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type {
  DelayDivision,
  FilterSweepMode,
  LayerSpeed,
  TrackLayer,
} from "@/types/track";

interface LayerModulationTabProps {
  layer: TrackLayer;
  adaptiveEnabled: boolean;
  onCommitUpdate: (patch: Partial<TrackLayer>) => void;
}

export function LayerModulationTab({
  layer,
  adaptiveEnabled,
  onCommitUpdate,
}: LayerModulationTabProps) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">
            Speed
          </label>
          <Select
            value={String(layer.speed)}
            onValueChange={(v) => onCommitUpdate({ speed: Number(v) as LayerSpeed })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SPEED_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={String(opt.value)}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">
            Delay Division
          </label>
          <Select
            value={String(layer.delayTime)}
            onValueChange={(v) =>
              onCommitUpdate({ delayTime: Number(v) as DelayDivision })
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DELAY_DIVISION_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={String(opt.value)}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">
            Filter Sweep
          </label>
          <Select
            value={layer.filterSweep ?? "off"}
            onValueChange={(v) =>
              onCommitUpdate({ filterSweep: v as FilterSweepMode })
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="off">Off</SelectItem>
              <SelectItem value="slow">Slow LFO</SelectItem>
              <SelectItem value="pulse">Pulse</SelectItem>
              <SelectItem value="wobble">Fast Wobble</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">
            Octave Shift
          </label>
          <Input
            type="number"
            min={-3}
            max={3}
            value={layer.octaveShift}
            onChange={(e) =>
              onCommitUpdate({
                octaveShift: Math.max(-3, Math.min(3, Number(e.target.value) || 0)),
              })
            }
            className="h-8 font-mono text-xs"
          />
        </div>
      </div>

      {/* Vibe Switches */}
      <div className="grid gap-2 sm:grid-cols-4">
        {[
          { key: "halfTime", label: "Half-Time" },
          { key: "stereoSpread", label: "Stereo Spread" },
          { key: "jungleChops", label: "Jungle Chops" },
          { key: "tapeDust", label: "Tape Dust" },
        ].map(({ key, label }) => (
          <label
            key={key}
            className="flex items-center justify-between rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-xs"
          >
            <span>{label}</span>
            <Switch
              checked={Boolean(layer[key as keyof TrackLayer])}
              onCheckedChange={(val) => onCommitUpdate({ [key]: val })}
            />
          </label>
        ))}
      </div>

      {/* Adaptive Stage Settings (only shown when Adaptive Mode is enabled on the track) */}
      {adaptiveEnabled && (
        <div className="space-y-2.5 rounded-lg border border-[#d9be8b]/30 bg-[#d9be8b]/5 p-3">
          <div className="text-[11px] font-semibold text-[#e6d0a7]">
            Adaptive Stage Threshold &amp; Fade
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="space-y-1">
              <label className="text-[10px] text-muted-foreground">
                Stage Label
              </label>
              <Input
                value={layer.adaptive.stageLabel}
                onChange={(e) =>
                  onCommitUpdate({
                    adaptive: { ...layer.adaptive, stageLabel: e.target.value },
                  })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-muted-foreground">
                Unlock Threshold (0–100%)
              </label>
              <Input
                type="number"
                min={0}
                max={100}
                value={layer.adaptive.unlockThreshold}
                onChange={(e) =>
                  onCommitUpdate({
                    adaptive: {
                      ...layer.adaptive,
                      unlockThreshold: Math.max(
                        0,
                        Math.min(100, Number(e.target.value) || 0)
                      ),
                    },
                  })
                }
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-muted-foreground">
                Fade-In Duration (sec)
              </label>
              <Input
                type="number"
                min={0}
                max={10}
                step={0.1}
                value={layer.adaptive.fadeInSec}
                onChange={(e) =>
                  onCommitUpdate({
                    adaptive: {
                      ...layer.adaptive,
                      fadeInSec: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
                    },
                  })
                }
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
