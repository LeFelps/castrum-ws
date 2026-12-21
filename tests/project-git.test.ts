import { afterEach, beforeEach, expect, it, vi } from "vitest";
import isoGit from "isomorphic-git";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { canEnableGit, commitProject, recentProjectGit } from "../electron/services/project-git";
import {
  createProjectOnDisk,
  loadProjectFromDisk,
  saveTrackFile,
  saveProjectConfig,
  deleteTrackFile,
  importCustomSample,
  removeCustomSample,
} from "../electron/services/project-storage";

let dir: string;
const author = { name: "Test", email: "test@example.org" };
const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "castrum-git-"));
  await createProjectOnDisk(dir, { name: "Test" });
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

it("creates a portable main branch and commits changes once", async () => {
  const { project, tracks } = await loadProjectFromDisk(dir);
  project.export.targetDir = path.join(dir, "private");
  await saveProjectConfig(dir, project);
  await fs.writeFile(path.join(dir, "secret"), "private");
  await fs.writeFile(path.join(dir, "README.md"), "manual");
  expect((await commitProject(dir, author)).branch).toBe("main");
  expect(git("show", "HEAD:castrum-project.json")).not.toContain("private");
  expect((await loadProjectFromDisk(dir)).project.export.targetDir).toBe(project.export.targetDir);
  expect(git("show", "HEAD:README.md")).toContain("manual");
  expect(git("ls-files")).not.toContain("secret");
  await commitProject(dir);
  expect(git("rev-list", "--count", "HEAD")).toBe("1");
  await saveTrackFile(dir, { ...tracks[0], bpm: 140 });
  await commitProject(dir);
  expect(git("log", "-1", "--format=%s")).toContain(tracks[0].title);
  await deleteTrackFile(dir, tracks[0].id);
  await commitProject(dir);
  expect(git("ls-files", "tracks")).toBe("");
  expect(git("rev-list", "--count", "HEAD")).toBe("3");
  git("fsck");
});

it("preserves external staging and allows retry", async () => {
  await commitProject(dir, author);
  await fs.writeFile(path.join(dir, "secret"), "private");
  git("add", "secret");
  await expect(commitProject(dir)).rejects.toThrow(/staged/);
  expect(git("diff", "--cached", "--name-only")).toBe("secret");
  git("reset", "HEAD", "secret");
  await commitProject(dir);
  expect(git("rev-list", "--count", "HEAD")).toBe("1");
});

it("tracks only referenced audio, shares identical bytes and preserves deleted history", async () => {
  const source = path.join(dir, "raw.wav");
  await fs.writeFile(source, "test audio");
  await fs.writeFile(path.join(dir, "samples", "other.wav"), "private");
  await commitProject(dir, author);
  await importCustomSample(dir, source, { id: "kick", kind: "oneshot" });
  const { samples } = await importCustomSample(dir, source, { id: "bass", kind: "oneshot" });
  expect(samples[0].file).toBe(samples[1].file);
  const file = "samples/" + samples[0].file;
  await commitProject(dir);
  expect(git("ls-files", "*.wav")).toBe(file);
  await removeCustomSample(dir, "kick");
  await commitProject(dir);
  expect(git("show", "HEAD:" + file)).toBe("test audio");
  await removeCustomSample(dir, "bass");
  await commitProject(dir);
  expect(git("ls-files", "*.wav")).toBe("");
  expect(git("show", "HEAD~1:" + file)).toBe("test audio");
});

it("refuses existing or enclosing repositories and fails before initializing unsafe projects", async () => {
  await fs.writeFile(path.join(dir, "samples/manifest.json"), "invalid");
  await expect(commitProject(dir, author)).rejects.toThrow();
  await expect(fs.stat(path.join(dir, ".git"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await canEnableGit(dir)).toBe(true);
  git("init", "--quiet");
  const nested = path.join(dir, "nested");
  await createProjectOnDisk(nested, { name: "nested" });
  for (const root of [dir, nested]) {
    expect(await canEnableGit(root)).toBe(false);
    await expect(commitProject(root, author)).rejects.toThrow(/inside a Git/);
  }
});

it("can retry failed saves after an external Git operation", async () => {
  await commitProject(dir, author);
  const { tracks } = await loadProjectFromDisk(dir);
  await saveTrackFile(dir, { ...tracks[0], title: "Revised" });
  const marker = path.join(dir, ".git", "MERGE_HEAD");
  await fs.writeFile(marker, git("rev-parse", "HEAD"));
  await expect(commitProject(dir)).rejects.toThrow(/external Git operation/);
  await fs.unlink(marker);
  await commitProject(dir);
  expect(git("log", "-1", "--format=%s")).toContain("Revised");
});

it("restores the index after a commit error and retries without losing edits", async () => {
  await commitProject(dir, author);
  const { tracks } = await loadProjectFromDisk(dir);
  await saveTrackFile(dir, { ...tracks[0], title: "Saved locally" });
  const failure = vi.spyOn(isoGit, "commit").mockRejectedValueOnce(new Error("write failed"));
  try {
    await expect(commitProject(dir)).rejects.toThrow("write failed");
  } finally {
    failure.mockRestore();
  }
  expect(git("diff", "--cached", "--name-only")).toBe("");
  expect(git("diff", "--name-only")).toContain("tracks/");
  await commitProject(dir);
  expect(git("log", "-1", "--format=%s")).toContain("Saved locally");
});

it("saves an empty project after Git omits its empty tracks folder", async () => {
  await deleteTrackFile(dir, "untitled_track");
  await commitProject(dir, author);
  await fs.rmdir(path.join(dir, "tracks"));
  const { project } = await loadProjectFromDisk(dir);
  await saveProjectConfig(dir, { ...project, name: "Empty project" });
  await commitProject(dir);
  expect(git("show", "HEAD:castrum-project.json")).toContain("Empty project");
});

it("identifies versioned recent projects even without Castrum metadata", async () => {
  expect(await recentProjectGit(dir)).toBeUndefined();
  expect(await recentProjectGit(path.join(dir, "missing"))).toBeUndefined();
  await commitProject(dir, author);
  expect(await recentProjectGit(dir)).toBe("castrum");
  expect(await recentProjectGit(path.join(dir, "tracks"))).toBe("external");
  await fs.unlink(path.join(dir, ".git", "castrum.json"));
  expect(await recentProjectGit(dir)).toBe("external");
});
