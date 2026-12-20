import type { LayerRole, LayerSpeed } from "@/types/track";

export interface PatternPreset {
  id: string;
  label: string;
  role: LayerRole;
  mode: "notes" | "drums";
  pattern: string;
  speed?: LayerSpeed;
  hint: string;
}

export const PATTERN_PRESETS: PatternPreset[] = [
  // Atmosphere / Chords
  {
    id: "dorian_7th_progression",
    label: "Dorian 7th Floating Progression",
    role: "atmosphere",
    mode: "notes",
    pattern: "<[d3,f3,a3,c4] [c3,e3,g3,b3] [bb2,d3,f3,a3] [a2,c3,e3,g3]>",
    speed: 0.5,
    hint: "Melancholic descending 7th chords for liquid DnB & ambient beds",
  },
  {
    id: "pastoral_major9_chords",
    label: "Pastoral Major 9th Chords",
    role: "atmosphere",
    mode: "notes",
    pattern: "<[f3,a3,c4,e4] [g3,b3,d4,f4] [e3,g3,b3,d4] [a3,c4,e4,g4]>",
    speed: 0.5,
    hint: "Warm nostalgic chamber harmony",
  },
  {
    id: "bittersweet_waltz_cadence",
    label: "Bittersweet Chamber Cadence",
    role: "atmosphere",
    mode: "notes",
    pattern: "<[d3,a3,f4] [bb2,f3,d4] [c3,g3,e4] [a2,e3,cs4]>",
    speed: 0.5,
    hint: "Open-voiced folk/orchestral triad swell",
  },
  {
    id: "minor_fifth_drone",
    label: "Dark Minor Fifth Pedal Drone",
    role: "atmosphere",
    mode: "notes",
    pattern: "<[c2,g2,eb3] [ab1,eb2,c3] [g1,d2,bb2] [f1,c2,ab2]>",
    speed: 0.25,
    hint: "Sparse brooding low fifths for tension and atmosphere",
  },

  // Drums
  {
    id: "liquid_two_step_break",
    label: "Classic 2-Step Liquid Breakbeat",
    role: "drums",
    mode: "drums",
    pattern: "bd ~ [~ bd] ~, ~ sd ~ [~ sd], [hh oh hh hh]*2",
    speed: 1,
    hint: "Smooth rolling 2-step kick/snare backbone with open-hat lift",
  },
  {
    id: "chopped_amen_break",
    label: "Chopped Syncopated Jungle Break",
    role: "drums",
    mode: "drums",
    pattern: "bd [~ bd] ~ [bd ~], ~ sd [~ sd] sd, hh*8",
    speed: 1,
    hint: "High-energy 90s Jungle syncopated snare bounce",
  },
  {
    id: "ghost_snare_16step",
    label: "Syncopated 16-Step Ghost-Snare Groove",
    role: "drums",
    mode: "drums",
    pattern: "bd ~ ~ bd ~ ~ bd ~, ~ ~ sd ~ ~ ~ [sd rim] ~, [hh ~ hh hh]*2",
    speed: 1,
    hint: "Hypnotic ghost-note drum roll with rimshot accents",
  },
  {
    id: "double_time_break",
    label: "Double-Time Climactic Breakbeat",
    role: "drums",
    mode: "drums",
    pattern: "bd [~ bd] bd [~ bd], ~ sd [sd*2 ~] sd, [hh oh]*4",
    speed: 1,
    hint: "Relentless high-intensity snare rolls",
  },
  {
    id: "downtempo_brushed_pulse",
    label: "Soft Downtempo Brushed Pulse",
    role: "drums",
    mode: "drums",
    pattern: "bd ~ ~ [~ bd], ~ rim ~ ~, [hh ~ hh ~]*2",
    speed: 1,
    hint: "Relaxed percussive sway for calm themes",
  },

  // Bass
  {
    id: "octave_jumping_sub",
    label: "Octave-Jumping Sub-Bass",
    role: "bass",
    mode: "notes",
    pattern: "d1 ~ [~ d2] ~ c1 ~ [~ g1] ~",
    speed: 1,
    hint: "Bouncy sub-bass locking tightly with 2-step kicks",
  },
  {
    id: "sustained_reese_swell",
    label: "Sustained Filtered Reese Bass",
    role: "bass",
    mode: "notes",
    pattern: "<d1 [d1 f1] c1 [bb0 a0]>",
    speed: 0.5,
    hint: "Long ominous low-end glide beneath busy drums",
  },
  {
    id: "walking_jazzy_bass",
    label: "Walking Staccato Bass",
    role: "bass",
    mode: "notes",
    pattern: "d2 ~ f2 a1 c2 ~ g1 a1",
    speed: 1,
    hint: "Playful walking bassline for lounge & upbeat grooves",
  },
  {
    id: "driving_eighth_bass",
    label: "Driving Eighth-Note Bass",
    role: "bass",
    mode: "notes",
    pattern: "a1 a1 [c2 a1] ~ f1 f1 [d1 e1] ~",
    speed: 1,
    hint: "Urgent rhythmic bass drive for high-energy sections",
  },

  // Melody
  {
    id: "ascending_harp_arp",
    label: "Ascending Harp Arpeggio",
    role: "melody",
    mode: "notes",
    pattern: "d4 f4 a4 c5 a4 f4 e4 g4",
    speed: 1,
    hint: "Flowing crystalline arpeggio cycle",
  },
  {
    id: "pastoral_flute_melody",
    label: "Pastoral Folk Flute Melody",
    role: "melody",
    mode: "notes",
    pattern: "a4 ~ [g4 a4] c5 ~ [b4 a4] g4 e4",
    speed: 0.5,
    hint: "Lyrical nostalgic woodwind phrase",
  },
  {
    id: "playful_chiptune_motif",
    label: "Playful Staccato Pulse Motif",
    role: "melody",
    mode: "notes",
    pattern: "d5 [e5 d5] a4 ~ [c5 d5] f5 [e5 c5] ~",
    speed: 1,
    hint: "Bouncy, catchy rhythmic motif",
  },
  {
    id: "music_box_lullaby",
    label: "Music-Box Bell Lullaby",
    role: "melody",
    mode: "notes",
    pattern: "f5 ~ c5 ~ [d5 c5] a4 ~ g4",
    speed: 0.5,
    hint: "Delicate high-register bell motif",
  },
  {
    id: "emotional_soaring_lead",
    label: "Sparse Emotional Top-Line Lead",
    role: "melody",
    mode: "notes",
    pattern: "a4 ~ [g4 f4] e4 ~ d4 [f4 e4] [c5 a4]",
    speed: 0.5,
    hint: "Expressive bittersweet melody over dense percussion",
  },

  // Texture
  {
    id: "syncopated_rim_hats",
    label: "Syncopated Rimshot & Open-Hat Groove",
    role: "texture",
    mode: "drums",
    pattern: "[~ rim ~ hh]*2, [~ ~ oh ~]",
    speed: 1,
    hint: "Crisp top-end propulsion without crowding the low end",
  },
  {
    id: "metallic_offbeat_perc",
    label: "Metallic Off-Beat Accents",
    role: "texture",
    mode: "drums",
    pattern: "cb ~ [~ rim] ~, [~ hh]*4",
    speed: 1,
    hint: "Industrial off-beat percussion accents",
  },
];
