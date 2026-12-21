import path from "node:path";
import fs from "node:fs/promises";
import git from "isomorphic-git";
import nodeFs from "node:fs";
const known = new Map<string, string>();

async function stamp(dir: string) {
  const repo = { dir, fs: nodeFs };
  const list = ["castrum-project.json", "patterns/library.json", "samples/manifest.json"];
  for (const folder of ["tracks", "samples"]) {
    const files = await fs.readdir(path.join(dir, folder)).catch((e) => {
      if (e.code !== "ENOENT") throw e;
      return [];
    });
    for (const file of files.sort())
      if (folder === "tracks" ? file.endsWith(".track.json") : /\.(wav|ogg)$/.test(file))
        list.push(folder + "/" + file);
  }
  const stats = await Promise.all(
    list.map(async (file) => {
      const entry = await fs.lstat(path.join(dir, file)).catch(() => null);
      return [file, entry?.size, entry?.mtimeMs, entry?.ino];
    }),
  );
  return JSON.stringify([
    await git.currentBranch(repo),
    await git.resolveRef({ ...repo, ref: "HEAD" }).catch(() => null),
    stats,
  ]);
}
export async function remember(dir: string) {
  known.set(path.resolve(dir), await stamp(dir));
}
export async function changedOutside(dir: string) {
  const expected = known.get(path.resolve(dir));
  return expected !== undefined && expected !== (await stamp(dir));
}
export async function insideProject<T>(dir: string, write: () => Promise<T>) {
  if (await changedOutside(dir))
    throw new Error("The project changed on disk. Open Source Control to reload before saving.");
  const result = await write();
  if (nodeFs.existsSync(path.join(dir, ".git", "castrum.json"))) await remember(dir);
  return result;
}
