import { RotateCcw } from "lucide-react";
import { Knob } from "@/components/Knob";
import { MasterMeter } from "@/components/MasterMeter";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_MASTER_BUS, type MasterBusConfig } from "@/types/track";

interface MasterBusDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: MasterBusConfig;
  isPlaying: boolean;
  onPreviewChange: (patch: Partial<MasterBusConfig>) => void;
  onCommitChange: (patch?: Partial<MasterBusConfig>) => void;
}

export function MasterBusDrawer({
  open,
  onOpenChange,
  config,
  isPlaying,
  onPreviewChange,
  onCommitChange,
}: MasterBusDrawerProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full max-w-sm overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Master Bus Strip</SheetTitle>
          <SheetDescription>
            Tonal EQ, tape warmth, glue compression, and safety ceiling applied to
            monitoring and Full Stereo Mix export.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 py-5">
          <div className="flex items-center justify-between rounded-xl border border-border bg-card/70 px-4 py-3">
            <span className="text-xs font-medium text-muted-foreground">
              Stereo Output Meter
            </span>
            <MasterMeter isPlaying={isPlaying} width={140} height={22} />
          </div>

          <div className="space-y-3 rounded-xl border border-border bg-card/70 p-4">
            <div className="text-xs font-semibold tracking-wide text-foreground">
              3-Band Musical EQ
            </div>
            <div className="flex items-center justify-around">
              <Knob
                label="Low 110Hz"
                value={config.eqLowDb}
                min={-6}
                max={6}
                step={0.1}
                defaultValue={0}
                bipolar
                accentHex="#d4957e"
                formatValue={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}dB`}
                onChange={(eqLowDb) => onPreviewChange({ eqLowDb })}
                onCommit={() => onCommitChange()}
                docKey="masterEq"
              />
              <Knob
                label="Mid 1.2k"
                value={config.eqMidDb}
                min={-6}
                max={6}
                step={0.1}
                defaultValue={0}
                bipolar
                accentHex="#d9be8b"
                formatValue={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}dB`}
                onChange={(eqMidDb) => onPreviewChange({ eqMidDb })}
                onCommit={() => onCommitChange()}
                docKey="masterEq"
              />
              <Knob
                label="High 7.5k"
                value={config.eqHighDb}
                min={-6}
                max={6}
                step={0.1}
                defaultValue={0}
                bipolar
                accentHex="#8faab0"
                formatValue={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}dB`}
                onChange={(eqHighDb) => onPreviewChange({ eqHighDb })}
                onCommit={() => onCommitChange()}
                docKey="masterEq"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border bg-card/70 p-4">
            <div className="text-xs font-semibold tracking-wide text-foreground">
              Dynamics &amp; Saturation
            </div>
            <div className="flex items-center justify-around">
              <Knob
                label="Warmth"
                value={config.warmth}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0}
                accentHex="#d4957e"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(warmth) => onPreviewChange({ warmth })}
                onCommit={() => onCommitChange()}
                docKey="masterWarmth"
              />
              <Knob
                label="Glue Comp"
                value={config.glue}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0}
                accentHex="#a3b899"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(glue) => onPreviewChange({ glue })}
                onCommit={() => onCommitChange()}
                docKey="masterGlue"
              />
            </div>

            <div className="flex items-center justify-between border-t border-border/60 pt-3">
              <div>
                <div className="text-xs font-medium">Safety Limiter (-0.3 dBFS)</div>
                <div className="text-[11px] text-muted-foreground">
                  Prevents digital clipping on playback &amp; export
                </div>
              </div>
              <Switch
                checked={config.limiterEnabled}
                onCheckedChange={(limiterEnabled) =>
                  onCommitChange({ limiterEnabled })
                }
              />
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => onCommitChange({ ...DEFAULT_MASTER_BUS })}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Master Bus to Neutral
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
