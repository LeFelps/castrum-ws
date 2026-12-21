import fs from "node:fs";
import path from "node:path";
import git from "isomorphic-git";
import { valid, lt } from "semver";
import { version } from "../../package.json";
import {
  parseProjectJson,
  parseTrackJson,
  savedCustomPatternSchema,
  parseSamplesManifestJson,
} from "../../src/types/schemas";
import type { Apply, Detail, Outcome, Status, Revision } from "../../src/types/source-control";
import { mergeVersions, type Version } from "./project-merge";
import { staged } from "./project-git";
import { changedOutside } from "./worktree";

const io = fs.promises;
const config = "castrum-project.json",
  library = "patterns/library.json",
  manifest = "samples/manifest.json";
const allowed = (f: string) =>
  [config, library, manifest, "README.md", ".gitignore"].includes(f) ||
  /^tracks\/[a-z0-9_-]+\.track\.json$/.test(f) ||
  /^samples\/[\w-]+\.(wav|ogg)$/.test(f);
export const repo = (dir: string) => ({ dir, fs });
export async function settings(dir: string) {
  for (const file of [".git", ".git/castrum.json"]) {
    const info = await io.lstat(path.join(dir, file));
    if (info.isSymbolicLink()) throw new Error("Unsafe Git metadata");
  }
  return JSON.parse(await io.readFile(path.join(dir, ".git/castrum.json"), "utf8"));
}
export async function resolve(dir: string, ref = "HEAD") {
  return git.resolveRef({ ...repo(dir), ref });
}
export async function optionalRef(dir: string, ref: string) {
  try {
    return await resolve(dir, ref);
  } catch (e) {
    if (e instanceof git.Errors.NotFoundError) return undefined;
    throw e;
  }
}
const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n";
function validate(v: Version, shared = false) {
  const p = parseProjectJson(v.project);
  const minimum = p.metadata?.minimumCastrumVersion;
  if (!p.name.trim()) throw new Error("Project name is empty.");
  if (minimum && (!valid(minimum) || lt(version, minimum)))
    throw new Error("Requires Castrum " + minimum);
  if (
    path.win32.isAbsolute(p.export.targetDir) ||
    p.export.targetDir.split(/[\\/]/).includes("..") ||
    /[\\/]/.test(p.export.manifestFile)
  )
    throw new Error("Unsafe export destination");
  savedCustomPatternSchema.array().parse(v.patterns);
  parseSamplesManifestJson({ schemaVersion: 1, samples: v.samples });
  for (const group of [v.samples, v.patterns, v.tracks, ...v.tracks.map((t) => t.layers)]) {
    if (new Set(group.map((x) => x.id)).size !== group.length)
      throw new Error("Duplicate project IDs");
  }
  for (const t of v.tracks) {
    parseTrackJson(t);
    if (!/^[a-z0-9_-]+$/.test(t.id)) throw new Error("Unsafe track ID");
    for (const l of t.layers) {
      if (shared && l.customCodeEnabled && l.customCode.trim())
        throw new Error(
          "Disable custom JavaScript in " + t.title + " before sharing or previewing.",
        );
      if (!/^[\w -]*$/.test(l.drumBank)) throw new Error("Invalid drum bank");
    }
  }
  const audio = new Map<string, string>();
  for (const s of v.samples) {
    if (
      !allowed("samples/" + s.file) ||
      s.file === "manifest.json" ||
      !/^\w[\w-]*$/.test(s.id) ||
      !s.oid
    )
      throw new Error("Invalid sample " + s.id);
    if (audio.has(s.file) && audio.get(s.file) !== s.oid)
      throw new Error("Conflicting audio files: " + s.file);
    audio.set(s.file, s.oid);
  }
}
export async function readVersion(dir: string, oid: string, shared = false): Promise<Version> {
  if (!/^[a-f0-9]{40}$/.test(oid)) throw new Error("Invalid revision");
  const files = new Map<string, string>();
  await git.walk({
    ...repo(dir),
    trees: [git.TREE({ ref: oid })],
    map: async (file, [entry]) => {
      if (!entry || file === ".") return;
      if ((await entry.type()) === "tree") {
        if (!["samples", "tracks", "patterns"].includes(file))
          throw new Error("Unexpected project directory: " + file);
        return;
      }
      if (!allowed(file) || (await entry.mode()) !== 0o100644)
        throw new Error("Unexpected project file: " + file);
      if (shared && (await entry.content())!.byteLength > 100 * 1024 * 1024)
        throw new Error(file + " is too large to publish.");
      files.set(file, await entry.oid());
    },
  });
  const text = async (file: string) => {
    const id = files.get(file);
    if (!id) throw new Error("Missing " + file);
    return Buffer.from((await git.readBlob({ ...repo(dir), oid: id })).blob).toString();
  };
  const project = parseProjectJson(JSON.parse(await text(config)));
  const tracks = [];
  for (const file of [...files.keys()].sort())
    if (file.startsWith("tracks/")) {
      const t = parseTrackJson(JSON.parse(await text(file)));
      if (file !== "tracks/" + t.id + ".track.json") throw new Error("Track ID mismatch");
      tracks.push(t);
    }
  const samples = parseSamplesManifestJson(JSON.parse(await text(manifest))).samples.map((s) => ({
    ...s,
    oid: files.get("samples/" + s.file)!,
  }));
  for (const file of files.keys())
    if (
      file.startsWith("samples/") &&
      file !== manifest &&
      !samples.some((s) => "samples/" + s.file === file)
    )
      throw new Error("Unreferenced file: " + file);
  const v = {
    project,
    tracks,
    samples,
    patterns: savedCustomPatternSchema.array().parse(JSON.parse(await text(library))),
    readme: (await text("README.md")).replace(
      /<!-- castrum:start -->[\s\S]*?<!-- castrum:end -->/,
      "<!-- castrum:generated -->",
    ),
    ignore: await text(".gitignore"),
  };
  validate(v, shared);
  return v;
}
function documents(v: Version) {
  const clean = (s: string) => s.replace(/[<>]/g, "").replace(/[\r\n]+/g, " ");
  const block = [
    "<!-- castrum:start -->",
    "# " + clean(v.project.name),
    "",
    clean(v.project.description),
    "",
    ...v.tracks.map((t) => "- " + clean(t.title) + " · " + t.bpm + " BPM · " + clean(t.musicalKey)),
    "",
    "Open this folder in Castrum WS.",
    "<!-- castrum:end -->",
  ].join("\n");
  const docs: Record<string, string> = {
    [config]: json(v.project),
    [library]: json(v.patterns),
    [manifest]: json({ schemaVersion: 1, samples: v.samples.map(({ oid, ...s }) => s) }),
    "README.md": v.readme.replace("<!-- castrum:generated -->", () => block),
    ".gitignore": v.ignore,
  };
  for (const t of v.tracks) docs["tracks/" + t.id + ".track.json"] = json(t);
  return docs;
}
async function treeFor(dir: string, v: Version) {
  validate(v);
  const groups = new Map<string, Map<string, string>>([["", new Map()]]);
  const put = (file: string, id: string) => {
    const group = path.posix.dirname(file) === "." ? "" : path.posix.dirname(file);
    if (!groups.has(group)) groups.set(group, new Map());
    groups.get(group)!.set(path.posix.basename(file), id);
  };
  for (const [file, body] of Object.entries(documents(v)))
    put(file, await git.writeBlob({ ...repo(dir), blob: Buffer.from(body) }));
  for (const s of v.samples) put("samples/" + s.file, s.oid);
  const entries = (name: string) =>
    [...groups.get(name)!].map(([path, oid]) => ({
      path,
      oid,
      mode: "100644",
      type: "blob" as const,
    }));
  const tree: Parameters<typeof git.writeTree>[0]["tree"] = entries("");
  for (const name of groups.keys())
    if (name)
      tree.push({
        path: name,
        mode: "040000",
        type: "tree",
        oid: await git.writeTree({ ...repo(dir), tree: entries(name) }),
      });
  return git.writeTree({ ...repo(dir), tree });
}
export async function origin(dir: string) {
  return (await git.listRemotes(repo(dir))).find((x) => x.remote === "origin")?.url;
}
export async function history(dir: string, ref: string) {
  return git.log({ ...repo(dir), ref });
}
export async function status(dir: string, full = true): Promise<Status> {
  await settings(dir);
  const r = repo(dir);
  const branch = (await git.currentBranch(r)) ?? "";
  const head = await resolve(dir);
  const branches = await git.listBranches(r),
    tags = await git.listTags(r);
  const remote = await origin(dir);
  if (remote && !/^https:\/\/github\.com\/[\w-]+\/[\w.-]+$/.test(remote))
    throw new Error("Use an HTTPS GitHub origin without embedded credentials.");
  const upstream = "refs/remotes/origin/" + branch;
  const tip = remote ? await optionalRef(dir, upstream) : undefined;
  const refs = [
    ...branches.map((b) => ["refs/heads/" + b, b]),
    ...tags.map((t) => ["refs/tags/" + t, "#" + t]),
    ...(remote
      ? (await git.listBranches({ ...r, remote: "origin" }))
          .filter((n) => n !== "HEAD")
          .map((b) => ["refs/remotes/origin/" + b, "origin/" + b])
      : []),
  ];
  const commits = new Map<string, Revision>();
  const visited = new Map<string, Set<string>>();
  async function log(id: string) {
    if (!visited.has(id)) {
      const ids = new Set<string>();
      for (const { oid, commit } of await history(dir, id)) {
        ids.add(oid);
        if (!commits.has(oid))
          commits.set(oid, {
            oid,
            parents: commit.parent,
            author: commit.author.name,
            time: commit.author.timestamp,
            title: commit.message.split("\n")[0],
            labels: [],
          });
      }
      visited.set(id, ids);
    }
    return visited.get(id)!;
  }
  const local = await log(head),
    incoming = tip ? await log(tip) : new Set<string>();
  if (full)
    for (const [ref, label] of refs) {
      const id = await resolve(dir, ref);
      await log(id);
      commits.get(id)?.labels.push(label);
    }
  const tracked = new Set(await git.listFiles(r));
  const rows = await git.statusMatrix({
    ...r,
    filter: (f) => allowed(f) && (!f.startsWith("samples/") || f === manifest || tracked.has(f)),
  });
  const changes = rows.filter(([, h, w, s]) => h !== w || h !== s).map(([f]) => f);
  let size = 0;

  for (const [file] of rows) {
    const info = await io.lstat(path.join(dir, file)).catch(() => null);
    size += info?.size ?? 0;
  }
  const busy = [
    "MERGE_HEAD",
    "rebase-merge",
    "rebase-apply",
    "index.lock",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "sequencer",
  ].find((f) => fs.existsSync(path.join(dir, ".git", f)));
  const blocked = busy
    ? "Finish the external Git operation first."
    : !branch
      ? "Check out a branch first."
      : (await staged(dir)).length
        ? "Commit or unstage external changes first."
        : undefined;
  // Emit children before their parents even when several commits share a timestamp.
  const children = new Set([...commits.values()].flatMap((c) => c.parents));
  const queue = [...commits.values()].filter((c) => !children.has(c.oid));
  const ordered: Revision[] = [];
  const counts = new Map<string, number>();
  for (const c of commits.values())
    for (const p of c.parents) counts.set(p, (counts.get(p) ?? 0) + 1);
  while (queue.length) {
    queue.sort((a, b) => a.time - b.time);
    const row = queue.pop()!;
    ordered.push(row);
    for (const p of row.parents) {
      counts.set(p, counts.get(p)! - 1);
      if (!counts.get(p) && commits.has(p)) queue.push(commits.get(p)!);
    }
  }
  return {
    head,
    branch,
    branches,
    tags,
    remote,
    changes,
    size,
    blocked,
    baseline: full ? (await readVersion(dir, head)).tracks : undefined,
    external: await changedOutside(dir),
    outgoing: [...local].filter((id) => !incoming.has(id)),
    history: full ? ordered : [],
    ahead: [...local].filter((x) => !incoming.has(x)).length,
    behind: [...incoming].filter((x) => !local.has(x)).length,
  };
}
export function describe(a: Version | undefined, b: Version) {
  const changes: string[] = [];
  if (json(a?.project) !== json(b.project)) changes.push("Project settings");
  for (const t of b.tracks) {
    const old = a?.tracks.find((x) => x.id === t.id);
    if (!old) {
      changes.push("Added " + t.title);
      continue;
    }
    for (const [key, value] of Object.entries(t)) {
      if (key === "layers" || json(value) === json(old[key as keyof typeof old])) continue;
      changes.push(t.title + " · " + key + (typeof value === "object" ? "" : " → " + value));
    }
    for (const l of t.layers) {
      const prev = old.layers.find((x) => x.id === l.id);
      const fields = Object.keys(l).filter(
        (k) => json(l[k as keyof typeof l]) !== json(prev?.[k as keyof typeof l]),
      );
      if (fields.length)
        changes.push(t.title + " / " + l.name + " · " + (prev ? fields.join(", ") : "Added layer"));
    }
    for (const l of old.layers)
      if (!t.layers.some((x) => x.id === l.id)) changes.push(t.title + " · Removed " + l.name);
  }
  for (const t of a?.tracks ?? [])
    if (!b.tracks.some((x) => x.id === t.id)) changes.push("Removed " + t.title);
  if (json(a?.samples) !== json(b.samples)) changes.push("Sample library");
  if (json(a?.patterns) !== json(b.patterns)) changes.push("Pattern library");
  return changes;
}
export async function detail(dir: string, oid: string): Promise<Detail> {
  const v = await readVersion(dir, oid);
  const { commit } = await git.readCommit({ ...repo(dir), oid });
  const parent = commit.parent[0] ? await readVersion(dir, commit.parent[0]) : undefined;
  const old = parent ? documents(parent) : {},
    next = documents(v);
  return {
    tracks: v.tracks,
    merged: commit.parent.length > 1,
    changes: describe(parent, v),
    files: [...new Set([...Object.keys(old), ...Object.keys(next)])].filter(
      (f) => old[f] !== next[f],
    ),
  };
}

async function move(dir: string, target: string, previous: string, branch: string) {
  const r = repo(dir);
  await readVersion(dir, target, !!(await origin(dir)));
  if ((await resolve(dir)) !== previous || (await git.currentBranch(r)) !== branch)
    throw new Error("Branch changed. Refresh before continuing.");
  for (const folder of ["tracks", "samples", "patterns"]) {
    const info = await io.lstat(path.join(dir, folder)).catch(() => null);
    if (info && !info.isDirectory()) throw new Error("Unsafe project folder");
  }
  await git.checkout({ ...r, ref: target, noUpdateHead: true });
  try {
    await git.writeRef({ ...r, ref: "refs/heads/" + branch, value: target, force: true });
  } catch (error) {
    await git.checkout({ ...r, ref: previous, noUpdateHead: true });
    throw error;
  }
}
export function validRef(name: string) {
  if (
    !/^[a-zA-Z0-9_][a-zA-Z0-9._/-]*$/.test(name) ||
    name.includes("..") ||
    name
      .split("/")
      .some(
        (part) => !part || part.startsWith(".") || part.endsWith(".") || part.endsWith(".lock"),
      ) ||
    name === "HEAD"
  )
    throw new Error("Choose a valid Git name.");
  return name;
}
export async function apply(dir: string, action: Apply): Promise<Outcome> {
  const { op, ref, head, choices } = action;
  const r = repo(dir),
    s = await status(dir, false);
  if (s.blocked) throw new Error(s.blocked);
  if (s.head !== head) throw new Error("History changed. Refresh and try again.");
  if (op === "tag") {
    if (!action.track || !/^[a-f0-9]{40}$/.test(action.track))
      throw new Error("Select a revision.");
    await git.tag({ ...r, ref: validRef(ref), object: action.track });
    return { message: "Tag created" };
  }
  if (op === "delete") {
    if (!s.branches.includes(ref) || ref === s.branch || ref === "main")
      throw new Error("Cannot delete this branch.");
    const target = await resolve(dir, "refs/heads/" + ref);
    if (target !== head && !(await git.isDescendent({ ...r, oid: head, ancestor: target })))
      throw new Error("Merge this branch before deleting it.");
    await git.deleteBranch({ ...r, ref });
    return { message: "Branch deleted" };
  }
  if (s.changes.length) throw new Error("Save and commit your changes first.");
  if (op === "branch") {
    await git.branch({ ...r, ref: validRef(ref), checkout: true });
    return { message: "Created " + ref };
  }
  if (op === "switch") {
    if (!s.branches.includes(ref)) throw new Error("Unknown branch");
    await readVersion(dir, await resolve(dir, "refs/heads/" + ref), !!s.remote);
    await git.checkout({ ...r, ref: "refs/heads/" + ref });
    return { message: "Switched to " + ref };
  }
  const merge = op === "merge" || op === "pull";
  const source =
    op === "pull"
      ? "refs/remotes/origin/" + s.branch
      : op === "merge"
        ? "refs/heads/" + validRef(ref)
        : ref;
  if (!merge && !/^[a-f0-9]{40}$/.test(source)) throw new Error("Select a revision.");
  const target = await resolve(dir, source);
  if (action.incoming && action.incoming !== target)
    throw new Error("Incoming changes have moved. Start the merge again.");
  const local = await readVersion(dir, head),
    theirs = await readVersion(dir, target, !!s.remote);
  let next = theirs;
  let message = "Restore " + target.slice(0, 7);
  if (op === "track") {
    const track = theirs.tracks.find((t) => t.id === action.track);
    if (!track) throw new Error("Track not found.");
    next = structuredClone(local);
    next.tracks = next.tracks.filter((t) => t.id !== track.id).concat(track);
    for (const pattern of theirs.patterns.filter((p) =>
      track.layers.some((l) => l.patternName === p.name),
    )) {
      const old = local.patterns.find((p) => p.id === pattern.id);
      if (!old) next.patterns.push(pattern);
    }
    const text = JSON.stringify(track).split(/[^\w-]+/);
    const conflicts = [];
    for (const sample of theirs.samples.filter((x) => text.includes(x.id))) {
      const old = local.samples.find((x) => x.id === sample.id);
      const key = "samples/" + sample.id;
      if (old && json(old) !== json(sample)) {
        if (!choices?.[key]) conflicts.push({ key, mine: old, incoming: sample, both: false });
        if (choices?.[key] !== "incoming") continue;
      }
      next.samples = next.samples.filter((x) => x.id !== sample.id).concat(sample);
    }
    if (conflicts.length) return { conflicts, incoming: target };
    if (track.groupId && !next.project.groups.some((x) => x.id === track.groupId)) {
      const group = theirs.project.groups.find((x) => x.id === track.groupId);
      if (group) next.project.groups.push(group);
    }
    message = "Restore " + track.title;
  } else if (merge || op === "undo") {
    let base: Version;
    if (merge) {
      const [ancestor] = await git.findMergeBase({ ...r, oids: [head, target] });
      if (!ancestor) throw new Error("Unrelated histories. Use Add from GitHub in a fresh folder.");
      if (ancestor === target) return { message: "Already up to date" };
      if (ancestor === head) {
        await move(dir, target, head, s.branch);
        return { message: "Updated " + s.branch };
      }
      base = await readVersion(dir, ancestor);
      message = "Merge " + source.replace(/^refs\/(heads|remotes)\//, "") + " into " + s.branch;
    } else {
      const { commit } = await git.readCommit({ ...r, oid: target });
      if (commit.parent.length < 2) throw new Error("Select a merge commit.");
      base = theirs;
      next = await readVersion(dir, commit.parent[0]);
      message = "Undo merge " + target.slice(0, 7);
    }
    const result = mergeVersions(base, local, next, choices);
    if (result.conflicts.length)
      return {
        conflicts: result.conflicts,
        incoming: target,
        mine: local.tracks,
        theirs: next.tracks,
      };
    next = result.version;
  } else if (op !== "restore") throw new Error("Unknown action");
  next.tracks.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const tree = await treeFor(dir, next);
  if (!merge && tree === (await git.readCommit({ ...r, oid: head })).commit.tree)
    return { message: "Already up to date" };
  const id = await git.commit({
    ...r,
    tree,
    parent: merge ? [head, target] : [head],
    noUpdateBranch: true,
    author: (await settings(dir)).author,
    message,
  });
  await move(dir, id, head, s.branch);
  return { message };
}
