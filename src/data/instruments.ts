import { resolveInstrumentAlias } from "@/types/schemas";
import type {
  DelayDivision,
  EarthyAccent,
  LayerRole,
  LayerSpeed,
} from "@/types/track";

export type InstrumentCategory =
  | "Pads & Keys"
  | "Strings & Winds"
  | "Plucks & Bells"
  | "Leads"
  | "Basses"
  | "Sampled Instruments"
  | "Drum Kits";

export interface InstrumentOption {
  id: string;
  label: string;
  category: InstrumentCategory;
  mode: "notes" | "drums";
  roles: LayerRole[];
  vibeNote: string;
  synthSource: string;
  defaultBank?: string;
  extraChain?: string;
}

export interface DrumBankOption {
  id: string;
  label: string;
  vibeNote: string;
}

export const ROLE_META: Record<
  LayerRole,
  { label: string; short: string; defaultMode: "notes" | "drums" }
> = {
  atmosphere: { label: "Pad & Chords", short: "Pad", defaultMode: "notes" },
  drums: { label: "Breakbeat & Drums", short: "Drums", defaultMode: "drums" },
  bass: { label: "Sub & Synth Bass", short: "Bass", defaultMode: "notes" },
  melody: { label: "Lead & Arpeggio", short: "Lead", defaultMode: "notes" },
  texture: { label: "Percussion & FX", short: "Texture", defaultMode: "drums" },
};

export const ACCENT_COLORS: Record<
  EarthyAccent,
  {
    label: string;
    hex: string;
    softBg: string;
    border: string;
    text: string;
  }
> = {
  sage: {
    label: "Sage Moss",
    hex: "#a3b899",
    softBg: "rgba(163, 184, 153, 0.14)",
    border: "rgba(163, 184, 153, 0.36)",
    text: "#bfd1b6",
  },
  terracotta: {
    label: "Terracotta Clay",
    hex: "#d4957e",
    softBg: "rgba(212, 149, 126, 0.14)",
    border: "rgba(212, 149, 126, 0.38)",
    text: "#e3b09c",
  },
  ochre: {
    label: "Warm Ochre",
    hex: "#d9be8b",
    softBg: "rgba(217, 190, 139, 0.14)",
    border: "rgba(217, 190, 139, 0.38)",
    text: "#e6d0a7",
  },
  plum: {
    label: "Dusty Heather",
    hex: "#b59ab3",
    softBg: "rgba(181, 154, 179, 0.14)",
    border: "rgba(181, 154, 179, 0.38)",
    text: "#ccb6cb",
  },
  eucalyptus: {
    label: "River Slate",
    hex: "#8faab0",
    softBg: "rgba(143, 170, 176, 0.14)",
    border: "rgba(143, 170, 176, 0.38)",
    text: "#adc4c9",
  },
};

export const ACCENT_ORDER: EarthyAccent[] = [
  "sage",
  "terracotta",
  "ochre",
  "eucalyptus",
  "plum",
];

export const CURATED_INSTRUMENTS: InstrumentOption[] = [
  // Pads & Keys
  {
    id: "rhodes",
    label: "Warm Rhodes Electric Piano",
    category: "Pads & Keys",
    mode: "notes",
    roles: ["atmosphere", "melody"],
    vibeNote: "Soft electric-piano tine warmth for jazz chords and liquid grooves.",
    synthSource: "triangle",
    extraChain: ".fm(1.35).fmh(2)",
  },
  {
    id: "cloud_pad",
    label: "Supersaw Sky Pad",
    category: "Pads & Keys",
    mode: "notes",
    roles: ["atmosphere"],
    vibeNote: "Lush wide detuned supersaw pad for atmospheric chord beds.",
    synthSource: "supersaw",
    extraChain: ".detune(0.18)",
  },

  // Strings & Winds
  {
    id: "chamber_strings",
    label: "Warm Chamber Strings",
    category: "Strings & Winds",
    mode: "notes",
    roles: ["atmosphere", "melody"],
    vibeNote: "Soft bowed string ensemble pad with gentle vibrato.",
    synthSource: "sawtooth",
    extraChain: ".vib(4.2).vibmod(0.08)",
  },
  {
    id: "pastoral_flute",
    label: "Pastoral Woodwind Flute",
    category: "Strings & Winds",
    mode: "notes",
    roles: ["melody", "atmosphere"],
    vibeNote: "Breathy folk flute and mellow woodwind voice for lyrical melodies.",
    synthSource: "triangle",
    extraChain: ".fm(0.45).fmh(3).vib(4.5).vibmod(0.12)",
  },

  // Plucks & Bells
  {
    id: "plucked_harp",
    label: "Plucked Chamber Harp",
    category: "Plucks & Bells",
    mode: "notes",
    roles: ["melody", "texture"],
    vibeNote: "Crisp acoustic harp/lute pluck suited for flowing arpeggios.",
    synthSource: "triangle",
    extraChain: ".fm(1.15).fmh(3)",
  },
  {
    id: "glass_music_box",
    label: "Glass Music Box / Bell",
    category: "Plucks & Bells",
    mode: "notes",
    roles: ["melody", "atmosphere", "texture"],
    vibeNote: "Crystalline FM bell chime for delicate high-register motifs.",
    synthSource: "sine",
    extraChain: ".fm(2.6).fmh(3.5)",
  },

  // Leads
  {
    id: "retro_square",
    label: "Retro Pulse Lead",
    category: "Leads",
    mode: "notes",
    roles: ["melody"],
    vibeNote: "Punchy 16-bit pulse lead with expressive vibrato.",
    synthSource: "pulse",
    extraChain: ".vib(5.2).vibmod(0.14)",
  },
  {
    id: "analog_saw_lead",
    label: "Analog Vibrato Saw Lead",
    category: "Leads",
    mode: "notes",
    roles: ["melody"],
    vibeNote: "Soaring emotional sawtooth lead for climactic top-lines.",
    synthSource: "sawtooth",
    extraChain: ".vib(4.8).vibmod(0.16)",
  },
  {
    id: "resonant_square",
    label: "Resonant Square Synth",
    category: "Leads",
    mode: "notes",
    roles: ["melody", "bass"],
    vibeNote: "Biting square-wave voice for driving riffs and stabs.",
    synthSource: "square",
    extraChain: ".fm(0.6).fmh(1.5)",
  },

  // Basses
  {
    id: "reese_bass",
    label: "Detuned Reese Bass",
    category: "Basses",
    mode: "notes",
    roles: ["bass"],
    vibeNote: "Thick rolling sawtooth bass that sits smoothly under breakbeats.",
    synthSource: "sawtooth",
    extraChain: ".detune(0.24)",
  },
  {
    id: "sub_sine",
    label: "Deep Sub-Bass Sine",
    category: "Basses",
    mode: "notes",
    roles: ["bass"],
    vibeNote: "Pure floor-hugging sub-bass with subtle second-harmonic warmth.",
    synthSource: "sine",
    extraChain: ".fm(0.35).fmh(2)",
  },

  // Offline Bundled Sampled Melodic Instruments
  {
    id: "sf_piano",
    label: "Sampled Acoustic Piano",
    category: "Sampled Instruments",
    mode: "notes",
    roles: ["atmosphere", "melody"],
    vibeNote: "Offline multisampled stereo acoustic piano.",
    synthSource: "sf_piano",
  },
  {
    id: "sf_strings",
    label: "Sampled Chamber Strings",
    category: "Sampled Instruments",
    mode: "notes",
    roles: ["atmosphere", "melody"],
    vibeNote: "Offline multisampled lush stereo string ensemble.",
    synthSource: "sf_strings",
  },
  {
    id: "sf_flute",
    label: "Sampled Pastoral Flute",
    category: "Sampled Instruments",
    mode: "notes",
    roles: ["melody", "atmosphere"],
    vibeNote: "Offline multisampled breathy concert flute.",
    synthSource: "sf_flute",
  },
  {
    id: "sf_harp",
    label: "Sampled Plucked Harp",
    category: "Sampled Instruments",
    mode: "notes",
    roles: ["melody", "texture"],
    vibeNote: "Offline multisampled resonant concert harp.",
    synthSource: "sf_harp",
  },
  {
    id: "sf_bass",
    label: "Sampled Warm Acoustic Bass",
    category: "Sampled Instruments",
    mode: "notes",
    roles: ["bass"],
    vibeNote: "Offline multisampled woody plucked bass.",
    synthSource: "sf_bass",
  },
  {
    id: "sf_celesta",
    label: "Sampled Glass Celesta",
    category: "Sampled Instruments",
    mode: "notes",
    roles: ["melody", "texture"],
    vibeNote: "Offline multisampled shimmering bell celesta.",
    synthSource: "sf_celesta",
  },

  // Drum Kits
  {
    id: "jungle_909",
    label: "TR-909 Breakbeat Kit",
    category: "Drum Kits",
    mode: "drums",
    roles: ["drums", "texture"],
    vibeNote: "Punchy classic 909 kick/snare/hats for liquid & driving breaks.",
    synthSource: "RolandTR909",
    defaultBank: "RolandTR909",
  },
  {
    id: "dusty_808",
    label: "TR-808 Warm Kit",
    category: "Drum Kits",
    mode: "drums",
    roles: ["drums", "texture"],
    vibeNote: "Warm booming 808 kicks and crisp hats for downtempo & jungle.",
    synthSource: "RolandTR808",
    defaultBank: "RolandTR808",
  },
  {
    id: "linn_breaks",
    label: "LinnDrum Vintage Break Kit",
    category: "Drum Kits",
    mode: "drums",
    roles: ["drums"],
    vibeNote: "Snappy vintage breakbeat snare & rimshots for chopped rolls.",
    synthSource: "AkaiLinn",
    defaultBank: "AkaiLinn",
  },
  {
    id: "liquid_707",
    label: "TR-707 Tight Liquid Kit",
    category: "Drum Kits",
    mode: "drums",
    roles: ["drums", "texture"],
    vibeNote: "Tight, bright rolling percussion ideal for fast syncopated shuffles.",
    synthSource: "RolandTR707",
    defaultBank: "RolandTR707",
  },
  {
    id: "space_perc",
    label: "Metallic & Space Percussion",
    category: "Drum Kits",
    mode: "drums",
    roles: ["texture", "drums"],
    vibeNote: "Metallic cowbells, clicks, and resonant percussion hits.",
    synthSource: "ViscoSpaceDrum",
    defaultBank: "ViscoSpaceDrum",
  },
  {
    id: "classic_606",
    label: "TR-606 Crisp Analog Kit",
    category: "Drum Kits",
    mode: "drums",
    roles: ["drums", "texture"],
    vibeNote: "Tight sizzling hi-hats and snappy analog percussion.",
    synthSource: "RolandTR606",
    defaultBank: "RolandTR606",
  },
  {
    id: "punch_dmx",
    label: "Oberheim DMX Punch Kit",
    category: "Drum Kits",
    mode: "drums",
    roles: ["drums"],
    vibeNote: "Heavy 80s punchy kick and cracking snare.",
    synthSource: "OberheimDMX",
    defaultBank: "OberheimDMX",
  },
  {
    id: "synth_kit",
    label: "Synthesized WebAudio Kit",
    category: "Drum Kits",
    mode: "drums",
    roles: ["drums", "texture"],
    vibeNote: "100% WebAudio synthesized drum kit with zero sample footprint.",
    synthSource: "none",
    defaultBank: "none",
  },
];

export const ALL_STRUDEL_SYNTHS: string[] = [
  "sine",
  "triangle",
  "sawtooth",
  "square",
  "pulse",
  "supersaw",
  "white",
  "pink",
  "brown",
  "gm_piano",
  "zzfx",
];

export const DRUM_BANKS: DrumBankOption[] = [
  { id: "RolandTR909", label: "Roland TR-909", vibeNote: "Crisp classic punch" },
  { id: "RolandTR808", label: "Roland TR-808", vibeNote: "Warm deep boom" },
  { id: "AkaiLinn", label: "Akai LinnDrum", vibeNote: "Vintage breakbeat snap" },
  { id: "RolandTR707", label: "Roland TR-707", vibeNote: "Tight liquid shuffle" },
  { id: "ViscoSpaceDrum", label: "Space Drum", vibeNote: "Metallic percussion" },
  { id: "RolandTR606", label: "Roland TR-606", vibeNote: "Sizzling analog hats" },
  { id: "OberheimDMX", label: "Oberheim DMX", vibeNote: "Heavy 80s crack" },
  { id: "none", label: "Built-in Synth Kit", vibeNote: "Pure synthesized drums" },
];

export const SPEED_OPTIONS: { value: LayerSpeed; label: string }[] = [
  { value: 0.25, label: "¼×" },
  { value: 0.5, label: "½×" },
  { value: 1, label: "1×" },
  { value: 2, label: "2×" },
];

export const DELAY_DIVISION_OPTIONS: { value: DelayDivision; label: string }[] = [
  { value: 0.125, label: "1/8" },
  { value: 0.1875, label: "3/16 Dub" },
  { value: 0.25, label: "1/4" },
  { value: 0.375, label: "3/8 Dotted" },
  { value: 0.5, label: "1/2" },
];

export const SEQUENCE_DELAY_OPTIONS = [
  { value: 4, label: "4s / stage (Fast)" },
  { value: 6, label: "6s / stage" },
  { value: 8, label: "8s / stage (Default)" },
  { value: 12, label: "12s / stage (Slow)" },
  { value: 16, label: "16s / stage (Cinematic)" },
];

export function getInstrumentById(id: string): InstrumentOption {
  const canonical = resolveInstrumentAlias(id);
  const found = CURATED_INSTRUMENTS.find((item) => item.id === canonical);
  if (found) return found;

  // Support raw Strudel synth or custom chromatic sample IDs dynamically
  return {
    id: canonical,
    label: canonical,
    category: "Sampled Instruments",
    mode: "notes",
    roles: ["melody", "atmosphere"],
    vibeNote: "Custom sample or direct Strudel synth voice.",
    synthSource: canonical,
  };
}
