import * as React from "react";
import { Disc3, Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ProjectGroup } from "@/types/project";
import type { TrackDocument } from "@/types/track";

interface QuickSwitcherModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tracks: TrackDocument[];
  groups: ProjectGroup[];
  activeTrackId: string | null;
  onSelectTrack: (trackId: string) => void;
}

export function QuickSwitcherModal({
  open,
  onOpenChange,
  tracks,
  groups,
  activeTrackId,
  onSelectTrack,
}: QuickSwitcherModalProps) {
  const [query, setQuery] = React.useState("");

  React.useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  const matches = tracks.filter((t) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return `${t.title} ${t.musicalKey} ${t.tags.join(" ")}`.toLowerCase().includes(q);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>Quick Track Switcher</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to track by name, key, or tag..."
            className="h-8 border-0 bg-transparent px-1 focus-visible:ring-0"
            autoFocus
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-1.5">
          {matches.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No matching tracks
            </div>
          ) : (
            matches.map((track) => {
              const group = groups.find((g) => g.id === track.groupId);
              const isActive = track.id === activeTrackId;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    onSelectTrack(track.id);
                    onOpenChange(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-accent ${
                    isActive ? "bg-primary/15 text-primary" : ""
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Disc3 className="h-3.5 w-3.5 opacity-70" />
                    <span className="font-medium">{track.title}</span>
                  </div>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {group ? `${group.label} • ` : ""}
                    {track.bpm} BPM
                  </span>
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
