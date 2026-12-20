import * as React from "react";
import { Activity, ChevronDown, Disc3, Play } from "lucide-react";
import { strudelEngine, type PlaybackSnapshot } from "@/audio/strudel-engine";
import { ACCENT_COLORS, SEQUENCE_DELAY_OPTIONS } from "@/data/instruments";
import { InfoHover } from "@/components/InfoHover";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import type { TrackDocument } from "@/types/track";

interface AdaptiveIntensityBarProps {
  track: TrackDocument;
  playback: PlaybackSnapshot;
  onCollapse: () => void;
  onPlayEscalation: () => void;
  onPlayFullMix: () => void;
  onScrubIntensity: (pct: number) => void;
  onChangeStepSeconds: (sec: number) => void;
}

export function AdaptiveIntensityBar({
  track,
  playback,
  onCollapse,
  onPlayEscalation,
  onPlayFullMix,
  onScrubIntensity,
  onChangeStepSeconds,
}: AdaptiveIntensityBarProps) {
  const isPlayingThisTrack =
    playback.mode !== "stopped" && playback.trackId === track.id;
  const isEscalating = isPlayingThisTrack && playback.mode === "escalation";

  const [displayPct, setDisplayPct] = React.useState(playback.intensityPct);

  // Smooth 60fps float progression while actively escalating (no stepping!)
  React.useEffect(() => {
    setDisplayPct(playback.intensityPct);
    if (!isEscalating) return;
    let rafId = 0;
    const enabledCount = Math.max(1, track.layers.filter((l) => l.enabled).length);
    const totalDurationSec = enabledCount * Math.max(2, track.adaptive.stepSeconds);
    const startMs = performance.now();
    const startPct = playback.intensityPct;

    const tick = () => {
      const telPct = strudelEngine.getTelemetry().intensityPct;
      const elapsedSec = (performance.now() - startMs) / 1000;
      const estPct = Math.min(100, startPct + (elapsedSec / totalDurationSec) * 100);
      // Gently blend local 60fps clock toward audio-host telemetry so it stays smooth & synced
      const next = Math.abs(telPct - estPct) > 4 ? telPct : estPct;
      setDisplayPct(next);
      if (next < 100) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isEscalating, playback.intensityPct, track.adaptive.stepSeconds, track.layers]);

  return (
    <div className="shrink-0 border-t border-border/70 bg-card/85 px-4 py-1.5">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onCollapse}
            className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="Collapse intensity bar into footer"
            aria-label="Collapse intensity bar into footer"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>

          <InfoHover docKey="adaptiveIntensity">
            <div className="flex items-center gap-1.5 text-xs font-medium">
              <Activity className="h-3.5 w-3.5 text-primary" />
              <span>Intensity:</span>
              <span className="w-9 font-mono text-primary">
                {Math.round(displayPct)}%
              </span>
            </div>
          </InfoHover>
        </div>

        <div className="relative flex min-w-[220px] flex-1 items-center px-2 py-1">
          <Slider
            squareTrack
            value={[displayPct]}
            min={0}
            max={100}
            step={0.1}
            onValueChange={([v]) => {
              const next = v ?? 0;
              setDisplayPct(next);
              onScrubIntensity(next);
            }}
          />
          {/* Thin vertical unlock threshold lines overlaid directly on the horizontal bar */}
          <div className="pointer-events-none absolute inset-x-2 top-1/2 h-4 -translate-y-1/2">
            {track.layers.map((layer) => {
              const color = ACCENT_COLORS[layer.color].hex;
              const pct = Math.max(
                0,
                Math.min(100, layer.adaptive.unlockThreshold)
              );
              return (
                <div
                  key={layer.id}
                  className="absolute top-0.5 h-3 w-[2px] -translate-x-1/2 rounded-full shadow-[0_0_2px_rgba(0,0,0,0.85)]"
                  style={{
                    left: `${pct}%`,
                    backgroundColor: color,
                    opacity: layer.enabled ? 0.95 : 0.3,
                  }}
                />
              );
            })}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Select
            value={String(track.adaptive.stepSeconds)}
            onValueChange={(v) => onChangeStepSeconds(Number(v) || 8)}
          >
            <SelectTrigger className="h-7 w-32 text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SEQUENCE_DELAY_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={String(opt.value)}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            size="sm"
            variant={isEscalating ? "default" : "secondary"}
            className="h-7 text-xs"
            onClick={onPlayEscalation}
          >
            <Play className="h-3 w-3" />
            Escalation
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={onPlayFullMix}
          >
            <Disc3 className="h-3 w-3" />
            Full 100%
          </Button>
        </div>
      </div>
    </div>
  );
}
