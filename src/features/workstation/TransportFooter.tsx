import * as React from "react";
import { Activity, Play, Repeat, Sliders, Square, Volume2 } from "lucide-react";
import { strudelEngine, type PlaybackSnapshot } from "@/audio/strudel-engine";
import { InfoHover } from "@/components/InfoHover";
import { MasterMeter } from "@/components/MasterMeter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { TrackDocument } from "@/types/track";

interface TransportFooterProps {
  track: TrackDocument;
  playback: PlaybackSnapshot;
  monitorVolume: number;
  onPlay: () => void;
  onStop: () => void;
  onChangeMonitorVolume: (vol: number) => void;
  onCommitTrackPatch: (patch: Partial<TrackDocument>) => void;
  onOpenMasterBus: () => void;
  showIntensityToggle?: boolean;
  intensityOpen?: boolean;
  onToggleIntensity?: () => void;
}

export function TransportFooter({
  track,
  playback,
  monitorVolume,
  onPlay,
  onStop,
  onChangeMonitorVolume,
  onCommitTrackPatch,
  onOpenMasterBus,
  showIntensityToggle,
  intensityOpen,
  onToggleIntensity,
}: TransportFooterProps) {
  const isPlayingThisTrack =
    playback.mode !== "stopped" && playback.trackId === track.id;

  const clockRef = React.useRef<HTMLSpanElement | null>(null);

  // Zero-rerender bar:beat clock driven by requestAnimationFrame
  React.useEffect(() => {
    let rafId = 0;
    const tick = () => {
      if (clockRef.current) {
        if (isPlayingThisTrack) {
          const tel = strudelEngine.getTelemetry();
          clockRef.current.textContent = `${String(tel.bar).padStart(2, "0")}:${tel.beat}`;
        } else {
          clockRef.current.textContent = "01:1";
        }
      }
      if (isPlayingThisTrack) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    tick();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlayingThisTrack]);

  const loopRange = playback.loopRange;

  return (
    <div className="shrink-0 border-t border-border/80 bg-card/95 px-4 py-2.5">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        {/* Left: Play/Stop + Bar:Beat Clock + A-B Loop */}
        <div className="flex items-center gap-2.5">
          {isPlayingThisTrack ? (
            <Button size="sm" variant="destructive" onClick={onStop}>
              <Square className="h-3.5 w-3.5" />
              Stop
            </Button>
          ) : (
            <Button size="sm" onClick={onPlay}>
              <Play className="h-3.5 w-3.5" />
              Play
            </Button>
          )}

          <div className="flex items-center gap-1.5 rounded-md border border-border bg-background/70 px-2.5 py-1 font-mono text-xs">
            <span className="text-[10px] text-muted-foreground">BAR</span>
            <span ref={clockRef} className="font-semibold text-primary">
              01:1
            </span>
            <span className="text-[10px] text-muted-foreground">
              / {track.loopBars}
            </span>
          </div>

          <InfoHover docKey="abLoop">
            <div className="flex items-center gap-1.5 rounded-md border border-border/70 bg-background/40 px-2 py-1 text-[11px]">
              <Repeat className="h-3 w-3 text-muted-foreground" />
              <Switch
                checked={loopRange.enabled}
                onCheckedChange={(enabled) =>
                  strudelEngine.setLoopRange({
                    enabled,
                    startBar: Math.min(loopRange.startBar, track.loopBars),
                    endBar: Math.min(Math.max(loopRange.endBar, loopRange.startBar), track.loopBars),
                  })
                }
              />
              {loopRange.enabled && (
                <div className="flex items-center gap-1 font-mono">
                  <Input
                    type="number"
                    min={1}
                    max={track.loopBars}
                    value={loopRange.startBar}
                    onChange={(e) => {
                      const s = Math.max(1, Math.min(track.loopBars, Number(e.target.value) || 1));
                      strudelEngine.setLoopRange({
                        ...loopRange,
                        startBar: s,
                        endBar: Math.max(s, loopRange.endBar),
                      });
                    }}
                    className="h-6 w-12 px-1 text-center text-[11px]"
                  />
                  <span>–</span>
                  <Input
                    type="number"
                    min={loopRange.startBar}
                    max={track.loopBars}
                    value={loopRange.endBar}
                    onChange={(e) => {
                      const end = Math.max(
                        loopRange.startBar,
                        Math.min(track.loopBars, Number(e.target.value) || track.loopBars)
                      );
                      strudelEngine.setLoopRange({ ...loopRange, endBar: end });
                    }}
                    className="h-6 w-12 px-1 text-center text-[11px]"
                  />
                </div>
              )}
            </div>
          </InfoHover>
        </div>

        {/* Center: BPM + Key */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md border border-border/70 bg-background/40 px-2 py-1">
            <span className="text-[10px] font-medium text-muted-foreground">BPM</span>
            <Input
              type="number"
              min={40}
              max={260}
              value={track.bpm}
              onChange={(e) => {
                const bpm = Math.max(40, Math.min(260, Number(e.target.value) || 120));
                onCommitTrackPatch({ bpm });
              }}
              className="h-6 w-16 border-0 bg-transparent px-1 font-mono text-xs focus-visible:ring-0"
            />
          </div>

          <div
            className="flex items-center gap-1.5 rounded-md border border-border/70 bg-background/40 px-2 py-1"
            title="Track musical key / scale (sets recommended notes & chords in Pattern Studio)"
          >
            <span className="text-[10px] font-medium text-muted-foreground">KEY</span>
            <Input
              value={track.musicalKey}
              onChange={(e) => onCommitTrackPatch({ musicalKey: e.target.value })}
              aria-label="Musical key"
              className="h-6 w-36 border-0 bg-transparent px-1 font-mono text-xs focus-visible:ring-0"
            />
          </div>
        </div>

        {/* Right: Intensity + Master Bus + Meter + Monitor Vol */}
        <div className="flex items-center gap-2.5">
          {showIntensityToggle && onToggleIntensity && (
            <Button
              size="sm"
              variant={intensityOpen ? "secondary" : "outline"}
              onClick={onToggleIntensity}
              title={
                intensityOpen
                  ? "Hide escalation bar"
                  : "Show escalation bar"
              }
            >
              <Activity className="h-3.5 w-3.5 text-primary" />
              Escalation
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={onOpenMasterBus}>
            <Sliders className="h-3.5 w-3.5 text-primary" />
            Master Bus
          </Button>
          <MasterMeter isPlaying={isPlayingThisTrack} />
          <div className="flex w-28 items-center gap-1.5">
            <Volume2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <Slider
              value={[Math.round(monitorVolume * 100)]}
              min={0}
              max={100}
              step={1}
              onValueChange={([v]) => onChangeMonitorVolume((v ?? 85) / 100)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
