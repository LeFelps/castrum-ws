import { EnableGit } from "./EnableGit";
import * as React from "react";
import {
  Copy,
  FolderClosed,
  Layers,
  Music,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useProjectStore } from "@/stores/project-store";
import type { CustomSampleKind, ProjectGroup } from "@/types/project";
import type { EarthyAccent } from "@/types/track";

const ACCENT_OPTIONS: { id: EarthyAccent; label: string; hex: string }[] = [
  { id: "terracotta", label: "Ember", hex: "#e87a4d" },
  { id: "ochre", label: "Amber", hex: "#e8b45a" },
  { id: "sage", label: "Moss", hex: "#8fbf84" },
  { id: "eucalyptus", label: "Slate", hex: "#7ab3bd" },
  { id: "plum", label: "Heather", hex: "#c48ec0" },
];

const ACCENT_HEX: Record<EarthyAccent, string> = {
  sage: "#8fbf84",
  terracotta: "#e87a4d",
  ochre: "#e8b45a",
  plum: "#c48ec0",
  eucalyptus: "#7ab3bd",
};

interface ProjectOverviewProps {
  onRequestCloseProject: () => void;
  onDiscardAll?: () => void;
  onOpenBatchExport?: () => void;
}

export function ProjectOverview({
  onRequestCloseProject,
  onDiscardAll,
  onOpenBatchExport,
}: ProjectOverviewProps) {
  const {
    project,
    projectDir,
    tracks,
    samples,
    dirtyTrackIds,
    git,
    saving,
    recoverySnapshots,
    selectTrack,
    createTrack,
    duplicateTrack,
    deleteTrack,
    saveAllDirty,
    updateGroups,
    importSample,
    removeSample,
    restoreRecoverySnapshot,
    dismissRecoverySnapshot,
  } = useProjectStore();

  const [search, setSearch] = React.useState("");
  const [activeGroup, setActiveGroup] = React.useState<string>("all");
  const [activeTag, setActiveTag] = React.useState<string>("all");

  const [newTrackOpen, setNewTrackOpen] = React.useState(false);
  const [newTrackTitle, setNewTrackTitle] = React.useState("");
  const [newTrackGroup, setNewTrackGroup] = React.useState<string>("none");

  const [groupsOpen, setGroupsOpen] = React.useState(false);
  const [draftGroups, setDraftGroups] = React.useState<ProjectGroup[]>([]);
  const [newGroupLabel, setNewGroupLabel] = React.useState("");
  const [newGroupAccent, setNewGroupAccent] = React.useState<EarthyAccent>("terracotta");

  const [sampleError, setSampleError] = React.useState("");
  const [samplesOpen, setSamplesOpen] = React.useState(false);
  const [sampleKind, setSampleKind] = React.useState<CustomSampleKind>("oneshot");
  const [sampleRootNote, setSampleRootNote] = React.useState("c4");

  if (!project || !projectDir) return null;

  const allTags = Array.from(
    new Set(tracks.flatMap((t) => t.tags))
  ).sort();

  const filteredTracks = tracks.filter((t) => {
    if (activeGroup !== "all") {
      if (activeGroup === "ungrouped" && t.groupId !== null) return false;
      if (activeGroup !== "ungrouped" && t.groupId !== activeGroup) return false;
    }
    if (activeTag !== "all" && !t.tags.includes(activeTag)) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = `${t.title} ${t.description} ${t.musicalKey} ${t.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleCreateTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTrackTitle.trim()) return;
    const created = await createTrack(
      newTrackTitle.trim(),
      newTrackGroup === "none" ? null : newTrackGroup
    );
    setNewTrackTitle("");
    setNewTrackOpen(false);
    selectTrack(created.id);
  };

  const handleImportSample = async () => {
    const file = await castrumApi.pickSampleFile();
    if (!file) return;
    setSampleError("");
    await importSample(file, {
      kind: sampleKind,
      rootNote: sampleKind === "chromatic" ? sampleRootNote : undefined,
    }).catch(e => setSampleError(String(e)));
  };

  return (
    <div className="flex h-full flex-col overflow-hidden studio-grain">
      <header className="shrink-0 border-b border-border/80 bg-card/90 px-6 py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight">
                {project.name}
              </h1>
              {dirtyTrackIds.size > 0 && (
                <Badge variant="secondary" className="text-[10px]">
                  {dirtyTrackIds.size} unsaved
                </Badge>
              )}
            </div>
            <p className="font-mono text-[11px] text-muted-foreground">
              {projectDir}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!git && <EnableGit dir={projectDir} />}
            {(dirtyTrackIds.size > 0 || git) && (
              <>
                {dirtyTrackIds.size > 0 && onDiscardAll && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-destructive/40 text-destructive hover:bg-destructive/15 hover:text-destructive"
                    onClick={onDiscardAll}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Discard All
                  </Button>
                )}
                <Button size="sm" variant="secondary" disabled={saving} onClick={() => void saveAllDirty()}>
                  <Save className="h-3.5 w-3.5" />
                  {git ? "Save & Commit" : "Save All"}
                </Button>
              </>
            )}
            <Button size="sm" variant="outline" onClick={() => setSamplesOpen(true)}>
              <Music className="h-3.5 w-3.5" />
              Samples ({samples.samples.length})
            </Button>
            {onOpenBatchExport && (
              <Button size="sm" variant="outline" onClick={onOpenBatchExport}>
                <Upload className="h-3.5 w-3.5" />
                Batch Export
              </Button>
            )}
            <Button size="sm" onClick={() => setNewTrackOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              New Track
            </Button>
            <Button size="sm" variant="ghost" onClick={onRequestCloseProject}>
              <FolderClosed className="h-3.5 w-3.5" />
              Switch Project
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-6xl space-y-5">
          {recoverySnapshots.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#d9be8b]/40 bg-[#d9be8b]/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#e6d0a7]">
                <RotateCcw className="h-3.5 w-3.5" />
                Crash Recovery Snapshots Found
              </div>
              <div className="space-y-2">
                {recoverySnapshots.map((snap) => (
                  <div
                    key={snap.trackId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-background/50 px-3 py-2 text-xs"
                  >
                    <span>
                      <strong>{snap.track.title}</strong> — recovered from{" "}
                      {new Date(snap.savedAt).toLocaleString()}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => void restoreRecoverySnapshot(snap.trackId)}
                      >
                        Restore
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void dismissRecoverySnapshot(snap.trackId)}
                      >
                        Discard
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant={activeGroup === "all" ? "default" : "outline"}
                onClick={() => setActiveGroup("all")}
              >
                All ({tracks.length})
              </Button>
              {project.groups.map((g) => {
                const count = tracks.filter((t) => t.groupId === g.id).length;
                return (
                  <Button
                    key={g.id}
                    size="sm"
                    variant={activeGroup === g.id ? "default" : "outline"}
                    onClick={() => setActiveGroup(g.id)}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: ACCENT_HEX[g.accent] }}
                    />
                    {g.label} ({count})
                  </Button>
                );
              })}
              <Button
                size="sm"
                variant="ghost"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setDraftGroups(structuredClone(project.groups));
                  setNewGroupLabel("");
                  setGroupsOpen(true);
                }}
                title="Edit project track groups"
              >
                <Settings2 className="h-3.5 w-3.5" />
                Edit Groups
              </Button>
            </div>

            <div className="flex items-center gap-2">
              {allTags.length > 0 && (
                <Select value={activeTag} onValueChange={setActiveTag}>
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue placeholder="Filter tag" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Tags</SelectItem>
                    {allTags.map((tag) => (
                      <SelectItem key={tag} value={tag}>
                        #{tag}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search tracks..."
                  className="h-8 w-52 pl-8 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Track Grid */}
          {filteredTracks.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border/80 bg-card/40 py-14 text-center">
              <Sparkles className="h-6 w-6 text-primary/70" />
              <div className="text-sm font-medium">No tracks match this filter</div>
              <Button size="sm" onClick={() => setNewTrackOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Create Track
              </Button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredTracks.map((track) => {
                const group = project.groups.find((g) => g.id === track.groupId);
                const isDirty = dirtyTrackIds.has(track.id);
                const accentHex = group ? ACCENT_HEX[group.accent] : "#a3b899";

                return (
                  <div
                    key={track.id}
                    className="group flex flex-col justify-between rounded-xl border border-border bg-card/85 p-4 transition-colors hover:border-primary/45"
                  >
                    <button
                      type="button"
                      onClick={() => selectTrack(track.id)}
                      className="space-y-2 text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: accentHex }}
                          />
                          <h2 className="font-semibold tracking-tight">
                            {track.title}
                            {isDirty ? " ●" : ""}
                          </h2>
                        </div>
                        {track.adaptive.enabled && (
                          <Badge variant="secondary" className="text-[10px]">
                            Adaptive
                          </Badge>
                        )}
                      </div>

                      {track.description && (
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {track.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
                        <span>{track.bpm} BPM</span>
                        <span>•</span>
                        <span>{track.musicalKey}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3 w-3" />
                          {track.layers.length}
                        </span>
                      </div>

                      {track.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {track.tags.slice(0, 4).map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-secondary/80 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>

                    <div className="mt-4 flex items-center justify-between border-t border-border/50 pt-3">
                      <span className="text-[11px] text-muted-foreground">
                        {group?.label ?? "Ungrouped"}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="Duplicate track"
                          onClick={() => void duplicateTrack(track.id)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          title="Delete track"
                          onClick={() => void deleteTrack(track.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* New Track Dialog */}
      <Dialog open={newTrackOpen} onOpenChange={setNewTrackOpen}>
        <DialogContent className="max-w-sm">
          <form onSubmit={(e) => void handleCreateTrack(e)} className="space-y-4">
            <DialogHeader>
              <DialogTitle>New Track</DialogTitle>
              <DialogDescription>
                Creates a new JSON track file under tracks/.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Track Title
                </label>
                <Input
                  value={newTrackTitle}
                  onChange={(e) => setNewTrackTitle(e.target.value)}
                  placeholder="Midnight Garden"
                  autoFocus
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Group
                </label>
                <Select value={newTrackGroup} onValueChange={setNewTrackGroup}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Ungrouped</SelectItem>
                    {project.groups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setNewTrackOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit">Create Track</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manage Project Groups Dialog */}
      <Dialog open={groupsOpen} onOpenChange={setGroupsOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Project Track Groups</DialogTitle>
            <DialogDescription>
              Groups are saved in this project&apos;s{" "}
              <code className="font-mono text-xs">castrum-project.json</code>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5">
            {draftGroups.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border py-5 text-center text-xs text-muted-foreground">
                No groups configured. Add one below to organize tracks.
              </p>
            ) : (
              draftGroups.map((g, idx) => (
                <div
                  key={g.id}
                  className="flex items-center gap-2 rounded-lg border border-border bg-card/80 p-2"
                >
                  <Select
                    value={g.accent}
                    onValueChange={(val) =>
                      setDraftGroups((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, accent: val as EarthyAccent } : item
                        )
                      )
                    }
                  >
                    <SelectTrigger className="h-8 w-28 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ACCENT_OPTIONS.map((opt) => (
                        <SelectItem key={opt.id} value={opt.id}>
                          <span className="flex items-center gap-1.5">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: opt.hex }}
                            />
                            {opt.label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Input
                    value={g.label}
                    onChange={(e) =>
                      setDraftGroups((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, label: e.target.value } : item
                        )
                      )
                    }
                    className="h-8 flex-1 text-xs"
                    placeholder="Group name"
                  />

                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={() =>
                      setDraftGroups((prev) => prev.filter((_, i) => i !== idx))
                    }
                    title="Delete group"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))
            )}

            <div className="flex items-center gap-2 pt-1">
              <Select
                value={newGroupAccent}
                onValueChange={(val) => setNewGroupAccent(val as EarthyAccent)}
              >
                <SelectTrigger className="h-8 w-28 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACCENT_OPTIONS.map((opt) => (
                    <SelectItem key={opt.id} value={opt.id}>
                      <span className="flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: opt.hex }}
                        />
                        {opt.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={newGroupLabel}
                onChange={(e) => setNewGroupLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newGroupLabel.trim()) {
                    e.preventDefault();
                    const slug =
                      newGroupLabel
                        .trim()
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "_")
                        .replace(/^_+|_+$/g, "") || `group_${Date.now().toString(36)}`;
                    const uniqueId = draftGroups.some((g) => g.id === slug)
                      ? `${slug}_${Date.now().toString(36)}`
                      : slug;
                    setDraftGroups((prev) => [
                      ...prev,
                      { id: uniqueId, label: newGroupLabel.trim(), accent: newGroupAccent },
                    ]);
                    setNewGroupLabel("");
                  }
                }}
                placeholder="New group name..."
                className="h-8 flex-1 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!newGroupLabel.trim()}
                onClick={() => {
                  if (!newGroupLabel.trim()) return;
                  const slug =
                    newGroupLabel
                      .trim()
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, "_")
                      .replace(/^_+|_+$/g, "") || `group_${Date.now().toString(36)}`;
                  const uniqueId = draftGroups.some((g) => g.id === slug)
                    ? `${slug}_${Date.now().toString(36)}`
                    : slug;
                  setDraftGroups((prev) => [
                    ...prev,
                    { id: uniqueId, label: newGroupLabel.trim(), accent: newGroupAccent },
                  ]);
                  setNewGroupLabel("");
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setGroupsOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                const cleaned = draftGroups
                  .map((g) => ({ ...g, label: g.label.trim() }))
                  .filter((g) => g.label.length > 0);
                await updateGroups(cleaned);
                if (
                  activeGroup !== "all" &&
                  !cleaned.some((g) => g.id === activeGroup)
                ) {
                  setActiveGroup("all");
                }
                setGroupsOpen(false);
              }}
            >
              Save Groups
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Project Custom Samples Sheet */}
      <Sheet open={samplesOpen} onOpenChange={setSamplesOpen}>
        <SheetContent className="w-full max-w-md overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Project Custom Samples</SheetTitle>
            <SheetDescription>
              Import .wav or .ogg files into this project&apos;s samples/ folder as
              one-shot drums or pitched chromatic instruments.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-5 space-y-4">
            <div className="space-y-3 rounded-xl border border-border bg-card/70 p-3.5">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">
                    Sample Mode
                  </label>
                  <Select
                    value={sampleKind}
                    onValueChange={(v) => setSampleKind(v as CustomSampleKind)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="oneshot">One-Shot / Drum</SelectItem>
                      <SelectItem value="chromatic">Chromatic Pitched</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {sampleKind === "chromatic" && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Root Note
                    </label>
                    <Input
                      value={sampleRootNote}
                      onChange={(e) => setSampleRootNote(e.target.value)}
                      placeholder="c4"
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                )}
              </div>
              <Button
                size="sm"
                className="w-full"
                onClick={() => void handleImportSample()}
              >
                <Upload className="h-3.5 w-3.5" />
                Choose .wav / .ogg to Import
              </Button>
            </div>

            <div className="space-y-2">
              {sampleError && <p role="alert" className="text-sm text-destructive">{sampleError}</p>}
              {samples.samples.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No custom samples imported in this project yet.
                </p>
              ) : (
                samples.samples.map((sample) => (
                  <div
                    key={sample.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-card/60 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium">
                        {sample.label}
                      </div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        s(&quot;{sample.id}&quot;) •{" "}
                        {sample.kind === "chromatic"
                          ? `chromatic (${sample.rootNote ?? "c4"})`
                          : "one-shot"}
                      </div>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        setSampleError("");
                        void removeSample(sample.id).catch(e => setSampleError(String(e)));
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
