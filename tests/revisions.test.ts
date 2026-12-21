import { beforeEach, afterEach, expect, it } from "vitest";
import io from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  createProjectOnDisk,
  loadProjectFromDisk,
  saveTrackFile,
  importCustomSample,
  removeCustomSample,
} from "../electron/services/project-storage";
import { commitProject } from "../electron/services/project-git";
import { apply, status, resolve, detail } from "../electron/services/revisions";
import type { Operation } from "../src/types/source-control";
let dir: string, initial: string;
const author = { name: "Alice", email: "alice@example.org" };
beforeEach(async () => {
  dir = await io.mkdtemp(path.join(os.tmpdir(), "castrum-revisions-"));
  await createProjectOnDisk(dir, { name: "Test" });
  await commitProject(dir, author);
  initial = await resolve(dir);
});
afterEach(async () => {
  await io.rm(dir, { recursive: true, force: true });
});
const track = async () => (await loadProjectFromDisk(dir)).tracks[0];
async function edit(bpm: number, title?: string) {
  const t = await track();
  await saveTrackFile(dir, { ...t, bpm, title: title ?? t.title });
  await commitProject(dir);
}
async function act(op: Operation, ref: string) {
  return apply(dir, { op, ref, head: await resolve(dir) });
}
it("merges independent edits, preserves both parents and undoes the merge", async () => {
  await act("branch", "bass");
  await edit(132, "New");
  await act("switch", "main");
  expect((await track()).title).not.toBe("New");
  await edit(145);
  await act("merge", "bass");
  expect(await track()).toMatchObject({ title: "New", bpm: 145 });
  const head = await resolve(dir);
  expect((await status(dir)).history[0].parents).toHaveLength(2);
  await act("undo", head);
  expect((await track()).title).not.toBe("New");
  await act("delete", "bass");
  execFileSync("git", ["fsck"], { cwd: dir });
});
it("leaves the worktree untouched on conflicts, supports retry, tags and restores", async () => {
  await act("branch", "fast");
  await edit(150);
  await act("switch", "main");
  await edit(140);
  const head = await resolve(dir);
  const { conflicts } = await act("merge", "fast");
  expect(conflicts?.[0].key).toBe("tracks/untitled_track/bpm");
  expect((await track()).bpm).toBe(140);
  await apply(dir, {
    op: "merge",
    ref: "fast",
    head,
    choices: { "tracks/untitled_track/bpm": "incoming" },
  });
  expect((await track()).bpm).toBe(150);
  await apply(dir, { op: "tag", ref: "demo", head: await resolve(dir), track: initial });
  expect((await status(dir)).tags).toContain("demo");
  await act("restore", initial);
  expect((await track()).bpm).toBe(132);
});
it("restores a track with deleted audio", async () => {
  const source = path.join(dir, "source.wav");
  await io.writeFile(source, "sound");
  await importCustomSample(dir, source, { kind: "oneshot", id: "mykick" });
  const t = await track();
  t.layers[1].pattern = "mykick";
  await saveTrackFile(dir, t);
  await commitProject(dir);
  const head = await resolve(dir);
  expect((await detail(dir, head)).tracks[0].layers[1].pattern).toBe("mykick");
  t.layers[1].pattern = "bd";
  await saveTrackFile(dir, t);
  await removeCustomSample(dir, "mykick");
  await commitProject(dir);
  await apply(dir, { op: "track", ref: head, track: t.id, head: await resolve(dir) });
  const sample = (await loadProjectFromDisk(dir)).samples.samples[0];
  expect(await io.readFile(path.join(dir, "samples", sample.file), "utf8")).toBe("sound");
});

it("keeps both conflicting layers with stable unique IDs", async () => {
  await act("branch", "synth");
  const a = await track();
  a.layers[0].gain = 0.2;
  await saveTrackFile(dir, a);
  await commitProject(dir);
  await act("switch", "main");
  const b = await track();
  b.layers[0].gain = 0.3;
  await saveTrackFile(dir, b);
  await commitProject(dir);
  const key = "tracks/" + b.id + "/layers/" + b.layers[0].id;
  const outcome = await act("merge", "synth");
  expect(outcome.conflicts?.[0].key).toBe(key + "/gain");
  await apply(dir, {
    op: "merge",
    ref: "synth",
    head: await resolve(dir),
    choices: { [key + "/gain"]: "mine", [key]: "both" },
  });
  const { layers } = await track();
  expect(layers.slice(0, 2).map((x) => x.gain)).toEqual([0.3, 0.2]);
  expect(layers[0].id).not.toEqual(layers[1].id);
});

it("detects outside changes and refuses to overwrite them", async () => {
  const { insideProject, remember } = await import("../electron/services/worktree");
  await remember(dir);
  await saveTrackFile(dir, { ...(await track()), bpm: 180 });
  expect((await status(dir)).external).toBe(true);
  await expect(
    insideProject(dir, async () => {
      throw new Error("unexpected write");
    }),
  ).rejects.toThrow(/changed on disk/);
  await remember(dir);
  expect((await status(dir)).external).toBe(false);
});

it("fast-forwards clean branches and prevents deleting unmerged work", async () => {
  await act("branch", "idea");
  await edit(122);
  await act("switch", "main");
  await expect(act("delete", "idea")).rejects.toThrow(/Merge/);
  await act("merge", "idea");
  expect((await track()).bpm).toBe(122);
});

it("remaps incoming sample collisions and leaves local references intact", async () => {
  const source = path.join(dir, "source.wav");
  await act("branch", "incoming");
  await io.writeFile(source, "other");
  await importCustomSample(dir, source, { id: "kick", kind: "oneshot" });
  const a = await track();
  a.layers[1].pattern = "kick*2";
  await saveTrackFile(dir, a);
  await commitProject(dir);
  await act("switch", "main");
  await io.writeFile(source, "local");
  await importCustomSample(dir, source, { id: "kick", kind: "oneshot" });
  const b = await track();
  b.layers[0].pattern = "kick";
  await saveTrackFile(dir, b);
  await commitProject(dir);
  expect((await act("merge", "incoming")).conflicts?.[0].key).toBe("samples/kick");
  const result = await apply(dir, {
    op: "merge",
    ref: "incoming",
    head: await resolve(dir),
    choices: { "samples/kick": "both" },
  });
  expect(result.conflicts).toBeUndefined();
  const project = await loadProjectFromDisk(dir);
  expect(project.samples.samples.map((s) => s.id).sort()).toEqual(["kick", "kick_incoming"]);
  expect(project.tracks[0].layers.map((l) => l.pattern)).toEqual(["kick", "kick_incoming*2"]);
});

it("does not overwrite an uncommitted change during branch switches", async () => {
  await act("branch", "idea");
  await edit(122);
  await act("switch", "main");
  await saveTrackFile(dir, { ...(await track()), bpm: 148 });
  await expect(act("switch", "idea")).rejects.toThrow(/Save and commit/);
  expect((await track()).bpm).toBe(148);
});

it("requires retaining a sample when another branch starts using it", async () => {
  const source = path.join(dir, "tom.wav");
  await io.writeFile(source, "audio");
  await importCustomSample(dir, source, { id: "tom", kind: "oneshot" });
  await commitProject(dir);
  await act("branch", "drums");
  const t = await track();
  t.layers[1].pattern = "tom*2";
  await saveTrackFile(dir, t);
  await commitProject(dir);
  await act("switch", "main");
  await removeCustomSample(dir, "tom");
  await commitProject(dir);
  const head = await resolve(dir);
  expect((await act("merge", "drums")).conflicts?.[0].key).toBe("samples/tom");
  const deletion = await apply(dir, {
    op: "merge",
    ref: "drums",
    head,
    choices: { "samples/tom": "mine" },
  });
  expect(deletion.conflicts?.[0].requiredBy).toBe(t.title);
  expect(await resolve(dir)).toBe(head);
  await apply(dir, { op: "merge", ref: "drums", head, choices: { "samples/tom": "incoming" } });
  expect((await loadProjectFromDisk(dir)).samples.samples[0].id).toBe("tom");
  expect((await track()).layers[1].pattern).toBe("tom*2");
});
