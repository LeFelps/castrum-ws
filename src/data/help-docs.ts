export interface HelpDoc {
  title: string;
  summary: string;
  vibeTip: string;
  strudelTag?: string;
}

export const HELP_DOCS = {
  gain: {
    title: "Layer Gain",
    summary: "Controls this layer's output level before the Master Bus.",
    vibeTip: "Keep pads around 0.55–0.75 so drums and leads stay crisp without crowding headroom.",
    strudelTag: ".gain()",
  },
  lpf: {
    title: "Low-Pass Cutoff",
    summary: "Rolls off high frequencies above the cutoff point.",
    vibeTip: "Sweep between 600 Hz and 4 kHz for warm, evolving pads and rolling Reese basses.",
    strudelTag: ".lpf()",
  },
  lpq: {
    title: "Filter Resonance (Q)",
    summary: "Emphasizes frequencies right around the low-pass cutoff point.",
    vibeTip: "Values of 2–5 add vocal synth sheen; above 7 creates acid-style squelch.",
    strudelTag: ".lpq()",
  },
  hpf: {
    title: "High-Pass Cut",
    summary: "Removes low-end rumble below the selected frequency.",
    vibeTip: "Set 120–240 Hz on pads, hats, and leads to keep sub-bass clean and tight.",
    strudelTag: ".hpf()",
  },
  room: {
    title: "Reverb Send",
    summary: "Blends this layer into its orbit's algorithmic room reverb.",
    vibeTip: "Keep bass and kick dry (0–0.1) while giving pads and bells 0.35–0.65.",
    strudelTag: ".room()",
  },
  roomSize: {
    title: "Reverb Tail Size",
    summary: "Controls the perceived decay length of the reverb space.",
    vibeTip: "1.5–2.5 for tight studio rooms; 4–7 for cavernous ambient washes.",
    strudelTag: ".roomsize()",
  },
  delay: {
    title: "Tempo-Synced Delay",
    summary: "Sends signal into a beat-synced echo tap.",
    vibeTip: "3/16 dotted dub delay on plucks and rims adds effortless groove.",
    strudelTag: ".delay()",
  },
  delayFeedback: {
    title: "Delay Feedback",
    summary: "Controls how many times echoes repeat before fading out.",
    vibeTip: "Keep below 0.65 for musical tails without runaway buildup.",
    strudelTag: ".delayfeedback()",
  },
  grit: {
    title: "Saturation & Bitcrush Grit",
    summary: "Adds analog waveshaping warmth and subtle retro bit-reduction at higher levels.",
    vibeTip: "0.15–0.30 gives breaks punch; 0.45+ unlocks crunchy lo-fi bitcrush.",
    strudelTag: ".distort().crush()",
  },
  attack: {
    title: "Envelope Attack",
    summary: "Time for each note to rise from silence to peak level.",
    vibeTip: "0.005s for plucks/leads; 0.15–0.6s for blooming string & pad swells.",
    strudelTag: ".attack()",
  },
  decay: {
    title: "Envelope Decay",
    summary: "Time to fall from peak level down to the sustain level.",
    vibeTip: "Short decay (0.1–0.25s) with low sustain creates crisp percussive plucks.",
    strudelTag: ".decay()",
  },
  sustain: {
    title: "Envelope Sustain",
    summary: "Held amplitude level while a note remains active.",
    vibeTip: "High sustain (0.7–1.0) for pads and sustained basses; low (0.1–0.3) for harps and bells.",
    strudelTag: ".sustain()",
  },
  release: {
    title: "Envelope Release",
    summary: "Tail fade-out time after each note ends.",
    vibeTip: "Longer release smooths chord transitions; shorter release keeps fast arps tight.",
    strudelTag: ".release()",
  },
  pan: {
    title: "Stereo Pan",
    summary: "Places this layer across the left-to-right stereo field.",
    vibeTip: "Keep kick and sub-bass centered; spread percussion and counter-melodies slightly L/R.",
    strudelTag: ".pan()",
  },
  fmDepth: {
    title: "FM Harmonic Shimmer",
    summary: "Frequency-modulation depth for bell, tine, and glassy overtones.",
    vibeTip: "Subtle 0.4–1.5 adds Rhodes/bell character; 3+ creates metallic sci-fi textures.",
    strudelTag: ".fm()",
  },
  unison: {
    title: "Unison / Chorus Width",
    summary: "Detunes stacked oscillators for wider, thicker stereo presence.",
    vibeTip: "0.2–0.5 turns thin synth leads and pads into lush studio voices.",
    strudelTag: ".detune()",
  },
  subOsc: {
    title: "Sub-Oscillator Blend",
    summary: "Stacks a pure sine wave one octave below (-12 semitones) for low-end weight.",
    vibeTip: "0.2–0.45 reinforces Reese basses and leads without muddying the midrange.",
    strudelTag: "stack(..., .add(note(-12)).s('sine'))",
  },
  clip: {
    title: "Note Gate / Legato",
    summary: "Scales note duration relative to its step slot.",
    vibeTip: "0.5 for staccato bounce; 1.0 for exact grid; 1.25+ for overlapping legato.",
    strudelTag: ".clip()",
  },
  vibrato: {
    title: "Pitch Vibrato",
    summary: "Modulates pitch gently for expressive woodwind, string, and lead phrasing.",
    vibeTip: "1.5–3.0 adds natural acoustic warmth.",
    strudelTag: ".vib().vibmod()",
  },
  phaser: {
    title: "Phaser LFO",
    summary: "Sweeps comb-filter notches across the spectrum.",
    vibeTip: "Slow phaser rates (0.3–1.2) animate static Rhodes chords.",
    strudelTag: ".phaser()",
  },
  tremolo: {
    title: "Tempo Tremolo",
    summary: "Rhythmically pulses amplitude in sync with track tempo.",
    vibeTip: "Sync rates of 2 or 4 turn sustained chords into pulsing synth beds.",
    strudelTag: ".tremolosync()",
  },
  masterVolume: {
    title: "Master Monitoring Volume",
    summary: "Controls desktop monitoring level without altering exported stem gains.",
    vibeTip: "Keep monitoring comfortable around 80–85% while mixing.",
  },
  masterEq: {
    title: "Master Bus 3-Band EQ",
    summary: "Gentle tonal shaping across Low (110 Hz), Mid (1.2 kHz), and High (7.5 kHz).",
    vibeTip: "Small ±1.5 to ±3 dB moves polish the mix without fighting individual layers.",
  },
  masterWarmth: {
    title: "Tape Warmth Saturation",
    summary: "Oversampled soft-clip saturation adding subtle analog harmonic glue.",
    vibeTip: "10–30% rounds off digital transients gently.",
  },
  masterGlue: {
    title: "Master Glue Compressor",
    summary: "Gentle bus compression that binds drums, bass, and chords together on Full Mix.",
    vibeTip: "Individual game stems bypass cross-stem glue compression so layers sum faithfully in-engine.",
  },
  masterLimiter: {
    title: "Safety Ceiling Limiter (-0.3 dBFS)",
    summary: "Prevents harsh digital clipping on both live playback and exported audio.",
    vibeTip: "Leave enabled during composition and export.",
  },
  adaptiveIntensity: {
    title: "Adaptive Intensity Simulator",
    summary: "Scrub 0–100% in real time to audition how layers bloom and recede smoothly on native audio-thread orbits.",
    vibeTip: "Drag slowly across layer unlock markers to verify seamless vertical transitions.",
  },
  abLoop: {
    title: "A–B Bar Loop Range",
    summary: "Focus playback on a specific bar slice of your track without editing patterns.",
    vibeTip: "Great for dialing in a single 2-bar fill or chord turnaround.",
    strudelTag: ".zoom()",
  },
  tabBars: {
    title: "Bars (Sequential Bars)",
    strudelTag: "<Bar1 Bar2 ...>",
    summary:
      "Each section is one full bar played in vertical order across the loop — Bar 1 plays first, then Bar 2, Bar 3, Bar 4. Drag any section card onto this icon to move it here.",
    vibeTip:
      "Ideal for chord progressions and evolving multi-bar melodies.",
  },
  tabStack: {
    title: "Stack (Parallel Lanes)",
    strudelTag: "lane1, lane2, ...",
    summary:
      "Every Stack lane plays simultaneously on top of every bar. Drag any section card onto this icon to layer it in parallel.",
    vibeTip:
      "Ideal for parallel drum lanes (Kick + Snare + Hi-Hats) or constant pedal notes.",
  },
  tabChain: {
    title: "Chain (Sub-Bar Sequence)",
    strudelTag: "part1 part2 ...",
    summary:
      "Chain sections play back-to-back inside every single bar, splitting one bar across your steps. Drag any section card onto this icon to sequence it in line.",
    vibeTip:
      "Great for splitting a fast arpeggio or bass groove into clean halves.",
  },
  sectionCombine: {
    title: "Move Section Between Tabs",
    strudelTag: "Bars / Stack / Chain",
    summary:
      "Transfers this section into the Bars (bar-by-bar), Stack (parallel every bar), or Chain (split inside each bar) tab.",
    vibeTip:
      "Convert a Stack lane into a Bar if you only want it to play on one bar of the loop.",
  },
  sectionRepeats: {
    title: "Section Repeats",
    strudelTag: "[section]*N",
    summary:
      "Repeats this entire section N times inside its rhythmic slot — quickly turning a 2-step motif into a rolling 8th or 16th-note pulse.",
    vibeTip:
      "Set Hi-Hat lanes to 2× or 4× repeats while keeping Kick and Snare at 1× for instant propulsion.",
  },
  sectionSpeed: {
    title: "Section Speed",
    strudelTag: "/2  •  1×  •  *2",
    summary:
      "Stretches this section across two bars (½×) or compresses it into double-time (2×) independently from other sections.",
    vibeTip:
      "Use ½× on lush chords and 2× on snare/hat fills for dramatic tension.",
  },
  sectionDropChance: {
    title: "Ghost / Drop Chance",
    strudelTag: "?0.25 / ?0.5",
    summary:
      "Adds organic Strudel probability to hits inside this section so notes occasionally drop out like a live drummer or dusty tape.",
    vibeTip:
      "25% drop chance on a ghost-rim or sparkle arp lane keeps long loops hypnotic and non-repetitive.",
  },
  sectionReverse: {
    title: "Reverse Section Order",
    strudelTag: "Reversed Blocks",
    summary:
      "Plays this section's icon boxes from right to left without modifying their visual layout.",
    vibeTip:
      "Duplicate a melodic arp section, set the copy to Alternate + Reverse for instant call-and-response.",
  },
  sectionStutter: {
    title: "Stutter End Fill",
    strudelTag: "last*2",
    summary:
      "Doubles the final hit of the section into a quick roll/stutter right before the next bar lands.",
    vibeTip:
      "Classic breakbeat turnaround trick on a Snare or Rimshot lane.",
  },
} as const satisfies Record<string, HelpDoc>;

export type HelpDocKey = keyof typeof HELP_DOCS;
