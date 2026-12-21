import { samples } from "@strudel/web";
import type { ProjectSamplesManifest } from "@/types/project";
import {
  BUILTIN_MEDIA_BASE,
  buildBuiltinSampleMap,
  buildProjectSampleMap,
  type BuiltinSamplesManifest,
} from "./sample-map";

export {
  BUILTIN_MEDIA_BASE,
  PROJECT_MEDIA_BASE,
  buildBuiltinSampleMap,
  buildProjectSampleMap,
  type BuiltinSamplesManifest,
} from "./sample-map";

let builtinLoaded = false;

export async function loadBuiltinOfflineSamples(): Promise<boolean> {
  if (builtinLoaded) return true;
  try {
    const res = await fetch(`${BUILTIN_MEDIA_BASE}manifest.json`);
    if (!res.ok) return false;
    const manifest = (await res.json()) as BuiltinSamplesManifest;
    const map = buildBuiltinSampleMap(manifest);
    await samples(map);
    builtinLoaded = true;
    return true;
  } catch {
    return false;
  }
}

export async function registerProjectCustomSamples(
  manifest: ProjectSamplesManifest
): Promise<void> {
  if (!manifest.samples.length) return;
  const map = buildProjectSampleMap(manifest, manifest.preview ? "castrum-media://preview/" : undefined);
  await samples(map);
}
