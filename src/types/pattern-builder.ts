export type EarthyAccent =
  | "sage"
  | "terracotta"
  | "ochre"
  | "plum"
  | "eucalyptus";

export type PatternBlockKind =
  | "kick"
  | "snare"
  | "hat_closed"
  | "hat_open"
  | "rim"
  | "clap"
  | "bell_perc"
  | "note"
  | "chord"
  | "group"
  | "rest"
  | "hold";

export interface PatternBlock {
  id: string;
  /** Raw Strudel mini-notation token (e.g. "bd", "~", "d4", "[d3,f3,a3,c4]", "[~ sd]") */
  token: string;
  label: string;
  sublabel?: string;
  kind: PatternBlockKind;
  accent: EarthyAccent;
  repeat?: number;
  slow?: number;
  weight?: number;
  dropChance?: number;
  euclid?: string;
  euclidRot?: number;
  altToken?: string;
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
  childrenTokens?: string[];
}

/**
 * Grid-slot sub-section inside a Pattern Studio bar.
 * Each division owns a beat weight and a local step density (`steps`: 1..32).
 * Empty slots (`null`) compile implicitly to rests (`~`) without manual rest spam.
 */
export interface BarDivision {
  id: string;
  /** Relative beat weight of this division within the bar (default 1) */
  weight: number;
  /** Number of equal slots inside this division (e.g. 1, 2, 3, 4, 6, 8) */
  steps: number;
  /** Slot contents: null = implicit rest, PatternBlock = placed node or hold (`_`) */
  slots: (PatternBlock | null)[];
}

export type SectionCombineMode = "stack" | "sequence" | "alternate";
export type SectionSpeed = 0.5 | 1 | 2;
export type SectionEditorMode = "grid" | "freeform";

export interface PatternSection {
  id: string;
  name: string;
  accent: EarthyAccent;
  enabled: boolean;
  combineMode: SectionCombineMode;
  repeats: 1 | 2 | 3 | 4;
  speed: SectionSpeed;
  reverse: boolean;
  dropChance: 0 | 0.25 | 0.5;
  stutterEnd: boolean;
  /** Preferred Pattern Studio editing mode for this section */
  editorMode?: SectionEditorMode;
  /** Grid-slot sub-sections when using the structured bar builder */
  divisions?: BarDivision[];
  /** Flat token blocks (used in freeform mode and for legacy round-trip compatibility) */
  blocks: PatternBlock[];
}

export interface ToolboxItem {
  id: string;
  token: string;
  label: string;
  sublabel: string;
  kind: PatternBlockKind;
  accent: EarthyAccent;
  category: "timing" | "drums" | "notes" | "chords" | "fills" | "samples";
}

export interface TimelineEvent {
  start: number;
  end: number;
  energy: number;
  pitchNorm: number;
  isPercussive: boolean;
  accent: EarthyAccent;
  label: string;
  sectionId: string;
}
