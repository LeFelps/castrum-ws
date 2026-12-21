import * as React from "react";
import { Github } from "lucide-react";
import { castrumApi as api } from "@/bridge/castrum-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useProjectStore } from "@/stores/project-store";
import type { Account } from "@/types/source-control";

export function reason(e: unknown) {
  return String(e)
    .replace(/^.*?Error invoking remote method '[^']+': /, "")
    .replace(/^Error: /, "");
}
export function GitHubAccount({ children }: { children: (login: string) => React.ReactNode }) {
  const [account, set] = React.useState<Account>({});
  const [id, setId] = React.useState(localStorage.getItem("github-client") ?? "");
  const [error, fail] = React.useState("");
  const [busy, wait] = React.useState(false);
  React.useEffect(() => {
    api
      .github({ action: "account" })
      .then((a) => {
        set(a);
        if (a.clientId) setId(a.clientId);
      })
      .catch((e) => fail(reason(e)));
  }, []);
  React.useEffect(() => {
    if (!account.interval) return;
    const timer = setTimeout(
      () =>
        api
          .github({ action: "poll" })
          .then((result) => set(result.interval ? { ...result, code: account.code } : result))
          .catch((e) => {
            fail(reason(e));
            set({});
          }),
      account.interval * 1000,
    );
    return () => clearTimeout(timer);
  }, [account]);
  async function change() {
    wait(true);
    fail("");
    try {
      if (id) localStorage.setItem("github-client", id);
      const result = await api.github({ action: account.login ? "signout" : "signin", value: id });
      set(result);
      if (result.code) await api.openExternal("https://github.com/login/device");
    } catch (e) {
      fail(reason(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="space-y-3 text-sm">
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {account.login ? (
        <>
          <div className="flex items-center gap-2">
            <Github size={16} />
            <strong>{account.login}</strong>
            <span className="text-xs text-muted-foreground">
              {account.sessionOnly ? "Session only" : ""}
            </span>
            <Button className="ml-auto" variant="ghost" onClick={change}>
              Sign out
            </Button>
          </div>
          {children(account.login)}
        </>
      ) : account.code ? (
        <div className="rounded-lg border p-4 text-center">
          Enter this code on GitHub
          <div className="my-3 font-mono text-2xl tracking-wider">{account.code}</div>
          <Button
            variant="outline"
            onClick={() => api.openExternal("https://github.com/login/device")}
          >
            Open GitHub
          </Button>{" "}
          <Button variant="ghost" onClick={() => set({})}>
            Cancel
          </Button>
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Authorize Castrum in your browser to access private repositories and read organization
            memberships.
          </p>
          {!account.clientId && (
            <>
              <Input
                aria-label="GitHub OAuth client ID"
                placeholder="GitHub OAuth client ID"
                value={id}
                onChange={(e) => setId(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Use an OAuth app with device flow enabled. Enter only its public client ID.{" "}
                <button
                  className="underline"
                  onClick={() => api.openExternal("https://github.com/settings/developers")}
                >
                  Developer settings
                </button>
              </p>
            </>
          )}
          <Button disabled={busy || !id} onClick={change}>
            <Github size={15} />
            Sign in with GitHub
          </Button>
        </>
      )}
    </div>
  );
}

function CloneForm() {
  const [repos, set] = React.useState<string[]>([]),
    [value, input] = React.useState(""),
    [error, fail] = React.useState("");
  const [busy, wait] = React.useState(false);
  React.useEffect(() => {
    api
      .github({ action: "list" })
      .then((r) => set(r.repos ?? []))
      .catch((e) => fail(reason(e)));
  }, []);
  async function add() {
    const dir = await api.pickDirectory("Choose a parent folder for your project");
    if (!dir) return;
    wait(true);
    fail("");
    try {
      const result = await api.github({ action: "clone", dir, value });
      if (result.dir) await useProjectStore.getState().openProject(result.dir);
    } catch (e) {
      fail(reason(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <Input
        placeholder="https://github.com/owner/project"
        value={value}
        onChange={(e) => input(e.target.value)}
      />
      <div className="max-h-56 overflow-auto">
        {repos.map((name) => (
          <button
            key={name}
            className="block w-full rounded p-2 text-left hover:bg-accent"
            onClick={() => input(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {error && <p className="text-destructive">{error}</p>}
      <Button onClick={add} disabled={busy || !value}>
        {busy ? "Downloading…" : "Add from GitHub"}
      </Button>
    </>
  );
}
export function AddGitHub({ open, change }: { open: boolean; change: (v: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add from GitHub</DialogTitle>
          <DialogDescription>
            Choose a private Castrum project or paste a link. A new folder will be created inside
            the directory you select.
          </DialogDescription>
        </DialogHeader>
        <GitHubAccount>{() => <CloneForm />}</GitHubAccount>
      </DialogContent>
    </Dialog>
  );
}
