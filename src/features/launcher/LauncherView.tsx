import * as React from "react";
import {
  Clock,
  Disc3,
  FileJson,
  FolderOpen,
  FolderPlus,
  Sparkles,
} from "lucide-react";
import { castrumApi } from "@/bridge/castrum-api";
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
import { Switch } from "@/components/ui/switch";
import { useProjectStore } from "@/stores/project-store";

export function LauncherView() {
  const {
    recentProjects,
    isLoading,
    error,
    openProject,
    createProject,
    importLegacyProject,
    clearError,
  } = useProjectStore();

  const [newDialogOpen, setNewDialogOpen] = React.useState(false);
  const [projectName, setProjectName] = React.useState("New Soundtrack");
  const [projectDesc, setProjectDesc] = React.useState("");
  const [targetDir, setTargetDir] = React.useState("");
  const [includeGdIgnore, setIncludeGdIgnore] = React.useState(false);

  const handleOpenFolder = async () => {
    const dir = await castrumApi.pickDirectory("Open Castrum Project Folder");
    if (dir) {
      await openProject(dir);
    }
  };

  const handlePickNewDir = async () => {
    const dir = await castrumApi.pickDirectory("Choose Folder for New Project");
    if (dir) setTargetDir(dir);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetDir.trim() || !projectName.trim()) return;
    await createProject(targetDir.trim(), {
      name: projectName.trim(),
      description: projectDesc.trim(),
      includeGdIgnore,
      createStarterTrack: true,
    });
    setNewDialogOpen(false);
  };

  const handleImportLegacy = async () => {
    const legacyFile = await castrumApi.pickLegacyJson();
    if (!legacyFile) return;
    const destDir = await castrumApi.pickDirectory(
      "Choose Destination Folder for Imported Project"
    );
    if (!destDir) return;
    await importLegacyProject(destDir, legacyFile);
  };

  return (
    <div className="flex h-full flex-col items-center justify-center p-8 studio-grain">
      <div className="w-full max-w-3xl space-y-8">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/35 bg-primary/12 text-primary shadow-sm">
            <Disc3 className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Castrum WS</h1>
            <p className="text-sm text-muted-foreground">
              Standalone Strudel music workstation • Git-friendly project folders
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive-foreground">
            <span>{error}</span>
            <Button variant="ghost" size="sm" onClick={clearError}>
              Dismiss
            </Button>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => setNewDialogOpen(true)}
            className="flex flex-col items-start gap-2 rounded-xl border border-border bg-card/85 p-4 text-left transition-colors hover:border-primary/50 hover:bg-card"
          >
            <FolderPlus className="h-5 w-5 text-primary" />
            <div>
              <div className="text-sm font-semibold">New Project</div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Create a fresh project folder on disk with starter track
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={() => void handleOpenFolder()}
            className="flex flex-col items-start gap-2 rounded-xl border border-border bg-card/85 p-4 text-left transition-colors hover:border-primary/50 hover:bg-card"
          >
            <FolderOpen className="h-5 w-5 text-[#d9be8b]" />
            <div>
              <div className="text-sm font-semibold">Open Folder</div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Open any folder containing castrum-project.json
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={() => void handleImportLegacy()}
            className="flex flex-col items-start gap-2 rounded-xl border border-border bg-card/85 p-4 text-left transition-colors hover:border-primary/50 hover:bg-card"
          >
            <FileJson className="h-5 w-5 text-[#8faab0]" />
            <div>
              <div className="text-sm font-semibold">Import Legacy JSON</div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Convert a v2 web workstation export into a project folder
              </p>
            </div>
          </button>
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <Clock className="h-3.5 w-3.5" />
            Recent Projects
          </div>
          {recentProjects.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl border border-dashed border-border/80 bg-card/40 px-4 py-6 text-xs text-muted-foreground">
              <Sparkles className="h-4 w-4 text-primary/70" />
              No recent projects yet. Create a new project or open an existing folder.
            </div>
          ) : (
            <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-card/75">
              {recentProjects.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void openProject(entry.path)}
                  className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-accent/50"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">
                      {entry.name}
                    </div>
                    <div className="truncate font-mono text-[11px] text-muted-foreground">
                      {entry.path}
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {new Date(entry.lastOpenedAt).toLocaleDateString()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <Dialog open={newDialogOpen} onOpenChange={setNewDialogOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Create New Project</DialogTitle>
              <DialogDescription>
                Castrum WS stores each track as a separate JSON file for clean Git diffs.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Project Name
                </label>
                <Input
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="My Soundtrack"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Description (optional)
                </label>
                <Input
                  value={projectDesc}
                  onChange={(e) => setProjectDesc(e.target.value)}
                  placeholder="Original soundtrack & sketches"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Project Folder
                </label>
                <div className="flex gap-2">
                  <Input
                    value={targetDir}
                    onChange={(e) => setTargetDir(e.target.value)}
                    placeholder="/path/to/soundtrack"
                    className="font-mono text-xs"
                    required
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handlePickNewDir()}
                  >
                    Browse
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border/70 bg-background/40 px-3 py-2.5">
                <div>
                  <div className="text-xs font-medium">Create .gdignore</div>
                  <div className="text-[11px] text-muted-foreground">
                    Recommended when storing inside a Godot project repo
                  </div>
                </div>
                <Switch
                  checked={includeGdIgnore}
                  onCheckedChange={setIncludeGdIgnore}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setNewDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!targetDir.trim() || !projectName.trim()}>
                Create Project
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
