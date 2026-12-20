import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Play,
  Sparkles,
} from "lucide-react";
import {
  computeRecommendedLoopBars,
} from "@/audio/export-math";
import {
  auditionLoopSeam,
  renderTrackOffline,
  type RenderedTrackResult,
} from "@/audio/offline-renderer";
import { castrumApi } from "@/bridge/castrum-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { SoundtrackManifest, TrackManifestEntry } from "@/types/manifest";
import type {
  CastrumProject,
  ExportConfig,
  FullMixFormat,
} from "@/types/project";
import type { TrackDocument } from "@/types/track";

interface ExportAudioDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectDir: string;
  project: CastrumProject;
  tracks: TrackDocument[];
  /** When set, defaults to exporting this single track; otherwise batch-exports all tracks */
  activeTrack?: TrackDocument | null;
  onSaveExportConfig: (exportConfig: ExportConfig) => Promise<void>;
}

export function ExportAudioDialog({
  open,
  onOpenChange,
  projectDir,
  project,
  tracks,
  activeTrack,
  onSaveExportConfig,
}: ExportAudioDialogProps) {
  const [config, setConfig] = React.useState<ExportConfig>(project.export);
  const [mode, setMode] = React.useState<"single" | "batch">(
    activeTrack ? "single" : "batch"
  );
  const [skipUnchanged, setSkipUnchanged] = React.useState(true);
  const [ffmpegOk, setFfmpegOk] = React.useState<boolean | null>(null);
  const [isExporting, setIsExporting] = React.useState(false);
  const [progressLabel, setProgressLabel] = React.useState("");
  const [progressRatio, setProgressRatio] = React.useState(0);
  const [lastResult, setLastResult] = React.useState<RenderedTrackResult | null>(
    null
  );
  const [summaryMsg, setSummaryMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setConfig(project.export);
    setMode(activeTrack ? "single" : "batch");
    setSummaryMsg(null);
    setErrorMsg(null);
    void castrumApi.checkFfmpeg().then((res) => setFfmpegOk(res.available));
  }, [open, project.export, activeTrack]);

  const recommendedBars = activeTrack
    ? computeRecommendedLoopBars(activeTrack)
    : null;

  const needsFfmpeg =
    config.format !== "wav" ||
    (config.exportFullMix && config.fullMixFormat !== "wav");

  const handleExport = async () => {
    setIsExporting(true);
    setErrorMsg(null);
    setSummaryMsg(null);
    setProgressRatio(0);

    try {
      await onSaveExportConfig(config);
      const existingManifest = await castrumApi.readManifest(projectDir, config);
      const canMergeExisting =
        existingManifest !== null &&
        existingManifest.sampleRate === config.sampleRate;
      const nextManifest: SoundtrackManifest = {
        schemaVersion: 1,
        generator: "castrum-ws",
        projectName: project.name,
        generatedAt: new Date().toISOString(),
        sampleRate: config.sampleRate,
        tracks: canMergeExisting ? { ...existingManifest.tracks } : {},
      };

      const targets =
        mode === "single" && activeTrack ? [activeTrack] : tracks;
      let exportedCount = 0;
      let skippedCount = 0;
      let latestRendered: RenderedTrackResult | null = null;

      for (let i = 0; i < targets.length; i++) {
        const track = targets[i];
        const contentHash = await castrumApi.computeTrackHash(track, config);

        const prevEntry = canMergeExisting
          ? existingManifest?.tracks[track.id]
          : undefined;

        if (
          mode === "batch" &&
          skipUnchanged &&
          prevEntry &&
          prevEntry.contentHash === contentHash
        ) {
          // Audio unchanged — still refresh non-audio manifest metadata (labels, thresholds, tags)
          nextManifest.tracks[track.id] = {
            ...prevEntry,
            title: track.title,
            group: track.groupId,
            tags: track.tags,
            musicalKey: track.musicalKey,
            adaptive: { ...track.adaptive },
            metadata: { ...track.metadata },
            stems: prevEntry.stems.map((stem) => {
              const layer = track.layers.find((l) => l.id === stem.id);
              if (!layer) return stem;
              return {
                ...stem,
                name: layer.name,
                role: layer.role,
                stageLabel: layer.adaptive.stageLabel,
                unlockThreshold: layer.adaptive.unlockThreshold,
                fadeInSec: layer.adaptive.fadeInSec,
              };
            }),
          };
          skippedCount++;
          continue;
        }

        const rendered = await renderTrackOffline(track, config, (lbl, r) => {
          setProgressLabel(`[${i + 1}/${targets.length}] ${track.title}: ${lbl}`);
          setProgressRatio((i + r) / Math.max(1, targets.length));
        });
        latestRendered = rendered;

        setProgressLabel(`Encoding & writing ${track.title}...`);
        const written = await castrumApi.writeTrackAudio({
          projectDir,
          exportConfig: config,
          trackId: track.id,
          stems: rendered.stems.map((s) => ({
            index: s.index,
            layerId: s.layer.id,
            wavBytes: s.wavBytes,
          })),
          fullMixWavBytes: rendered.fullMix?.wavBytes,
        });

        const entry: TrackManifestEntry = {
          id: track.id,
          title: track.title,
          group: track.groupId,
          tags: track.tags,
          bpm: track.bpm,
          musicalKey: track.musicalKey,
          loopBars: rendered.loopBars,
          loopDurationSec: Number(rendered.loopDurationSec.toFixed(6)),
          sampleCount: rendered.sampleCount,
          format: config.format,
          fullMixFile: written.fullMixFile,
          fullMixFormat: written.fullMixFile ? config.fullMixFormat : undefined,
          contentHash,
          adaptive: { ...track.adaptive },
          stems: rendered.stems.map((s) => ({
            index: s.index,
            id: s.layer.id,
            name: s.layer.name,
            role: s.layer.role,
            file: written.stemFiles[s.layer.id]?.file ?? "",
            wavFile: written.stemFiles[s.layer.id]?.wavFile,
            defaultGain: 1.0,
            peakDbfs: s.peak.peakDbfs,
            stageLabel: s.layer.adaptive.stageLabel,
            unlockThreshold: s.layer.adaptive.unlockThreshold,
            fadeInSec: s.layer.adaptive.fadeInSec,
          })),
          metadata: { ...track.metadata },
        };

        nextManifest.tracks[track.id] = entry;
        exportedCount++;
      }

      const manifestPath = await castrumApi.writeManifest(
        projectDir,
        config,
        nextManifest
      );

      setLastResult(latestRendered);
      setProgressRatio(1);
      setProgressLabel("Export complete");
      setSummaryMsg(
        `Exported ${exportedCount} ${exportedCount === 1 ? "track" : "tracks"}${
          skippedCount > 0 ? ` (${skippedCount} unchanged skipped)` : ""
        } → ${manifestPath}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isExporting && onOpenChange(next)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Download className="h-4 w-4 text-primary" />
            Export Seamless Audio Stems &amp; Manifest
          </DialogTitle>
          <DialogDescription>
            2-pass tail-wrapped rendering with exact shared sample counts across all
            stems.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {ffmpegOk === false && needsFfmpeg && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive-foreground">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              System ffmpeg was not found on PATH. OGG/MP3 encoding requires ffmpeg (WAV export still works).
            </div>
          )}

          {activeTrack && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={mode === "single" ? "default" : "outline"}
                onClick={() => setMode("single")}
              >
                Current Track ({activeTrack.title})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "batch" ? "default" : "outline"}
                onClick={() => setMode("batch")}
              >
                Batch Project ({tracks.length} tracks)
              </Button>
            </div>
          )}

          {mode === "single" && activeTrack && recommendedBars !== null && (
            <div className="flex items-center justify-between rounded-lg border border-border/70 bg-background/40 px-3 py-2 text-xs">
              <span>
                Loop length: <strong>{activeTrack.loopBars} bars</strong> @{" "}
                {activeTrack.bpm} BPM
              </span>
              {recommendedBars !== activeTrack.loopBars && (
                <Badge variant="secondary" className="text-[10px]">
                  <Sparkles className="mr-1 h-3 w-3" />
                  Suggested LCM: {recommendedBars} bars
                </Badge>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Export Target Directory (relative to project root or absolute)
            </label>
            <Input
              value={config.targetDir}
              onChange={(e) => setConfig({ ...config, targetDir: e.target.value })}
              className="font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Primary Stem Format
              </label>
              <Select
                value={config.format}
                onValueChange={(v) =>
                  setConfig({ ...config, format: v as "ogg" | "wav" })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ogg">OGG Vorbis (Godot-ready)</SelectItem>
                  <SelectItem value="wav">Lossless WAV (16-bit PCM)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Sample Rate
              </label>
              <Select
                value={String(config.sampleRate)}
                onValueChange={(v) =>
                  setConfig({
                    ...config,
                    sampleRate: Number(v) === 44100 ? 44100 : 48000,
                  })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="48000">48,000 Hz</SelectItem>
                  <SelectItem value="44100">44,100 Hz</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-border/70 bg-card/60 p-3 text-xs">
            <label className="flex items-center justify-between">
              <span>Also export lossless .wav copy per stem</span>
              <Switch
                checked={config.alsoExportWav}
                onCheckedChange={(alsoExportWav) =>
                  setConfig({ ...config, alsoExportWav })
                }
              />
            </label>

            <label className="flex items-center justify-between">
              <span>Export Full Stereo Mix (through Master Bus)</span>
              <Switch
                checked={config.exportFullMix}
                onCheckedChange={(exportFullMix) =>
                  setConfig({ ...config, exportFullMix })
                }
              />
            </label>

            {config.exportFullMix && (
              <div className="flex items-center justify-between pl-2">
                <span className="text-muted-foreground">Full Mix Format</span>
                <Select
                  value={config.fullMixFormat}
                  onValueChange={(v) =>
                    setConfig({ ...config, fullMixFormat: v as FullMixFormat })
                  }
                >
                  <SelectTrigger className="h-7 w-28 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ogg">.ogg</SelectItem>
                    <SelectItem value="wav">.wav</SelectItem>
                    <SelectItem value="mp3">.mp3 (320k)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {mode === "batch" && (
              <label className="flex items-center justify-between border-t border-border/50 pt-2">
                <span>Skip unchanged tracks (SHA-256 content hash)</span>
                <Switch
                  checked={skipUnchanged}
                  onCheckedChange={setSkipUnchanged}
                />
              </label>
            )}
          </div>

          {isExporting && (
            <div className="space-y-1.5">
              <div className="text-xs text-muted-foreground">{progressLabel}</div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{ width: `${Math.round(progressRatio * 100)}%` }}
                />
              </div>
            </div>
          )}

          {summaryMsg && (
            <div className="space-y-2 rounded-lg border border-primary/35 bg-primary/10 p-3 text-xs">
              <div className="flex items-center gap-2 font-medium text-primary">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{summaryMsg}</span>
              </div>

              {lastResult && (
                <div className="space-y-1 pt-1">
                  {lastResult.stems.map((s) => (
                    <div
                      key={s.layer.id}
                      className="flex items-center justify-between font-mono text-[10.5px]"
                    >
                      <span>{s.layer.name}</span>
                      <div className="flex items-center gap-2">
                        <span
                          className={
                            s.peak.clipped
                              ? "text-destructive"
                              : "text-muted-foreground"
                          }
                        >
                          {s.peak.peakDbfs} dBFS {s.peak.clipped ? "(CLIP)" : ""}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-5 px-1.5 text-[10px]"
                          onClick={() =>
                            void auditionLoopSeam(
                              s.left,
                              s.right,
                              lastResult.sampleRate
                            )
                          }
                        >
                          <Play className="h-2.5 w-2.5" />
                          Seam
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive-foreground">
              {errorMsg}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={isExporting}
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          <Button
            type="button"
            disabled={isExporting || (ffmpegOk === false && needsFfmpeg)}
            onClick={() => void handleExport()}
          >
            <Download className="h-3.5 w-3.5" />
            {isExporting ? "Exporting..." : "Render & Export"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
