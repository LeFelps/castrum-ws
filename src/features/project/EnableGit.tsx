import * as React from "react";
import { GitBranch } from "lucide-react";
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
import { useProjectStore } from "@/stores/project-store";

export function EnableGit({ dir }: { dir: string }) {
  const { saving, saveAllDirty, saveError } = useProjectStore();
  const [author, setAuthor] = React.useState({ name: "", email: "" });
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState("");
  const [availableDir, setAvailableDir] = React.useState<string | null>(null);
  React.useEffect(() => {
    let active = true;
    async function check() {
      const available = await castrumApi.canEnableGit(dir).catch(() => false);
      if (active) setAvailableDir(available ? dir : null);
    }
    void check();
    window.addEventListener("focus", check);
    return () => {
      active = false;
      window.removeEventListener("focus", check);
    };
  }, [dir]);

  if (availableDir !== dir) return null;

  async function prepare() {
    setError("");
    try {
      setAuthor(await castrumApi.gitIdentity(dir));
    } catch (e) {
      setError(String(e));
    }
    setOpen(true);
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" onClick={() => void prepare()}>
        <GitBranch className="h-3.5 w-3.5" /> Enable Git
      </Button>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Enable local version history</DialogTitle>
          <DialogDescription>
            Save all changes and create the first commit on main. Future saves commit the whole
            project. Nothing is uploaded. Your name and email travel with commits if you share them
            later.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void saveAllDirty({ name: author.name.trim(), email: author.email.trim() });
            }}
          >
            <label className="grid gap-1 text-sm">
              Author name
              <Input
                required
                value={author.name}
                onChange={(e) => setAuthor({ ...author, name: e.target.value })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Commit email
              <Input
                required
                type="email"
                value={author.email}
                onChange={(e) => setAuthor({ ...author, email: e.target.value })}
              />
            </label>
            {saveError && (
              <p role="alert" className="text-sm text-destructive">
                {saveError}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button disabled={saving || !author.name.trim()} type="submit">
                Enable Git
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
