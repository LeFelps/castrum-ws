import fs from "node:fs/promises";
import path from "node:path";
import git from "isomorphic-git";
import http from "isomorphic-git/http/node";
import type { CloudRequest, CloudResult } from "../../src/types/source-control";
import {
  history,
  optionalRef,
  origin,
  readVersion,
  repo,
  resolve,
  settings,
  status,
  validRef,
} from "./revisions";
import { atomicWriteJson } from "./project-storage";

export interface TokenStore {
  load: () => Promise<string | undefined>;
  save: (token?: string) => Promise<boolean>;
}
export function projectName(value: string) {
  const name = value
    .trim()
    .replace(/^https:\/\/github\.com\//i, "")
    .replace(/\/$/, "")
    .replace(/\.git$/, "");
  if (!/^[\w-]+\/[\w-][\w.-]*$/.test(name))
    throw new Error("Enter a GitHub repository link or owner/repository.");
  return name;
}
function url(name: string) {
  return "https://github.com/" + projectName(name) + ".git";
}
async function oauth(endpoint: string, data: Record<string, string>) {
  const response = await fetch("https://github.com/login/" + endpoint, {
    method: "POST",
    redirect: "error",
    headers: { Accept: "application/json" },
    body: new URLSearchParams(data),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok)
    throw new Error(
      "GitHub authorization failed. Check your OAuth client ID and enable device flow.",
    );
  return response.json();
}

export async function audit(dir: string, tip: string, known?: string) {
  const skip = new Set(known ? (await history(dir, known)).map((c) => c.oid) : []);
  for (const { oid } of await history(dir, tip)) {
    if (skip.has(oid)) continue;
    await readVersion(dir, oid, true);
  }
}
export class GitHub {
  private pending?: { client_id: string; device_code: string; interval: number; expires: number };
  private token?: string;
  private login?: string;
  private sessionOnly = false;
  constructor(
    private vault: TokenStore,
    private defaultClient = "",
  ) {}
  private async api(endpoint: string, method = "GET", body?: unknown) {
    const res = await fetch("https://api.github.com/" + endpoint, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + this.token,
        "Content-Type": "application/json",
      },
      redirect: "error",
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });
    if (res.status === 401) {
      this.token = undefined;
      this.login = undefined;
      await this.vault.save();
      throw new Error("GitHub authorization expired. Sign in again.");
    }
    if (!res.ok)
      throw new Error(
        "GitHub " +
          res.status +
          " · " +
          ((await res.json().catch(() => null))?.message ?? "Request failed"),
      );
    if (res.status !== 204) return res.json();
  }
  async run({ action, dir, value = "", viewer, head }: CloudRequest): Promise<CloudResult> {
    if (action === "signout") {
      this.pending = undefined;
      this.token = undefined;
      this.login = undefined;
      await this.vault.save();
      return {};
    }
    if (action === "signin") {
      const client_id = this.defaultClient || value.trim();
      if (!/^[\w.-]+$/.test(client_id)) throw new Error("Enter your OAuth app client ID.");
      const data = await oauth("device/code", { client_id, scope: "repo read:org" });
      if (!data.device_code)
        throw new Error(data.error_description || "Device authorization unavailable");
      this.pending = {
        client_id,
        device_code: data.device_code,
        interval: data.interval ?? 5,
        expires: Date.now() + data.expires_in * 1000,
      };
      return { code: data.user_code, interval: this.pending.interval };
    }
    if (action === "poll") {
      const pending = this.pending;
      if (!pending || pending.expires < Date.now()) throw new Error("Code expired. Sign in again.");
      const token = await oauth("oauth/access_token", {
        client_id: pending.client_id,
        device_code: pending.device_code,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      });
      if (this.pending !== pending) throw new Error("Sign-in canceled.");
      if (token.error === "slow_down") pending.interval += 5;
      if (["authorization_pending", "slow_down"].includes(token.error))
        return { interval: pending.interval };
      this.pending = undefined;
      if (!token.access_token) throw new Error(token.error_description || "Sign-in failed");
      this.token = token.access_token;
      this.sessionOnly = !(await this.vault.save(this.token));
      this.login = undefined;
    }
    if (action === "disconnect" && dir) {
      await settings(dir);
      await git.deleteRemote({ ...repo(dir), remote: "origin" });
      return { message: "Disconnected. Local history is intact." };
    }
    this.token ??= await this.vault.load();
    if (!this.token) {
      if (action === "account") return { clientId: this.defaultClient };
      throw new Error("Sign in to GitHub first.");
    }
    const login = (this.login ??= (await this.api("user")).login as string);
    if (action === "account" || action === "poll") return { login, sessionOnly: this.sessionOnly };
    if (action === "list") {
      const repos: string[] = [];
      for (let page = 1; ; page++) {
        const list = await this.api(
          "user/repos?visibility=private&sort=pushed&per_page=100&page=" + page,
        );
        for (const entry of list) {
          if (!entry.private) continue;
          try {
            await this.api(
              "repos/" + projectName(entry.full_name) + "/contents/castrum-project.json",
            );
            repos.push(entry.full_name);
          } catch (e) {
            if (!String(e).includes("GitHub 404")) throw e;
          }
        }
        if (list.length < 100) break;
      }
      return { repos };
    }
    if (!dir) throw new Error("Choose a folder.");
    const r = repo(dir);
    const credential = this.token;
    const auth = { http, onAuth: () => ({ username: "x-access-token", password: credential }) };
    const connecting = action === "create" || action === "connect";
    if (action !== "clone") await settings(dir);
    const existing = action === "clone" ? undefined : await origin(dir);
    if (connecting && existing) throw new Error("Disconnect the current project first.");
    const name = projectName(connecting || action === "clone" ? value : (existing ?? ""));
    const [owner, slug] = name.split("/");
    const endpoint = "repos/" + name;
    if (action === "create") {
      const s = await status(dir, false);
      if (head !== s.head || s.changes.length || s.blocked || s.external)
        throw new Error("Save changes and review the latest history first.");
      await audit(dir, s.head);
      await this.api(
        owner.toLowerCase() === login.toLowerCase() ? "user/repos" : "orgs/" + owner + "/repos",
        "POST",
        { name: slug, private: true },
      );
    }
    const info = await this.api(endpoint);
    if (
      info.visibility === "public" ||
      !info.private ||
      info.full_name.toLowerCase() !== name.toLowerCase()
    )
      throw new Error("Only private GitHub repositories are supported.");
    const org = info.owner.type === "Organization";
    const admin = !!info.permissions?.admin;
    if (action === "members") {
      const members = [];
      for (let page = 1; ; page++) {
        const list = await this.api(endpoint + "/collaborators?per_page=100&page=" + page);
        for (const u of list)
          members.push({
            login: u.login,
            avatar: u.avatar_url,
            role: u.permissions.admin ? "Admin" : u.permissions.push ? "Editor" : "Viewer",
          });
        if (list.length < 100) break;
      }
      const recent = await this.api(endpoint + "/commits?per_page=30").catch(() => []);
      const activity = Array.isArray(recent)
        ? recent.map((c) => ({
            oid: c.sha,
            login: c.author?.login ?? c.commit.author.name,
            avatar: c.author?.avatar_url,
          }))
        : [];
      return { org, admin, members, activity };
    }
    if (action === "invite" || action === "remove") {
      if (!admin || !/^[a-z0-9-]+$/i.test(value))
        throw new Error("An administrator and a valid username are required.");
      if (viewer && !org) throw new Error("Personal repositories only support editors.");
      const member = endpoint + "/collaborators/" + value;
      await this.api(
        member,
        action === "remove" ? "DELETE" : "PUT",
        action === "invite" && org ? { permission: viewer ? "pull" : "push" } : undefined,
      );
      return {
        message:
          action === "invite" ? "Invitation requested for " + value : "Direct access removed",
      };
    }
    if (action === "clone") {
      const folder = path.join(dir, slug);
      await fs.mkdir(folder);
      try {
        const target = repo(folder);
        await git.clone({
          ...target,
          ...auth,
          url: url(name),
          noCheckout: true,
          singleBranch: false,
        });
        const oid = await resolve(folder);
        await readVersion(folder, oid, true);
        await git.checkout({ ...target, ref: info.default_branch, force: true });
        await atomicWriteJson(path.join(folder, ".git/castrum.json"), {
          author: { name: login, email: login + "@users.noreply.github.com" },
        });
        return { dir: folder };
      } catch (e) {
        await fs.rm(folder, { recursive: true, force: true });
        throw e;
      }
    }
    const branch = await git.currentBranch(r);
    if (!branch) throw new Error("Check out a branch first.");
    const remote = "origin";
    if (connecting) {
      const refs = await git.listServerRefs({ ...auth, url: url(name), prefix: "refs/heads/" });
      if (refs.some((x) => x.ref.startsWith("refs/heads/"))) {
        await git.fetch({
          ...r,
          ...auth,
          url: url(name),
          remote,
          ref: info.default_branch,
          singleBranch: true,
        });
        const tip = await resolve(dir, "refs/remotes/origin/" + info.default_branch);
        await readVersion(dir, tip, true);
        if (!(await git.findMergeBase({ ...r, oids: [await resolve(dir), tip] })).length)
          throw new Error("Unrelated project. Use Add from GitHub in a fresh folder.");
      }
      await git.addRemote({ ...r, remote, url: url(name) });
      if (action === "connect") return { message: "Connected to " + name };
    }
    if (action === "fetch") {
      await git.fetch({
        ...r,
        ...auth,
        url: url(name),
        remote,
        singleBranch: false,
        ref: info.default_branch,
      });
      return { message: "Checked for updates" };
    }
    if (!["push", "create", "pushTag"].includes(action)) throw new Error("Unknown GitHub command.");
    const s = await status(dir, false);
    if (s.head !== head || s.blocked || s.external || s.changes.length)
      throw new Error("Save and review changes before publishing.");
    if (!info.permissions?.push) throw new Error("You need editor access to publish.");
    const tag = action === "pushTag";
    const ref = tag ? "refs/tags/" + validRef(value) : "refs/heads/" + branch;
    const oid = await resolve(dir, ref);
    const upstream = "refs/remotes/origin/" + branch;
    const known = await optionalRef(dir, upstream);
    if (!tag && s.behind)
      throw new Error("The remote has changes. Pull & Resolve, then publish again.");
    await audit(dir, oid, known);
    const result = await git
      .push({ ...r, ...auth, url: url(name), remote, ref, force: false })
      .catch((e) => {
        if (e instanceof git.Errors.PushRejectedError)
          throw new Error("Push rejected. Pull & Resolve before publishing again.");
        throw e;
      });
    if (!result.ok)
      throw new Error(result.error || "Push rejected. Pull & Resolve, then publish again.");
    if (!tag) await git.writeRef({ ...r, ref: upstream, value: oid, force: true });
    return { message: "Published " + (tag ? value : branch) };
  }
}
