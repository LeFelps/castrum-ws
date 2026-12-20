import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assertSafeSubpath,
  clearRecoverySnapshot,
  createProjectOnDisk,
  deleteTrackFile,
  importCustomSample,
  importLegacyWorkstationFile,
  loadProjectFromDisk,
  removeCustomSample,
  sanitizeId,
  saveTrackFile,
  writeRecoverySnapshot,
} from "../electron/services/project-storage";
import { createDefaultTrack } from "@/types/track";

describe("project-storage filesystem persistence", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "castrum-ws-test-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("sanitizes IDs and rejects path traversal", () => {
    expect(sanitizeId("  Sala de Estar! ")).toBe("sala_de_estar");
    expect(() => assertSafeSubpath(tmpDir, "..", "etc", "passwd")).toThrow();
  });

  it("creates, loads, updates, and deletes tracks cleanly on disk", async () => {
    const projectDir = path.join(tmpDir, "my-soundtrack");
    const created = await createProjectOnDisk(projectDir, {
      name: "Test Soundtrack",
      includeGdIgnore: true,
    });

    expect(created.project.name).toBe("Test Soundtrack");
    expect(created.tracks).toHaveLength(1);
    await expect(fs.stat(path.join(projectDir, ".gdignore"))).resolves.toBeDefined();

    const customTrack = createDefaultTrack("boss_theme", "Boss Theme", "main");
    customTrack.bpm = 170;
    await saveTrackFile(projectDir, customTrack);

    const reloaded = await loadProjectFromDisk(projectDir);
    expect(reloaded.tracks.map((t) => t.id)).toContain("boss_theme");
    expect(reloaded.tracks.find((t) => t.id === "boss_theme")?.bpm).toBe(170);

    await deleteTrackFile(projectDir, "boss_theme");
    const afterDelete = await loadProjectFromDisk(projectDir);
    expect(afterDelete.tracks.map((t) => t.id)).not.toContain("boss_theme");

    // Refuses to overwrite an existing project folder
    await expect(
      createProjectOnDisk(projectDir, { name: "Overwrite Attempt" })
    ).rejects.toThrow(/already exists/i);
  });

  it("writes, detects, and clears crash-recovery snapshots on save", async () => {
    const projectDir = path.join(tmpDir, "recovery-test");
    const created = await createProjectOnDisk(projectDir, { name: "Recovery" });
    const track = { ...created.tracks[0], title: "Unsaved Draft" };

    await writeRecoverySnapshot(projectDir, track);
    const loadedWithRecovery = await loadProjectFromDisk(projectDir);
    expect(loadedWithRecovery.recoverySnapshots).toHaveLength(1);
    expect(loadedWithRecovery.recoverySnapshots[0].track.title).toBe("Unsaved Draft");

    await saveTrackFile(projectDir, track);
    const loadedAfterSave = await loadProjectFromDisk(projectDir);
    expect(loadedAfterSave.recoverySnapshots).toHaveLength(0);

    // Explicit clear is idempotent
    await clearRecoverySnapshot(projectDir, track.id);
  });

  it("imports and removes custom one-shot and chromatic samples", async () => {
    const projectDir = path.join(tmpDir, "samples-test");
    await createProjectOnDisk(projectDir, { name: "Samples" });

    const dummyWav = path.join(tmpDir, "bell_c4.wav");
    await fs.writeFile(dummyWav, Buffer.from("RIFF0000WAVEfmt "));

    const manifest = await importCustomSample(projectDir, dummyWav, {
      kind: "chromatic",
      rootNote: "C4",
    });
    expect(manifest.samples).toHaveLength(1);
    expect(manifest.samples[0]).toMatchObject({
      id: "bell_c4",
      kind: "chromatic",
      rootNote: "c4",
    });

    const afterRemove = await removeCustomSample(projectDir, "bell_c4");
    expect(afterRemove.samples).toHaveLength(0);
  });

  it("imports legacy Catapimbas v2 JSON exports with instrument aliases", async () => {
    const legacyPath = path.join(tmpDir, "legacy.json");
    await fs.writeFile(
      legacyPath,
      JSON.stringify({
        format: "catapimbas-strudel-workstation/v2",
        tracks: [
          {
            id: "sala_de_estar",
            title: "Sala de Estar",
            subtitle: "Liquid DnB Lounge",
            category: "tower_section",
            gameContext: "Tier 1",
            loreHook: "Floating parlor",
            vibeTags: ["liquid-dnb"],
            bpm: 162,
            musicalKey: "D Dorian",
            sequenceStepSeconds: 8,
            layers: [
              {
                id: "se-flute",
                name: "Flute",
                role: "melody",
                color: "sage",
                enabled: true,
                mode: "notes",
                instrument: "tower_flute",
                drumBank: "none",
                pattern: "d4 f4 a4 c5",
                speed: 1,
                octaveShift: 0,
                stageLabel: "Room 1",
                unlockHint: "Start",
                gain: 0.7,
                lpf: 4000,
                lpq: 1,
                room: 0.3,
                delay: 0.1,
                delayTime: 0.25,
                grit: 0,
                attack: 0.02,
                release: 0.4,
                pan: 0,
                fmDepth: 0,
                stereoSpread: false,
                jungleChops: false,
                tapeDust: false,
                halfTime: false,
                customCodeEnabled: false,
                customCode: "",
              },
            ],
          },
        ],
      }),
      "utf8"
    );

    const destDir = path.join(tmpDir, "imported-project");
    const imported = await importLegacyWorkstationFile(destDir, legacyPath, "Imported OST");
    expect(imported.tracks).toHaveLength(1);
    expect(imported.tracks[0].adaptive.enabled).toBe(true);
    expect(imported.tracks[0].metadata.gameContext).toBe("Tier 1");
    expect(imported.tracks[0].layers[0].instrument).toBe("pastoral_flute");
  });
});
