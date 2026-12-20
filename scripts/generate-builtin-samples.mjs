#!/usr/bin/env node
/**
 * Generates Castrum WS's 100% offline, CC0-original built-in sample pack
 * (7 classic drum machine kits + 6 pitched melodic multisample instruments)
 * encoded as compact 48kHz OGG Vorbis files via ffmpeg.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SAMPLE_RATE = 48000;
const OUT_ROOT = path.resolve(process.cwd(), "resources", "samples");
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "castrum-samples-"));

// Deterministic PRNG (Mulberry32) so generated samples are bit-reproducible
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function encodeOgg(samplesL, samplesR, outPath) {
  const numFrames = samplesL.length;
  const channels = samplesR ? 2 : 1;
  const pcm = Buffer.alloc(numFrames * channels * 2);
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, samplesL[i]));
    pcm.writeInt16LE(Math.round(l * 32767), i * channels * 2);
    if (samplesR) {
      const r = Math.max(-1, Math.min(1, samplesR[i]));
      pcm.writeInt16LE(Math.round(r * 32767), i * channels * 2 + 2);
    }
  }
  const tmpWav = path.join(TMP_DIR, `tmp_${Math.random().toString(36).slice(2)}.raw`);
  fs.writeFileSync(tmpWav, pcm);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "s16le",
      "-ar",
      String(SAMPLE_RATE),
      "-ac",
      String(channels),
      "-i",
      tmpWav,
      "-c:a",
      "libvorbis",
      "-q:a",
      "4",
      outPath,
    ],
    { stdio: "inherit" }
  );
  fs.unlinkSync(tmpWav);
}

function noteToFreq(note) {
  const map = { c: 0, cs: 1, d: 2, ds: 3, e: 4, f: 5, fs: 6, g: 7, gs: 8, a: 9, as: 10, b: 11 };
  const m = /^([a-g]s?)(\d)$/.exec(note.toLowerCase());
  const semi = map[m[1]];
  const oct = Number(m[2]);
  const midi = (oct + 1) * 12 + semi;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Simple 1-pole lowpass/highpass helpers
function applyLowpass(buf, cutoffHz) {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / SAMPLE_RATE;
  const alpha = dt / (rc + dt);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y += alpha * (buf[i] - y);
    buf[i] = y;
  }
  return buf;
}

function applyHighpass(buf, cutoffHz) {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / SAMPLE_RATE;
  const alpha = rc / (rc + dt);
  let y = 0;
  let prevX = 0;
  for (let i = 0; i < buf.length; i++) {
    y = alpha * (y + buf[i] - prevX);
    prevX = buf[i];
    buf[i] = y;
  }
  return buf;
}

function normalize(buf, targetPeak = 0.9) {
  let max = 0;
  for (let i = 0; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i]));
  if (max > 1e-6) {
    const scale = targetPeak / max;
    for (let i = 0; i < buf.length; i++) buf[i] *= scale;
  }
  return buf;
}

const DRUM_KITS = [
  { id: "RolandTR909", bdStart: 165, bdEnd: 46, bdDec: 0.24, sdTone: 195, sdNoise: 0.72, hhHp: 7800, punch: 1.35 },
  { id: "RolandTR808", bdStart: 130, bdEnd: 38, bdDec: 0.42, sdTone: 175, sdNoise: 0.62, hhHp: 8400, punch: 1.05 },
  { id: "AkaiLinn", bdStart: 150, bdEnd: 52, bdDec: 0.20, sdTone: 225, sdNoise: 0.85, hhHp: 6800, punch: 1.25 },
  { id: "RolandTR707", bdStart: 155, bdEnd: 54, bdDec: 0.17, sdTone: 240, sdNoise: 0.78, hhHp: 7400, punch: 1.15 },
  { id: "ViscoSpaceDrum", bdStart: 220, bdEnd: 58, bdDec: 0.28, sdTone: 310, sdNoise: 0.55, hhHp: 5600, punch: 1.2 },
  { id: "RolandTR606", bdStart: 145, bdEnd: 49, bdDec: 0.16, sdTone: 210, sdNoise: 0.80, hhHp: 9000, punch: 1.1 },
  { id: "OberheimDMX", bdStart: 160, bdEnd: 48, bdDec: 0.22, sdTone: 205, sdNoise: 0.88, hhHp: 7100, punch: 1.3 },
];

function synthDrum(kit, piece, seed) {
  const rng = createRng(seed);
  const makeBuf = (sec) => new Float32Array(Math.floor(SAMPLE_RATE * sec));
  const twoPi = Math.PI * 2;

  if (piece === "bd") {
    const buf = makeBuf(kit.bdDec + 0.08);
    let phase = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / SAMPLE_RATE;
      const freq = kit.bdEnd + (kit.bdStart - kit.bdEnd) * Math.exp(-t / 0.032);
      phase += (twoPi * freq) / SAMPLE_RATE;
      const click = Math.exp(-t / 0.004) * (rng() * 0.4 + 0.4);
      const env = Math.exp(-t / (kit.bdDec * 0.55));
      buf[i] = Math.tanh((Math.sin(phase) * env + click * 0.35) * kit.punch);
    }
    return normalize(buf, 0.92);
  }

  if (piece === "sd") {
    const buf = makeBuf(0.24);
    const noise = makeBuf(0.24);
    let phase = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / SAMPLE_RATE;
      noise[i] = (rng() * 2 - 1) * Math.exp(-t / 0.065);
    }
    applyHighpass(noise, 1300);
    for (let i = 0; i < buf.length; i++) {
      const t = i / SAMPLE_RATE;
      const freq = kit.sdTone * (0.72 + 0.28 * Math.exp(-t / 0.025));
      phase += (twoPi * freq) / SAMPLE_RATE;
      const body = Math.sin(phase) * Math.exp(-t / 0.045) * 0.65;
      buf[i] = Math.tanh((body + noise[i] * kit.sdNoise) * 1.25);
    }
    return normalize(buf, 0.88);
  }

  if (piece === "hh" || piece === "oh") {
    const dur = piece === "hh" ? 0.065 : 0.32;
    const dec = piece === "hh" ? 0.018 : 0.11;
    const buf = makeBuf(dur);
    const ratios = [1, 1.342, 1.618, 2.071, 2.411, 3.12];
    for (let i = 0; i < buf.length; i++) {
      const t = i / SAMPLE_RATE;
      let metal = 0;
      for (const r of ratios) {
        metal += Math.sign(Math.sin(twoPi * 420 * r * t)) * 0.12;
      }
      const n = (rng() * 2 - 1) * 0.65;
      buf[i] = (n + metal) * Math.exp(-t / dec);
    }
    applyHighpass(buf, kit.hhHp);
    return normalize(buf, 0.78);
  }

  if (piece === "cp") {
    const buf = makeBuf(0.22);
    for (let i = 0; i < buf.length; i++) {
      const t = i / SAMPLE_RATE;
      const burst =
        (t < 0.011 ? 1 : 0) +
        (t >= 0.012 && t < 0.023 ? 0.9 : 0) +
        (t >= 0.024 && t < 0.035 ? 0.85 : 0);
      const tail = t >= 0.03 ? Math.exp(-(t - 0.03) / 0.055) : 0;
      buf[i] = (rng() * 2 - 1) * Math.min(1, burst + tail);
    }
    applyHighpass(buf, 950);
    applyLowpass(buf, 3800);
    return normalize(buf, 0.86);
  }

  if (piece === "rim") {
    const buf = makeBuf(0.065);
    for (let i = 0; i < buf.length; i++) {
      const t = i / SAMPLE_RATE;
      const tone =
        Math.sin(twoPi * 1680 * t) * 0.6 +
        Math.sin(twoPi * 485 * t) * 0.45 +
        (rng() * 2 - 1) * 0.25;
      buf[i] = tone * Math.exp(-t / 0.014);
    }
    return normalize(buf, 0.82);
  }

  if (piece === "cb") {
    const buf = makeBuf(0.26);
    for (let i = 0; i < buf.length; i++) {
      const t = i / SAMPLE_RATE;
      const s =
        Math.sign(Math.sin(twoPi * 540 * t)) * 0.5 +
        Math.sign(Math.sin(twoPi * 800 * t)) * 0.5;
      buf[i] = s * Math.exp(-t / 0.075);
    }
    applyHighpass(buf, 600);
    applyLowpass(buf, 2600);
    return normalize(buf, 0.78);
  }

  if (piece === "lt" || piece === "mt" || piece === "ht") {
    const startF = piece === "lt" ? 130 : piece === "mt" ? 195 : 280;
    const endF = startF * 0.54;
    const buf = makeBuf(0.28);
    let phase = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / SAMPLE_RATE;
      const f = endF + (startF - endF) * Math.exp(-t / 0.07);
      phase += (twoPi * f) / SAMPLE_RATE;
      buf[i] = Math.sin(phase) * Math.exp(-t / 0.11);
    }
    return normalize(buf, 0.86);
  }

  // Cymbals (cr / rd)
  const dur = piece === "cr" ? 0.75 : 0.42;
  const dec = piece === "cr" ? 0.26 : 0.15;
  const buf = makeBuf(dur);
  for (let i = 0; i < buf.length; i++) {
    const t = i / SAMPLE_RATE;
    const bell = piece === "rd" ? Math.sin(twoPi * 2950 * t) * 0.22 * Math.exp(-t / 0.08) : 0;
    buf[i] = ((rng() * 2 - 1) * 0.8 + bell) * Math.exp(-t / dec);
  }
  applyHighpass(buf, piece === "cr" ? 4200 : 5200);
  return normalize(buf, 0.75);
}

const MELODIC_INSTRUMENTS = [
  { id: "sf_piano", label: "Acoustic Piano", notes: ["c2", "f2", "c3", "f3", "c4", "f4", "c5", "f5"], dur: 1.6 },
  { id: "sf_strings", label: "Chamber Strings", notes: ["c2", "f2", "c3", "f3", "c4", "f4", "c5"], dur: 2.0 },
  { id: "sf_flute", label: "Pastoral Flute", notes: ["c4", "f4", "c5", "f5", "c6"], dur: 1.5 },
  { id: "sf_harp", label: "Plucked Harp", notes: ["c3", "f3", "c4", "f4", "c5", "f5"], dur: 1.5 },
  { id: "sf_bass", label: "Warm Acoustic Bass", notes: ["c1", "f1", "c2", "f2", "c3"], dur: 1.4 },
  { id: "sf_celesta", label: "Glass Celesta / Bell", notes: ["c4", "f4", "c5", "f5", "c6"], dur: 1.8 },
];

function synthMelodic(instId, freq, dur, seed) {
  const rng = createRng(seed);
  const len = Math.floor(SAMPLE_RATE * dur);
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const twoPi = Math.PI * 2;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const fadeOut = t > dur - 0.08 ? Math.max(0, (dur - t) / 0.08) : 1;

    if (instId === "sf_piano") {
      const env = (1 - Math.exp(-t / 0.004)) * Math.exp(-t / 0.55) * fadeOut;
      const hammer = Math.exp(-t / 0.012) * (rng() * 2 - 1) * 0.08;
      const sL =
        Math.sin(twoPi * freq * t) * 0.65 +
        Math.sin(twoPi * freq * 2.001 * t) * 0.28 * Math.exp(-t / 0.35) +
        Math.sin(twoPi * freq * 3.003 * t) * 0.14 * Math.exp(-t / 0.22) +
        Math.sin(twoPi * freq * 4.005 * t) * 0.07 * Math.exp(-t / 0.15) +
        hammer;
      const sR =
        Math.sin(twoPi * freq * 0.9994 * t) * 0.65 +
        Math.sin(twoPi * freq * 2.002 * t) * 0.28 * Math.exp(-t / 0.35) +
        Math.sin(twoPi * freq * 2.998 * t) * 0.14 * Math.exp(-t / 0.22) +
        hammer;
      left[i] = sL * env;
      right[i] = sR * env;
    } else if (instId === "sf_strings") {
      const atk = Math.min(1, t / 0.24);
      const vib = 1 + 0.0045 * Math.sin(twoPi * 4.8 * t);
      let sL = 0;
      let sR = 0;
      const detunes = [-0.007, -0.0025, 0.0025, 0.007];
      for (let d = 0; d < detunes.length; d++) {
        const f = freq * vib * (1 + detunes[d]);
        const saw =
          Math.sin(twoPi * f * t) * 0.55 +
          Math.sin(twoPi * f * 2 * t) * 0.28 +
          Math.sin(twoPi * f * 3 * t) * 0.15 +
          Math.sin(twoPi * f * 4 * t) * 0.08;
        if (d % 2 === 0) sL += saw * 0.45;
        else sR += saw * 0.45;
      }
      left[i] = sL * atk * fadeOut;
      right[i] = sR * atk * fadeOut;
    } else if (instId === "sf_flute") {
      const atk = Math.min(1, t / 0.09);
      const vib = 1 + 0.005 * Math.sin(twoPi * 5.2 * t) * Math.min(1, t / 0.35);
      const breath = (rng() * 2 - 1) * 0.055 * Math.exp(-t / 0.22);
      const f = freq * vib;
      const core =
        Math.sin(twoPi * f * t) * 0.8 +
        Math.sin(twoPi * f * 2 * t) * 0.18 +
        Math.sin(twoPi * f * 3 * t) * 0.06 +
        breath;
      left[i] = core * atk * fadeOut;
      right[i] = core * atk * fadeOut * 0.96;
    } else if (instId === "sf_harp") {
      const env = (1 - Math.exp(-t / 0.003)) * Math.exp(-t / 0.45) * fadeOut;
      const pluck =
        Math.sin(twoPi * freq * t) * 0.65 +
        Math.sin(twoPi * freq * 2 * t) * 0.25 * Math.exp(-t / 0.25) +
        Math.sin(twoPi * freq * 3 * t) * 0.12 * Math.exp(-t / 0.14) +
        Math.sin(twoPi * freq * 5 * t) * 0.06 * Math.exp(-t / 0.08);
      left[i] = pluck * env;
      right[i] = pluck * env * (0.95 + 0.05 * Math.sin(twoPi * 2.5 * t));
    } else if (instId === "sf_bass") {
      const env = (1 - Math.exp(-t / 0.008)) * Math.exp(-t / 0.48) * fadeOut;
      const core =
        Math.sin(twoPi * freq * t) * 0.78 +
        Math.sin(twoPi * freq * 2 * t) * 0.24 * Math.exp(-t / 0.26) +
        Math.sin(twoPi * freq * 3 * t) * 0.09 * Math.exp(-t / 0.12);
      left[i] = Math.tanh(core * 1.15) * env;
      right[i] = left[i];
    } else {
      // sf_celesta
      const env = (1 - Math.exp(-t / 0.002)) * Math.exp(-t / 0.62) * fadeOut;
      const chime =
        Math.sin(twoPi * freq * t) * 0.68 +
        Math.sin(twoPi * freq * 2.756 * t) * 0.24 * Math.exp(-t / 0.28) +
        Math.sin(twoPi * freq * 5.404 * t) * 0.11 * Math.exp(-t / 0.14);
      left[i] = chime * env;
      right[i] = chime * env * 0.98;
    }
  }

  if (instId === "sf_strings") {
    applyLowpass(left, 3400);
    applyLowpass(right, 3400);
  }
  return [normalize(left, 0.85), normalize(right, 0.85)];
}

const PIECES = ["bd", "sd", "hh", "oh", "rim", "cp", "cb", "lt", "mt", "ht", "cr", "rd"];
const manifest = { schemaVersion: 1, drums: {}, melodic: {} };

let seed = 1001;
for (const kit of DRUM_KITS) {
  manifest.drums[kit.id] = {};
  for (const piece of PIECES) {
    const relPath = `drums/${kit.id}/${piece}.ogg`;
    const samples = synthDrum(kit, piece, seed++);
    encodeOgg(samples, null, path.join(OUT_ROOT, relPath));
    manifest.drums[kit.id][piece] = relPath;
  }
}

for (const inst of MELODIC_INSTRUMENTS) {
  manifest.melodic[inst.id] = { label: inst.label, notes: {} };
  for (const note of inst.notes) {
    const relPath = `melodic/${inst.id}/${note}.ogg`;
    const [l, r] = synthMelodic(inst.id, noteToFreq(note), inst.dur, seed++);
    encodeOgg(l, r, path.join(OUT_ROOT, relPath));
    manifest.melodic[inst.id].notes[note] = relPath;
  }
}

fs.writeFileSync(
  path.join(OUT_ROOT, "manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
  "utf8"
);
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log("Generated built-in offline sample pack in", OUT_ROOT);
