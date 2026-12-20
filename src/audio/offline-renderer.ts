import {
  evaluate,
  getAudioContext,
  getSuperdoughAudioController,
  setAudioContext,
  setSuperdoughAudioController,
  superdough,
} from "@strudel/web";
import {
  analyzeStereoPeakDbfs,
  computeLoopTiming,
  encodeStereoFloat32ToWavBuffer,
  sliceSecondPassTailWrap,
  type PeakAnalysis,
} from "@/audio/export-math";
import { MasterBusChain } from "@/audio/master-bus";
import { compileLayerExpression, compileTrackCode } from "@/audio/strudel-compiler";
import { strudelEngine } from "@/audio/strudel-engine";
import type { ExportConfig } from "@/types/project";
import type { TrackDocument, TrackLayer } from "@/types/track";

interface StrudelHapLike {
  hasOnset?: () => boolean;
  part: { begin: number; end: number };
  whole?: { begin: number; end: number };
  value: Record<string, unknown>;
}

interface StrudelPatternLike {
  queryArc: (
    begin: number,
    end: number,
    ctx?: Record<string, unknown>
  ) => StrudelHapLike[];
}

export interface RenderedStemResult {
  index: number;
  layer: TrackLayer;
  left: Float32Array;
  right: Float32Array;
  wavBytes: Uint8Array;
  peak: PeakAnalysis;
}

export interface RenderedTrackResult {
  track: TrackDocument;
  sampleRate: 44100 | 48000;
  loopBars: number;
  loopDurationSec: number;
  sampleCount: number;
  stems: RenderedStemResult[];
  fullMix?: {
    left: Float32Array;
    right: Float32Array;
    wavBytes: Uint8Array;
    peak: PeakAnalysis;
  };
}

async function renderExpressionTwoPass(
  strudelCode: string,
  bpm: number,
  loopBars: number,
  sampleRate: 44100 | 48000,
  track: TrackDocument,
  busOptions: { includeGlue: boolean; includeTone: boolean }
): Promise<{ left: Float32Array; right: Float32Array; peak: PeakAnalysis }> {
  await strudelEngine.ensureInitialized();
  strudelEngine.stop();

  const { cps, loopSamples } = computeLoopTiming(bpm, loopBars, sampleRate);
  const totalCycles = loopBars * 2;
  const totalFrames = loopSamples * 2;

  const liveCtx = getAudioContext();
  const liveController = getSuperdoughAudioController();

  const offlineCtx = new OfflineAudioContext(2, totalFrames, sampleRate);
  const ControllerCtor = liveController.constructor as new (
    ctx: BaseAudioContext
  ) => typeof liveController;

  const offlineController = new ControllerCtor(offlineCtx);
  const offlineBus = new MasterBusChain(offlineCtx, track.masterBus, {
    includeGlue: busOptions.includeGlue,
    includeTone: busOptions.includeTone,
    monitorVolume: 1.0,
  });

  try {
    setAudioContext(offlineCtx);
    setSuperdoughAudioController(offlineController);

    offlineController.output.destinationGain.disconnect();
    offlineController.output.destinationGain.connect(offlineBus.input);

    // Evaluate Strudel expression without starting live playback
    const pattern = (await evaluate(strudelCode, false)) as
      | StrudelPatternLike
      | undefined;

    if (pattern && typeof pattern.queryArc === "function") {
      const haps = pattern
        .queryArc(0, totalCycles, { _cps: cps })
        .filter((h) => (typeof h.hasOnset === "function" ? h.hasOnset() : true));

      for (const hap of haps) {
        const begin = Number(hap.part.begin);
        const end = Number(hap.part.end);
        const t = begin / cps;
        const dur = Math.max(0.02, (end - begin) / cps);
        if (t >= 0 && t < totalCycles / cps) {
          await superdough(hap.value, t, dur, cps, begin);
        }
      }
    }

    const rendered = await offlineCtx.startRendering();
    const fullL = rendered.getChannelData(0);
    const fullR =
      rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : fullL;

    const { left, right } = sliceSecondPassTailWrap(fullL, fullR, loopSamples);
    const peak = analyzeStereoPeakDbfs(left, right);
    return { left, right, peak };
  } finally {
    offlineBus.disconnect();
    setAudioContext(liveCtx);
    setSuperdoughAudioController(liveController);
  }
}

/**
 * Deterministically renders all enabled stems (and optional full stereo mix)
 * of a track using 2-pass reverb/delay tail wrapping and exact shared sample counts.
 */
export async function renderTrackOffline(
  track: TrackDocument,
  exportConfig: ExportConfig,
  onProgress?: (label: string, ratio: number) => void
): Promise<RenderedTrackResult> {
  const sampleRate = exportConfig.sampleRate;
  const loopBars = Math.max(1, track.loopBars);
  const { cps, loopDurationSec, loopSamples } = computeLoopTiming(
    track.bpm,
    loopBars,
    sampleRate
  );

  const enabledLayers = track.layers
    .map((layer, index) => ({ layer, index }))
    .filter((entry) => entry.layer.enabled);

  const totalSteps =
    enabledLayers.length + (exportConfig.exportFullMix ? 1 : 0);
  let completed = 0;

  const stems: RenderedStemResult[] = [];
  for (const { layer, index } of enabledLayers) {
    onProgress?.(
      `Rendering stem ${completed + 1}/${enabledLayers.length}: ${layer.name}`,
      completed / Math.max(1, totalSteps)
    );

    const expr = compileLayerExpression(layer, {
      forExport: true,
      samplesLoaded: true,
    });
    const code = `setcps(${cps.toFixed(6)});\n${expr}`;

    const { left, right, peak } = await renderExpressionTwoPass(
      code,
      track.bpm,
      loopBars,
      sampleRate,
      track,
      {
        includeGlue: false,
        includeTone: exportConfig.applyMasterEqToStems,
      }
    );

    const wavBytes = encodeStereoFloat32ToWavBuffer(left, right, sampleRate);
    stems.push({ index, layer, left, right, wavBytes, peak });
    completed++;
  }

  let fullMix: RenderedTrackResult["fullMix"];
  if (exportConfig.exportFullMix) {
    onProgress?.("Rendering full stereo mix...", completed / Math.max(1, totalSteps));
    const code = compileTrackCode(track, {
      forExport: true,
      samplesLoaded: true,
      useDedicatedOrbits: false,
    });
    const { left, right, peak } = await renderExpressionTwoPass(
      code,
      track.bpm,
      loopBars,
      sampleRate,
      track,
      { includeGlue: true, includeTone: true }
    );
    const wavBytes = encodeStereoFloat32ToWavBuffer(left, right, sampleRate);
    fullMix = { left, right, wavBytes, peak };
    completed++;
  }

  onProgress?.("Render complete", 1);

  return {
    track,
    sampleRate,
    loopBars,
    loopDurationSec,
    sampleCount: loopSamples,
    stems,
    fullMix,
  };
}

/**
 * Auditions the exact loop seam by playing the last 1.5s wrapping seamlessly
 * into the first 1.5s of a rendered stereo buffer.
 */
export async function auditionLoopSeam(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Promise<void> {
  await strudelEngine.ensureInitialized();
  const ctx = strudelEngine.getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") await ctx.resume();

  const halfSamples = Math.min(left.length, Math.round(sampleRate * 1.5));
  const totalSamples = halfSamples * 2;
  const buf = ctx.createBuffer(2, totalSamples, sampleRate);
  const outL = buf.getChannelData(0);
  const outR = buf.getChannelData(1);

  const tailStart = Math.max(0, left.length - halfSamples);
  for (let i = 0; i < halfSamples; i++) {
    outL[i] = left[tailStart + i] ?? 0;
    outR[i] = right[tailStart + i] ?? 0;
    outL[halfSamples + i] = left[i] ?? 0;
    outR[halfSamples + i] = right[i] ?? 0;
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
}
