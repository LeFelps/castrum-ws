#!/usr/bin/env node
/**
 * Migrates a legacy Catapimbas! `game-tracks.ts` seed file into a clean,
 * Git-friendly Castrum WS project folder on disk (with `.gdignore`,
 * `castrum-project.json`, and 1 file per track under `tracks/*.track.json`).
 *
 * Usage:
 *   node scripts/migrate-catapimbas.mjs <source-game-tracks.ts> <target-project-dir>
 */
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import ts from "typescript";

const LEGACY_INSTRUMENT_ALIASES = {
  tower_flute: "pastoral_flute",
  arcane_bell: "glass_music_box",
  ror_lead: "analog_saw_lead",
  arcane_pluck: "plucked_harp",
  planar_stab: "resonant_square",
  arcane_perc: "space_perc",
};

function sanitizeId(raw) {
  return (
    String(raw)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "track"
  );
}

function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function lcm(a, b) {
  return Math.round((a * b) / gcd(a, b));
}

function computeRecommendedLoopBars(layers) {
  let bars = 1;
  for (const layer of layers) {
    if (!layer.enabled) continue;
    const effectiveSpeed = layer.halfTime ? layer.speed * 0.5 : layer.speed;
    const slowFactor = effectiveSpeed < 1 ? Math.round(1 / effectiveSpeed) : 1;
    let altBars = 1;
    const match = /<([^<>]+)>/.exec(layer.pattern || "");
    if (match) {
      const inner = match[1].trim();
      let depth = 0;
      let count = 0;
      let inToken = false;
      for (const ch of inner) {
        if (ch === "[") depth++;
        else if (ch === "]") depth = Math.max(0, depth - 1);
        if (depth === 0 && /\s/.test(ch)) inToken = false;
        else if (!inToken) {
          inToken = true;
          count++;
        }
      }
      if (count > 1) altBars = count;
    }
    bars = lcm(bars, Math.max(1, slowFactor * altBars));
  }
  return Math.max(4, Math.min(16, bars));
}

async function loadLegacyTracks(sourceTsPath) {
  const tsSource = await fs.readFile(sourceTsPath, "utf8");
  const { outputText: code } = ts.transpileModule(tsSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const sandbox = { exports: {}, module: { exports: {} } };
  vm.runInNewContext(code, sandbox, { filename: sourceTsPath });
  const exported = sandbox.module.exports?.INITIAL_GAME_TRACKS ?? sandbox.exports?.INITIAL_GAME_TRACKS;
  if (!Array.isArray(exported)) {
    throw new Error("Expected INITIAL_GAME_TRACKS export in source file.");
  }
  return exported;
}

export async function migrateCatapimbasSoundtrack(sourceTsPath, targetDir) {
  const legacyTracks = await loadLegacyTracks(sourceTsPath);
  const outDir = path.resolve(targetDir);

  await fs.mkdir(path.join(outDir, "tracks"), { recursive: true });
  await fs.mkdir(path.join(outDir, "patterns"), { recursive: true });
  await fs.mkdir(path.join(outDir, "samples"), { recursive: true });

  // Prevent Godot from importing source JSONs or raw project samples
  await fs.writeFile(path.join(outDir, ".gdignore"), "", "utf8");

  const projectConfig = {
    schemaVersion: 1,
    name: "Catapimbas! Original Soundtrack",
    description: "Adaptive roguelite soundtrack for Catapimbas!",
    defaultBpm: 140,
    defaultLoopBars: 8,
    groups: [
      { id: "tower_section", label: "Tower Sections", accent: "terracotta" },
      { id: "boss_finale", label: "Rooftop & Finale Bosses", accent: "plum" },
      { id: "hub_encounter", label: "Hub & Special Encounters", accent: "sage" },
      { id: "menu_story", label: "Menus & Narrative", accent: "eucalyptus" },
    ],
    export: {
      targetDir: "../../assets/audio/music",
      format: "ogg",
      oggQuality: 6,
      alsoExportWav: false,
      exportFullMix: false,
      fullMixFormat: "ogg",
      applyMasterEqToStems: false,
      sampleRate: 48000,
      manifestFile: "soundtrack-manifest.json",
      tailWrapMode: "two-pass",
    },
  };

  await fs.writeFile(
    path.join(outDir, "castrum-project.json"),
    `${JSON.stringify(projectConfig, null, 2)}\n`,
    "utf8"
  );
  await fs.writeFile(
    path.join(outDir, "patterns", "library.json"),
    "[]\n",
    "utf8"
  );
  await fs.writeFile(
    path.join(outDir, "samples", "manifest.json"),
    `${JSON.stringify({ schemaVersion: 1, samples: [] }, null, 2)}\n`,
    "utf8"
  );

  const writtenIds = [];

  for (const legacy of legacyTracks) {
    const id = sanitizeId(legacy.id);
    const layerCount = Math.max(1, legacy.layers.length);
    const layers = legacy.layers.map((rawLayer, idx) => {
      const { stageLabel, unlockHint, ...rest } = rawLayer;
      const threshold =
        idx === 0 ? 0 : Math.min(95, Math.round((idx / layerCount) * 100));
      return {
        ...rest,
        instrument:
          LEGACY_INSTRUMENT_ALIASES[rawLayer.instrument] ?? rawLayer.instrument,
        adaptive: {
          stageLabel: stageLabel ?? `Stage ${idx + 1}`,
          unlockThreshold: threshold,
          fadeInSec: idx === 0 ? 1.0 : 1.8,
          hint: unlockHint ?? "",
        },
      };
    });

    const metadata = {};
    if (legacy.gameContext) metadata.gameContext = legacy.gameContext;
    if (legacy.loreHook) metadata.loreHook = legacy.loreHook;

    const doc = {
      schemaVersion: 1,
      id,
      title: legacy.title,
      description: legacy.subtitle ?? "",
      groupId: legacy.category ?? null,
      tags: Array.isArray(legacy.vibeTags) ? legacy.vibeTags : [],
      bpm: legacy.bpm,
      musicalKey: legacy.musicalKey,
      loopBars: computeRecommendedLoopBars(layers),
      adaptive: {
        enabled: true,
        parameterName: "Orb Charge",
        stepSeconds: legacy.sequenceStepSeconds ?? 8,
      },
      masterBus: {
        eqLowDb: 0,
        eqMidDb: 0,
        eqHighDb: 0,
        warmth: 0,
        glue: 0,
        limiterEnabled: true,
      },
      layers,
      metadata,
    };

    await fs.writeFile(
      path.join(outDir, "tracks", `${id}.track.json`),
      `${JSON.stringify(doc, null, 2)}\n`,
      "utf8"
    );
    writtenIds.push(id);
  }

  return { outDir, count: writtenIds.length, trackIds: writtenIds };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [src, dest] = process.argv.slice(2);
  if (!src || !dest) {
    console.error("Usage: node scripts/migrate-catapimbas.mjs <game-tracks.ts> <dest-dir>");
    process.exit(1);
  }
  const result = await migrateCatapimbasSoundtrack(src, dest);
  console.log(`Migrated ${result.count} tracks into ${result.outDir}:`, result.trackIds.join(", "));
}
