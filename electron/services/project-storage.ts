import { createReadStream } from "node:fs";
import { lt, valid } from "semver";
import { version } from "../../package.json";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  createDefaultProject,
  type CastrumProject,
  type CustomSampleEntry,
  type CustomSampleKind,
  type LoadedProject,
  type ProjectSamplesManifest,
  type RecoverySnapshot,
} from "../../src/types/project";
import {
  convertLegacyTrackToDocument,
  parseProjectJson,
  parseSamplesManifestJson,
  parseTrackJson,
  savedCustomPatternSchema,
} from "../../src/types/schemas";
import {
  createDefaultTrack,
  type SavedCustomPattern,
  type TrackDocument,
} from "../../src/types/track";

export const PROJECT_CONFIG_FILE = "castrum-project.json";
export const TRACKS_DIR = "tracks";
export const PATTERNS_DIR = "patterns";
export const PATTERNS_FILE = "library.json";
export const SAMPLES_DIR = "samples";
export const SAMPLES_MANIFEST_FILE = "manifest.json";
export const CACHE_DIR = ".castrum-cache";
export const RECOVERY_DIR = "recovery";

export function sanitizeId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || `item_${crypto.randomBytes(3).toString("hex")}`;
}

export function assertSafeSubpath(rootDir: string, ...segments: string[]): string {
  const normalizedRoot = path.resolve(rootDir);
  const resolved = path.resolve(normalizedRoot, ...segments);
  if (resolved !== normalizedRoot && !resolved.startsWith(`${normalizedRoot}${path.sep}`)) {
    throw new Error(`Unsafe path outside project root: ${segments.join("/")}`);
  }
  return resolved;
}

export async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpName = `${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  const serialized = `${JSON.stringify(data, null, 2)}\n`;
  await fs.writeFile(tmpPath, serialized, "utf8");
  await fs.rename(tmpPath, filePath);
}

export interface CreateProjectOptions {
  name: string;
  description?: string;
  includeGdIgnore?: boolean;
  createStarterTrack?: boolean;
}

export async function createProjectOnDisk(
  dirPath: string,
  options: CreateProjectOptions
): Promise<LoadedProject> {
  const projectDir = path.resolve(dirPath);
  const configPath = path.join(projectDir, PROJECT_CONFIG_FILE);
  try {
    await fs.access(configPath);
    throw new Error(
      `A Castrum WS project already exists in "${projectDir}". Choose an empty folder or open the existing project instead.`
    );
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err;
    }
  }

  await fs.mkdir(projectDir, { recursive: true });
  await fs.mkdir(path.join(projectDir, TRACKS_DIR), { recursive: true });
  await fs.mkdir(path.join(projectDir, PATTERNS_DIR), { recursive: true });
  await fs.mkdir(path.join(projectDir, SAMPLES_DIR), { recursive: true });

  const project: CastrumProject = {
    ...createDefaultProject(options.name),
    description: options.description?.trim() ?? "",
  };

  await atomicWriteJson(path.join(projectDir, PROJECT_CONFIG_FILE), project);
  await atomicWriteJson(
    path.join(projectDir, PATTERNS_DIR, PATTERNS_FILE),
    []
  );
  await atomicWriteJson(
    path.join(projectDir, SAMPLES_DIR, SAMPLES_MANIFEST_FILE),
    { schemaVersion: 1, samples: [] } satisfies ProjectSamplesManifest
  );

  if (options.includeGdIgnore) {
    await fs.writeFile(path.join(projectDir, ".gdignore"), "", "utf8");
  }

  if (options.createStarterTrack !== false) {
    const starter = createDefaultTrack("untitled_track", "Untitled Track", project.groups[0]?.id ?? null);
    await saveTrackFile(projectDir, starter);
  }

  return loadProjectFromDisk(projectDir);
}

async function localGitSettings(dir: string) {
  const root = path.join(dir, ".git");
  const file = path.join(root, "castrum.json");
  try {
    if (!(await fs.lstat(root)).isDirectory() || !(await fs.lstat(file)).isFile()) return;
    const settings = JSON.parse(await fs.readFile(file, "utf8"));
    const head = await fs.readFile(path.join(root, "HEAD"), "utf8");
    return { file, settings, branch: head.trim().replace(/^ref: refs\/heads\//, "") };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function loadProjectFromDisk(dirPath: string): Promise<LoadedProject> {
  const projectDir = path.resolve(dirPath);
  const configPath = assertSafeSubpath(projectDir, PROJECT_CONFIG_FILE);
  const rawConfig = await fs.readFile(configPath, "utf8");
  const project = parseProjectJson(JSON.parse(rawConfig));

  const minimum = project.metadata?.minimumCastrumVersion;
  if (minimum && (!valid(minimum) || lt(version, minimum))) {
    throw new Error("This project requires Castrum WS " + minimum + " or newer.");
  }
  const local = await localGitSettings(projectDir);
  if (local?.settings.targetDir && project.export.targetDir === "./exports") {
    project.export.targetDir = local.settings.targetDir;
  }

  // Load tracks/*.track.json
  const tracksDir = assertSafeSubpath(projectDir, TRACKS_DIR);
  const tracks: TrackDocument[] = [];
  try {
    const entries = await fs.readdir(tracksDir, { withFileTypes: true });
    const trackFiles = entries
      .filter((e) => e.isFile() && e.name.endsWith(".track.json"))
      .map((e) => e.name)
      .sort();

    for (const fileName of trackFiles) {
      const fullPath = assertSafeSubpath(tracksDir, fileName);
      const raw = await fs.readFile(fullPath, "utf8");
      tracks.push(parseTrackJson(JSON.parse(raw)));
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }

  // Load patterns/library.json
  let patterns: SavedCustomPattern[] = [];
  try {
    const rawPatterns = await fs.readFile(
      assertSafeSubpath(projectDir, PATTERNS_DIR, PATTERNS_FILE),
      "utf8"
    );
    const parsed = JSON.parse(rawPatterns);
    if (Array.isArray(parsed)) {
      patterns = parsed
        .map((item) => savedCustomPatternSchema.safeParse(item))
        .filter((r) => r.success)
        .map((r) => r.data);
    }
  } catch {
    patterns = [];
  }

  // Load samples/manifest.json
  let samples: ProjectSamplesManifest = { schemaVersion: 1, samples: [] };
  try {
    const rawSamples = await fs.readFile(
      assertSafeSubpath(projectDir, SAMPLES_DIR, SAMPLES_MANIFEST_FILE),
      "utf8"
    );
    samples = parseSamplesManifestJson(JSON.parse(rawSamples));
  } catch {
    samples = { schemaVersion: 1, samples: [] };
  }

  // Load any crash-recovery snapshots
  const recoverySnapshots = await listRecoverySnapshots(projectDir);

  return {
    projectDir,
    git: local ? { branch: local.branch } : undefined,
    project,
    tracks,
    patterns,
    samples,
    recoverySnapshots,
  };
}

export async function saveProjectConfig(
  projectDir: string,
  project: CastrumProject
): Promise<CastrumProject> {
  const validated = parseProjectJson(project);
  const local = await localGitSettings(projectDir);
  if (local) {
    const target = validated.export.targetDir;
    const targetDir = path.win32.isAbsolute(target) || target.split(/[\\/]/).includes("..") ? target : undefined;
    await atomicWriteJson(local.file, { ...local.settings, targetDir });
    await atomicWriteJson(assertSafeSubpath(projectDir, PROJECT_CONFIG_FILE), {
      ...validated,
      metadata: { ...validated.metadata, minimumCastrumVersion: validated.metadata?.minimumCastrumVersion ?? version },
      export: { ...validated.export, targetDir: targetDir ? "./exports" : target },
    });
  } else {
    await atomicWriteJson(assertSafeSubpath(projectDir, PROJECT_CONFIG_FILE), validated);
  }
  return validated;
}

export async function saveTrackFile(
  projectDir: string,
  track: TrackDocument
): Promise<TrackDocument> {
  const safeId = sanitizeId(track.id);
  const validated = parseTrackJson({ ...track, id: safeId });
  const trackPath = assertSafeSubpath(
    projectDir,
    TRACKS_DIR,
    `${safeId}.track.json`
  );
  await atomicWriteJson(trackPath, validated);
  await clearRecoverySnapshot(projectDir, safeId);
  return validated;
}

export async function deleteTrackFile(
  projectDir: string,
  trackId: string
): Promise<void> {
  const safeId = sanitizeId(trackId);
  const trackPath = assertSafeSubpath(
    projectDir,
    TRACKS_DIR,
    `${safeId}.track.json`
  );
  try {
    await fs.unlink(trackPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  await clearRecoverySnapshot(projectDir, safeId);
}

export async function savePatternLibrary(
  projectDir: string,
  patterns: SavedCustomPattern[]
): Promise<void> {
  const validated = patterns.map((p) => savedCustomPatternSchema.parse(p));
  await atomicWriteJson(
    assertSafeSubpath(projectDir, PATTERNS_DIR, PATTERNS_FILE),
    validated
  );
}

export async function writeRecoverySnapshot(
  projectDir: string,
  track: TrackDocument
): Promise<void> {
  const safeId = sanitizeId(track.id);
  const recoveryPath = assertSafeSubpath(
    projectDir,
    CACHE_DIR,
    RECOVERY_DIR,
    `${safeId}.json`
  );
  const payload: RecoverySnapshot = {
    trackId: safeId,
    savedAt: Date.now(),
    track,
  };
  await atomicWriteJson(recoveryPath, payload);
}

export async function clearRecoverySnapshot(
  projectDir: string,
  trackId: string
): Promise<void> {
  const safeId = sanitizeId(trackId);
  const recoveryPath = assertSafeSubpath(
    projectDir,
    CACHE_DIR,
    RECOVERY_DIR,
    `${safeId}.json`
  );
  try {
    await fs.unlink(recoveryPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
}

export async function listRecoverySnapshots(
  projectDir: string
): Promise<RecoverySnapshot[]> {
  const dir = assertSafeSubpath(projectDir, CACHE_DIR, RECOVERY_DIR);
  const snapshots: RecoverySnapshot[] = [];
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
      try {
        const raw = await fs.readFile(assertSafeSubpath(dir, entry.name), "utf8");
        const parsed = JSON.parse(raw) as Partial<RecoverySnapshot>;
        if (parsed.track && typeof parsed.savedAt === "number") {
          snapshots.push({
            trackId: sanitizeId(String(parsed.trackId ?? parsed.track.id)),
            savedAt: parsed.savedAt,
            track: parseTrackJson(parsed.track),
          });
        }
      } catch {
        // Ignore corrupted recovery files
      }
    }
  } catch {
    // No recovery directory yet
  }
  return snapshots;
}

export interface ImportSampleOptions {
  id?: string;
  label?: string;
  kind: CustomSampleKind;
  rootNote?: string;
}

async function audioHash(file: string) {
  const hash = crypto.createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

export async function importCustomSample(
  projectDir: string,
  sourceFilePath: string,
  options: ImportSampleOptions
): Promise<ProjectSamplesManifest> {
  const ext = path.extname(sourceFilePath).toLowerCase();
  if (ext !== ".wav" && ext !== ".ogg") {
    throw new Error("Only .wav and .ogg sample files are supported.");
  }

  const baseName = path.basename(sourceFilePath, ext);
  const sampleId = sanitizeId(options.id || baseName);
  let fileName = `${sampleId}${ext}`;
  const samplesDir = assertSafeSubpath(projectDir, SAMPLES_DIR);
  await fs.mkdir(samplesDir, { recursive: true });

  const manifestPath = assertSafeSubpath(samplesDir, SAMPLES_MANIFEST_FILE);
  let manifest: ProjectSamplesManifest = { schemaVersion: 1, samples: [] };
  try {
    const raw = await fs.readFile(manifestPath, "utf8");
    manifest = parseSamplesManifestJson(JSON.parse(raw));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  if (await localGitSettings(projectDir)) {
    const { size } = await fs.stat(sourceFilePath);
    if (size > 100 * 1024 ** 2) throw new Error("Use a sample below 100 MiB.");
    const hash = await audioHash(sourceFilePath);
    fileName = hash + ext;
    for (const file of new Set(manifest.samples.map(s => s.file))) {
      const candidate = assertSafeSubpath(samplesDir, file);
      const info = await fs.lstat(candidate);
      if (info.isFile() && info.size === size && await audioHash(candidate) === hash) {
        fileName = file;
        break;
      }
    }
    const destination = assertSafeSubpath(samplesDir, fileName);
    if (!manifest.samples.some(s => s.file === fileName)) {
      try {
        await fs.copyFile(sourceFilePath, destination, fs.constants.COPYFILE_EXCL);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST" ||
          !(await fs.lstat(destination)).isFile() || await audioHash(destination) !== hash) throw error;
      }
    }
  } else {
    const destPath = assertSafeSubpath(samplesDir, fileName);
    if (path.resolve(sourceFilePath) !== destPath) await fs.copyFile(sourceFilePath, destPath);
  }

  const entry: CustomSampleEntry = {
    id: sampleId,
    label: options.label?.trim() || baseName,
    file: fileName,
    kind: options.kind,
    rootNote:
      options.kind === "chromatic"
        ? (options.rootNote?.trim().toLowerCase() || "c4")
        : undefined,
  };

  const nextSamples = manifest.samples.filter((s) => s.id !== sampleId);
  nextSamples.push(entry);
  nextSamples.sort((a, b) => a.label.localeCompare(b.label));

  const updated: ProjectSamplesManifest = {
    schemaVersion: 1,
    samples: nextSamples,
  };
  await atomicWriteJson(manifestPath, updated);
  return updated;
}

export async function removeCustomSample(
  projectDir: string,
  sampleId: string
): Promise<ProjectSamplesManifest> {
  const safeId = sanitizeId(sampleId);
  const samplesDir = assertSafeSubpath(projectDir, SAMPLES_DIR);
  const manifestPath = assertSafeSubpath(samplesDir, SAMPLES_MANIFEST_FILE);

  let manifest: ProjectSamplesManifest = { schemaVersion: 1, samples: [] };
  try {
    const raw = await fs.readFile(manifestPath, "utf8");
    manifest = parseSamplesManifestJson(JSON.parse(raw));
  } catch {
    return manifest;
  }

  const existing = manifest.samples.find((s) => s.id === safeId);
  if (existing && !manifest.samples.some(s => s.id !== safeId && s.file === existing.file)) {
    try {
      await fs.unlink(assertSafeSubpath(samplesDir, existing.file));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }

  const updated: ProjectSamplesManifest = {
    schemaVersion: 1,
    samples: manifest.samples.filter((s) => s.id !== safeId),
  };
  await atomicWriteJson(manifestPath, updated);
  return updated;
}

export async function importLegacyWorkstationFile(
  targetProjectDir: string,
  legacyJsonPath: string,
  projectName?: string
): Promise<LoadedProject> {
  const raw = await fs.readFile(legacyJsonPath, "utf8");
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const legacyTracks = Array.isArray(parsed.tracks)
    ? (parsed.tracks as Record<string, unknown>[])
    : [];

  const loaded = await createProjectOnDisk(targetProjectDir, {
    name: projectName?.trim() || "Imported Workstation Project",
    description: "Imported from legacy Strudel workstation JSON",
    createStarterTrack: legacyTracks.length === 0,
  });

  // Add legacy groups if tracks reference them
  const groupIds = new Set<string>();
  for (const rawTrack of legacyTracks) {
    const doc = convertLegacyTrackToDocument(rawTrack);
    if (doc.groupId) groupIds.add(doc.groupId);
    await saveTrackFile(targetProjectDir, doc);
  }

  if (groupIds.size > 0) {
    const existingIds = new Set(loaded.project.groups.map((g) => g.id));
    const accents = ["terracotta", "plum", "sage", "eucalyptus", "ochre"] as const;
    let accentIdx = 0;
    const extraGroups = [...groupIds]
      .filter((id) => !existingIds.has(id))
      .map((id) => ({
        id,
        label: id
          .split("_")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" "),
        accent: accents[accentIdx++ % accents.length],
      }));
    await saveProjectConfig(targetProjectDir, {
      ...loaded.project,
      groups: [...loaded.project.groups, ...extraGroups],
    });
  }

  return loadProjectFromDisk(targetProjectDir);
}
