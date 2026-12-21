import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import type { ProjectGroup } from "@/types/project";
import type { TrackDocument } from "@/types/track";

interface TrackSettingsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  track: TrackDocument;
  groups: ProjectGroup[];
  onCommitPatch: (patch: Partial<TrackDocument>) => void;
}

export function TrackSettingsSheet({
  open,
  onOpenChange,
  track,
  groups,
  onCommitPatch,
}: TrackSettingsSheetProps) {
  const [newTag, setNewTag] = React.useState("");
  const [newMetaKey, setNewMetaKey] = React.useState("");
  const [newMetaValue, setNewMetaValue] = React.useState("");

  const addTag = () => {
    const clean = newTag.trim().toLowerCase();
    if (!clean || track.tags.includes(clean)) return;
    onCommitPatch({ tags: [...track.tags, clean] });
    setNewTag("");
  };

  const removeTag = (tag: string) => {
    onCommitPatch({ tags: track.tags.filter((t) => t !== tag) });
  };

  const addMeta = () => {
    const k = newMetaKey.trim();
    if (!k) return;
    onCommitPatch({
      metadata: { ...track.metadata, [k]: newMetaValue.trim() },
    });
    setNewMetaKey("");
    setNewMetaValue("");
  };

  const removeMeta = (key: string) => {
    const next = { ...track.metadata };
    delete next[key];
    onCommitPatch({ metadata: next });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Track Settings &amp; Metadata</SheetTitle>
          <SheetDescription>
            Configure project group, loop length, Adaptive Mode, and custom key/value
            metadata exported to soundtrack-manifest.json.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 py-5">
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Description
              </label>
              <Input
                value={track.description}
                onChange={(e) => onCommitPatch({ description: e.target.value })}
                placeholder="Notes on mood, tempo, or usage"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Project Group
                </label>
                <Select
                  value={track.groupId ?? "none"}
                  onValueChange={(v) =>
                    onCommitPatch({ groupId: v === "none" ? null : v })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Ungrouped</SelectItem>
                    {groups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Loop Length (Bars)
                </label>
                <Select
                  value={String(track.loopBars)}
                  onValueChange={(v) =>
                    onCommitPatch({ loopBars: Math.max(1, Number(v) || 4) })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 4, 8, 12, 16, 32].map((bars) => (
                      <SelectItem key={bars} value={String(bars)}>
                        {bars} {bars === 1 ? "bar" : "bars"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Adaptive Mode */}
          <div className="space-y-3 rounded-xl border border-border bg-card/70 p-3.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold">Adaptive / Dynamic Layers</div>
                <div className="text-[11px] text-muted-foreground">
                  Enables the visual Intensity Bar &amp; per-layer unlock thresholds
                </div>
              </div>
              <Switch
                checked={track.adaptive.enabled}
                onCheckedChange={(enabled) =>
                  onCommitPatch({
                    adaptive: { ...track.adaptive, enabled },
                  })
                }
              />
            </div>

            {track.adaptive.enabled && (
              <div className="space-y-1 pt-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  Intensity Parameter Name
                </label>
                <Input
                  value={track.adaptive.parameterName}
                  onChange={(e) =>
                    onCommitPatch({
                      adaptive: { ...track.adaptive, parameterName: e.target.value },
                    })
                  }
                  placeholder="Intensity / Orb Charge / Threat"
                  className="h-8 text-xs"
                />
              </div>
            )}
          </div>

          {/* Tags */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground">Tags</label>
            <div className="flex flex-wrap gap-1.5">
              {track.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => removeTag(tag)}
                  className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs hover:bg-destructive/20"
                  title="Click to remove tag"
                >
                  #{tag} ×
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag())}
                placeholder="Add tag (e.g. liquid-dnb)"
                className="h-8 text-xs"
              />
              <Button type="button" size="sm" variant="outline" onClick={addTag}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Custom Key/Value Metadata */}
          <div className="space-y-2.5">
            <label className="text-xs font-medium text-muted-foreground">
              Custom Metadata (Key / Value)
            </label>
            <div className="space-y-1.5">
              {Object.entries(track.metadata).map(([k, v]) => (
                <div key={k} className="flex items-center gap-1.5">
                  <Input
                    value={k}
                    readOnly
                    className="h-8 w-32 bg-background/40 font-mono text-[11px]"
                  />
                  <Input
                    value={v}
                    onChange={(e) =>
                      onCommitPatch({
                        metadata: { ...track.metadata, [k]: e.target.value },
                      })
                    }
                    className="h-8 flex-1 text-xs"
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 shrink-0"
                    onClick={() => removeMeta(k)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5">
              <Input
                value={newMetaKey}
                onChange={(e) => setNewMetaKey(e.target.value)}
                placeholder="key (e.g. boss)"
                className="h-8 w-32 font-mono text-xs"
              />
              <Input
                value={newMetaValue}
                onChange={(e) => setNewMetaValue(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addMeta())}
                placeholder="value"
                className="h-8 flex-1 text-xs"
              />
              <Button type="button" size="sm" variant="outline" onClick={addMeta}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
