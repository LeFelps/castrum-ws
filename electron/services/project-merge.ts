import { sampleReference } from "../../src/lib/sample-references";
import { isDeepStrictEqual as equal } from "node:util";
import type { CastrumProject, CustomSampleEntry } from "../../src/types/project";
import type { SavedCustomPattern, TrackDocument } from "../../src/types/track";
import type { Choice, Conflict } from "../../src/types/source-control";

export interface Version {
  project: CastrumProject;
  tracks: TrackDocument[];
  patterns: SavedCustomPattern[];
  samples: (CustomSampleEntry & { oid: string })[];
  readme: string;
  ignore: string;
}

const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const records = (a: unknown[]): a is { id: string }[] =>
  a.every((x) => object(x) && typeof x.id === "string");
const unique = (base: string, ids: Set<string>) => {
  let id = base + "_incoming",
    i = 2;
  while (ids.has(id)) id = base + "_incoming_" + i++;
  ids.add(id);
  return id;
};

function replaceToken(text: string, from: string, to: string) {
  return text
    .split(/([\w-]+)/)
    .map((token) => (token === from ? to : token))
    .join("");
}

export function mergeVersions(
  base: Version,
  local: Version,
  remote: Version,
  choices: Record<string, Choice> = {},
) {
  const conflicts: Conflict[] = [];
  const incoming = structuredClone(remote);
  // Remap only incoming references before resolving dependent track edits.
  for (const type of ["samples", "patterns"] as const) {
    const ids = new Set([...incoming[type], ...local[type]].map((x) => x.id));
    for (const item of incoming[type]) {
      const id = item.id;
      if (choices[type + "/" + id] !== "both") continue;
      const next = unique(id, ids);
      item.id = next;
      if ("file" in item) {
        item.label += " (Incoming)";
        item.file = next + item.file.slice(item.file.lastIndexOf("."));
        for (const track of incoming.tracks)
          for (const layer of track.layers) {
            if (layer.instrument === id) layer.instrument = next;

            layer.customCode = replaceToken(layer.customCode, id, next);
            for (const mode of [layer, ...Object.values(layer.savedModePatterns ?? {})]) {
              mode.pattern = replaceToken(mode.pattern, id, next);
              if (mode.studioSectionsPattern)
                mode.studioSectionsPattern = replaceToken(mode.studioSectionsPattern, id, next);
              for (const section of mode.studioSections ?? []) {
                for (const block of [
                  ...section.blocks,
                  ...(section.divisions ?? []).flatMap((d) => d.slots),
                ]) {
                  if (!block) continue;
                  block.token = replaceToken(block.token, id, next);
                  if (block.altToken) block.altToken = replaceToken(block.altToken, id, next);
                  if (block.childrenTokens)
                    block.childrenTokens = block.childrenTokens.map((t) =>
                      replaceToken(t, id, next),
                    );
                }
              }
            }
          }
        for (const pattern of incoming.patterns)
          pattern.pattern = replaceToken(pattern.pattern, id, next);
      } else {
        const name = item.name;
        item.name += " (Incoming)";
        for (const track of incoming.tracks)
          for (const layer of track.layers)
            if (layer.patternName === name) layer.patternName = item.name;
      }
    }
  }
  function choose(key: string, a: unknown, b: unknown, both = false) {
    if (choices[key] === "incoming") return b;
    if (choices[key] !== "mine") conflicts.push({ key, mine: a, incoming: b, both });
    return a;
  }
  function combine(key: string, o: unknown, a: unknown, b: unknown): unknown {
    if (equal(a, b) || equal(b, o)) return a;
    if (equal(a, o)) return b;
    if (
      Array.isArray(o) &&
      Array.isArray(a) &&
      Array.isArray(b) &&
      records(o) &&
      records(a) &&
      records(b)
    ) {
      const list = (v: { id: string }[]) => v.map((x) => x.id);
      const common = list(o).filter(
        (id) => a.some((x) => x.id === id) && b.some((x) => x.id === id),
      );
      const order = (v: { id: string }[]) => list(v).filter((id) => common.includes(id));
      let preferred = a;
      if (equal(order(a), common)) preferred = b;
      else if (!equal(order(b), common) && !equal(order(a), order(b))) {
        choose(key + "/order", order(a), order(b));
        if (choices[key + "/order"] === "incoming") preferred = b;
      }
      const ids = new Set([...list(preferred), ...list(a), ...list(b), ...list(o)]);
      const result: unknown[] = [];
      for (const id of [...ids]) {
        const field = key + "/" + id;
        const find = (v: { id: string }[]) => v.find((x) => x.id === id);
        const before = find(o),
          mine = find(a),
          theirs = find(b);
        if (
          (key === "samples" || key === "patterns") &&
          choices[field] === "both" &&
          mine &&
          !theirs
        ) {
          result.push(mine);
          continue;
        }
        const duplicable =
          mine &&
          theirs &&
          ["tracks", "samples", "patterns", "layers"].includes(key.split("/").at(-1)!);
        if (duplicable && choices[field] === "both") {
          const copy = { ...theirs, id: unique(id, ids) } as Record<string, unknown>;
          for (const prop of ["title", "name", "label"])
            if (copy[prop]) copy[prop] += " (Incoming)";
          result.push(mine, copy);
          continue;
        }
        const start = conflicts.length;
        const item = combine(field, before, mine, theirs);
        if (duplicable) {
          for (const c of conflicts.slice(start)) if (c.key === field) c.both = true;
        }
        if (item !== undefined) result.push(item);
      }
      return result;
    }
    if (object(o) && object(a) && object(b)) {
      const entries = [...new Set([...Object.keys(a), ...Object.keys(b)])].map(
        (k) => [k, combine(key ? key + "/" + k : k, o[k], a[k], b[k])] as const,
      );
      return Object.fromEntries(entries.filter(([, v]) => v !== undefined));
    }
    return choose(key, a, b);
  }
  const version = combine("", base, local, incoming) as Version;
  // A clean manifest deletion can still conflict with a newly edited pattern.
  for (const { id } of base.samples) {
    if (version.samples.some((s) => s.id === id)) continue;
    const requiredBy = sampleReference(id, version.tracks, version.patterns);
    if (!requiredBy) continue;
    const key = "samples/" + id;
    const mine = local.samples.find((s) => s.id === id);
    const theirs = incoming.samples.find((s) => s.id === id);
    const retained = mine ?? theirs;
    if (!retained) throw new Error("Missing sample " + id + " required by " + requiredBy);
    if (choices[key] === (mine ? "mine" : "incoming")) {
      version.samples = [...version.samples, retained];
    } else {
      const existing = conflicts.find((c) => c.key === key);
      if (existing) existing.requiredBy = requiredBy;
      else conflicts.push({ key, mine, incoming: theirs, both: false, requiredBy });
    }
  }
  return { version, conflicts };
}
