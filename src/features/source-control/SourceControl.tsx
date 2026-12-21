import * as React from "react";
import { GitBranch, Share2, RefreshCw, Play, Square, CloudOff } from "lucide-react";
import { castrumApi as api } from "@/bridge/castrum-api";
import { strudelEngine as audio } from "@/audio/strudel-engine";
import { useProjectStore as store } from "@/stores/project-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { GitHubAccount, reason } from "./GitHubAccount";
import { Graph } from "./Graph";
import type {
  Apply,
  Choice,
  CloudAction,
  CloudResult,
  Detail,
  Outcome,
  Revision,
  Status,
} from "@/types/source-control";
import type { TrackDocument } from "@/types/track";

type Tab = "Changes" | "History" | "Collaborators";
type Cloud = (action: CloudAction, value?: string, viewer?: boolean) => Promise<CloudResult>;
const size = (bytes: number) => (bytes / 1e6).toFixed(2) + " MB";
const short = (value: unknown) =>
  value === undefined
    ? "Deleted"
    : typeof value === "string"
      ? value
      : JSON.stringify(value, null, 2);
function Sharing({ login, s, cloud }: { login: string; s: Status; cloud: Cloud }) {
  const project = store((x) => x.project)!;
  const [name, input] = React.useState(
    login + "/" + project.name.toLowerCase().replace(/[^\w-]+/g, "-"),
  );
  const [members, set] = React.useState<CloudResult>({});
  const [user, invite] = React.useState(""),
    [viewer, view] = React.useState(false);
  const [error, fail] = React.useState("");
  const load = () =>
    api
      .github({ dir: store.getState().projectDir!, action: "members" })
      .then(set)
      .catch((e) => fail(reason(e)));
  React.useEffect(() => {
    if (s.remote) void load();
  }, [s.remote]);
  if (!s.remote)
    return (
      <div className="space-y-3 rounded-lg border p-4">
        <h3 className="font-semibold">Private repository</h3>
        <label className="grid gap-1 text-xs">
          Owner / repository
          <Input value={name} onChange={(e) => input(e.target.value)} />
        </label>
        <p className="text-xs text-muted-foreground">
          {s.history.length} commits · {store.getState().tracks.length} tracks ·{" "}
          {store.getState().samples.samples.length} samples · {size(s.size)}
        </p>
        <p className="text-xs">
          First publish includes the full history of {s.branch}, including author emails and deleted
          files.
        </p>
        <details>
          <summary>Review outgoing history</summary>
          {s.history
            .filter((r) => s.outgoing.includes(r.oid))
            .map((r) => (
              <p className="truncate text-xs" key={r.oid}>
                {r.oid.slice(0, 7)} · {r.title}
              </p>
            ))}
        </details>
        <div className="flex gap-2">
          <Button onClick={() => void cloud("create", name)}>Create & Publish</Button>
          <Button variant="outline" onClick={() => void cloud("connect", name)}>
            Connect existing
          </Button>
        </div>
      </div>
    );
  const link = s.remote.replace(/\.git$/, "");
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 truncate font-mono text-xs">{link}</span>
        <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(link)}>
          Copy link
        </Button>
      </div>
      {error && <p>{error}</p>}
      {members.members?.map((m) => (
        <div className="flex items-center gap-2" key={m.login}>
          <img className="size-7 rounded-full" src={m.avatar} referrerPolicy="no-referrer" />
          {m.login}
          <span className="ml-auto text-xs text-muted-foreground">{m.role}</span>
          {members.admin && m.login !== login && m.role !== "Admin" && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (confirm("Remove direct access for " + m.login + "?"))
                  void cloud("remove", m.login).then(load);
              }}
            >
              Remove
            </Button>
          )}
        </div>
      ))}
      {members.admin && (
        <>
          <div className="flex gap-2">
            <Input
              placeholder="GitHub username"
              value={user}
              onChange={(e) => invite(e.target.value)}
            />
            <select
              className="rounded bg-background px-2"
              value={viewer ? "Viewer" : "Editor"}
              onChange={(e) => view(e.target.value === "Viewer")}
            >
              <option>Editor</option>
              {members.org && <option>Viewer</option>}
            </select>
            <Button
              disabled={!user}
              onClick={() =>
                void cloud("invite", user, viewer).then(() => {
                  invite("");
                  return load();
                })
              }
            >
              Invite
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {members.org
              ? "Organization and team permissions may grant additional access."
              : "Personal repositories give every invited collaborator write access."}
          </p>
        </>
      )}
      <h3 className="pt-3 font-semibold">Published activity</h3>
      {members.activity?.map((a) => {
        const row = s.history.find((r) => r.oid === a.oid);
        return (
          row && (
            <div key={a.oid} className="flex items-center gap-2 text-xs">
              {a.avatar && (
                <img src={a.avatar} referrerPolicy="no-referrer" className="size-5 rounded-full" />
              )}
              <span className="truncate">
                {a.login} · {row.title}
              </span>
              <span className="ml-auto shrink-0">
                {new Date(row.time * 1000).toLocaleDateString()}
              </span>
            </div>
          )
        );
      })}
      <Button
        variant="outline"
        onClick={() => {
          if (confirm("Disconnect this project? Both local and remote history will be kept."))
            void cloud("disconnect");
        }}
      >
        Disconnect GitHub
      </Button>
    </div>
  );
}

export function SourceControl({ dir }: { dir: string }) {
  const { git, dirtyTrackIds, tracks, saving } = store();
  const [open, show] = React.useState(false),
    [tab, go] = React.useState<Tab>("Changes");
  const [s, set] = React.useState<Status>(),
    [error, fail] = React.useState(""),
    [notice, tell] = React.useState("");
  const [offline, disconnect] = React.useState(false),
    [busy, wait] = React.useState(false);
  const [row, select] = React.useState<Revision>(),
    [detail, inspect] = React.useState<Detail>();
  const [name, input] = React.useState(""),
    [tag, label] = React.useState("");
  const [plan, resolve] = React.useState<{ action: Apply; result: Outcome }>(),
    [choices, pick] = React.useState<Record<string, Choice>>({});
  const [preview, listen] = React.useState(false);
  const [confirming, ask] = React.useState<Apply>();
  const [publishing, publish] = React.useState(false);
  const refresh = React.useCallback(async () => {
    const v = await api.sourceStatus(dir, open);
    set(v);
    return v;
  }, [dir, open]);
  const stop = React.useCallback(() => {
    audio.stop();
    listen(false);
    void audio.syncProjectSamples(store.getState().samples);
  }, []);
  React.useEffect(() => {
    if (!open && preview) stop();
  }, [open, preview, stop]);
  React.useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const state = await api.sourceStatus(dir, open);
        if (alive) set(state);
      } catch (e) {
        if (alive) fail(reason(e));
      }
    };
    void check();
    const timer = setInterval(check, 10000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [dir, open, git, saving]);
  React.useEffect(() => {
    if (!s?.remote) return;
    let alive = true;
    const fetch = async () => {
      try {
        await api.github({ action: "fetch", dir });
        if (alive) {
          disconnect(false);
          await refresh();
        }
      } catch {
        if (alive) disconnect(true);
      }
    };
    const first = setTimeout(fetch, 2500);
    const timer = setInterval(fetch, 120000);
    window.addEventListener("online", fetch);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("online", fetch);
    };
  }, [dir, s?.remote, refresh]);
  React.useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => tell(""), 4200);
    return () => clearTimeout(timeout);
  }, [notice]);
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey) return;
      const k = e.key.toLowerCase();
      if (!["g", "p", "l"].includes(k)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      show(true);
      go(k === "p" && !s?.remote ? "Collaborators" : "Changes");
      if (k === "p" && s?.remote) publish(true);
      if (k === "l" && s?.remote) ask({ op: "pull", head: s.head, ref: "" });
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [s]);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail("");
    tell("");
    try {
      await task();
    } catch (e) {
      fail(reason(e));
    } finally {
      await refresh().catch((e) => fail(reason(e)));
      wait(false);
    }
  }
  const cloud: Cloud = async (action, value, viewer) => {
    let result: CloudResult = {};
    await run(async () => {
      if (action === "create" && (store.getState().dirtyTrackIds.size || s?.changes.length)) {
        await save();
        tell("Changes committed. Review the updated history and publish again.");
        return;
      }
      result = await api.github({ action, value, dir, viewer, head: s?.head });
      if (result.message) tell(result.message);
      if (action === "fetch") disconnect(false);
      if (action === "push") publish(false);
    });
    return result;
  };
  async function save() {
    const st = store.getState();
    await st.saveAllDirty();
    const latest = store.getState();
    if (latest.saving || latest.saveError || latest.dirtyTrackIds.size)
      throw new Error(latest.saveError || "New edits arrived. Save again.");
  }
  function execute(action: Apply) {
    void run(async () => {
      ask(undefined);
      if (
        action.op !== "pull" &&
        action.op !== "tag" &&
        action.op !== "delete" &&
        store.getState().dirtyTrackIds.size
      )
        throw new Error("Save your edits before changing revisions.");
      if (action.op === "pull" && !action.incoming) {
        if (dirtyTrackIds.size || s?.changes.length) {
          await save();
          action.head = (await refresh()).head;
        }
        await api.github({ dir, action: "fetch" });
      }
      if (action.op === "pull" && store.getState().dirtyTrackIds.size)
        throw new Error("Save pending edits before pulling.");
      const result = await api.sourceApply(dir, action);
      if (result.conflicts) {
        resolve({ result, action: { ...action, incoming: result.incoming } });
        return;
      }
      pick({});
      resolve(undefined);
      tell(result.message ?? "Done");
      input("");
      label("");
      if (!["tag", "delete"].includes(action.op)) {
        stop();
        await store.getState().openProject(dir);
        select(undefined);
        inspect(undefined);
      }
    });
  }
  function start(op: Apply["op"], ref: string, track?: string) {
    if (!s) return;
    const action = { op, ref, track, head: s.head };
    if (["tag", "branch", "switch"].includes(op)) execute(action);
    else ask(action);
  }
  async function play(track: TrackDocument, oid: string) {
    await run(async () => {
      const samples = await api.sourcePreview(dir, oid);
      await audio.playTrack(track, samples);
      listen(true);
    });
  }
  const disabled = busy || saving || !!s?.blocked || !!s?.external;
  const pending = !!(dirtyTrackIds.size || s?.changes.length);
  const openTab = (t: Tab) => {
    show(true);
    go(t);
    fail("");
  };
  const title = tab === "History" ? "Version History" : "Source Control";
  return (
    <div
      className="titlebar-no-drag flex items-center gap-1"
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Button
        size="sm"
        variant="ghost"
        onClick={() => openTab("Changes")}
        title="Source Control · Ctrl+Shift+G"
      >
        <GitBranch size={13} />
        {s?.branch || git?.branch}
        {s?.remote && (
          <>
            {" "}
            ↓{s.behind} ↑{s.ahead}
          </>
        )}
        {offline && <CloudOff size={13} />} {(s?.blocked || s?.external) && "!"}
      </Button>
      <Button size="sm" variant="outline" onClick={() => openTab("Collaborators")}>
        <Share2 size={13} />
        Share
      </Button>
      <Sheet
        open={open}
        onOpenChange={(v) => {
          if (!busy) {
            show(v);
            if (!v) {
              ask(undefined);
              publish(false);
            }
          }
        }}
      >
        <SheetContent
          side="right"
          className="w-[540px] gap-3 p-5 text-sm"
          onKeyDown={(e) => e.stopPropagation()}
        >
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {s?.branch} · {s?.remote ? "Private GitHub project" : "Local repository"}{" "}
            {offline && " · Offline or sign-in required"}
          </SheetDescription>
          <div className="flex gap-1 rounded-lg bg-muted p-1">
            {(["Changes", "History", "Collaborators"] as Tab[]).map((t) => (
              <Button
                key={t}
                size="sm"
                className="flex-1"
                variant={tab === t ? "secondary" : "ghost"}
                onClick={() => go(t)}
              >
                {t}
              </Button>
            ))}
          </div>
          {error && (
            <p
              className="break-words rounded bg-destructive/10 p-2 text-xs text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-primary">
              {notice}
            </p>
          )}
          {preview && (
            <Button variant="outline" onClick={stop}>
              <Square size={13} />
              Stop preview
            </Button>
          )}
          {busy && <p className="text-xs text-muted-foreground">Working…</p>}
          {s?.external && (
            <div className="space-y-2 rounded border border-amber-500/50 p-3">
              <p>
                Project files changed outside Castrum. Reload to review them. Unsaved tracks will
                stay in memory.
              </p>
              <Button
                size="sm"
                onClick={() =>
                  run(async () => {
                    const st = store.getState();
                    const edits = st.tracks.filter((t) => st.dirtyTrackIds.has(t.id));
                    stop();
                    await st.openProject(dir);
                    if (store.getState().error) throw new Error(store.getState().error!);
                    store.setState((current) => ({
                      tracks: [
                        ...current.tracks.filter((t) => !st.dirtyTrackIds.has(t.id)),
                        ...edits,
                      ],
                      dirtyTrackIds: st.dirtyTrackIds,
                    }));
                  })
                }
              >
                Reload from disk
              </Button>
            </div>
          )}
          {s?.blocked && <p className="text-amber-500">{s.blocked}</p>}
          <fieldset
            disabled={busy || saving}
            className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto pb-6 disabled:opacity-70"
          >
            {s && plan ? (
              <div className="space-y-3">
                <h3 className="font-semibold">Resolve changes · {plan.result.conflicts?.length}</h3>
                {plan.result.conflicts?.map((c) => {
                  const keys = c.key.split("/");
                  const idx = keys.indexOf("layers");
                  const parent =
                    idx >= 0 ? keys.slice(0, idx + 2).join("/") : keys.slice(0, 2).join("/");
                  const both =
                    c.both ||
                    (keys.length > 2 &&
                      ["samples", "patterns", "tracks"].includes(keys[0]) &&
                      keys.at(-1) !== "order" &&
                      c.mine !== undefined &&
                      c.incoming !== undefined);
                  const chosen = choices[parent] === "both" ? "both" : choices[c.key];
                  return (
                    <div key={c.key} className="space-y-2 rounded-lg border p-3">
                      <strong className="break-all">{keys.join(" / ")}</strong>
                      {c.requiredBy && <p>Keep this sample because {c.requiredBy} uses it.</p>}
                      <div className="grid grid-cols-2 gap-2">
                        {(["mine", "incoming"] as const).map((side) => {
                          const track = (
                            side === "mine" ? plan.result.mine : plan.result.theirs
                          )?.find((t) => t.id === keys[1]);
                          return (
                            <div key={side} className="min-w-0 space-y-2">
                              <pre className="max-h-32 overflow-auto rounded bg-muted p-2 text-xs">
                                {short(c[side])}
                              </pre>
                              <Button
                                size="sm"
                                disabled={!!c.requiredBy && c[side] === undefined}
                                variant={chosen === side ? "default" : "outline"}
                                onClick={() =>
                                  pick(
                                    (prev) =>
                                      ({ ...prev, [parent]: undefined, [c.key]: side }) as Record<
                                        string,
                                        Choice
                                      >,
                                  )
                                }
                              >
                                Use {side}
                              </Button>
                              {track && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    play(track, side === "mine" ? s.head : plan.result.incoming!)
                                  }
                                >
                                  Listen
                                </Button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {both && (
                        <Button
                          variant={chosen === "both" ? "default" : "outline"}
                          size="sm"
                          onClick={() => pick({ ...choices, [parent]: "both" })}
                        >
                          Keep both {idx >= 0 ? "layers" : keys[0]}
                        </Button>
                      )}
                    </div>
                  );
                })}
                <Button
                  variant="ghost"
                  onClick={() => {
                    resolve(undefined);
                    pick({});
                    stop();
                  }}
                >
                  Cancel
                </Button>{" "}
                <Button onClick={() => execute({ ...plan.action, choices })}>
                  Finish resolution
                </Button>
              </div>
            ) : confirming ? (
              <div className="space-y-3 rounded-lg border p-4">
                <h3 className="font-semibold capitalize">
                  {confirming.op} {confirming.track || confirming.ref.slice(0, 20)}
                </h3>
                <p>
                  {confirming.op === "pull"
                    ? "Fetch and merge the current branch. Pending changes will be saved first."
                    : confirming.op === "delete"
                      ? "Delete this merged local branch?"
                      : confirming.op === "merge"
                        ? "Merge this branch into " + s?.branch + "?"
                        : "Apply this revision as a new commit? Your existing history will be preserved."}
                </p>
                <Button variant="ghost" onClick={() => ask(undefined)}>
                  Cancel
                </Button>{" "}
                <Button disabled={disabled} onClick={() => execute(confirming)}>
                  {confirming.op === "pull" && pending ? "Save & Pull" : "Continue"}
                </Button>
              </div>
            ) : s && tab === "Changes" ? (
              <>
                <div className="flex items-center gap-2">
                  {s.remote ? (
                    <>
                      <Button variant="outline" title="Fetch" onClick={() => cloud("fetch")}>
                        <RefreshCw size={14} />
                      </Button>
                      <Button
                        variant="outline"
                        disabled={disabled}
                        onClick={() => start("pull", "")}
                      >
                        ↓ {s.behind} Pull{s.behind && s.ahead ? " & Resolve" : ""}
                      </Button>
                      <Button disabled={disabled} onClick={() => publish(true)}>
                        ↑ {s.ahead} Publish
                      </Button>
                    </>
                  ) : (
                    <Button onClick={() => go("Collaborators")}>Publish to GitHub</Button>
                  )}
                </div>
                {publishing && s.remote && (
                  <div className="space-y-2 rounded-lg border p-3">
                    <strong>
                      Publish {s.branch} to {s.remote.split("/").slice(-2).join("/")}
                    </strong>
                    <p>
                      {s.ahead} outgoing commits · {size(s.size)} working files
                    </p>
                    {s.history
                      .filter((r) => s.outgoing.includes(r.oid))
                      .map((r) => (
                        <p key={r.oid} className="truncate text-xs">
                          {r.title}
                        </p>
                      ))}
                    <Button variant="ghost" onClick={() => publish(false)}>
                      Cancel
                    </Button>{" "}
                    <Button
                      disabled={disabled}
                      onClick={() => (pending ? run(save) : cloud("push"))}
                    >
                      {pending ? "Save before publishing" : "Confirm publish"}
                    </Button>
                  </div>
                )}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">Local changes</h3>
                    <Button size="sm" disabled={disabled} onClick={() => run(save)}>
                      Save & Commit
                    </Button>
                  </div>
                  {!pending && <p className="text-muted-foreground">All changes committed</p>}
                  {tracks
                    .filter((t) => dirtyTrackIds.has(t.id))
                    .map((t) => {
                      const previous = s.baseline?.find((x) => x.id === t.id);
                      return (
                        <div key={t.id}>
                          <p>
                            ♫ {t.title} · {t.bpm} BPM · {t.layers.length} layers
                          </p>
                          {t.layers.map((l) => {
                            const old = previous?.layers.find((x) => x.id === l.id);
                            const fields = Object.keys(l).filter(
                              (k) =>
                                JSON.stringify(l[k as keyof typeof l]) !==
                                JSON.stringify(old?.[k as keyof typeof l]),
                            );
                            return (
                              fields.length > 0 && (
                                <p key={l.id} className="ml-4 text-xs text-muted-foreground">
                                  {l.name} · {old ? fields.join(", ") : "New layer"}
                                </p>
                              )
                            );
                          })}
                        </div>
                      );
                    })}
                  {s.changes.map((f) => (
                    <p key={f} className="truncate text-xs">
                      {f.startsWith("tracks/")
                        ? "♫ " + f.slice(7, -11)
                        : f.startsWith("samples/")
                          ? "Sample library · " + f.slice(8)
                          : f === "patterns/library.json"
                            ? "Pattern library"
                            : f}
                    </p>
                  ))}
                  <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground">
                      Files
                    </summary>
                    {[
                      ...new Set([
                        ...s.changes,
                        ...[...dirtyTrackIds].map((id) => "tracks/" + id + ".track.json"),
                      ]),
                    ].map((f) => (
                      <div className="truncate font-mono text-xs" key={f}>
                        {f}
                      </div>
                    ))}
                  </details>
                </div>
                <div className="space-y-2 border-t pt-4">
                  <h3 className="font-semibold">Branches</h3>
                  {s.branches.map((b) => (
                    <div className="flex items-center gap-1" key={b}>
                      <GitBranch size={14} />
                      <span className="mr-auto truncate">{b}</span>
                      {b === s.branch ? (
                        <span className="text-xs text-primary">Current</span>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            disabled={disabled || pending}
                            variant="outline"
                            onClick={() => start("switch", b)}
                          >
                            Switch
                          </Button>
                          <Button
                            size="sm"
                            disabled={disabled || pending}
                            variant="outline"
                            onClick={() => start("merge", b)}
                          >
                            Merge
                          </Button>
                          {b !== "main" && (
                            <Button size="sm" variant="ghost" onClick={() => start("delete", b)}>
                              Delete
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                  <div className="flex gap-2">
                    <Input
                      placeholder="New branch name"
                      value={name}
                      onChange={(e) => input(e.target.value)}
                    />
                    <Button
                      disabled={pending || disabled || !name}
                      onClick={() => start("branch", name)}
                    >
                      Create & Switch
                    </Button>
                  </div>
                </div>
              </>
            ) : s && tab === "History" ? (
              <>
                <Graph
                  rows={s.history}
                  selected={row?.oid}
                  select={(r) => {
                    select(r);
                    inspect(undefined);
                    void run(async () => inspect(await api.sourceDetail(dir, r.oid)));
                  }}
                />
                {row && detail && (
                  <div className="space-y-3">
                    <h3 className="font-semibold">{row.title}</h3>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="rounded-full bg-primary/20 px-2 py-1 text-primary">
                        {row.author.slice(0, 1)}
                      </span>
                      {row.author} · {new Date(row.time * 1000).toLocaleString()} ·{" "}
                      {row.oid.slice(0, 7)}
                    </div>
                    {detail.changes.map((line, i) => (
                      <p key={i} className="text-xs">
                        {line}
                      </p>
                    ))}
                    <details>
                      <summary>Changed files</summary>
                      {detail.files.map((f) => (
                        <div key={f} className="font-mono text-xs">
                          {f}
                        </div>
                      ))}
                    </details>
                    {detail.tracks.map((t) => (
                      <div key={t.id} className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="icon-sm"
                          title="Preview"
                          onClick={() => play(t, row.oid)}
                        >
                          <Play size={13} />
                        </Button>
                        <span className="mr-auto truncate">{t.title}</span>
                        <Button
                          disabled={disabled || pending}
                          size="sm"
                          variant="outline"
                          onClick={() => start("track", row.oid, t.id)}
                        >
                          Restore track
                        </Button>
                      </div>
                    ))}
                    <Button
                      disabled={disabled || pending}
                      onClick={() => start("restore", row.oid)}
                    >
                      Restore project
                    </Button>{" "}
                    {detail.merged && (
                      <Button
                        disabled={disabled || pending}
                        variant="outline"
                        onClick={() => start("undo", row.oid)}
                      >
                        Undo merge
                      </Button>
                    )}
                    <div className="flex gap-2">
                      <Input
                        placeholder="Tag this revision"
                        value={tag}
                        onChange={(e) => label(e.target.value)}
                      />
                      <Button
                        disabled={!tag || disabled}
                        variant="outline"
                        onClick={() => start("tag", tag, row.oid)}
                      >
                        Add tag
                      </Button>
                    </div>
                    {s.remote &&
                      s.tags
                        .filter((t) =>
                          s.history.find((x) => x.oid === row.oid)?.labels.includes("#" + t),
                        )
                        .map((t) => (
                          <Button key={t} variant="outline" onClick={() => cloud("pushTag", t)}>
                            Publish #{t}
                          </Button>
                        ))}
                  </div>
                )}
              </>
            ) : s && tab === "Collaborators" ? (
              <GitHubAccount>
                {(login) => <Sharing login={login} s={s} cloud={cloud} />}
              </GitHubAccount>
            ) : null}
          </fieldset>
        </SheetContent>
      </Sheet>
    </div>
  );
}
