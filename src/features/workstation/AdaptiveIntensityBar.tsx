import * as React from "react";
import { Activity, Disc3, Play } from "lucide-react";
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
  onPlayEscalation: () => void;
  onPlayFullMix: () => void;
  onScrubIntensity: (pct: number) => void;
  onChangeStepSeconds: (sec: number) => void;
}

export function AdaptiveIntensityBar({
  track,
  playback,
  onPlayEscalation,
  onPlayFullMix,
  onScrubIntensity,
  onChangeStepSeconds,
}: AdaptiveIntensityBarProps) {
  const isPlayingThisTrack =
    playback.mode !== "stopped" && playback.trackId === track.id;
  const isEscalating = isPlayingThisTrack && playback.mode === "escalation";

  const [displayPct, setDisplayPct] = React.useState(playback.intensityPct);
  const [liveGains, setLiveGains] = React.useState<Record<string, number>>({});

  // Smoothly mirror audio-thread escalation intensity without re-rendering the main rack
  React.useEffect(() => {
    setDisplayPct(playback.intensityPct);
    if (!isPlayingThisTrack) {
      setLiveGains({});
      return;
    }
    let rafId = 0;
    const sync = () => {
      const tel = strudelEngine.getTelemetry();
      setDisplayPct(Math.round(tel.intensityPct));
      setLiveGains({ ...tel.layerGains });
      rafId = window.requestAnimationFrame(sync);
    };
    rafId = window.requestAnimationFrame(sync);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlayingThisTrack, playback.intensityPct]);

  return (
    <div className="shrink-0 border-t border-border/70 bg-card/85 px-4 py-2">
      <div className="mx-auto flex max-w-6xl flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <InfoHover docKey="adaptiveIntensity">
            <div className="flex items-center gap-2 text-xs font-medium">
              <Activity className="h-3.5 w-3.5 text-[#d9be8b]" />
              <span>{track.adaptive.parameterName || "Intensity"}:</span>
              <span className="font-mono text-primary">{displayPct}%</span>
            </div>
          </InfoHover>

          <div className="relative flex min-w-[220px] flex-1 flex-col gap-1 px-2">
            <Slider
              value={[displayPct]}
              min={0}
              max={100}
              step={1}
              onValueChange={([v]) => {
                const next = v ?? 0;
                setDisplayPct(next);
                onScrubIntensity(next);
              }}
            />
            {/* Unlock threshold markers */}
            <div className="relative h-2 w-full">
              {track.layers.map((layer) => {
                const color = ACCENT_COLORS[layer.color].hex;
                return (
                  <div
                    key={layer.id}
                    title={`${layer.name} (${layer.adaptive.unlockThreshold}%)`}
                    className="absolute top-0 h-2 w-1.5 -translate-x-1/2 rounded-full"
                    style={{
                      left: `${Math.max(0, Math.min(100, layer.adaptive.unlockThreshold))}%`,
                      backgroundColor: color,
                      opacity: layer.enabled ? 0.9 : 0.25,
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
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

        {/* Live per-layer fade meters */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
          {track.layers.map((layer) => {
            const gain = liveGains[layer.id] ?? 0;
            const hex = ACCENT_COLORS[layer.color].hex;
            return (
              <div
                key={layer.id}
                className="flex items-center gap-1.5 rounded bg-background/50 px-2 py-1 text-[10px]"
              >
                <span className="truncate text-muted-foreground">{layer.name}</span>
                <div className="ml-auto h-1.5 w-12 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${Math.round(Math.min(1, gain) * 100)}%`,
                      backgroundColor: hex,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
