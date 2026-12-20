import type { TrackDocument } from "@/types/track";

export interface LoopTiming {
  cps: number;
  loopDurationSec: number;
  loopSamples: number;
}

export interface PeakAnalysis {
  peakLinear: number;
  peakDbfs: number;
  clipped: boolean;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function lcm(a: number, b: number): number {
  return Math.round((a * b) / gcd(a, b));
}

/**
 * Estimates a clean musical loop length in bars from the LCM of each enabled layer's
 * effective cycle period (speed/halfTime and alternating `<...>` bar counts).
 */
export function computeRecommendedLoopBars(track: TrackDocument): number {
  let bars = 1;
  for (const layer of track.layers) {
    if (!layer.enabled) continue;
    const effectiveSpeed = layer.halfTime ? layer.speed * 0.5 : layer.speed;
    const slowFactor = effectiveSpeed < 1 ? Math.round(1 / effectiveSpeed) : 1;

    // Detect top-level `<a b c d>` alternating bar count
    let altBars = 1;
    const angleMatch = /<([^<>]+)>/.exec(layer.pattern);
    if (angleMatch) {
      const inner = angleMatch[1].trim();
      let depth = 0;
      let count = 0;
      let inToken = false;
      for (const ch of inner) {
        if (ch === "[") depth++;
        else if (ch === "]") depth = Math.max(0, depth - 1);
        if (depth === 0 && /\s/.test(ch)) {
          inToken = false;
        } else if (!inToken) {
          inToken = true;
          count++;
        }
      }
      if (count > 1) altBars = count;
    }

    const layerCycleBars = Math.max(1, slowFactor * altBars);
    bars = lcm(bars, layerCycleBars);
  }
  return Math.max(1, Math.min(32, bars));
}

export function computeLoopTiming(
  bpm: number,
  loopBars: number,
  sampleRate: 44100 | 48000
): LoopTiming {
  const safeBpm = Math.max(40, Math.min(300, bpm));
  const safeBars = Math.max(1, Math.floor(loopBars));
  const cps = safeBpm / 60 / 4;
  const loopDurationSec = safeBars / cps;
  const loopSamples = Math.round(loopDurationSec * sampleRate);
  return { cps, loopDurationSec, loopSamples };
}

/**
 * Slices the second pass `[loopSamples .. 2 * loopSamples]` from a 2-pass render
 * so reverb tails, delay feedback, and LFO filter sweeps wrap seamlessly across bar 1.
 */
export function sliceSecondPassTailWrap(
  fullLeft: Float32Array,
  fullRight: Float32Array,
  loopSamples: number
): { left: Float32Array; right: Float32Array } {
  const start = Math.min(loopSamples, Math.max(0, fullLeft.length - loopSamples));
  const left = new Float32Array(loopSamples);
  const right = new Float32Array(loopSamples);
  for (let i = 0; i < loopSamples; i++) {
    const idx = start + i;
    left[i] = idx < fullLeft.length ? fullLeft[idx] : 0;
    right[i] = idx < fullRight.length ? fullRight[idx] : 0;
  }
  return { left, right };
}

export function analyzeStereoPeakDbfs(
  left: Float32Array,
  right: Float32Array
): PeakAnalysis {
  let peakLinear = 0;
  const len = Math.min(left.length, right.length);
  for (let i = 0; i < len; i++) {
    const al = Math.abs(left[i]);
    const ar = Math.abs(right[i]);
    if (al > peakLinear) peakLinear = al;
    if (ar > peakLinear) peakLinear = ar;
  }
  const peakDbfs =
    peakLinear > 1e-7
      ? Number((20 * Math.log10(peakLinear)).toFixed(2))
      : -120;
  return {
    peakLinear,
    peakDbfs,
    clipped: peakLinear >= 0.99,
  };
}

/**
 * Encodes stereo Float32 PCM arrays into a standard 16-bit PCM RIFF WAV byte buffer.
 */
export function encodeStereoFloat32ToWavBuffer(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Uint8Array {
  const numFrames = Math.min(left.length, right.length);
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, bytesPerSample * 8, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, Math.round(l * 32767), true);
    view.setInt16(offset + 2, Math.round(r * 32767), true);
    offset += 4;
  }

  return new Uint8Array(buffer);
}
