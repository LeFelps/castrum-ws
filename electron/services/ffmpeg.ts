import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { SoundtrackManifest } from "../../src/types/manifest";
import type { ExportConfig, FullMixFormat } from "../../src/types/project";
import type { TrackDocument } from "../../src/types/track";
import { atomicWriteJson } from "./project-storage";

const execFileAsync = promisify(execFile);

export interface FfmpegStatus {
  available: boolean;
  ffmpegVersion: string | null;
}

export async function checkFfmpegAvailable(): Promise<FfmpegStatus> {
  try {
    const { stdout } = await execFileAsync("ffmpeg", ["-version"]);
    const firstLine = stdout.split("\n")[0]?.trim() ?? "ffmpeg";
    return { available: true, ffmpegVersion: firstLine };
  } catch {
    return { available: false, ffmpegVersion: null };
  }
}

export interface EncodeAudioOptions {
  format: FullMixFormat;
  oggQuality?: number;
}

/**
 * Encodes a WAV byte buffer into `.ogg`, `.wav`, or `.mp3` atomically on disk.
 */
export async function encodeAudioFromWavBuffer(
  wavBytes: Uint8Array,
  outputPath: string,
  options: EncodeAudioOptions
): Promise<void> {
  const dir = path.dirname(outputPath);
  await fs.mkdir(dir, { recursive: true });

  const suffix = `${process.pid}.${crypto.randomBytes(4).toString("hex")}`;
  if (options.format === "wav") {
    const tmpOut = `${outputPath}.${suffix}.tmp`;
    await fs.writeFile(tmpOut, wavBytes);
    await fs.rename(tmpOut, outputPath);
    return;
  }

  const tmpWav = path.join(dir, `.castrum-in-${suffix}.wav`);
  const tmpOut = path.join(dir, `.castrum-out-${suffix}.${options.format}`);

  try {
    await fs.writeFile(tmpWav, wavBytes);
    const args: string[] = ["-y", "-loglevel", "error", "-i", tmpWav];

    if (options.format === "ogg") {
      const q = Math.max(0, Math.min(10, options.oggQuality ?? 6));
      args.push("-c:a", "libvorbis", "-q:a", String(q), tmpOut);
    } else if (options.format === "mp3") {
      args.push("-c:a", "libmp3lame", "-b:a", "320k", tmpOut);
    }

    await execFileAsync("ffmpeg", args);
    await fs.rename(tmpOut, outputPath);
  } finally {
    await fs.rm(tmpWav, { force: true }).catch(() => {});
    await fs.rm(tmpOut, { force: true }).catch(() => {});
  }
}

export interface AudioProbeInfo {
  sampleRate: number;
  channels: number;
  durationSec: number;
}

export async function probeAudioFile(filePath: string): Promise<AudioProbeInfo> {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "a:0",
    "-show_entries",
    "stream=sample_rate,channels,duration",
    "-of",
    "json",
    filePath,
  ]);
  const parsed = JSON.parse(stdout) as {
    streams?: Array<{ sample_rate?: string; channels?: number; duration?: string }>;
  };
  const stream = parsed.streams?.[0];
  return {
    sampleRate: Number(stream?.sample_rate ?? 0),
    channels: Number(stream?.channels ?? 0),
    durationSec: Number(stream?.duration ?? 0),
  };
}

/**
 * Deterministic SHA-256 content hash over all audio-affecting track & export settings.
 * Enables Batch Export to skip tracks whose rendered audio is already up to date.
 */
export function computeTrackContentHash(
  track: TrackDocument,
  exportConfig: ExportConfig
): string {
  const payload = {
    id: track.id,
    bpm: track.bpm,
    loopBars: track.loopBars,
    masterBus: track.masterBus,
    adaptive: track.adaptive,
    layers: track.layers.map((l) => ({
      id: l.id,
      enabled: l.enabled,
      mode: l.mode,
      instrument: l.instrument,
      drumBank: l.drumBank,
      pattern: l.pattern,
      speed: l.speed,
      octaveShift: l.octaveShift,
      gain: l.gain,
      lpf: l.lpf,
      lpq: l.lpq,
      hpf: l.hpf,
      room: l.room,
      roomSize: l.roomSize,
      delay: l.delay,
      delayTime: l.delayTime,
      delayFeedback: l.delayFeedback,
      clip: l.clip,
      vibrato: l.vibrato,
      grit: l.grit,
      attack: l.attack,
      decay: l.decay,
      sustain: l.sustain,
      release: l.release,
      pan: l.pan,
      fmDepth: l.fmDepth,
      unison: l.unison,
      subOsc: l.subOsc,
      stereoSpread: l.stereoSpread,
      stereoMode: l.stereoMode,
      jungleChops: l.jungleChops,
      chopIntensity: l.chopIntensity,
      chopStyle: l.chopStyle,
      tapeDust: l.tapeDust,
      tapeDustAmount: l.tapeDustAmount,
      halfTime: l.halfTime,
      swing: l.swing,
      filterSweep: l.filterSweep,
      phaser: l.phaser,
      tremolo: l.tremolo,
      canonEcho: l.canonEcho,
      vowel: l.vowel,
      evolution: l.evolution,
      customCodeEnabled: l.customCodeEnabled,
      customCode: l.customCode,
    })),
    exportConfig: {
      format: exportConfig.format,
      oggQuality: exportConfig.oggQuality,
      alsoExportWav: exportConfig.alsoExportWav,
      exportFullMix: exportConfig.exportFullMix,
      fullMixFormat: exportConfig.fullMixFormat,
      applyMasterEqToStems: exportConfig.applyMasterEqToStems,
      sampleRate: exportConfig.sampleRate,
    },
  };
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex");
}

export async function readExistingManifest(
  targetDir: string,
  manifestFile: string
): Promise<SoundtrackManifest | null> {
  try {
    const raw = await fs.readFile(path.join(targetDir, manifestFile), "utf8");
    return JSON.parse(raw) as SoundtrackManifest;
  } catch {
    return null;
  }
}

export async function writeSoundtrackManifest(
  targetDir: string,
  manifestFile: string,
  manifest: SoundtrackManifest
): Promise<string> {
  const outPath = path.join(targetDir, manifestFile);
  await atomicWriteJson(outPath, manifest);
  return outPath;
}
