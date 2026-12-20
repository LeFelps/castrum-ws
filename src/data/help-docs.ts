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
  masterVolume: {
    title: "Master Monitoring Volume",
    summary: "Controls desktop monitoring level without altering exported stem gains.",
    vibeTip: "Keep monitoring comfortable around 80–85% while mixing.",
  },
} as const satisfies Record<string, HelpDoc>;

export type HelpDocKey = keyof typeof HELP_DOCS;
