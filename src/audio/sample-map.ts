import type { ProjectSamplesManifest } from "@/types/project";

export const BUILTIN_MEDIA_BASE = "castrum-media://builtin/";
export const PROJECT_MEDIA_BASE = "castrum-media://project/";

export interface BuiltinSamplesManifest {
  schemaVersion: 1;
  drums: Record<string, Record<string, string>>;
  melodic: Record<string, { label: string; notes: Record<string, string> }>;
}

/**
 * Converts our built-in offline manifest into the Strudel `samples(...)` map format:
 * - Drum kits use Strudel's `<Bank>_<piece>` naming convention so `.bank("RolandTR909")` resolves offline.
 * - Melodic multisamples use `{ note: url }` maps so `note("d4 f4").s("sf_piano")` pitch-shifts cleanly.
 */
export function buildBuiltinSampleMap(
  manifest: BuiltinSamplesManifest,
  baseUrl = BUILTIN_MEDIA_BASE
): Record<string, string | Record<string, string>> {
  const map: Record<string, string | Record<string, string>> = {};

  for (const [bankId, pieces] of Object.entries(manifest.drums)) {
    for (const [piece, relPath] of Object.entries(pieces)) {
      map[`${bankId}_${piece}`] = `${baseUrl}${relPath}`;
    }
  }

  for (const [instId, def] of Object.entries(manifest.melodic)) {
    const noteMap: Record<string, string> = {};
    for (const [note, relPath] of Object.entries(def.notes)) {
      noteMap[note] = `${baseUrl}${relPath}`;
    }
    map[instId] = noteMap;
  }

  return map;
}

/**
 * Converts a project's custom samples/manifest.json into Strudel's `samples(...)` map.
 * - `oneshot`: `{ [id]: "castrum-media://project/<file>" }`
 * - `chromatic`: `{ [id]: { [rootNote]: "castrum-media://project/<file>" } }`
 */
export function buildProjectSampleMap(
  manifest: ProjectSamplesManifest,
  baseUrl = PROJECT_MEDIA_BASE
): Record<string, string | Record<string, string>> {
  const map: Record<string, string | Record<string, string>> = {};

  for (const entry of manifest.samples) {
    const url = `${baseUrl}${encodeURIComponent(entry.file)}`;
    if (entry.kind === "chromatic") {
      const root = (entry.rootNote || "c4").trim().toLowerCase();
      map[entry.id] = { [root]: url };
    } else {
      map[entry.id] = url;
    }
  }

  return map;
}
