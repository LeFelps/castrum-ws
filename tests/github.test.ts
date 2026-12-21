import { expect, it, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import http from "isomorphic-git/http/node";
import { GitHub, projectName } from "../electron/services/github";
import { status, apply, resolve } from "../electron/services/revisions";
import {
  createProjectOnDisk,
  loadProjectFromDisk,
  saveTrackFile,
} from "../electron/services/project-storage";
import { commitProject } from "../electron/services/project-git";

let root: string, dir: string, hub: GitHub;
let token: string | undefined;
let org = false,
  denied = false;
const response = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), { status });
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "castrum-gh-"));
  dir = path.join(root, "studio");
  await fs.mkdir(path.join(root, "alice"));
  const remote = path.join(root, "alice", "music.git");
  const run = (...args: string[]) => execFileSync("git", args, { cwd: root });
  run("init", "--bare", "-q", "--initial-branch=main", remote);
  run("-C", remote, "config", "http.receivepack", "true");
  // Feed Git's actual smart HTTP server through a local pipe, without opening a network listener.
  vi.spyOn(http, "request").mockImplementation(async (req) => {
    const url = new URL(req.url);
    expect(url.hostname).toBe("github.com");
    const buffers: Uint8Array[] = [];
    if (req.body) for await (const buf of req.body) buffers.push(buf);
    const data = Buffer.concat(buffers);
    const out = execFileSync("git", ["http-backend"], {
      cwd: root,
      input: data,
      env: {
        ...process.env,
        GIT_PROJECT_ROOT: root,
        GIT_HTTP_EXPORT_ALL: "1",
        PATH_INFO: url.pathname,
        REQUEST_METHOD: req.method ?? "GET",
        QUERY_STRING: url.search.slice(1),
        CONTENT_TYPE: req.headers?.["content-type"] ?? req.headers?.["Content-Type"] ?? "",
        CONTENT_LENGTH: String(data.length),
        REMOTE_USER: "alice",
      },
    });
    const end = out.indexOf("\r\n\r\n");
    const headers = Object.fromEntries(
      out
        .subarray(0, end)
        .toString()
        .split("\r\n")
        .map((line) => {
          const [key, ...rest] = line.split(": ");
          return [key.toLowerCase(), rest.join(": ")];
        }),
    );
    return {
      url: req.url,
      method: req.method ?? "GET",
      statusCode: 200,
      statusMessage: "OK",
      headers,
      body: (async function* () {
        yield out.subarray(end + 4);
      })(),
    };
  });
  org = false;
  denied = false;
  token = "fake";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("device/code"))
        return response({
          device_code: "private",
          user_code: "ABCD",
          expires_in: 600,
          interval: 5,
        });
      if (url.endsWith("access_token")) return response({ access_token: "test-access" });
      if (denied) return response({}, 401);
      if (url.endsWith("/user")) return response({ login: "alice" });
      return response({
        private: true,
        full_name: "alice/music",
        permissions: { push: true, admin: true },
        owner: { type: org ? "Organization" : "User" },
        default_branch: "main",
      });
    }),
  );
  hub = new GitHub({
    load: async () => token,
    save: async (t) => {
      token = t;
      return true;
    },
  });
  await createProjectOnDisk(dir, { name: "Music" });
  await commitProject(dir, { name: "Alice", email: "alice@example.org" });
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await fs.rm(root, { recursive: true, force: true });
});
it("publishes to a private origin, clones, diverges, merges, publishes manually and fast-forwards", async () => {
  await hub.run({ dir, action: "create", value: "alice/music", head: await resolve(dir) });
  expect((await status(dir)).ahead).toBe(0);
  const second = (
    await hub.run({ action: "clone", dir: root, value: "https://github.com/alice/music" })
  ).dir!;
  const t = (await loadProjectFromDisk(second)).tracks[0];
  await saveTrackFile(second, { ...t, bpm: 150 });
  await commitProject(second);
  await saveTrackFile(dir, { ...t, title: "Alice" });
  await commitProject(dir);
  await hub.run({ dir, action: "push", head: await resolve(dir) });
  await expect(
    hub.run({ dir: second, action: "push", head: await resolve(second) }),
  ).rejects.toThrow();
  await hub.run({ dir: second, action: "fetch" });
  expect(await status(second)).toMatchObject({ ahead: 1, behind: 1 });
  await apply(second, { op: "pull", ref: "", head: await resolve(second) });
  expect((await loadProjectFromDisk(second)).tracks[0]).toMatchObject({ title: "Alice", bpm: 150 });
  expect((await status(second)).ahead).toBe(2);
  await hub.run({ dir: second, action: "push", head: await resolve(second) });
  await hub.run({ dir, action: "fetch" });
  await apply(dir, { op: "pull", ref: "", head: await resolve(dir) });
  expect(await resolve(dir)).toBe(await resolve(second));
  await hub.run({ dir, action: "disconnect" });
  expect((await status(dir)).remote).toBeUndefined();
}, 15000);
it("does not expose device secrets or persist expired credentials", async () => {
  token = undefined;
  expect(await hub.run({ action: "signin", value: "client" })).toEqual({
    code: "ABCD",
    interval: 5,
  });
  expect((await hub.run({ action: "poll" })).login).toBe("alice");
  expect(token).toBe("test-access");
  denied = true;
  await expect(hub.run({ action: "clone", dir: root, value: "alice/music" })).rejects.toThrow(
    /expired/,
  );
  expect(token).toBeUndefined();
  expect(() => projectName("https://elsewhere.org/alice/music")).toThrow();
});
it("never escalates a viewer to editor on personal projects", async () => {
  await hub.run({ dir, action: "connect", value: "alice/music" });
  await expect(hub.run({ dir, action: "invite", value: "bob", viewer: true })).rejects.toThrow(
    /editors/,
  );
  org = true;
  await hub.run({ dir, action: "invite", value: "bob", viewer: true });
  expect(fetch).toHaveBeenLastCalledWith(
    expect.stringContaining("collaborators/bob"),
    expect.objectContaining({ body: '{"permission":"pull"}' }),
  );
});

it("reconnects an existing history and publishes a tag", async () => {
  const head = await resolve(dir);
  await hub.run({ dir, action: "create", value: "alice/music", head });
  await hub.run({ dir, action: "disconnect" });
  await hub.run({ dir, action: "connect", value: "alice/music" });
  await apply(dir, { op: "tag", head, ref: "release", track: head });
  await hub.run({ dir, action: "pushTag", head, value: "release" });
  expect(
    execFileSync("git", ["rev-parse", "refs/tags/release"], {
      cwd: path.join(root, "alice/music.git"),
      encoding: "utf8",
    }).trim(),
  ).toBe(head);
});

it("rejects unsafe outgoing history before creating a repository", async () => {
  const t = (await loadProjectFromDisk(dir)).tracks[0];
  t.layers[0].customCodeEnabled = true;
  t.layers[0].customCode = "silence";
  await saveTrackFile(dir, t);
  await commitProject(dir);
  await expect(
    hub.run({ dir, action: "create", value: "alice/music", head: await resolve(dir) }),
  ).rejects.toThrow(/custom JavaScript/);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("does not publish files staged by another client", async () => {
  await hub.run({ dir, action: "connect", value: "alice/music" });
  await fs.writeFile(path.join(dir, "private.txt"), "local");
  execFileSync("git", ["add", "private.txt"], { cwd: dir });
  await expect(hub.run({ dir, action: "push", head: await resolve(dir) })).rejects.toThrow(
    /review/,
  );
  expect(
    execFileSync("git", ["diff", "--cached", "--name-only"], { cwd: dir, encoding: "utf8" }).trim(),
  ).toBe("private.txt");
});
