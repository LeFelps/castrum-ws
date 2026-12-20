import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  analyzeStereoPeakDbfs,
  computeLoopTiming,
  computeRecommendedLoopBars,
  encodeStereoFloat32ToWavBuffer,
  sliceSecondPassTailWrap,
} from "@/audio/export-math";
import {
  checkFfmpegAvailable,
  computeTrackContentHash,
  encodeAudioFromWavBuffer,
  probeAudioFile,
  readExistingManifest,
  writeSoundtrackManifest,
} from "../electron/services/ffmpeg";
import { DEFAULT_EXPORT_CONFIG } from "@/types/project";
import { createDefaultTrack } from "@/types/track";

describe("Phase 4 seamless export math, hashing, ffmpeg encoding & manifest", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "castrum-export-test-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("computes recommended loopBars from alternating chords and slow factors", () => {
    const track = createDefaultTrack("lcm_test", "LCM Test");
    // Layer 0 has 4 chords @ speed 0.5 -> 8 bars
    expect(computeRecommendedLoopBars(track)).toBe(8);
  });

  it("computes exact cycle-aligned loop duration and integer sample count", () => {
    const timing = computeLoopTiming(120, 4, 48000);
    expect(timing.cps).toBeCloseTo(0.5, 6);
    expect(timing.loopDurationSec).toBeCloseTo(8.0, 6);
    expect(timing.loopSamples).toBe(384000);
  });

  it("slices second pass for 2-pass tail wrap and reports accurate peak dBFS", () => {
    const fullL = new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]);
    const fullR = new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.5, 0.5, 0.5]);
    const sliced = sliceSecondPassTailWrap(fullL, fullR, 4);
    expect(Array.from(sliced.left)).toEqual([0.5, 0.6, 0.7, 0.8].map((n) => Math.fround(n)));

    const peak = analyzeStereoPeakDbfs(sliced.left, sliced.right);
    expect(peak.clipped).toBe(false);
    expect(peak.peakDbfs).toBeCloseTo(20 * Math.log10(0.8), 1);
  });

  it("computes deterministic content hashes that change when audio settings change", () => {
    const track = createDefaultTrack("hash_test", "Hash Test");
    const h1 = computeTrackContentHash(track, DEFAULT_EXPORT_CONFIG);
    const h2 = computeTrackContentHash(track, DEFAULT_EXPORT_CONFIG);
    expect(h1).toBe(h2);

    const modified = { ...track, bpm: track.bpm + 2 };
    const h3 = computeTrackContentHash(modified, DEFAULT_EXPORT_CONFIG);
    expect(h3).not.toBe(h1);
  });

  it("encodes stereo WAV buffer to .wav, .ogg, and .mp3 and writes soundtrack-manifest.json", async () => {
    const sampleRate = 48000;
    const frames = sampleRate; // 1.0s stereo sine
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      const s = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5;
      left[i] = s;
      right[i] = s;
    }
    const wavBytes = encodeStereoFloat32ToWavBuffer(left, right, sampleRate);
    expect(wavBytes.byteLength).toBe(44 + frames * 4);

    const wavOut = path.join(tmpDir, "stem.wav");
    await encodeAudioFromWavBuffer(wavBytes, wavOut, { format: "wav" });
    expect((await fs.stat(wavOut)).size).toBe(wavBytes.byteLength);

    const ff = await checkFfmpegAvailable();
    if (ff.available) {
      const oggOut = path.join(tmpDir, "stem.ogg");
      await encodeAudioFromWavBuffer(wavBytes, oggOut, { format: "ogg", oggQuality: 6 });
      const oggProbe = await probeAudioFile(oggOut);
      expect(oggProbe.sampleRate).toBe(48000);
      expect(oggProbe.channels).toBe(2);
      expect(oggProbe.durationSec).toBeCloseTo(1.0, 1);

      const mp3Out = path.join(tmpDir, "mix.mp3");
      await encodeAudioFromWavBuffer(wavBytes, mp3Out, { format: "mp3" });
      expect((await fs.stat(mp3Out)).size).toBeGreaterThan(1000);
    }

    await writeSoundtrackManifest(tmpDir, "soundtrack-manifest.json", {
      schemaVersion: 1,
      generator: "castrum-ws",
      projectName: "Export Test",
      generatedAt: new Date().toISOString(),
      sampleRate: 48000,
      tracks: {},
    });
    const readBack = await readExistingManifest(tmpDir, "soundtrack-manifest.json");
    expect(readBack?.projectName).toBe("Export Test");
  });
});
