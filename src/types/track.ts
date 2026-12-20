import type { EarthyAccent, PatternSection } from "./pattern-builder";

export type { EarthyAccent };

export type LayerRole =
  | "atmosphere"
  | "drums"
  | "bass"
  | "melody"
  | "texture";

export type LayerSpeed = 0.25 | 0.5 | 1 | 2;
export type DelayDivision = 0.125 | 0.1875 | 0.25 | 0.375 | 0.5;
export type StereoMirrorMode = "rev" | "offbeat" | "octave" | "fifth";
export type JungleChopStyle = "fast2" | "ply2" | "rev";
export type FilterSweepMode = "off" | "slow" | "pulse" | "wobble";
export type CanonEchoMode = "off" | "fifth" | "octave" | "sub";
export type VowelFilterMode = "off" | "a" | "e" | "i" | "o" | "u" | "aei";
export type LoopEvolutionMode = "off" | "palindrome" | "iter4" | "iter8";

export interface LayerAdaptiveStage {
  stageLabel: string;
  unlockThreshold: number; // 0..100
  fadeInSec: number; // 0..10
  hint: string;
}

export interface TrackLayer {
  id: string;
  name: string;
  role: LayerRole;
  color: EarthyAccent;
  enabled: boolean;
  mode: "notes" | "drums";
  instrument: string;
  drumBank: string;
  pattern: string;
  patternName?: string;
  studioSections?: PatternSection[];
  studioSectionsPattern?: string;
  savedModePatterns?: {
    notes?: {
      pattern: string;
      patternName?: string;
      studioSections?: PatternSection[];
      studioSectionsPattern?: string;
    };
    drums?: {
      pattern: string;
      patternName?: string;
      studioSections?: PatternSection[];
      studioSectionsPattern?: string;
    };
  };
  speed: LayerSpeed;
  octaveShift: number;

  /** Adaptive / dynamic layer stage settings (used when track.adaptive.enabled === true) */
  adaptive: LayerAdaptiveStage;

  // Core sound shaping & full ADSR
  gain: number; // 0..1.4
  lpf: number; // 180..16000 Hz
  lpq: number; // 0..12
  room: number; // 0..1
  delay: number; // 0..0.8
  delayTime: DelayDivision;
  grit: number; // 0..1
  attack: number; // 0.002..1.5
  decay?: number; // 0.02..2.5
  sustain?: number; // 0..1
  release: number; // 0.05..2.5
  pan: number; // -1..1
  fmDepth: number; // 0..6
  unison?: number; // 0..1 stereo detune/chorus width
  subOsc?: number; // 0..0.8 -12 semitone sub-oscillator blend

  // Vibe switches & expanded modulation
  stereoSpread: boolean;
  stereoMode?: StereoMirrorMode;
  jungleChops: boolean;
  chopIntensity?: number;
  chopStyle?: JungleChopStyle;
  tapeDust: boolean;
  tapeDustAmount?: number;
  halfTime: boolean;
  swing?: number;

  // Extended tone & modulation options
  hpf?: number;
  roomSize?: number;
  delayFeedback?: number;
  clip?: number;
  vibrato?: number;
  filterSweep?: FilterSweepMode;
  phaser?: number;
  tremolo?: number;
  canonEcho?: CanonEchoMode;
  vowel?: VowelFilterMode;
  evolution?: LoopEvolutionMode;

  // Optional raw Strudel expression override
  customCodeEnabled: boolean;
  customCode: string;
}

export interface AdaptiveConfig {
  enabled: boolean;
  parameterName: string;
  stepSeconds: number;
}

export interface MasterBusConfig {
  eqLowDb: number; // -6..+6 dB @ 110 Hz
  eqMidDb: number; // -6..+6 dB @ 1.2 kHz
  eqHighDb: number; // -6..+6 dB @ 7.5 kHz
  warmth: number; // 0..1 tape saturation
  glue: number; // 0..1 bus compression
  limiterEnabled: boolean; // -0.3 dBFS safety ceiling
}

export interface TrackDocument {
  schemaVersion: 1;
  id: string;
  title: string;
  description: string;
  groupId: string | null;
  tags: string[];
  bpm: number;
  musicalKey: string;
  loopBars: number;
  adaptive: AdaptiveConfig;
  masterBus: MasterBusConfig;
  layers: TrackLayer[];
  metadata: Record<string, string>;
}

export interface SavedCustomPattern {
  id: string;
  name: string;
  mode: "notes" | "drums";
  pattern: string;
  createdAt: number;
}

export const DEFAULT_MASTER_BUS: MasterBusConfig = {
  eqLowDb: 0,
  eqMidDb: 0,
  eqHighDb: 0,
  warmth: 0,
  glue: 0,
  limiterEnabled: true,
};

export const DEFAULT_ADAPTIVE_CONFIG: AdaptiveConfig = {
  enabled: false,
  parameterName: "Intensity",
  stepSeconds: 8,
};

export function createDefaultLayer(
  index = 0,
  overrides: Partial<TrackLayer> = {}
): TrackLayer {
  const accents: EarthyAccent[] = [
    "sage",
    "terracotta",
    "ochre",
    "eucalyptus",
    "plum",
  ];
  const color = accents[index % accents.length];
  return {
    id: `layer-${Date.now().toString(36)}-${index}`,
    name: index === 0 ? "Warm Rhodes Chords" : `Layer ${index + 1}`,
    role: index === 0 ? "atmosphere" : "melody",
    color,
    enabled: true,
    mode: "notes",
    instrument: "rhodes",
    drumBank: "RolandTR909",
    pattern: "<[d3,f3,a3,c4] [c3,e3,g3,b3] [bb2,d3,f3,a3] [a2,c3,e3,g3]>",
    speed: 0.5,
    octaveShift: 0,
    adaptive: {
      stageLabel: `Stage ${index + 1}`,
      unlockThreshold: Math.min(100, index * 20),
      fadeInSec: 1.5,
      hint: "",
    },
    gain: 0.72,
    lpf: 3600,
    lpq: 1,
    room: 0.35,
    delay: 0.12,
    delayTime: 0.25,
    grit: 0,
    attack: 0.02,
    decay: 0.35,
    sustain: 0.75,
    release: 0.45,
    pan: 0,
    fmDepth: 0,
    unison: 0,
    subOsc: 0,
    stereoSpread: false,
    jungleChops: false,
    tapeDust: false,
    halfTime: false,
    customCodeEnabled: false,
    customCode: "",
    ...overrides,
  };
}

export function createDefaultTrack(
  id: string,
  title: string,
  groupId: string | null = null
): TrackDocument {
  return {
    schemaVersion: 1,
    id,
    title,
    description: "",
    groupId,
    tags: [],
    bpm: 132,
    musicalKey: "D Dorian",
    loopBars: 4,
    adaptive: { ...DEFAULT_ADAPTIVE_CONFIG },
    masterBus: { ...DEFAULT_MASTER_BUS },
    layers: [
      createDefaultLayer(0, {
        id: `${id}-pad`,
        name: "Warm Rhodes Chords",
        role: "atmosphere",
        instrument: "rhodes",
        mode: "notes",
      }),
      createDefaultLayer(1, {
        id: `${id}-drums`,
        name: "TR-909 Breakbeat",
        role: "drums",
        color: "terracotta",
        instrument: "jungle_909",
        drumBank: "RolandTR909",
        mode: "drums",
        pattern: "bd ~ [~ bd] ~, ~ sd ~ [~ sd], [hh oh hh hh]*2",
        speed: 1,
        lpf: 12000,
        room: 0.14,
        delay: 0,
        gain: 0.8,
        adaptive: {
          stageLabel: "Stage 2",
          unlockThreshold: 25,
          fadeInSec: 1.8,
          hint: "",
        },
      }),
    ],
    metadata: {},
  };
}
