import { DEFAULT_MASTER_BUS, type MasterBusConfig } from "@/types/track";

export interface MasterMeterReading {
  peakL: number; // linear 0..1+
  peakR: number;
  rmsL: number;
  rmsR: number;
  clipping: boolean;
}

/**
 * Generates a soft-clipping tanh WaveShaper curve scaled by warmth (0..1).
 * At warmth <= 0.001 returns a strictly linear identity transfer curve.
 */
export function buildTapeWarmthCurve(warmth: number, samples = 2048): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const clamped = Math.max(0, Math.min(1, warmth));
  const drive = 1 + clamped * 3.2;
  const norm = clamped > 0.001 ? Math.tanh(drive) : 1;

  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = clamped > 0.001 ? Math.tanh(x * drive) / norm : x;
  }
  return curve;
}

export interface MasterBusChainOptions {
  /** When false (e.g. individual game stems), bypasses cross-stem glue compression */
  includeGlue?: boolean;
  /** When false, skips EQ/warmth coloration and keeps only safety limiter + monitor gain */
  includeTone?: boolean;
  /** Initial monitoring volume (1.0 for offline renders) */
  monitorVolume?: number;
}

/**
 * WebAudio Master Bus chain spliced between SuperdoughOutput.destinationGain and
 * BaseAudioContext.destination. Works identically on live AudioContext and OfflineAudioContext.
 *
 * Chain:
 *   input -> lowShelf (110Hz) -> midPeak (1.2kHz) -> highShelf (7.5kHz)
 *         -> tapeShaper (2x oversample) -> glueCompressor -> safetyLimiter (-0.3 dBFS)
 *         -> monitorGain -> destination (+ stereo L/R Analyser tap)
 */
export class MasterBusChain {
  readonly ctx: BaseAudioContext;
  readonly input: GainNode;
  readonly lowShelf: BiquadFilterNode;
  readonly midPeak: BiquadFilterNode;
  readonly highShelf: BiquadFilterNode;
  readonly tapeShaper: WaveShaperNode;
  readonly glueCompressor: DynamicsCompressorNode;
  readonly safetyLimiter: DynamicsCompressorNode;
  readonly monitorGain: GainNode;
  private splitter: ChannelSplitterNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private meterBufL: Float32Array<ArrayBuffer> | null = null;
  private meterBufR: Float32Array<ArrayBuffer> | null = null;
  private includeGlue: boolean;
  private includeTone: boolean;

  constructor(
    ctx: BaseAudioContext,
    config: MasterBusConfig = DEFAULT_MASTER_BUS,
    options: MasterBusChainOptions = {}
  ) {
    this.ctx = ctx;
    this.includeGlue = options.includeGlue ?? true;
    this.includeTone = options.includeTone ?? true;

    this.input = ctx.createGain();
    this.input.gain.value = 1;

    this.lowShelf = ctx.createBiquadFilter();
    this.lowShelf.type = "lowshelf";
    this.lowShelf.frequency.value = 110;

    this.midPeak = ctx.createBiquadFilter();
    this.midPeak.type = "peaking";
    this.midPeak.frequency.value = 1200;
    this.midPeak.Q.value = 0.9;

    this.highShelf = ctx.createBiquadFilter();
    this.highShelf.type = "highshelf";
    this.highShelf.frequency.value = 7500;

    this.tapeShaper = ctx.createWaveShaper();
    this.tapeShaper.oversample = "2x";

    this.glueCompressor = ctx.createDynamicsCompressor();
    this.glueCompressor.attack.value = 0.012;
    this.glueCompressor.release.value = 0.12;
    this.glueCompressor.knee.value = 10;

    this.safetyLimiter = ctx.createDynamicsCompressor();
    this.safetyLimiter.attack.value = 0.001;
    this.safetyLimiter.release.value = 0.05;
    this.safetyLimiter.knee.value = 0;

    this.monitorGain = ctx.createGain();
    this.monitorGain.gain.value = options.monitorVolume ?? 0.85;

    this.input
      .connect(this.lowShelf)
      .connect(this.midPeak)
      .connect(this.highShelf)
      .connect(this.tapeShaper)
      .connect(this.glueCompressor)
      .connect(this.safetyLimiter)
      .connect(this.monitorGain)
      .connect(ctx.destination);

    // Attach stereo peak/RMS analysers on live contexts
    if (typeof ctx.createAnalyser === "function") {
      this.splitter = ctx.createChannelSplitter(2);
      this.analyserL = ctx.createAnalyser();
      this.analyserR = ctx.createAnalyser();
      this.analyserL.fftSize = 256;
      this.analyserR.fftSize = 256;
      this.meterBufL = new Float32Array(new ArrayBuffer(256 * 4));
      this.meterBufR = new Float32Array(new ArrayBuffer(256 * 4));
      this.safetyLimiter.connect(this.splitter);
      this.splitter.connect(this.analyserL, 0);
      this.splitter.connect(this.analyserR, 1);
    }

    this.applyConfig(config);
  }

  applyConfig(config: MasterBusConfig): void {
    const now = this.ctx.currentTime;

    if (this.includeTone) {
      this.lowShelf.gain.setValueAtTime(
        Math.max(-6, Math.min(6, config.eqLowDb)),
        now
      );
      this.midPeak.gain.setValueAtTime(
        Math.max(-6, Math.min(6, config.eqMidDb)),
        now
      );
      this.highShelf.gain.setValueAtTime(
        Math.max(-6, Math.min(6, config.eqHighDb)),
        now
      );
      this.tapeShaper.curve = buildTapeWarmthCurve(config.warmth);
    } else {
      this.lowShelf.gain.setValueAtTime(0, now);
      this.midPeak.gain.setValueAtTime(0, now);
      this.highShelf.gain.setValueAtTime(0, now);
      this.tapeShaper.curve = buildTapeWarmthCurve(0);
    }

    const glueAmt = this.includeGlue ? Math.max(0, Math.min(1, config.glue)) : 0;
    if (glueAmt > 0.01) {
      this.glueCompressor.threshold.setValueAtTime(-4 - glueAmt * 16, now);
      this.glueCompressor.ratio.setValueAtTime(1.5 + glueAmt * 2.5, now);
    } else {
      this.glueCompressor.threshold.setValueAtTime(0, now);
      this.glueCompressor.ratio.setValueAtTime(1, now);
    }

    if (config.limiterEnabled) {
      this.safetyLimiter.threshold.setValueAtTime(-0.3, now);
      this.safetyLimiter.ratio.setValueAtTime(20, now);
    } else {
      this.safetyLimiter.threshold.setValueAtTime(0, now);
      this.safetyLimiter.ratio.setValueAtTime(1, now);
    }
  }

  setMonitorVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1.2, volume));
    this.monitorGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
  }

  readMeter(): MasterMeterReading {
    if (!this.analyserL || !this.analyserR || !this.meterBufL || !this.meterBufR) {
      return { peakL: 0, peakR: 0, rmsL: 0, rmsR: 0, clipping: false };
    }
    this.analyserL.getFloatTimeDomainData(this.meterBufL);
    this.analyserR.getFloatTimeDomainData(this.meterBufR);

    let peakL = 0;
    let peakR = 0;
    let sumSqL = 0;
    let sumSqR = 0;

    for (let i = 0; i < this.meterBufL.length; i++) {
      const al = Math.abs(this.meterBufL[i]);
      const ar = Math.abs(this.meterBufR[i]);
      if (al > peakL) peakL = al;
      if (ar > peakR) peakR = ar;
      sumSqL += al * al;
      sumSqR += ar * ar;
    }

    const n = this.meterBufL.length;
    return {
      peakL,
      peakR,
      rmsL: Math.sqrt(sumSqL / n),
      rmsR: Math.sqrt(sumSqR / n),
      clipping: peakL >= 0.985 || peakR >= 0.985,
    };
  }

  disconnect(): void {
    try {
      this.input.disconnect();
      this.lowShelf.disconnect();
      this.midPeak.disconnect();
      this.highShelf.disconnect();
      this.tapeShaper.disconnect();
      this.glueCompressor.disconnect();
      this.safetyLimiter.disconnect();
      this.monitorGain.disconnect();
      this.splitter?.disconnect();
      this.analyserL?.disconnect();
      this.analyserR?.disconnect();
    } catch {
      // Already disconnected
    }
  }
}
