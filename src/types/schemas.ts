import { z } from "zod";
import {
  DEFAULT_ADAPTIVE_CONFIG,
  DEFAULT_MASTER_BUS,
  type TrackDocument,
  type TrackLayer,
} from "./track";
import {
  DEFAULT_EXPORT_CONFIG,
  type CastrumProject,
  type ProjectSamplesManifest,
} from "./project";

export const LEGACY_INSTRUMENT_ALIASES: Record<string, string> = {
  tower_flute: "pastoral_flute",
  arcane_bell: "glass_music_box",
  ror_lead: "analog_saw_lead",
  arcane_pluck: "plucked_harp",
  planar_stab: "resonant_square",
  arcane_perc: "space_perc",
};

export function resolveInstrumentAlias(id: string): string {
  return LEGACY_INSTRUMENT_ALIASES[id] ?? id;
}

const earthyAccentSchema = z.enum([
  "sage",
  "terracotta",
  "ochre",
  "plum",
  "eucalyptus",
]);

const layerRoleSchema = z.enum([
  "atmosphere",
  "drums",
  "bass",
  "melody",
  "texture",
]);

export const projectGroupSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().optional(),
  accent: earthyAccentSchema.default("sage"),
});

export const exportConfigSchema = z
  .object({
    targetDir: z.string().default(DEFAULT_EXPORT_CONFIG.targetDir),
    format: z.enum(["ogg", "wav"]).default(DEFAULT_EXPORT_CONFIG.format),
    oggQuality: z.number().min(0).max(10).default(DEFAULT_EXPORT_CONFIG.oggQuality),
    alsoExportWav: z.boolean().default(DEFAULT_EXPORT_CONFIG.alsoExportWav),
    exportFullMix: z.boolean().default(DEFAULT_EXPORT_CONFIG.exportFullMix),
    fullMixFormat: z
      .enum(["ogg", "wav", "mp3"])
      .default(DEFAULT_EXPORT_CONFIG.fullMixFormat),
    applyMasterEqToStems: z
      .boolean()
      .default(DEFAULT_EXPORT_CONFIG.applyMasterEqToStems),
    sampleRate: z
      .union([z.literal(44100), z.literal(48000)])
      .default(DEFAULT_EXPORT_CONFIG.sampleRate),
    manifestFile: z.string().default(DEFAULT_EXPORT_CONFIG.manifestFile),
    tailWrapMode: z.literal("two-pass").default("two-pass"),
  })
  .default(DEFAULT_EXPORT_CONFIG);

export const castrumProjectSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  name: z.string().min(1),
  description: z.string().default(""),
  defaultBpm: z.number().min(40).max(300).default(132),
  defaultLoopBars: z.number().int().min(1).max(64).default(4),
  groups: z.array(projectGroupSchema).default([]),
  export: exportConfigSchema,
  metadata: z.record(z.string()).optional(),
});

export const customSampleEntrySchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  file: z.string().min(1),
  kind: z.enum(["oneshot", "chromatic"]).default("oneshot"),
  rootNote: z.string().optional(),
});

export const projectSamplesManifestSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  samples: z.array(customSampleEntrySchema).default([]),
});

export const savedCustomPatternSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mode: z.enum(["notes", "drums"]),
  pattern: z.string(),
  createdAt: z.number().default(() => Date.now()),
});

const adaptiveStageSchema = z.object({
  stageLabel: z.string().default("Stage 1"),
  unlockThreshold: z.number().min(0).max(100).default(0),
  fadeInSec: z.number().min(0).max(10).default(1.5),
  hint: z.string().default(""),
});

export const masterBusSchema = z
  .object({
    eqLowDb: z.number().min(-6).max(6).default(0),
    eqMidDb: z.number().min(-6).max(6).default(0),
    eqHighDb: z.number().min(-6).max(6).default(0),
    warmth: z.number().min(0).max(1).default(0),
    glue: z.number().min(0).max(1).default(0),
    limiterEnabled: z.boolean().default(true),
  })
  .default(DEFAULT_MASTER_BUS);

export const adaptiveConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    parameterName: z.string().default("Intensity"),
    stepSeconds: z.number().min(2).max(30).default(8),
  })
  .default(DEFAULT_ADAPTIVE_CONFIG);

export const trackLayerSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    role: layerRoleSchema.default("atmosphere"),
    color: earthyAccentSchema.default("sage"),
    enabled: z.boolean().default(true),
    mode: z.enum(["notes", "drums"]).default("notes"),
    instrument: z.string().default("rhodes"),
    drumBank: z.string().default("RolandTR909"),
    pattern: z.string().default(""),
    speed: z.union([z.literal(0.25), z.literal(0.5), z.literal(1), z.literal(2)]).default(1),
    octaveShift: z.number().default(0),
    adaptive: adaptiveStageSchema.optional(),
    gain: z.number().min(0).max(1.6).default(0.75),
    lpf: z.number().min(80).max(20000).default(4000),
    lpq: z.number().min(0).max(15).default(1),
    room: z.number().min(0).max(1).default(0.25),
    delay: z.number().min(0).max(0.9).default(0),
    delayTime: z
      .union([
        z.literal(0.125),
        z.literal(0.1875),
        z.literal(0.25),
        z.literal(0.375),
        z.literal(0.5),
      ])
      .default(0.25),
    grit: z.number().min(0).max(1).default(0),
    attack: z.number().min(0).max(4).default(0.01),
    decay: z.number().min(0).max(4).optional(),
    sustain: z.number().min(0).max(1).optional(),
    release: z.number().min(0).max(6).default(0.35),
    pan: z.number().min(-1).max(1).default(0),
    fmDepth: z.number().min(0).max(10).default(0),
    unison: z.number().min(0).max(1).optional(),
    subOsc: z.number().min(0).max(0.8).optional(),
    stereoSpread: z.boolean().default(false),
    jungleChops: z.boolean().default(false),
    tapeDust: z.boolean().default(false),
    halfTime: z.boolean().default(false),
    customCodeEnabled: z.boolean().default(false),
    customCode: z.string().default(""),
  })
  .passthrough();

export const trackDocumentSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().default(""),
  groupId: z.string().nullable().default(null),
  tags: z.array(z.string()).default([]),
  bpm: z.number().min(40).max(300).default(132),
  musicalKey: z.string().default("D Dorian"),
  loopBars: z.number().int().min(1).max(64).default(4),
  adaptive: adaptiveConfigSchema,
  masterBus: masterBusSchema,
  layers: z.array(trackLayerSchema).default([]),
  metadata: z.record(z.string()).default({}),
});

export function parseProjectJson(raw: unknown): CastrumProject {
  return castrumProjectSchema.parse(raw) as CastrumProject;
}

export function parseSamplesManifestJson(raw: unknown): ProjectSamplesManifest {
  return projectSamplesManifestSchema.parse(raw) as ProjectSamplesManifest;
}

export function parseTrackJson(raw: unknown): TrackDocument {
  const parsed = trackDocumentSchema.parse(raw);
  const layers = parsed.layers.map((layer, idx) => {
    const rawObj = layer as Record<string, unknown>;
    const adaptive = layer.adaptive ?? {
      stageLabel:
        typeof rawObj.stageLabel === "string"
          ? rawObj.stageLabel
          : `Stage ${idx + 1}`,
      unlockThreshold: Math.min(100, idx * 20),
      fadeInSec: 1.5,
      hint: typeof rawObj.unlockHint === "string" ? rawObj.unlockHint : "",
    };
    return {
      ...layer,
      instrument: resolveInstrumentAlias(layer.instrument),
      adaptive,
    } as TrackLayer;
  });
  return {
    ...parsed,
    layers,
  } as TrackDocument;
}

/**
 * Converts a legacy Catapimbas workstation track object (from game-tracks.ts or v2 localStorage JSON)
 * into a clean Castrum WS v1 TrackDocument.
 */
export function convertLegacyTrackToDocument(legacy: Record<string, unknown>): TrackDocument {
  const id = String(legacy.id ?? `track_${Date.now()}`);
  const title = String(legacy.title ?? "Untitled Track");
  const subtitle = typeof legacy.subtitle === "string" ? legacy.subtitle : "";
  const category = typeof legacy.category === "string" ? legacy.category : null;
  const vibeTags = Array.isArray(legacy.vibeTags)
    ? legacy.vibeTags.filter((t): t is string => typeof t === "string")
    : [];
  const metadata: Record<string, string> = {};
  if (typeof legacy.gameContext === "string" && legacy.gameContext.trim()) {
    metadata.gameContext = legacy.gameContext.trim();
  }
  if (typeof legacy.loreHook === "string" && legacy.loreHook.trim()) {
    metadata.loreHook = legacy.loreHook.trim();
  }
  const rawLayers = Array.isArray(legacy.layers)
    ? (legacy.layers as Record<string, unknown>[])
    : [];
  const layerCount = Math.max(1, rawLayers.length);

  const layers: TrackLayer[] = rawLayers.map((rawLayer, idx) => {
    const stageLabel =
      typeof rawLayer.stageLabel === "string"
        ? rawLayer.stageLabel
        : `Stage ${idx + 1}`;
    const unlockHint =
      typeof rawLayer.unlockHint === "string" ? rawLayer.unlockHint : "";
    const threshold =
      idx === 0
        ? 0
        : Math.min(95, Math.round((idx / layerCount) * 100));

    const { stageLabel: _sl, unlockHint: _uh, ...rest } = rawLayer;
    return {
      ...rest,
      instrument: resolveInstrumentAlias(String(rawLayer.instrument ?? "rhodes")),
      adaptive: {
        stageLabel,
        unlockThreshold: threshold,
        fadeInSec: idx === 0 ? 1.0 : 1.8,
        hint: unlockHint,
      },
    } as unknown as TrackLayer;
  });

  return parseTrackJson({
    schemaVersion: 1,
    id,
    title,
    description: subtitle,
    groupId: category,
    tags: vibeTags,
    bpm: typeof legacy.bpm === "number" ? legacy.bpm : 132,
    musicalKey:
      typeof legacy.musicalKey === "string" ? legacy.musicalKey : "D Dorian",
    loopBars: 4,
    adaptive: {
      enabled: true,
      parameterName: "Orb Charge",
      stepSeconds:
        typeof legacy.sequenceStepSeconds === "number"
          ? legacy.sequenceStepSeconds
          : 8,
    },
    masterBus: { ...DEFAULT_MASTER_BUS },
    layers,
    metadata,
  });
}
