import { getInstrumentById } from "@/data/instruments";
import type { TrackDocument, TrackLayer } from "@/types/track";

export interface NodeControlOverride {
  timingDrift?: number;
  velocity?: number;
  panOffset?: number;
  clip?: number;
  filterTone?: "muffled" | "warm" | "normal" | "bright";
  delayThrow?: number;
  roomThrow?: number;
  pitchBend?: number;
  reverseHit?: boolean;
  octaveSparkle?: boolean;
}

export interface LoopRange {
  enabled: boolean;
  startBar: number; // 1-indexed inclusive
  endBar: number; // 1-indexed inclusive
}

export interface CompileLayerOptions {
  /** Dedicated Superdough orbit index (1..N) for glitch-free audio-thread fading/muting */
  orbitIndex?: number;
  /** Numeric analyzer ID for real-time per-track waveform capture */
  analyzerId?: number;
  /** Whether to produce human-clean strudel.cc export code (no .analyze / .orbit) */
  forExport?: boolean;
  /** Whether offline drum banks have loaded (if false, skips .bank so fallback synths sound) */
  samplesLoaded?: boolean;
  /** Optional A-B bar zoom range */
  loopRange?: LoopRange;
  /** Track loopBars (used for A-B zoom ratios) */
  trackLoopBars?: number;
}

function fmt(n: number, decimals = 2): string {
  return String(Number(n.toFixed(decimals)));
}

function escapeMini(pattern: string): string {
  return pattern.replace(/\\/g, "\\\\").replace(/"/g, '\\"').trim();
}

export function buildSinglePatternChain(
  layer: TrackLayer,
  rawPattern: string,
  opts: {
    forExport: boolean;
    samplesLoaded: boolean;
    override?: NodeControlOverride | null;
  }
): string {
  const { forExport, samplesLoaded, override } = opts;
  const inst = getInstrumentById(layer.instrument);
  const cleanPattern = escapeMini(rawPattern);

  let expr = "";
  if (layer.mode === "drums") {
    expr = `s("${cleanPattern}")`;
    const bank =
      layer.drumBank && layer.drumBank !== "none"
        ? layer.drumBank
        : inst.defaultBank && inst.defaultBank !== "none"
          ? inst.defaultBank
          : "";
    if (bank && (forExport || samplesLoaded)) {
      expr += `.bank("${bank}")`;
    }
  } else {
    expr = `note("${cleanPattern}")`;
    if (layer.octaveShift !== 0) {
      expr += `.add(note(${layer.octaveShift * 12}))`;
    }
    expr += `.s("${inst.synthSource}")`;
    if (inst.extraChain) {
      expr += inst.extraChain;
    }
  }

  // Speed & half-time groove
  const effectiveSpeed = layer.halfTime ? layer.speed * 0.5 : layer.speed;
  if (effectiveSpeed < 1) {
    expr += `.slow(${fmt(1 / effectiveSpeed, 2)})`;
  } else if (effectiveSpeed > 1) {
    expr += `.fast(${fmt(effectiveSpeed, 2)})`;
  }

  // Per-node timing drift
  if (override?.timingDrift && Math.abs(override.timingDrift) > 0.0001) {
    const absShift = Math.abs(override.timingDrift);
    expr +=
      override.timingDrift < 0
        ? `.early(${fmt(absShift, 5)})`
        : `.late(${fmt(absShift, 5)})`;
  }

  // Filter
  const sweep = layer.filterSweep ?? "off";
  if (override?.filterTone && override.filterTone !== "normal") {
    const baseHz = Math.max(220, Math.min(14000, layer.lpf));
    const mult =
      override.filterTone === "muffled"
        ? 0.32
        : override.filterTone === "warm"
          ? 0.62
          : 1.95;
    expr += `.lpf(${Math.max(180, Math.min(15500, Math.round(baseHz * mult)))})`;
  } else if (sweep !== "off") {
    const baseHz = Math.max(320, Math.min(12000, Math.round(layer.lpf)));
    const minHz = Math.max(180, Math.round(baseHz * 0.35));
    const maxHz = Math.min(15500, Math.round(baseHz * 1.45));
    const rateExpr =
      sweep === "slow" ? ".slow(8)" : sweep === "pulse" ? ".slow(2)" : ".fast(2)";
    expr += `.lpf(sine.range(${minHz},${maxHz})${rateExpr})`;
  } else if (layer.lpf < 15500) {
    expr += `.lpf(${Math.round(layer.lpf)})`;
  }

  if (layer.lpq > 0.25) {
    expr += `.lpq(${fmt(layer.lpq, 1)})`;
  }
  if (layer.hpf && layer.hpf > 20) {
    expr += `.hpf(${Math.round(layer.hpf)})`;
  }

  // Vowel formant filter
  if (layer.vowel && layer.vowel !== "off") {
    const vPattern = layer.vowel === "aei" ? "a e i o" : layer.vowel;
    expr += `.vowel("${vPattern}")`;
  }

  // Full ADSR & melodic shaping
  if (layer.mode === "notes") {
    if (layer.attack > 0.005) {
      expr += `.attack(${fmt(layer.attack, 3)})`;
    }
    if (layer.decay !== undefined && layer.decay > 0.02) {
      expr += `.decay(${fmt(layer.decay, 3)})`;
    }
    if (layer.sustain !== undefined && layer.sustain < 0.99) {
      expr += `.sustain(${fmt(layer.sustain, 2)})`;
    }
    if (layer.release > 0.05) {
      expr += `.release(${fmt(layer.release, 2)})`;
    }
    if (layer.fmDepth > 0.05) {
      expr += `.fm(${fmt(layer.fmDepth, 2)})`;
    }
    if (layer.unison && layer.unison > 0.02) {
      const detuneAmt = 0.08 + layer.unison * 0.32;
      expr += `.detune(${fmt(detuneAmt, 2)})`;
    }
    if (layer.vibrato && layer.vibrato > 0.05) {
      const vibRate = 2.2 + layer.vibrato * 0.85;
      const vibDepth = layer.vibrato * 0.085;
      expr += `.vib(${fmt(vibRate, 1)}).vibmod(${fmt(vibDepth, 2)})`;
    }
  }

  // Per-node pitch bend
  if (override?.pitchBend && Math.abs(override.pitchBend) > 0.05) {
    expr += `.penv(${override.pitchBend}).pdecay(0.14)`;
  }

  // Per-node reverse sample hit
  if (override?.reverseHit && layer.mode === "drums") {
    expr += `.speed(-1)`;
  }

  // Note length / legato
  const effectiveClip = override?.clip ?? layer.clip;
  if (effectiveClip !== undefined && Math.abs(effectiveClip - 1) > 0.03) {
    expr += `.clip(${fmt(effectiveClip, 2)})`;
  }

  // Reverb
  const effectiveRoom =
    override?.roomThrow && override.roomThrow > 0.01
      ? Math.max(layer.room, override.roomThrow)
      : layer.room;
  if (effectiveRoom > 0.02) {
    expr += `.room(${fmt(effectiveRoom, 2)})`;
    if (layer.roomSize !== undefined && Math.abs(layer.roomSize - 2) > 0.05) {
      expr += `.roomsize(${fmt(layer.roomSize, 1)})`;
    }
  }

  // Delay
  const effectiveDelay =
    override?.delayThrow && override.delayThrow > 0.01
      ? Math.max(layer.delay, override.delayThrow)
      : layer.delay;
  if (effectiveDelay > 0.02) {
    expr += `.delay(${fmt(effectiveDelay, 2)}).delaytime(${fmt(layer.delayTime, 4)})`;
    const fb =
      override?.delayThrow && override.delayThrow >= 0.7
        ? Math.max(layer.delayFeedback ?? 0.45, 0.68)
        : layer.delayFeedback;
    if (fb !== undefined && Math.abs(fb - 0.45) > 0.02) {
      expr += `.delayfeedback(${fmt(fb, 2)})`;
    }
  }

  // Phaser & Tremolo
  if (layer.phaser && layer.phaser > 0.05) {
    expr += `.phaser(${fmt(layer.phaser, 2)}).phaserdepth(0.55)`;
  }
  if (layer.tremolo && layer.tremolo > 0.05) {
    expr += `.tremolosync(${fmt(layer.tremolo, 1)}).tremolodepth(0.42)`;
  }

  // Saturation / Bitcrush grit
  if (layer.grit > 0.03) {
    expr += `.distort(${fmt(layer.grit * 1.1, 2)})`;
    if (layer.grit >= 0.35) {
      const crushBits = Math.max(5, Math.round(13 - layer.grit * 7));
      expr += `.crush(${crushBits})`;
    }
  }

  // Stereo pan
  const effectivePan = override?.panOffset ?? layer.pan;
  if (Math.abs(effectivePan) > 0.03) {
    expr += `.pan(${fmt((effectivePan + 1) * 0.5, 2)})`;
  }

  // Per-node velocity
  if (override?.velocity !== undefined && Math.abs(override.velocity - 1) > 0.02) {
    expr += `.velocity(${fmt(override.velocity, 2)})`;
  }

  // Per-node sparkle
  if (override?.octaveSparkle) {
    expr +=
      layer.mode === "notes"
        ? `.sometimesBy(0.35, x => x.add(note(12)))`
        : `.sometimesBy(0.35, x => x.fast(2))`;
  }

  // Swing
  if (layer.swing && layer.swing > 0) {
    expr += `.swing(${layer.swing})`;
  }

  // Loop evolution
  if (layer.evolution === "palindrome") {
    expr += `.palindrome()`;
  } else if (layer.evolution === "iter4") {
    expr += `.iter(4)`;
  } else if (layer.evolution === "iter8") {
    expr += `.iter(8)`;
  }

  // Canon echo
  if (layer.canonEcho && layer.canonEcho !== "off") {
    if (layer.mode === "notes") {
      const semi =
        layer.canonEcho === "fifth"
          ? 7
          : layer.canonEcho === "octave"
            ? 12
            : -12;
      expr += `.off(0.125, x => x.add(note(${semi})).velocity(0.5))`;
    } else {
      expr += `.off(0.125, x => x.velocity(0.45))`;
    }
  }

  // Vibe switches
  if (layer.jungleChops) {
    const chance = layer.chopIntensity ?? 0.26;
    const style = layer.chopStyle ?? "fast2";
    const fnExpr =
      style === "ply2"
        ? "x => x.ply(2)"
        : style === "rev"
          ? "rev"
          : "x => x.fast(2)";
    expr += `.sometimesBy(${fmt(chance, 2)}, ${fnExpr})`;
  }
  if (layer.tapeDust) {
    expr += `.degradeBy(${fmt(layer.tapeDustAmount ?? 0.14, 2)})`;
  }
  if (layer.stereoSpread) {
    const sMode = layer.stereoMode ?? "rev";
    if (sMode === "offbeat") {
      expr += `.jux(x => x.late(0.0625))`;
    } else if (sMode === "octave") {
      expr +=
        layer.mode === "notes"
          ? `.jux(x => x.add(note(12)))`
          : `.jux(x => x.fast(2))`;
    } else if (sMode === "fifth") {
      expr +=
        layer.mode === "notes"
          ? `.jux(x => x.add(note(7)))`
          : `.jux(x => x.late(0.125))`;
    } else {
      expr += `.jux(rev)`;
    }
  }

  // Sub-oscillator (-12 semitones sine blend for melodic voices, synced to layer timing)
  if (layer.mode === "notes" && layer.subOsc && layer.subOsc > 0.02) {
    const subGain = fmt(Math.min(0.8, layer.subOsc), 2);
    let subExpr = `note("${cleanPattern}").add(note(${layer.octaveShift * 12 - 12})).s("sine")`;
    if (effectiveSpeed < 1) {
      subExpr += `.slow(${fmt(1 / effectiveSpeed, 2)})`;
    } else if (effectiveSpeed > 1) {
      subExpr += `.fast(${fmt(effectiveSpeed, 2)})`;
    }
    if (layer.swing && layer.swing > 0) {
      subExpr += `.swing(${layer.swing})`;
    }
    subExpr += `.lpf(280).gain(${subGain})`;
    expr = `stack(${expr}, ${subExpr})`;
  }

  return expr;
}

export function compileLayerExpression(
  layer: TrackLayer,
  opts: CompileLayerOptions = {}
): string {
  const {
    orbitIndex,
    analyzerId,
    forExport = false,
    samplesLoaded = true,
  } = opts;

  if (layer.customCodeEnabled && layer.customCode.trim().length > 0) {
    let expr = layer.customCode.trim();
    if (!forExport) {
      if (orbitIndex !== undefined) {
        expr = `(${expr}).orbit(${orbitIndex})`;
      }
      if (analyzerId !== undefined) {
        expr = `(${expr}).analyze(${analyzerId})`;
      }
    }
    return expr;
  }

  const trimmedPattern = layer.pattern.trim();
  if (!trimmedPattern) {
    return "silence";
  }

  let expr = buildSinglePatternChain(layer, trimmedPattern, {
    forExport,
    samplesLoaded,
  });

  expr += `.gain(${fmt(Math.max(0, Math.min(1.6, layer.gain)), 3)})`;

  if (!forExport && orbitIndex !== undefined) {
    expr += `.orbit(${orbitIndex})`;
  }
  if (!forExport && analyzerId !== undefined) {
    expr += `.analyze(${analyzerId})`;
  }

  return expr;
}

export interface CompileTrackOptions {
  /** Which layer indices to include (defaults to all enabled layers) */
  layerIndices?: number[];
  /** Export clean strudel.cc script (no .orbit / .analyze) */
  forExport?: boolean;
  /** Whether offline sample banks have loaded */
  samplesLoaded?: boolean;
  /** Assign dedicated Superdough orbits (1..N) so audio-thread fading/muting needs zero re-eval */
  useDedicatedOrbits?: boolean;
  /** Optional A-B bar range loop audition */
  loopRange?: LoopRange;
}

export function compileTrackCode(
  track: TrackDocument,
  opts: CompileTrackOptions = {}
): string {
  const {
    layerIndices,
    forExport = false,
    samplesLoaded = true,
    useDedicatedOrbits = !forExport,
    loopRange,
  } = opts;

  const cps = track.bpm / 60 / 4;
  const indices =
    layerIndices ??
    track.layers
      .map((l, idx) => (l.enabled ? idx : -1))
      .filter((idx) => idx >= 0);

  const layerBlocks: string[] = [];

  for (const idx of indices) {
    const layer = track.layers[idx];
    if (!layer) continue;

    const expr = compileLayerExpression(layer, {
      orbitIndex: useDedicatedOrbits ? idx + 1 : undefined,
      analyzerId: forExport ? undefined : idx + 1,
      forExport,
      samplesLoaded,
    });

    if (forExport) {
      const stageNote = track.adaptive.enabled
        ? ` [${layer.adaptive.stageLabel} @ ${layer.adaptive.unlockThreshold}%]`
        : "";
      layerBlocks.push(`  // Layer ${idx + 1}: ${layer.name}${stageNote}\n  ${expr}`);
    } else {
      layerBlocks.push(`  ${expr}`);
    }
  }

  if (forExport) {
    const header = [
      `// ${track.title}`,
      `// ${track.bpm} BPM | ${track.musicalKey} | ${track.loopBars} bars`,
      `// Generated by Castrum WS`,
      `setcps(${fmt(cps, 4)})`,
      "",
    ].join("\n");

    if (layerBlocks.length === 0) {
      return `${header}silence`;
    }
    return `${header}stack(\n${layerBlocks.join(",\n\n")}\n)`;
  }

  if (layerBlocks.length === 0) {
    return `setcps(${fmt(cps, 6)});\nsilence`;
  }

  let body = `stack(\n${layerBlocks.join(",\n")}\n)`;

  // Apply A-B bar loop zoom when enabled on a subset of track.loopBars
  if (loopRange?.enabled && track.loopBars > 1) {
    const total = Math.max(1, track.loopBars);
    const startBar = Math.max(1, Math.min(total, Math.floor(loopRange.startBar)));
    const endBar = Math.max(startBar, Math.min(total, Math.floor(loopRange.endBar)));
    if (startBar > 1 || endBar < total) {
      const startFrac = (startBar - 1) / total;
      const endFrac = endBar / total;
      const spanBars = endBar - startBar + 1;
      body = `(${body}).slow(${total}).zoom(${fmt(startFrac, 4)}, ${fmt(endFrac, 4)}).fast(${spanBars})`;
    }
  }

  return `setcps(${fmt(cps, 6)});\n${body}`;
}

/**
 * Computes smooth 0..1 per-layer gain multipliers from an Adaptive Intensity value (0..100).
 * Each layer blooms smoothly across a 12% intensity window starting at its unlockThreshold.
 */
export function computeAdaptiveLayerMultipliers(
  layers: TrackLayer[],
  intensityPct: number
): Record<string, number> {
  const clamped = Math.max(0, Math.min(100, intensityPct));
  const result: Record<string, number> = {};

  for (const layer of layers) {
    if (!layer.enabled) {
      result[layer.id] = 0;
      continue;
    }
    const threshold = Math.max(0, Math.min(100, layer.adaptive.unlockThreshold));
    if (threshold === 0) {
      result[layer.id] = 1;
    } else if (clamped < threshold) {
      result[layer.id] = 0;
    } else {
      const rampWindow = 10;
      const progress = Math.min(1, (clamped - threshold) / rampWindow);
      result[layer.id] = 0.2 + 0.8 * Math.pow(progress, 0.85);
    }
  }

  return result;
}

export function buildStrudelCCUrl(code: string): string {
  try {
    const bytes = new TextEncoder().encode(code);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return `https://strudel.cc/#${encodeURIComponent(btoa(binary))}`;
  } catch {
    return "https://strudel.cc/";
  }
}
