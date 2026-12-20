import path from "node:path";
import { ipcMain } from "electron";
import type { SoundtrackManifest } from "../../src/types/manifest";
import type { ExportConfig, FullMixFormat } from "../../src/types/project";
import type { TrackDocument } from "../../src/types/track";
import {
  checkFfmpegAvailable,
  computeTrackContentHash,
  encodeAudioFromWavBuffer,
  readExistingManifest,
  writeSoundtrackManifest,
} from "../services/ffmpeg";
import { sanitizeId } from "../services/project-storage";

export interface ExportStemPayload {
  index: number;
  layerId: string;
  wavBytes: Uint8Array;
}

export interface WriteTrackAudioRequest {
  projectDir: string;
  exportConfig: ExportConfig;
  trackId: string;
  stems: ExportStemPayload[];
  fullMixWavBytes?: Uint8Array;
}

export interface WrittenTrackAudioResult {
  targetDir: string;
  stemFiles: Record<string, { file: string; wavFile?: string }>;
  fullMixFile?: string;
}

export function resolveExportTargetDir(
  projectDir: string,
  targetDir: string
): string {
  return path.isAbsolute(targetDir)
    ? path.resolve(targetDir)
    : path.resolve(projectDir, targetDir);
}

export function registerAudioExportIpc(): void {
  ipcMain.handle("castrum:export:check-ffmpeg", () => checkFfmpegAvailable());

  ipcMain.handle(
    "castrum:export:compute-hash",
    (_event, track: TrackDocument, exportConfig: ExportConfig) =>
      computeTrackContentHash(track, exportConfig)
  );

  ipcMain.handle(
    "castrum:export:read-manifest",
    async (_event, projectDir: string, exportConfig: ExportConfig) => {
      const targetDir = resolveExportTargetDir(projectDir, exportConfig.targetDir);
      return readExistingManifest(targetDir, exportConfig.manifestFile);
    }
  );

  ipcMain.handle(
    "castrum:export:write-track-audio",
    async (_event, req: WriteTrackAudioRequest): Promise<WrittenTrackAudioResult> => {
      const targetDir = resolveExportTargetDir(
        req.projectDir,
        req.exportConfig.targetDir
      );
      const safeTrackId = sanitizeId(req.trackId);
      const trackOutDir = path.join(targetDir, safeTrackId);

      const stemFiles: Record<string, { file: string; wavFile?: string }> = {};

      for (const stem of req.stems) {
        const prefix = String(stem.index + 1).padStart(2, "0");
        const safeLayerId = sanitizeId(stem.layerId);
        const primaryExt = req.exportConfig.format;
        const primaryRel = `${safeTrackId}/${prefix}_${safeLayerId}.${primaryExt}`;
        const primaryAbs = path.join(trackOutDir, `${prefix}_${safeLayerId}.${primaryExt}`);

        await encodeAudioFromWavBuffer(stem.wavBytes, primaryAbs, {
          format: primaryExt,
          oggQuality: req.exportConfig.oggQuality,
        });

        let wavRel: string | undefined;
        if (req.exportConfig.alsoExportWav && primaryExt !== "wav") {
          wavRel = `${safeTrackId}/${prefix}_${safeLayerId}.wav`;
          const wavAbs = path.join(trackOutDir, `${prefix}_${safeLayerId}.wav`);
          await encodeAudioFromWavBuffer(stem.wavBytes, wavAbs, { format: "wav" });
        }

        stemFiles[stem.layerId] = { file: primaryRel, wavFile: wavRel };
      }

      let fullMixFile: string | undefined;
      if (req.exportConfig.exportFullMix && req.fullMixWavBytes) {
        const mixFmt: FullMixFormat = req.exportConfig.fullMixFormat ?? "ogg";
        fullMixFile = `${safeTrackId}/${safeTrackId}_full_mix.${mixFmt}`;
        const mixAbs = path.join(
          trackOutDir,
          `${safeTrackId}_full_mix.${mixFmt}`
        );
        await encodeAudioFromWavBuffer(req.fullMixWavBytes, mixAbs, {
          format: mixFmt,
          oggQuality: req.exportConfig.oggQuality,
        });
      }

      return { targetDir, stemFiles, fullMixFile };
    }
  );

  ipcMain.handle(
    "castrum:export:write-manifest",
    async (
      _event,
      projectDir: string,
      exportConfig: ExportConfig,
      manifest: SoundtrackManifest
    ) => {
      const targetDir = resolveExportTargetDir(projectDir, exportConfig.targetDir);
      return writeSoundtrackManifest(targetDir, exportConfig.manifestFile, manifest);
    }
  );
}
