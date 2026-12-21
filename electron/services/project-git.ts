import { insideProject } from "./worktree";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import git from "isomorphic-git";
import type { GitAuthor, GitState } from "../../src/types/project";
import { parseSamplesManifestJson, savedCustomPatternSchema } from "../../src/types/schemas";
import { atomicWriteJson, loadProjectFromDisk, saveProjectConfig } from "./project-storage";

const io = fs.promises;
const running = new Map<string, Promise<unknown>>();

export async function projectWrite<T>(dir: string, action: () => Promise<T>): Promise<T> {
  const key = path.resolve(dir);
  const pending = (running.get(key) ?? Promise.resolve()).then(action, action);
  running.set(key, pending);
  try {
    return await pending;
  } finally {
    if (running.get(key) === pending) running.delete(key);
  }
}

export function projectEdit<T>(dir: string, action: () => Promise<T>) {
  return projectWrite(dir, () => insideProject(dir, action));
}

async function stat(file: string) {
  try {
    return await io.lstat(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function canEnableGit(dir: string): Promise<boolean> {
  for (let parent = await io.realpath(dir); ; parent = path.dirname(parent)) {
    if (await stat(path.join(parent, ".git"))) return false;
    if (parent === path.dirname(parent)) return true;
  }
}

export async function recentProjectGit(dir: string) {
  try {
    if (await canEnableGit(dir)) return undefined;
    if (!(await stat(path.join(dir, ".git")))?.isDirectory()) return "external" as const;
    const settings = await stat(path.join(dir, ".git", "castrum.json"));
    return settings?.isFile() ? "castrum" as const : "external" as const;
  } catch {
    // A recent project may have moved or be on an unmounted drive.
    return undefined;
  }
}

async function checkRoot(dir: string) {
  if (!(await canEnableGit(dir))) {
    throw new Error("Already inside a Git repository. Choose a standalone project folder.");
  }
}

export async function gitIdentity(dir: string): Promise<GitAuthor> {
  await checkRoot(dir);
  const config = path.join(os.homedir(), ".gitconfig");
  // Read simple global defaults without invoking a system Git executable.
  const contents = await io.readFile(config, "utf8").catch(() => "");
  const author = { name: "", email: "" };
  let user = false;
  for (const line of contents.split(/\r?\n/)) {
    if (line.trimStart().startsWith("[")) user = /^\s*\[user\]/i.test(line);
    const field = user && line.match(/^\s*(name|email)\s*=\s*(.+?)\s*$/i);
    if (field) author[field[1].toLowerCase() as keyof GitAuthor] = field[2].replace(/^"|"$/g, "");
  }
  return author;
}

export async function staged(dir: string): Promise<string[]> {
  // Compare HEAD to the index without scanning untracked project files.
  const changes = await git.walk({
    fs,
    dir,
    trees: [git.TREE({ ref: "HEAD" }), git.STAGE()],
    map: async (file, [head, index]) => {
      if (file === "." || (await head?.type()) === "tree" || (await index?.type()) === "tree")
        return;
      if (
        (await head?.oid()) !== (await index?.oid()) ||
        (await head?.mode()) !== (await index?.mode())
      )
        return file;
    },
  });
  return changes ?? [];
}

async function managedText(file: string, start: string, end: string, content: string) {
  const old = (await stat(file)) ? await io.readFile(file, "utf8") : "";
  const block = [start, content, end].join("\n");
  const i = old.indexOf(start);
  const j = old.indexOf(end);
  if (i < 0 !== j < 0 || j < i) throw new Error("Check Castrum markers in " + file);
  const next =
    i < 0
      ? old + (old ? "\n" : "") + block + "\n"
      : old.slice(0, i) + block + old.slice(j + end.length);
  if (old !== next) await io.writeFile(file, next);
}

const manifest = "samples/manifest.json";
const library = "patterns/library.json";
const config = "castrum-project.json";

function samplePaths(data: unknown) {
  return parseSamplesManifestJson(data).samples.map(({ file }) => {
    if (!/^[\w.-]+\.(wav|ogg)$/i.test(file)) throw new Error("Invalid sample filename: " + file);
    return "samples/" + file;
  });
}

async function snapshot(dir: string) {
  const files = new Set([config, manifest, library, "README.md", ".gitignore"]);
  for (const name of [...files, "tracks", "patterns", "samples"]) {
    if ((await stat(path.join(dir, name)))?.isSymbolicLink())
      throw new Error("Unexpected link: " + name);
  }
  const loaded = await loadProjectFromDisk(dir);
  const { project, tracks } = loaded;
  savedCustomPatternSchema
    .array()
    .parse(JSON.parse(await io.readFile(path.join(dir, library), "utf8")));
  const audio = samplePaths(JSON.parse(await io.readFile(path.join(dir, manifest), "utf8")));
  for (const file of audio) files.add(file);
  const trackFiles = await io.readdir(path.join(dir, "tracks")).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return [];
  });
  for (const file of trackFiles) {
    if (file.endsWith(".track.json")) files.add("tracks/" + file);
  }
  const warnings: string[] = [];
  for (const file of files) {
    if (file === "README.md" || file === ".gitignore") continue;
    const info = await stat(path.join(dir, file));
    if (!info?.isFile()) throw new Error("Missing or unsafe project file: " + file);
    if (info.size > 100 * 1024 ** 2)
      throw new Error(file + " exceeds 100 MiB. Use a smaller file before committing.");
    if (info.size > 10_000_000) warnings.push(file);
  }
  return { project, tracks, files, warnings };
}

export async function commitProject(dir: string, author?: GitAuthor): Promise<GitState> {
  dir = await io.realpath(dir);
  const repo = { fs, dir };
  const gitdir = path.join(dir, ".git");
  const settings = path.join(gitdir, "castrum.json");
  if (author) {
    await checkRoot(dir);
    if (
      !author.name?.trim() ||
      !/^\S+@\S+$/.test(author.email) ||
      /[<>\r\n]/.test(author.name + author.email)
    ) {
      throw new Error("Enter a Git author name and email.");
    }
  } else if (!(await stat(gitdir))?.isDirectory() || !(await stat(settings))?.isFile()) {
    throw new Error("Git is not enabled for this project.");
  }
  const { project, tracks, files, warnings } = await snapshot(dir);
  if (author) {
    await git.init({ ...repo, defaultBranch: "main" });
    await atomicWriteJson(settings, { author });
  }
  for (const marker of [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "rebase-apply",
    "rebase-merge",
    "sequencer",
  ]) {
    if (await stat(path.join(gitdir, marker)))
      throw new Error("Finish the external Git operation first.");
  }
  const branch = await git.currentBranch(repo);
  if (!branch) throw new Error("Check out a branch before saving.");
  const lock = path.join(gitdir, "index.lock");
  const index = path.join(gitdir, "index");
  const handle = await io.open(lock, "wx").catch((error) => {
    if (error.code === "EEXIST")
      throw new Error("The Git index is locked. Finish other Git operations before retrying.");
    throw error;
  });
  try {
    const previous = (await stat(index)) ? await io.readFile(index) : null;
    const head = await git.resolveRef({ ...repo, ref: "HEAD" }).catch((error) => {
      if (error instanceof git.Errors.NotFoundError) return null;
      throw error;
    });
    if (head ? (await staged(dir)).length : (await git.listFiles(repo)).length) {
      throw new Error("External changes are staged. Commit or unstage them before retrying.");
    }
    const old = head ? await git.listFiles({ ...repo, ref: head }) : [];
    const managed = new Set(old.filter((file) => /^tracks\/[^/]+\.track\.json$/.test(file)));
    if (head && old.includes(manifest)) {
      const { blob } = await git.readBlob({ ...repo, oid: head, filepath: manifest });
      for (const file of samplePaths(JSON.parse(Buffer.from(blob).toString()))) managed.add(file);
    }
    const local = JSON.parse(await io.readFile(settings, "utf8"));
    const raw = JSON.parse(await io.readFile(path.join(dir, config), "utf8"));
    const exportPath = raw.export?.targetDir ?? "./exports";
    if (
      author ||
      !project.metadata?.minimumCastrumVersion ||
      path.win32.isAbsolute(exportPath) ||
      exportPath.split(/[\\/]/).includes("..")
    )
      await saveProjectConfig(dir, project);
    const clean = (s: string) => s.replace(/[<>]/g, "").replace(/[\r\n]+/g, " ");
    await managedText(
      path.join(dir, "README.md"),
      "<!-- castrum:start -->",
      "<!-- castrum:end -->",
      [
        "# " + clean(project.name),
        "",
        clean(project.description),
        "",
        ...tracks.map(
          (t) => "- " + clean(t.title) + " · " + t.bpm + " BPM · " + clean(t.musicalKey),
        ),
        "",
        "Open this folder in Castrum WS.",
      ].join("\n"),
    );
    await managedText(
      path.join(dir, ".gitignore"),
      "# castrum:start",
      "# castrum:end",
      "/.castrum-cache/\n/exports/\n*.tmp",
    );
    try {
      for (const filepath of managed)
        if (!files.has(filepath)) await git.remove({ ...repo, filepath });
      await git.add({ ...repo, filepath: [...files], force: true, parallel: false });
      const changed = head ? await staged(dir) : [...files];
      if (!changed.length) return { branch, message: "Already up to date" };
      const names = changed
        .filter((f) => f.startsWith("tracks/"))
        .map(
          (file) =>
            tracks.find((t) => file === "tracks/" + t.id + ".track.json")?.title ??
            file.slice(7, -11),
        );
      if (changed.includes(config)) names.push("project settings");
      if (changed.includes(library)) names.push("patterns");
      if (changed.some((f) => f.startsWith("samples/"))) names.push("samples");
      const message = head
        ? "Update " + (names.join(", ") || "project files")
        : "Initialize " + project.name;
      const oid = await git.commit({
        ...repo,
        author: local.author,
        message: clean(message).slice(0, 160),
      });
      return { branch, message: "Committed " + oid.slice(0, 7), warnings };
    } catch (error) {
      if (previous) await io.writeFile(index, previous);
      else await io.rm(index, { force: true });
      throw error;
    }
  } finally {
    await handle.close();
    await io.unlink(lock);
  }
}
