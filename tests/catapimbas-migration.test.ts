import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { compileTrackCode } from "@/audio/strudel-compiler";
import { loadProjectFromDisk } from "../electron/services/project-storage";
import { migrateCatapimbasSoundtrack } from "../scripts/migrate-catapimbas.mjs";

describe("Phase 5 Catapimbas! soundtrack migration parity", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "castrum-migrate-test-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("migrates legacy game-tracks.ts into a valid Castrum WS project with .gdignore and compiles cleanly", async () => {
    const sampleTs = path.join(tmpDir, "game-tracks.ts");
    await fs.writeFile(
      sampleTs,
      `
      export const INITIAL_GAME_TRACKS = [
        {
          id: "sala_de_estar",
          title: "Sala de Estar",
          subtitle: "Warm Liquid DnB",
          category: "tower_section",
          gameContext: "Tier 1",
          loreHook: "Floating parlor",
          vibeTags: ["Liquid Jungle"],
          bpm: 162,
          musicalKey: "D Dorian",
          sequenceStepSeconds: 8,
          layers: [
            {
              id: "se-flute",
              name: "Pastoral Flute",
              role: "melody",
              color: "sage",
              enabled: true,
              mode: "notes",
              instrument: "tower_flute",
              drumBank: "none",
              pattern: "<d4 f4 a4 c5>",
              speed: 0.5,
              octaveShift: 0,
              stageLabel: "Room 1",
              unlockHint: "Start",
              gain: 0.65,
              lpf: 3600,
              lpq: 1,
              room: 0.4,
              delay: 0.1,
              delayTime: 0.25,
              grit: 0,
              attack: 0.04,
              release: 0.5,
              pan: 0,
              fmDepth: 0.2,
              stereoSpread: false,
              jungleChops: false,
              tapeDust: false,
              halfTime: false,
              customCodeEnabled: false,
              customCode: ""
            }
          ]
        }
      ];
      `,
      "utf8"
    );

    const outDir = path.join(tmpDir, "soundtrack");
    const res = await migrateCatapimbasSoundtrack(sampleTs, outDir);
    expect(res.count).toBe(1);

    await expect(fs.stat(path.join(outDir, ".gdignore"))).resolves.toBeDefined();

    const loaded = await loadProjectFromDisk(outDir);
    expect(loaded.project.export.targetDir).toBe("../../assets/audio/music");
    expect(loaded.tracks).toHaveLength(1);
    expect(loaded.tracks[0].loopBars).toBe(8);
    expect(loaded.tracks[0].layers[0].instrument).toBe("pastoral_flute");

    const compiled = compileTrackCode(loaded.tracks[0], { useDedicatedOrbits: true });
    expect(compiled).toContain("setcps(");
    expect(compiled).toContain(".orbit(1)");
  });

  it("validates migrated Catapimbas soundtrack project on disk when present locally", async () => {
    const localProjectDir = "/home/fellcor/Projects/games/catapimbas!/audio/soundtrack";
    try {
      await fs.access(path.join(localProjectDir, "castrum-project.json"));
    } catch {
      return; // Skip on CI runners without local Catapimbas checkout
    }

    const loaded = await loadProjectFromDisk(localProjectDir);
    expect(loaded.tracks).toHaveLength(11);
    expect(loaded.project.groups).toHaveLength(4);
    for (const track of loaded.tracks) {
      expect(track.adaptive.enabled).toBe(true);
      expect(track.layers.length).toBeGreaterThanOrEqual(3);
      const code = compileTrackCode(track, { useDedicatedOrbits: true });
      expect(code).toContain("setcps(");
      expect(code).toContain(".orbit(1)");
    }
  });
});
