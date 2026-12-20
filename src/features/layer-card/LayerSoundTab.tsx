import * as React from "react";
import { LayoutGrid } from "lucide-react";
import {
  ACCENT_COLORS,
  ALL_STRUDEL_SYNTHS,
  CURATED_INSTRUMENTS,
  DRUM_BANKS,
  type InstrumentCategory,
} from "@/data/instruments";
import { PATTERN_PRESETS } from "@/data/pattern-presets";
import { Knob } from "@/components/Knob";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { ProjectSamplesManifest } from "@/types/project";
import type { TrackLayer } from "@/types/track";

interface LayerSoundTabProps {
  layer: TrackLayer;
  customSamples: ProjectSamplesManifest;
  onPreviewUpdate: (patch: Partial<TrackLayer>) => void;
  onCommitUpdate: (patch?: Partial<TrackLayer>) => void;
  onOpenPatternStudio: () => void;
}

const CATEGORIES: InstrumentCategory[] = [
  "Pads & Keys",
  "Strings & Winds",
  "Plucks & Bells",
  "Leads",
  "Basses",
  "Sampled Instruments",
  "Drum Kits",
];

export function LayerSoundTab({
  layer,
  customSamples,
  onPreviewUpdate,
  onCommitUpdate,
  onOpenPatternStudio,
}: LayerSoundTabProps) {
  const [showAllSynths, setShowAllSynths] = React.useState(false);
  const accentHex = ACCENT_COLORS[layer.color].hex;

  const chromaticSamples = customSamples.samples.filter(
    (s) => s.kind === "chromatic"
  );
  const matchingPresets = PATTERN_PRESETS.filter((p) => p.mode === layer.mode);

  const handleInstrumentChange = (nextId: string) => {
    const found = CURATED_INSTRUMENTS.find((i) => i.id === nextId);
    if (found) {
      onCommitUpdate({
        instrument: found.id,
        mode: found.mode,
        drumBank: found.defaultBank ?? layer.drumBank,
      });
    } else {
      onCommitUpdate({ instrument: nextId, mode: "notes" });
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-medium text-muted-foreground">
              Voice / Instrument
            </label>
            <label className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <span>All Synths</span>
              <Switch
                checked={showAllSynths}
                onCheckedChange={setShowAllSynths}
              />
            </label>
          </div>
          <Select value={layer.instrument} onValueChange={handleInstrumentChange}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((cat) => {
                const items = CURATED_INSTRUMENTS.filter((i) => i.category === cat);
                if (items.length === 0) return null;
                return (
                  <SelectGroup key={cat}>
                    <SelectLabel>{cat}</SelectLabel>
                    {items.map((inst) => (
                      <SelectItem key={inst.id} value={inst.id}>
                        {inst.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                );
              })}
              {chromaticSamples.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Project Chromatic Samples</SelectLabel>
                  {chromaticSamples.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label} ({s.rootNote ?? "c4"})
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              {showAllSynths && (
                <SelectGroup>
                  <SelectLabel>Raw Strudel Synths</SelectLabel>
                  {ALL_STRUDEL_SYNTHS.map((syn) => (
                    <SelectItem key={syn} value={syn}>
                      {syn}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        </div>

        {layer.mode === "drums" ? (
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              Offline Drum Bank
            </label>
            <Select
              value={layer.drumBank}
              onValueChange={(drumBank) => onCommitUpdate({ drumBank })}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DRUM_BANKS.map((bank) => (
                  <SelectItem key={bank.id} value={bank.id}>
                    {bank.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              Pattern Preset
            </label>
            <Select
              value=""
              onValueChange={(presetId) => {
                const preset = PATTERN_PRESETS.find((p) => p.id === presetId);
                if (preset) {
                  onCommitUpdate({
                    pattern: preset.pattern,
                    patternName: preset.label,
                    speed: preset.speed ?? layer.speed,
                  });
                }
              }}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder={layer.patternName || "Load preset..."} />
              </SelectTrigger>
              <SelectContent>
                {matchingPresets.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="flex flex-col justify-end">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-8 w-full"
            onClick={onOpenPatternStudio}
          >
            <LayoutGrid className="h-3.5 w-3.5 text-primary" />
            Open Pattern Studio
          </Button>
        </div>
      </div>

      {/* Single-Row Scrollable Knobs with Section Dividers */}
      <div className="flex items-center gap-3 overflow-x-auto rounded-lg border border-border/60 bg-background/40 px-3 py-2">
        {/* Mix */}
        <div className="flex shrink-0 items-center gap-3">
          <Knob
            label="Gain"
            value={layer.gain}
            min={0}
            max={1.4}
            step={0.01}
            defaultValue={0.75}
            accentHex={accentHex}
            size={38}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(gain) => onPreviewUpdate({ gain })}
            onCommit={() => onCommitUpdate()}
            docKey="gain"
          />
          <Knob
            label="Pan"
            value={layer.pan}
            min={-1}
            max={1}
            step={0.02}
            defaultValue={0}
            bipolar
            accentHex={accentHex}
            size={38}
            formatValue={(v) =>
              Math.abs(v) < 0.04
                ? "C"
                : v < 0
                  ? `${Math.round(-v * 100)}L`
                  : `${Math.round(v * 100)}R`
            }
            onChange={(pan) => onPreviewUpdate({ pan })}
            onCommit={() => onCommitUpdate()}
            docKey="pan"
          />
        </div>

        <div className="h-10 w-px shrink-0 bg-border/70" />

        {/* Filter */}
        <div className="flex shrink-0 items-center gap-3">
          <Knob
            label="Cutoff"
            value={layer.lpf}
            min={180}
            max={16000}
            logarithmic
            defaultValue={4000}
            accentHex={accentHex}
            size={38}
            formatValue={(v) =>
              v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`
            }
            onChange={(lpf) => onPreviewUpdate({ lpf })}
            onCommit={() => onCommitUpdate()}
            docKey="lpf"
          />
          <Knob
            label="Res Q"
            value={layer.lpq}
            min={0}
            max={12}
            step={0.1}
            defaultValue={1}
            accentHex={accentHex}
            size={38}
            formatValue={(v) => v.toFixed(1)}
            onChange={(lpq) => onPreviewUpdate({ lpq })}
            onCommit={() => onCommitUpdate()}
            docKey="lpq"
          />
          <Knob
            label="HPF"
            value={layer.hpf ?? 0}
            min={0}
            max={1200}
            step={10}
            defaultValue={0}
            accentHex={accentHex}
            size={38}
            formatValue={(v) => (v <= 20 ? "Off" : `${Math.round(v)}`)}
            onChange={(hpf) => onPreviewUpdate({ hpf })}
            onCommit={() => onCommitUpdate()}
            docKey="hpf"
          />
        </div>

        <div className="h-10 w-px shrink-0 bg-border/70" />

        {/* FX */}
        <div className="flex shrink-0 items-center gap-3">
          <Knob
            label="Room"
            value={layer.room}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.25}
            accentHex={accentHex}
            size={38}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(room) => onPreviewUpdate({ room })}
            onCommit={() => onCommitUpdate()}
            docKey="room"
          />
          <Knob
            label="Delay"
            value={layer.delay}
            min={0}
            max={0.8}
            step={0.01}
            defaultValue={0}
            accentHex={accentHex}
            size={38}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(delay) => onPreviewUpdate({ delay })}
            onCommit={() => onCommitUpdate()}
            docKey="delay"
          />
          <Knob
            label="Grit"
            value={layer.grit}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0}
            accentHex={accentHex}
            size={38}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(grit) => onPreviewUpdate({ grit })}
            onCommit={() => onCommitUpdate()}
            docKey="grit"
          />
        </div>

        {layer.mode === "notes" && (
          <>
            <div className="h-10 w-px shrink-0 bg-border/70" />

            {/* ADSR Envelope */}
            <div className="flex shrink-0 items-center gap-3">
              <Knob
                label="Attack"
                value={layer.attack}
                min={0.002}
                max={1.5}
                step={0.005}
                defaultValue={0.02}
                accentHex={accentHex}
                size={38}
                formatValue={(v) => `${v.toFixed(2)}s`}
                onChange={(attack) => onPreviewUpdate({ attack })}
                onCommit={() => onCommitUpdate()}
                docKey="attack"
              />
              <Knob
                label="Decay"
                value={layer.decay ?? 0.35}
                min={0.02}
                max={2.5}
                step={0.01}
                defaultValue={0.35}
                accentHex={accentHex}
                size={38}
                formatValue={(v) => `${v.toFixed(2)}s`}
                onChange={(decay) => onPreviewUpdate({ decay })}
                onCommit={() => onCommitUpdate()}
                docKey="decay"
              />
              <Knob
                label="Sustain"
                value={layer.sustain ?? 0.75}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.75}
                accentHex={accentHex}
                size={38}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(sustain) => onPreviewUpdate({ sustain })}
                onCommit={() => onCommitUpdate()}
                docKey="sustain"
              />
              <Knob
                label="Release"
                value={layer.release}
                min={0.05}
                max={2.5}
                step={0.01}
                defaultValue={0.45}
                accentHex={accentHex}
                size={38}
                formatValue={(v) => `${v.toFixed(2)}s`}
                onChange={(release) => onPreviewUpdate({ release })}
                onCommit={() => onCommitUpdate()}
                docKey="release"
              />
            </div>

            <div className="h-10 w-px shrink-0 bg-border/70" />

            {/* Synth Voice Shaping */}
            <div className="flex shrink-0 items-center gap-3">
              <Knob
                label="FM"
                value={layer.fmDepth}
                min={0}
                max={6}
                step={0.05}
                defaultValue={0}
                accentHex={accentHex}
                size={38}
                formatValue={(v) => v.toFixed(1)}
                onChange={(fmDepth) => onPreviewUpdate({ fmDepth })}
                onCommit={() => onCommitUpdate()}
                docKey="fmDepth"
              />
              <Knob
                label="Unison"
                value={layer.unison ?? 0}
                min={0}
                max={1}
                step={0.02}
                defaultValue={0}
                accentHex={accentHex}
                size={38}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(unison) => onPreviewUpdate({ unison })}
                onCommit={() => onCommitUpdate()}
                docKey="unison"
              />
              <Knob
                label="Sub -12"
                value={layer.subOsc ?? 0}
                min={0}
                max={0.8}
                step={0.02}
                defaultValue={0}
                accentHex={accentHex}
                size={38}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(subOsc) => onPreviewUpdate({ subOsc })}
                onCommit={() => onCommitUpdate()}
                docKey="subOsc"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
