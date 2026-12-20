import { PATTERN_PRESETS } from "@/data/pattern-presets";
import type { EarthyAccent, SavedCustomPattern, TrackLayer } from "@/types/track";
import type {
  PatternBlock,
  PatternBlockKind,
  PatternSection,
  SectionCombineMode,
  TimelineEvent,
  ToolboxItem,
} from "@/types/pattern-builder";

let uidCounter = 1;
export function nextId(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
}

const SECTION_ACCENTS: EarthyAccent[] = [
  "ochre",
  "terracotta",
  "sage",
  "eucalyptus",
  "plum",
];

// ============================================================================
// PATTERN DISPLAY NAME RESOLVER (Never exposes raw syntax in Layer Card)
// ============================================================================

export function resolvePatternDisplayName(
  layer: TrackLayer,
  savedCustomPatterns: SavedCustomPattern[]
): string {
  const normalized = layer.pattern.trim();
  if (!normalized || normalized === "~") {
    return "Empty";
  }
  if (layer.patternName && layer.patternName.trim().length > 0) {
    return layer.patternName.trim();
  }
  const savedMatch = savedCustomPatterns.find(
    (p) => p.mode === layer.mode && p.pattern.trim() === normalized
  );
  if (savedMatch) return savedMatch.name;

  const builtInMatch = PATTERN_PRESETS.find(
    (p) => p.mode === layer.mode && p.pattern.trim() === normalized
  );
  if (builtInMatch) return builtInMatch.label;

  return "Custom";
}

// ============================================================================
// TOKEN CLASSIFICATION & VISUAL METADATA
// ============================================================================

export const WEIGHT_STEPS = [0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8] as const;

export function formatWeightLabel(weight?: number): string {
  const w = weight ?? 1;
  if (Math.abs(w - 0.25) < 0.01) return "¼";
  if (Math.abs(w - 0.5) < 0.01) return "½";
  if (Number.isInteger(w)) return String(w);
  return String(Number(w.toFixed(2)));
}

function peelModifiers(raw: string): {
  base: string;
  repeat: number;
  slow: number;
  weight: number;
  dropChance: number;
  euclid?: string;
  euclidRot?: number;
} {
  let base = raw.trim();
  let repeat = 1;
  let slow = 1;
  let weight = 1;
  let dropChance = 0;
  let euclid: string | undefined;
  let euclidRot: number | undefined;

  // Peel trailing `?prob`, `@weight`, `*repeat`, `/slow`, and `(k,n[,rot])` in any order
  for (let pass = 0; pass < 5; pass++) {
    const qMatch = base.match(/^(.*)\?(\d+(?:\.\d+)?)?$/);
    if (qMatch) {
      base = qMatch[1].trim();
      const parsedQ = qMatch[2] ? Number(qMatch[2]) : 0.5;
      if (Number.isFinite(parsedQ) && parsedQ > 0 && parsedQ < 1) {
        dropChance = parsedQ;
      }
      continue;
    }
    const atMatch = base.match(/^(.*)@(\d+(?:\.\d+)?)$/);
    if (atMatch) {
      base = atMatch[1].trim();
      const parsedW = Number(atMatch[2]);
      if (Number.isFinite(parsedW) && parsedW > 0) {
        weight = Math.max(0.25, Math.min(16, parsedW));
      }
      continue;
    }
    const mulMatch = base.match(/^(.*)\*(\d+)$/);
    if (mulMatch) {
      base = mulMatch[1].trim();
      repeat = Math.max(1, Math.min(8, Number(mulMatch[2]) || 1));
      continue;
    }
    const divMatch = base.match(/^(.*)\/(\d+)$/);
    if (divMatch) {
      base = divMatch[1].trim();
      slow = Math.max(1, Math.min(4, Number(divMatch[2]) || 1));
      continue;
    }
    const eucMatch = base.match(/^(.*)\((\d+,\d+)(?:,(\d+))?\)$/);
    if (eucMatch && eucMatch[1].trim().length > 0) {
      base = eucMatch[1].trim();
      euclid = eucMatch[2];
      if (eucMatch[3] !== undefined) {
        const parsedRot = Number(eucMatch[3]);
        if (Number.isFinite(parsedRot) && parsedRot > 0) {
          euclidRot = parsedRot;
        }
      }
      continue;
    }
    break;
  }

  return { base, repeat, slow, weight, dropChance, euclid, euclidRot };
}

export function classifyToken(
  rawToken: string,
  mode: "notes" | "drums"
): Omit<PatternBlock, "id"> {
  const {
    base: token,
    repeat,
    slow,
    weight,
    dropChance,
    euclid,
    euclidRot,
  } = peelModifiers(rawToken);
  const mods = {
    repeat,
    slow: slow > 1 ? slow : undefined,
    weight,
    dropChance: dropChance > 0 ? dropChance : undefined,
    euclid,
    euclidRot,
  };

  if (token === "~" || token === "-") {
    return {
      token: "~",
      label: "STOP",
      sublabel: "Rest",
      kind: "rest",
      accent: "eucalyptus",
      ...mods,
    };
  }

  if (token === "[~ ~]") {
    return {
      token: "[~ ~]",
      label: "STOP ×2",
      sublabel: "Long Rest",
      kind: "rest",
      accent: "eucalyptus",
      ...mods,
    };
  }

  if (token === "_") {
    return {
      token: "_",
      label: "HOLD",
      sublabel: "Sustain",
      kind: "hold",
      accent: "sage",
      ...mods,
    };
  }

  // Single outer `[...]`: distinguish simultaneous Chord (`[d3,f3,a3,c4]`) vs Sequence Group (`[d4 f4]`, `[bd sd]`)
  if (isWrappedInSingleSquare(token)) {
    const inner = token.slice(1, -1).trim();
    if (hasTopLevelComma(inner)) {
      const chordParts = inner.split(",").map((s) => s.trim());
      if (mode === "drums") {
        const drumLabel = chordParts
          .map((d) => d.replace(/:.*$/, "").toUpperCase())
          .join("+");
        return {
          token,
          label: drumLabel.slice(0, 10),
          sublabel: `${chordParts.length} hits`,
          kind: "chord",
          accent: "plum",
          ...mods,
        };
      }
      const root = (chordParts[0] ?? "C")
        .replace(/^([a-g])s(\d)/i, "$1#")
        .replace(/^([a-g])b(\d)/i, "$1♭")
        .replace(/\d+$/, "")
        .toUpperCase();
      const chordLabel =
        chordParts.length >= 5
          ? `${root}9`
          : chordParts.length === 4
            ? `${root}7`
            : chordParts.length === 3
              ? root
              : `${root}5`;
      return {
        token,
        label: chordLabel,
        sublabel: `${chordParts.length}n`,
        kind: "chord",
        accent: "plum",
        ...mods,
      };
    }

    // Grouped subdivision like [~ bd], [g4 f4], [sd rim], [[d3,f3,a3] f4]
    const parts = splitTopLevel(inner, " ");
    const childLabels = parts.map((p) => {
      const c = classifyToken(p, mode);
      return c.kind === "rest" ? "·" : c.label;
    });
    const shortInner = childLabels.join(" ");
    let accent: EarthyAccent = mode === "drums" ? "ochre" : "eucalyptus";
    if (mode === "drums") {
      if (inner.includes("bd")) accent = "terracotta";
      else if (inner.includes("sd")) accent = "ochre";
      else if (inner.includes("hh") || inner.includes("oh")) accent = "sage";
      else if (inner.includes("rim")) accent = "eucalyptus";
    }
    return {
      token,
      label: shortInner.slice(0, 12),
      sublabel: `Grp (${parts.length})`,
      kind: "group",
      accent,
      ...mods,
      childrenTokens: parts,
    };
  }

  const [rawDrumName, drumVariant] = token.toLowerCase().split(":");
  const cleanDrum = rawDrumName;
  const varSuffix = drumVariant ? `:${drumVariant}` : "";
  if (mode === "drums") {
    if (cleanDrum === "bd" || cleanDrum === "sbd") {
      return { token, label: `BD${varSuffix}`, sublabel: "Kick", kind: "kick", accent: "terracotta", ...mods };
    }
    if (cleanDrum === "sd") {
      return { token, label: `SD${varSuffix}`, sublabel: "Snare", kind: "snare", accent: "ochre", ...mods };
    }
    if (cleanDrum === "hh") {
      return { token, label: `HH${varSuffix}`, sublabel: "Hat", kind: "hat_closed", accent: "sage", ...mods };
    }
    if (cleanDrum === "oh") {
      return { token, label: `OH${varSuffix}`, sublabel: "Open Hat", kind: "hat_open", accent: "eucalyptus", ...mods };
    }
    if (cleanDrum === "rim") {
      return { token, label: `RIM${varSuffix}`, sublabel: "Rim", kind: "rim", accent: "eucalyptus", ...mods };
    }
    if (cleanDrum === "cp") {
      return { token, label: `CP${varSuffix}`, sublabel: "Clap", kind: "clap", accent: "plum", ...mods };
    }
    if (cleanDrum === "cb" || cleanDrum === "perc") {
      return { token, label: `CB${varSuffix}`, sublabel: "Bell", kind: "bell_perc", accent: "plum", ...mods };
    }
    if (cleanDrum === "lt") {
      return { token, label: `LT${varSuffix}`, sublabel: "Low Tom", kind: "kick", accent: "terracotta", ...mods };
    }
    if (cleanDrum === "mt") {
      return { token, label: `MT${varSuffix}`, sublabel: "Mid Tom", kind: "kick", accent: "ochre", ...mods };
    }
    if (cleanDrum === "ht") {
      return { token, label: `HT${varSuffix}`, sublabel: "Hi Tom", kind: "kick", accent: "sage", ...mods };
    }
    if (cleanDrum === "cr") {
      return { token, label: `CR${varSuffix}`, sublabel: "Crash", kind: "hat_open", accent: "plum", ...mods };
    }
    if (cleanDrum === "rd") {
      return { token, label: `RD${varSuffix}`, sublabel: "Ride", kind: "hat_open", accent: "eucalyptus", ...mods };
    }
  }

  const prettyNote = token
    .replace(/^([a-g])s(\d)/i, "$1#$2")
    .replace(/^([a-g])b(\d)/i, "$1♭$2")
    .toUpperCase();
  const octaveMatch = token.match(/(\d)$/);
  const octave = octaveMatch ? Number(octaveMatch[1]) : 4;
  const noteAccent: EarthyAccent =
    octave <= 2 ? "terracotta" : octave === 3 ? "ochre" : octave === 4 ? "sage" : "eucalyptus";

  return {
    token,
    label: prettyNote.slice(0, 6),
    sublabel: `O${octave}`,
    kind: "note",
    accent: noteAccent,
    ...mods,
  };
}

// ============================================================================
// MINI-NOTATION TOKENIZER & PARSER -> VERTICAL SECTIONS
// ============================================================================

function splitTopLevel(input: string, delimiter: "," | " "): string[] {
  const result: string[] = [];
  let current = "";
  let depthSquare = 0;
  let depthAngle = 0;
  let depthParen = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "[") depthSquare++;
    else if (ch === "]") depthSquare = Math.max(0, depthSquare - 1);
    else if (ch === "<") depthAngle++;
    else if (ch === ">") depthAngle = Math.max(0, depthAngle - 1);
    else if (ch === "(") depthParen++;
    else if (ch === ")") depthParen = Math.max(0, depthParen - 1);

    const atTop = depthSquare === 0 && depthAngle === 0 && depthParen === 0;
    if (atTop && ch === delimiter) {
      if (current.trim().length > 0) {
        result.push(current.trim());
      }
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) {
    result.push(current.trim());
  }
  return result;
}

function makeBlockFromToken(
  token: string,
  mode: "notes" | "drums"
): PatternBlock {
  const info = classifyToken(token, mode);
  return {
    id: nextId("blk"),
    ...info,
  };
}

/** Returns true if `input` is a single outer `[...]` group whose opening `[` closes at the very end. */
function isWrappedInSingleSquare(input: string): boolean {
  if (!input.startsWith("[") || !input.endsWith("]")) return false;
  let depth = 0;
  for (let i = 0; i < input.length; i++) {
    if (input[i] === "[") depth++;
    else if (input[i] === "]") {
      depth--;
      if (depth === 0 && i < input.length - 1) return false;
    }
  }
  return depth === 0;
}

/** Returns true if `inner` has a comma at bracket depth 0 (distinguishes chords from sequence groups containing chords). */
function hasTopLevelComma(inner: string): boolean {
  let depthSquare = 0;
  let depthAngle = 0;
  let depthParen = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "[") depthSquare++;
    else if (ch === "]") depthSquare = Math.max(0, depthSquare - 1);
    else if (ch === "<") depthAngle++;
    else if (ch === ">") depthAngle = Math.max(0, depthAngle - 1);
    else if (ch === "(") depthParen++;
    else if (ch === ")") depthParen = Math.max(0, depthParen - 1);
    else if (ch === "," && depthSquare === 0 && depthAngle === 0 && depthParen === 0) {
      return true;
    }
  }
  return false;
}

/**
 * Combines 2+ selected blocks into a single subdivided Strudel group node `[a b c]`.
 */
export function groupBlocksIntoOne(
  blocks: PatternBlock[],
  mode: "notes" | "drums"
): PatternBlock {
  const inner = blocks.map((b) => formatBlockToken(b, 0)).join(" ");
  return makeBlockFromToken(`[${inner}]`, mode);
}

/**
 * Unwraps a grouped node (`[a b c]`) back into its individual child blocks.
 */
export function ungroupBlock(
  block: PatternBlock,
  mode: "notes" | "drums"
): PatternBlock[] {
  if (
    block.kind !== "group" ||
    !isWrappedInSingleSquare(block.token) ||
    hasTopLevelComma(block.token.slice(1, -1))
  ) {
    return [block];
  }
  const inner = block.token.slice(1, -1).trim();
  const parts = splitTopLevel(inner, " ");
  return parts.map((p) => makeBlockFromToken(p, mode));
}

/**
 * Parses a single alternating-bar entry inside `< ... >`:
 * Unwraps ONE outer bar bracket (e.g. `[[d3,f3,a3,c4]@3 ~]` -> `[Chord@3, Rest]`)
 * while preserving any nested `[a b]` subdivision groups inside that bar!
 */
function parseBarEntryBlocks(
  rawEntry: string,
  mode: "notes" | "drums"
): PatternBlock[] {
  const trimmed = rawEntry.trim();
  if (isWrappedInSingleSquare(trimmed)) {
    const inner = trimmed.slice(1, -1).trim();
    if (!hasTopLevelComma(inner)) {
      return splitTopLevel(inner, " ").map((t) => makeBlockFromToken(t, mode));
    }
  }
  return [makeBlockFromToken(trimmed, mode)];
}

/**
 * Keeps intentional `[a b]` subdivision groups intact on drop/right-click (and expands
 * bare `[~ ~]` only if needed). Single tokens and chords become 1 clean node.
 */
export function expandTokenToBlocks(
  rawToken: string,
  mode: "notes" | "drums"
): PatternBlock[] {
  const trimmed = rawToken.trim();
  if (!trimmed) return [];
  return [makeBlockFromToken(trimmed, mode)];
}

function inferSectionName(
  blocks: PatternBlock[],
  index: number,
  mode: "notes" | "drums",
  combineMode: SectionCombineMode
): string {
  if (mode === "drums") {
    const kinds = new Set(blocks.map((b) => b.kind));
    if (kinds.has("kick") && !kinds.has("snare") && !kinds.has("hat_closed")) {
      return "Kick";
    }
    if (kinds.has("snare") && !kinds.has("kick") && !kinds.has("hat_closed")) {
      return "Snare";
    }
    if (kinds.has("hat_closed") || kinds.has("hat_open")) {
      return "Hi-Hats";
    }
    if (kinds.has("bell_perc") || kinds.has("clap") || kinds.has("rim")) {
      return "Percussion";
    }
    return `Lane ${index + 1}`;
  }

  if (combineMode === "alternate") {
    return `Bar ${index + 1}`;
  }
  return `Bar ${index + 1}`;
}

function isWrappedInSingleAngle(input: string): boolean {
  if (!input.startsWith("<") || !input.endsWith(">")) return false;
  let depth = 0;
  for (let i = 0; i < input.length; i++) {
    if (input[i] === "<") depth++;
    else if (input[i] === ">") {
      depth--;
      if (depth === 0 && i < input.length - 1) return false;
    }
  }
  return depth === 0;
}

function parseAnglePartToAltSections(
  angleExpr: string,
  mode: "notes" | "drums",
  startIndex = 0
): PatternSection[] {
  const inner = angleExpr.slice(1, -1).trim();
  const barParts = splitTopLevel(inner, " ");
  return barParts.map((part, idx) => {
    let body = part.trim();
    let repeats: 1 | 2 | 3 | 4 = 1;
    const mulMatch = body.match(/^(.*)\*(\d+)$/);
    if (mulMatch && isWrappedInSingleSquare(mulMatch[1].trim())) {
      const innerCandidate = mulMatch[1].trim().slice(1, -1).trim();
      if (!hasTopLevelComma(innerCandidate)) {
        body = mulMatch[1].trim();
        const r = Number(mulMatch[2]);
        repeats = (r >= 4 ? 4 : r === 3 ? 3 : r === 2 ? 2 : 1) as 1 | 2 | 3 | 4;
      }
    }
    const blocks = parseBarEntryBlocks(body, mode);
    return {
      id: nextId("sec"),
      name: inferSectionName(blocks, startIndex + idx, mode, "alternate"),
      accent: SECTION_ACCENTS[(startIndex + idx) % SECTION_ACCENTS.length],
      enabled: true,
      combineMode: "alternate",
      repeats,
      speed: 1,
      reverse: false,
      dropChance: 0,
      stutterEnd: false,
      blocks,
    };
  });
}

export function parsePatternToSections(
  rawPattern: string,
  mode: "notes" | "drums"
): PatternSection[] {
  const trimmed = rawPattern.trim();
  if (!trimmed) {
    return [createEmptySection(0, mode, mode === "drums" ? "stack" : "sequence")];
  }

  const commaParts = splitTopLevel(trimmed, ",");
  if (commaParts.length > 1) {
    const out: PatternSection[] = [];
    let stackIdx = 0;
    let altIdx = 0;

    for (const rawPart of commaParts) {
      let body = rawPart.trim();
      if (isWrappedInSingleSquare(body)) {
        const innerSq = body.slice(1, -1).trim();
        if (isWrappedInSingleAngle(innerSq)) {
          body = innerSq;
        }
      }

      // Preserve `<bar1 bar2 bar3 bar4>` as individual alternating Bars even alongside Stack lanes!
      if (isWrappedInSingleAngle(body)) {
        const altSecs = parseAnglePartToAltSections(body, mode, altIdx);
        altIdx += altSecs.length;
        out.push(...altSecs);
        continue;
      }

      let repeats: 1 | 2 | 3 | 4 = 1;
      const wrappedRepeat = body.match(/^\[([^\]]+)\]\*(\d+)$/);
      if (wrappedRepeat && !wrappedRepeat[1].includes(",")) {
        body = wrappedRepeat[1].trim();
        const r = Number(wrappedRepeat[2]);
        repeats = (r >= 4 ? 4 : r === 3 ? 3 : r === 2 ? 2 : 1) as 1 | 2 | 3 | 4;
      }

      const tokens = splitTopLevel(body, " ");
      const blocks = tokens.flatMap((t) => expandTokenToBlocks(t, mode));
      out.push({
        id: nextId("sec"),
        name: inferSectionName(blocks, stackIdx, mode, "stack"),
        accent: SECTION_ACCENTS[stackIdx % SECTION_ACCENTS.length],
        enabled: true,
        combineMode: "stack",
        repeats,
        speed: 1,
        reverse: false,
        dropChance: 0,
        stutterEnd: false,
        blocks,
      });
      stackIdx += 1;
    }

    return out;
  }

  if (isWrappedInSingleAngle(trimmed)) {
    const altSecs = parseAnglePartToAltSections(trimmed, mode, 0);
    if (altSecs.length >= 1) {
      return altSecs;
    }
  }

  const allTokens = splitTopLevel(trimmed, " ");
  const expandedAll = allTokens.flatMap((t) => expandTokenToBlocks(t, mode));
  if (expandedAll.length >= 6) {
    const mid = Math.ceil(expandedAll.length / 2);
    const chunks = [expandedAll.slice(0, mid), expandedAll.slice(mid)];
    return chunks.map((blocks, idx) => ({
      id: nextId("sec"),
      name: inferSectionName(blocks, idx, mode, "sequence"),
      accent: SECTION_ACCENTS[idx % SECTION_ACCENTS.length],
      enabled: true,
      combineMode: "sequence",
      repeats: 1,
      speed: 1,
      reverse: false,
      dropChance: 0,
      stutterEnd: false,
      blocks,
    }));
  }

  return [
    {
      id: nextId("sec"),
      name: inferSectionName(expandedAll, 0, mode, "sequence"),
      accent: SECTION_ACCENTS[0],
      enabled: true,
      combineMode: "sequence",
      repeats: 1,
      speed: 1,
      reverse: false,
      dropChance: 0,
      stutterEnd: false,
      blocks: expandedAll,
    },
  ];
}

export function createEmptySection(
  index: number,
  mode: "notes" | "drums",
  combineMode?: SectionCombineMode
): PatternSection {
  const resolvedCombine: SectionCombineMode =
    combineMode ?? (mode === "drums" ? "stack" : "alternate");
  return {
    id: nextId("sec"),
    name:
      resolvedCombine === "stack"
        ? `Lane ${index + 1}`
        : resolvedCombine === "sequence"
          ? `Step ${index + 1}`
          : `Bar ${index + 1}`,
    accent: SECTION_ACCENTS[index % SECTION_ACCENTS.length],
    enabled: true,
    combineMode: resolvedCombine,
    repeats: 1,
    speed: 1,
    reverse: false,
    dropChance: 0,
    stutterEnd: false,
    blocks: [],
  };
}

// ============================================================================
// COMPILER: SECTIONS -> STRUDEL MINI-NOTATION
// ============================================================================

function formatBlockToken(block: PatternBlock, sectionDropChance: number): string {
  let out = block.token.trim() || "~";
  const isSilent = out === "~" || out === "_";

  if (!isSilent && block.altToken && block.altToken.trim().length > 0) {
    out = `<${out} ${block.altToken.trim()}>`;
  }

  if (!isSilent && block.euclid) {
    const rotPart =
      block.euclidRot && block.euclidRot > 0 ? `,${block.euclidRot}` : "";
    out = `${out}(${block.euclid}${rotPart})`;
  }
  if (!isSilent && block.repeat && block.repeat > 1) {
    out = `${out}*${block.repeat}`;
  } else if (!isSilent && block.slow && block.slow > 1) {
    out = `${out}/${block.slow}`;
  }

  const w = block.weight ?? 1;
  if (Math.abs(w - 1) > 0.001) {
    out = `${out}@${Number(w.toFixed(2))}`;
  }

  const effectiveDrop =
    block.dropChance && block.dropChance > 0
      ? block.dropChance
      : sectionDropChance;
  if (!isSilent && effectiveDrop > 0) {
    out = `${out}?${effectiveDrop}`;
  }
  return out;
}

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

export function getNodeControlOverrideKey(block: PatternBlock): string {
  if (block.kind === "rest" || block.kind === "hold") return "";
  const parts: string[] = [];
  if (block.timingDrift && Math.abs(block.timingDrift) > 0.0001) {
    parts.push(`td:${block.timingDrift.toFixed(5)}`);
  }
  if (block.velocity !== undefined && Math.abs(block.velocity - 1) > 0.02) {
    parts.push(`vel:${block.velocity.toFixed(2)}`);
  }
  if (block.panOffset !== undefined) {
    parts.push(`pan:${block.panOffset.toFixed(2)}`);
  }
  if (block.clip !== undefined && Math.abs(block.clip - 1) > 0.02) {
    parts.push(`clip:${block.clip.toFixed(2)}`);
  }
  if (block.filterTone && block.filterTone !== "normal") {
    parts.push(`flt:${block.filterTone}`);
  }
  if (block.delayThrow && block.delayThrow > 0.01) {
    parts.push(`dly:${block.delayThrow.toFixed(2)}`);
  }
  if (block.roomThrow && block.roomThrow > 0.01) {
    parts.push(`rm:${block.roomThrow.toFixed(2)}`);
  }
  if (block.pitchBend && Math.abs(block.pitchBend) > 0.05) {
    parts.push(`pb:${block.pitchBend}`);
  }
  if (block.reverseHit) {
    parts.push("rev:1");
  }
  if (block.octaveSparkle) {
    parts.push("spk:1");
  }
  return parts.join("|");
}

export function hasAnyNodeControlOverrides(sections?: PatternSection[]): boolean {
  if (!sections || sections.length === 0) return false;
  return sections.some(
    (sec) =>
      sec.enabled && sec.blocks.some((b) => getNodeControlOverrideKey(b).length > 0)
  );
}

export interface CompiledOverrideBucket {
  pattern: string;
  override: NodeControlOverride | null;
}

/**
 * Splits `sections` into a base pattern (nodes without per-node Strudel control
 * overrides) plus one masked pattern bucket per unique per-node override signature.
 * Weight-preserving rests (`~@weight`) keep every bar & step 100% phase-locked!
 */
export function compileSectionsToOverrideBuckets(
  sections: PatternSection[]
): CompiledOverrideBucket[] {
  const active = sections.filter((s) => s.enabled && s.blocks.length > 0);
  if (active.length === 0) return [];

  const overrideMap = new Map<string, NodeControlOverride>();
  let hasBaseBlocks = false;

  for (const sec of active) {
    for (const blk of sec.blocks) {
      if (blk.kind === "rest" || blk.kind === "hold") continue;
      const key = getNodeControlOverrideKey(blk);
      if (!key) {
        hasBaseBlocks = true;
      } else if (!overrideMap.has(key)) {
        overrideMap.set(key, {
          timingDrift: blk.timingDrift,
          velocity: blk.velocity,
          panOffset: blk.panOffset,
          clip: blk.clip,
          filterTone: blk.filterTone,
          delayThrow: blk.delayThrow,
          roomThrow: blk.roomThrow,
          pitchBend: blk.pitchBend,
          reverseHit: blk.reverseHit,
          octaveSparkle: blk.octaveSparkle,
        });
      }
    }
  }

  const makeRestPlaceholder = (blk: PatternBlock): PatternBlock => ({
    id: blk.id,
    token: "~",
    label: "STOP",
    kind: "rest",
    accent: "eucalyptus",
    weight: blk.weight,
  });

  const buildMaskedSections = (targetKey: string): PatternSection[] =>
    active.map((sec) => ({
      ...sec,
      blocks: sec.blocks.map((blk) => {
        if (blk.kind === "rest") return blk;
        if (blk.kind === "hold") {
          return targetKey === "" ? blk : makeRestPlaceholder(blk);
        }
        return getNodeControlOverrideKey(blk) === targetKey
          ? blk
          : makeRestPlaceholder(blk);
      }),
    }));

  const buckets: CompiledOverrideBucket[] = [];

  if (hasBaseBlocks) {
    const basePat = compileSectionsToPattern(buildMaskedSections(""));
    if (basePat && basePat !== "~") {
      buckets.push({ pattern: basePat, override: null });
    }
  }

  for (const [key, override] of overrideMap.entries()) {
    const pat = compileSectionsToPattern(buildMaskedSections(key));
    if (pat && pat !== "~") {
      buckets.push({ pattern: pat, override });
    }
  }

  return buckets;
}

export function computeTransposedToken(
  rawToken: string,
  semitones: number
): string {
  return transposeTokenText(rawToken, semitones);
}

// ============================================================================
// NODE TRANSFORMATION HELPERS (Node Context Menu Customization)
// ============================================================================

function parseSingleNoteToMidi(noteToken: string): number | null {
  const m = noteToken.trim().toLowerCase().match(/^([a-g](?:s|b|#)?)(-?\d)$/);
  if (!m) return null;
  const pitch = m[1].replace("#", "s");
  const oct = Number(m[2]);
  const semi = NOTE_TO_SEMITONE[pitch];
  if (semi === undefined || !Number.isFinite(oct)) return null;
  return (oct + 1) * 12 + semi;
}

function transposeTokenText(rawToken: string, semitones: number): string {
  return rawToken.replace(/\b([a-g](?:s|b)?)(-?\d)\b/gi, (full) => {
    const midi = parseSingleNoteToMidi(full);
    if (midi === null) return full;
    return midiToStrudelNote(midi + semitones);
  });
}

export function transposeBlock(
  block: PatternBlock,
  semitones: number,
  mode: "notes" | "drums"
): PatternBlock {
  if (mode === "drums" || block.kind === "rest" || block.kind === "hold") {
    return block;
  }
  const nextToken = transposeTokenText(block.token, semitones);
  const info = classifyToken(nextToken, mode);
  return {
    ...block,
    ...info,
    id: block.id,
    repeat: block.repeat,
    slow: block.slow,
    weight: block.weight,
    dropChance: block.dropChance,
    euclid: block.euclid,
    euclidRot: block.euclidRot,
  };
}

export function invertChordBlock(
  block: PatternBlock,
  direction: 1 | -1
): PatternBlock {
  if (block.kind !== "chord" || !isWrappedInSingleSquare(block.token)) {
    return block;
  }
  const inner = block.token.slice(1, -1).trim();
  if (!hasTopLevelComma(inner)) return block;
  const parts = inner.split(",").map((p) => p.trim()).filter(Boolean);
  const midis = parts.map(parseSingleNoteToMidi);
  if (midis.length < 2 || midis.some((m) => m === null)) return block;
  const sorted = (midis as number[]).sort((a, b) => a - b);
  if (direction > 0) {
    const low = sorted.shift()!;
    sorted.push(low + 12);
  } else {
    const high = sorted.pop()!;
    sorted.unshift(high - 12);
  }
  const nextToken = `[${sorted.map(midiToStrudelNote).join(",")}]`;
  const info = classifyToken(nextToken, "notes");
  return {
    ...block,
    ...info,
    id: block.id,
    repeat: block.repeat,
    slow: block.slow,
    weight: block.weight,
    dropChance: block.dropChance,
    euclid: block.euclid,
    euclidRot: block.euclidRot,
  };
}

export function toggleChordArpBlock(
  block: PatternBlock,
  mode: "notes" | "drums"
): PatternBlock {
  if (!isWrappedInSingleSquare(block.token)) return block;
  const inner = block.token.slice(1, -1).trim();
  if (hasTopLevelComma(inner)) {
    // Chord [d3,f3,a3,c4] -> Arp group [d3 f3 a3 c4]
    const parts = inner.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2) return block;
    const nextToken = `[${parts.join(" ")}]`;
    const info = classifyToken(nextToken, mode);
    return {
      ...block,
      ...info,
      id: block.id,
      repeat: block.repeat,
      slow: block.slow,
      weight: block.weight,
      dropChance: block.dropChance,
      euclid: block.euclid,
      euclidRot: block.euclidRot,
    };
  }
  // Group [d3 f3 a3] -> Chord [d3,f3,a3] (ignore rests/holds)
  const parts = splitTopLevel(inner, " ").filter((p) => p !== "~" && p !== "_");
  if (parts.length < 2) return block;
  const nextToken = `[${parts.join(",")}]`;
  const info = classifyToken(nextToken, mode);
  return {
    ...block,
    ...info,
    id: block.id,
    repeat: block.repeat,
    slow: block.slow,
    weight: block.weight,
    dropChance: block.dropChance,
    euclid: block.euclid,
    euclidRot: block.euclidRot,
  };
}

export function reverseGroupBlock(
  block: PatternBlock,
  mode: "notes" | "drums"
): PatternBlock {
  if (block.kind !== "group" || !isWrappedInSingleSquare(block.token)) {
    return block;
  }
  const inner = block.token.slice(1, -1).trim();
  if (hasTopLevelComma(inner)) return block;
  const parts = splitTopLevel(inner, " ");
  if (parts.length < 2) return block;
  const nextToken = `[${parts.reverse().join(" ")}]`;
  const info = classifyToken(nextToken, mode);
  return {
    ...block,
    ...info,
    id: block.id,
    repeat: block.repeat,
    slow: block.slow,
    weight: block.weight,
    dropChance: block.dropChance,
    euclid: block.euclid,
    euclidRot: block.euclidRot,
  };
}

export function setDrumVariantOnBlock(
  block: PatternBlock,
  variant: number
): PatternBlock {
  if (
    block.kind === "rest" ||
    block.kind === "hold" ||
    block.kind === "group" ||
    block.kind === "chord"
  ) {
    return block;
  }
  const baseDrum = block.token.split(":")[0].trim();
  const nextToken = variant <= 0 ? baseDrum : `${baseDrum}:${variant}`;
  const info = classifyToken(nextToken, "drums");
  return {
    ...block,
    ...info,
    id: block.id,
    repeat: block.repeat,
    slow: block.slow,
    weight: block.weight,
    dropChance: block.dropChance,
    euclid: block.euclid,
    euclidRot: block.euclidRot,
  };
}

function compileSingleSectionBody(section: PatternSection): string {
  const sourceBlocks = section.reverse
    ? [...section.blocks].reverse()
    : [...section.blocks];

  if (sourceBlocks.length === 0) {
    return "~";
  }

  const tokens = sourceBlocks.map((b, idx) => {
    const isLast = idx === sourceBlocks.length - 1;
    let tok = formatBlockToken(b, section.dropChance);
    if (section.stutterEnd && isLast && b.kind !== "rest" && b.kind !== "hold") {
      tok = tok.includes("*") ? tok : `${tok}*2`;
    }
    return tok;
  });

  const joined = tokens.join(" ");
  const effectiveMultiplier =
    section.repeats * (section.speed === 2 ? 2 : 1);

  if (section.speed === 0.5) {
    const base = tokens.length > 1 ? `[${joined}]` : joined;
    return section.repeats > 1 ? `[${base}*${section.repeats}]/2` : `${base}/2`;
  }

  if (effectiveMultiplier > 1) {
    if (tokens.length === 1 && !tokens[0].includes("*")) {
      return `${tokens[0]}*${effectiveMultiplier}`;
    }
    return `[${joined}]*${effectiveMultiplier}`;
  }

  return joined;
}

export function compileSectionsToPattern(sections: PatternSection[]): string {
  const active = sections.filter((s) => s.enabled && s.blocks.length > 0);
  if (active.length === 0) return "";

  const stackedLanes: string[] = [];
  const sequentialParts: string[] = [];
  const alternatingBars: string[] = [];

  for (const sec of active) {
    const body = compileSingleSectionBody(sec);
    if (sec.combineMode === "stack") {
      stackedLanes.push(body);
    } else if (sec.combineMode === "alternate") {
      // Wrap whenever `body` has multiple top-level space-separated tokens (e.g. "[d3,f3,a3,c4] ~")
      // so the entire section stays ONE bar inside `< ... >` rather than splitting into extra bars!
      const needsWrap = splitTopLevel(body, " ").length > 1;
      const barExpr = needsWrap ? `[${body}]` : body;
      alternatingBars.push(barExpr);
    } else {
      sequentialParts.push(body);
    }
  }

  const topLayers: string[] = [...stackedLanes];

  if (sequentialParts.length > 0) {
    topLayers.push(sequentialParts.join(" "));
  }
  if (alternatingBars.length > 0) {
    topLayers.push(
      alternatingBars.length === 1
        ? alternatingBars[0]
        : `<${alternatingBars.join(" ")}>`
    );
  }

  if (topLayers.length === 0) return "~";
  return topLayers.join(", ");
}

// ============================================================================
// EXPANDED KEY-AWARE SOURCE TOOLBOX GENERATOR
// ============================================================================

interface ScalePalette {
  notes: string[];
  chords: { label: string; sublabel: string; notes: string[] }[];
}

function getScaleForKey(musicalKey: string): ScalePalette {
  const k = musicalKey.toLowerCase();
  if (k.includes("f#") || k.includes("fs")) {
    return {
      notes: ["fs", "gs", "a", "b", "cs", "d", "e"],
      chords: [
        { label: "F#m7", sublabel: "i", notes: ["fs3", "a3", "cs4", "e4"] },
        { label: "Dmaj7", sublabel: "VI", notes: ["d3", "fs3", "a3", "cs4"] },
        { label: "Bm7", sublabel: "iv", notes: ["b2", "d3", "fs3", "a3"] },
        { label: "C#m7", sublabel: "v", notes: ["cs3", "e3", "gs3", "b3"] },
        { label: "Amaj7", sublabel: "III", notes: ["a2", "cs3", "e3", "gs3"] },
        { label: "E", sublabel: "VII", notes: ["e3", "gs3", "b3"] },
      ],
    };
  }
  if (k.includes("e phrygian") || k.startsWith("e ")) {
    return {
      notes: ["e", "f", "g", "a", "b", "c", "d"],
      chords: [
        { label: "Em", sublabel: "i", notes: ["e2", "b2", "e3"] },
        { label: "Fmaj7", sublabel: "bII", notes: ["f2", "c3", "e3"] },
        { label: "Dm9", sublabel: "vii", notes: ["d2", "a2", "e3"] },
        { label: "Bm5", sublabel: "v", notes: ["b1", "fs2", "d3"] },
        { label: "Cmaj7", sublabel: "VI", notes: ["c2", "g2", "b2", "e3"] },
        { label: "Am7", sublabel: "iv", notes: ["a2", "c3", "e3", "g3"] },
      ],
    };
  }
  if (k.includes("g dorian") || k.startsWith("g ")) {
    return {
      notes: ["g", "a", "bb", "c", "d", "e", "f"],
      chords: [
        { label: "Gm7", sublabel: "i", notes: ["g3", "bb3", "d4", "f4"] },
        { label: "Fmaj7", sublabel: "VII", notes: ["f3", "a3", "c4", "e4"] },
        { label: "Ebmaj7", sublabel: "VI", notes: ["eb3", "g3", "bb3", "d4"] },
        { label: "Dm7", sublabel: "v", notes: ["d3", "f3", "a3", "c4"] },
        { label: "C7", sublabel: "IV", notes: ["c3", "e3", "g3", "bb3"] },
        { label: "Bb", sublabel: "III", notes: ["bb2", "d3", "f3"] },
      ],
    };
  }
  if (k.includes("c minor") || k.startsWith("c ")) {
    return {
      notes: ["c", "d", "eb", "f", "g", "ab", "bb"],
      chords: [
        { label: "Cm7", sublabel: "i", notes: ["c2", "g2", "eb3", "bb3"] },
        { label: "Abmaj7", sublabel: "VI", notes: ["ab1", "eb2", "c3", "g3"] },
        { label: "Fm7", sublabel: "iv", notes: ["f1", "c2", "ab2", "eb3"] },
        { label: "G7", sublabel: "V", notes: ["g1", "d2", "b2", "f3"] },
        { label: "Ebmaj7", sublabel: "III", notes: ["eb2", "g2", "bb2", "d3"] },
        { label: "Bb", sublabel: "VII", notes: ["bb1", "f2", "d3"] },
      ],
    };
  }
  if (k.includes("a minor") || k.startsWith("a ")) {
    return {
      notes: ["a", "b", "c", "d", "e", "f", "g"],
      chords: [
        { label: "Am7", sublabel: "i", notes: ["a2", "e3", "c4", "g4"] },
        { label: "Fmaj7", sublabel: "VI", notes: ["f2", "c3", "a3", "e4"] },
        { label: "Dm7", sublabel: "iv", notes: ["d2", "a2", "f3", "c4"] },
        { label: "E7", sublabel: "V", notes: ["e2", "b2", "gs3", "d4"] },
        { label: "Cmaj7", sublabel: "III", notes: ["c3", "e3", "g3", "b3"] },
        { label: "G", sublabel: "VII", notes: ["g2", "b2", "d3"] },
      ],
    };
  }
  if (k.includes("f major") || k.includes("lydian")) {
    return {
      notes: ["f", "g", "a", "b", "c", "d", "e"],
      chords: [
        { label: "Fmaj7", sublabel: "I", notes: ["f3", "a3", "c4", "e4"] },
        { label: "G7", sublabel: "II", notes: ["g3", "b3", "d4", "f4"] },
        { label: "Em7", sublabel: "vii", notes: ["e3", "g3", "b3", "d4"] },
        { label: "Am7", sublabel: "iii", notes: ["a3", "c4", "e4", "g4"] },
        { label: "Dm7", sublabel: "vi", notes: ["d3", "f3", "a3", "c4"] },
        { label: "Cmaj7", sublabel: "V", notes: ["c3", "e3", "g3", "b3"] },
      ],
    };
  }
  if (k.includes("eb")) {
    return {
      notes: ["eb", "f", "g", "ab", "bb", "c", "d"],
      chords: [
        { label: "Ebmaj7", sublabel: "I", notes: ["eb3", "g3", "bb3", "d4"] },
        { label: "Cm7", sublabel: "vi", notes: ["c3", "eb3", "g3", "bb3"] },
        { label: "Abmaj7", sublabel: "IV", notes: ["ab2", "c3", "eb3", "g3"] },
        { label: "Bb7", sublabel: "V", notes: ["bb2", "d3", "f3", "ab3"] },
        { label: "Fm7", sublabel: "ii", notes: ["f2", "ab2", "c3", "eb3"] },
        { label: "Gm7", sublabel: "iii", notes: ["g2", "bb2", "d3", "f3"] },
      ],
    };
  }
  if (k.includes("b minor")) {
    return {
      notes: ["b", "cs", "d", "e", "fs", "g", "a"],
      chords: [
        { label: "Bm7", sublabel: "i", notes: ["b2", "d3", "fs3", "a3"] },
        { label: "Em7", sublabel: "iv", notes: ["e3", "g3", "b3", "d4"] },
        { label: "Gmaj7", sublabel: "VI", notes: ["g2", "b2", "d3", "fs3"] },
        { label: "F#7", sublabel: "V", notes: ["fs2", "as2", "cs3", "e3"] },
        { label: "Dmaj7", sublabel: "III", notes: ["d3", "fs3", "a3", "cs4"] },
        { label: "A", sublabel: "VII", notes: ["a2", "cs3", "e3"] },
      ],
    };
  }
  return {
    notes: ["d", "e", "f", "g", "a", "b", "c"],
    chords: [
      { label: "Dm7", sublabel: "i", notes: ["d3", "f3", "a3", "c4"] },
      { label: "Cmaj7", sublabel: "VII", notes: ["c3", "e3", "g3", "b3"] },
      { label: "Bbmaj7", sublabel: "VI", notes: ["bb2", "d3", "f3", "a3"] },
      { label: "Am7", sublabel: "v", notes: ["a2", "c3", "e3", "g3"] },
      { label: "Gm7", sublabel: "iv", notes: ["g2", "bb2", "d3", "f3"] },
      { label: "Fmaj7", sublabel: "III", notes: ["f2", "a2", "c3", "e3"] },
    ],
  };
}

export function getToolboxItems(
  mode: "notes" | "drums",
  musicalKey: string,
  octave: number
): ToolboxItem[] {
  const timing: ToolboxItem[] = [
    { id: "tb-rest", token: "~", label: "STOP", sublabel: "Rest", kind: "rest", accent: "eucalyptus", category: "timing" },
    { id: "tb-hold", token: "_", label: "HOLD", sublabel: "Sustain", kind: "hold", accent: "sage", category: "timing" },
  ];

  if (mode === "drums") {
    return [
      ...timing,
      // Expanded Core Kit (12 voices)
      { id: "tb-bd", token: "bd", label: "BD", sublabel: "Kick", kind: "kick", accent: "terracotta", category: "drums" },
      { id: "tb-sd", token: "sd", label: "SD", sublabel: "Snare", kind: "snare", accent: "ochre", category: "drums" },
      { id: "tb-hh", token: "hh", label: "HH", sublabel: "Hat", kind: "hat_closed", accent: "sage", category: "drums" },
      { id: "tb-oh", token: "oh", label: "OH", sublabel: "Open", kind: "hat_open", accent: "eucalyptus", category: "drums" },
      { id: "tb-rim", token: "rim", label: "RIM", sublabel: "Rim", kind: "rim", accent: "eucalyptus", category: "drums" },
      { id: "tb-cp", token: "cp", label: "CP", sublabel: "Clap", kind: "clap", accent: "plum", category: "drums" },
      { id: "tb-cb", token: "cb", label: "CB", sublabel: "Bell", kind: "bell_perc", accent: "plum", category: "drums" },
      { id: "tb-lt", token: "lt", label: "LT", sublabel: "Low Tom", kind: "kick", accent: "terracotta", category: "drums" },
      { id: "tb-mt", token: "mt", label: "MT", sublabel: "Mid Tom", kind: "kick", accent: "ochre", category: "drums" },
      { id: "tb-ht", token: "ht", label: "HT", sublabel: "Hi Tom", kind: "kick", accent: "sage", category: "drums" },
      { id: "tb-cr", token: "cr", label: "CR", sublabel: "Crash", kind: "hat_open", accent: "plum", category: "drums" },
      { id: "tb-rd", token: "rd", label: "RD", sublabel: "Ride", kind: "hat_open", accent: "eucalyptus", category: "drums" },

      // Expanded Jungle & Breakbeat Fills (10 options)
      { id: "tb-sync-bd", token: "[~ bd]", label: "· BD", sublabel: "Off Kick", kind: "kick", accent: "terracotta", category: "fills" },
      { id: "tb-dbl-bd", token: "[bd bd]", label: "BD BD", sublabel: "Double", kind: "kick", accent: "terracotta", category: "fills" },
      { id: "tb-ghost-sd", token: "[~ sd]", label: "· SD", sublabel: "Ghost", kind: "snare", accent: "ochre", category: "fills" },
      { id: "tb-flam", token: "[sd rim]", label: "SD RIM", sublabel: "Flam", kind: "snare", accent: "ochre", category: "fills" },
      { id: "tb-roll", token: "sd*2", label: "SD ×2", sublabel: "Roll", kind: "snare", accent: "ochre", category: "fills" },
      { id: "tb-roll4", token: "sd*4", label: "SD ×4", sublabel: "Break", kind: "snare", accent: "ochre", category: "fills" },
      { id: "tb-fast-hh", token: "hh*2", label: "HH ×2", sublabel: "16th", kind: "hat_closed", accent: "sage", category: "fills" },
      { id: "tb-hh4", token: "hh*4", label: "HH ×4", sublabel: "32nd", kind: "hat_closed", accent: "sage", category: "fills" },
      { id: "tb-hh-oh", token: "[hh oh]", label: "HH OH", sublabel: "Lift", kind: "hat_open", accent: "eucalyptus", category: "fills" },
      { id: "tb-toms", token: "[ht mt lt]", label: "TOMS", sublabel: "Fill", kind: "kick", accent: "terracotta", category: "fills" },
    ];
  }

  const scale = getScaleForKey(musicalKey);
  const nextOctave = Math.min(6, octave + 1);
  const formatNote = (n: string) =>
    n.replace(/^([a-g])s$/i, "$1#").replace(/^([a-g])b$/i, "$1♭").toUpperCase();

  // All 7 scale degrees + octave root = 8 notes
  const noteItems: ToolboxItem[] = [
    ...scale.notes.map((n, idx) => ({
      id: `tb-note-${idx}-${octave}`,
      token: `${n}${octave}`,
      label: `${formatNote(n)}${octave}`,
      sublabel: idx === 0 ? "Root" : `Deg ${idx + 1}`,
      kind: "note" as PatternBlockKind,
      accent: (idx === 0 ? "ochre" : idx === 4 ? "terracotta" : "sage") as EarthyAccent,
      category: "notes" as const,
    })),
    {
      id: `tb-note-oct-${nextOctave}`,
      token: `${scale.notes[0]}${nextOctave}`,
      label: `${formatNote(scale.notes[0])}${nextOctave}`,
      sublabel: "Oct +1",
      kind: "note",
      accent: "eucalyptus",
      category: "notes",
    },
  ];

  const root = `${scale.notes[0]}${octave}`;
  const second = `${scale.notes[1]}${octave}`;
  const third = `${scale.notes[2]}${octave}`;
  const fifth = `${scale.notes[4]}${octave}`;
  const sixth = `${scale.notes[5]}${octave}`;
  const seventh = `${scale.notes[6]}${octave}`;
  const highRoot = `${scale.notes[0]}${nextOctave}`;

  const chordItems: ToolboxItem[] = [
    ...scale.chords.map((ch, idx) => ({
      id: `tb-chord-${idx}`,
      token: `[${ch.notes.join(",")}]`,
      label: ch.label,
      sublabel: ch.sublabel,
      kind: "chord" as PatternBlockKind,
      accent: "plum" as EarthyAccent,
      category: "chords" as const,
    })),
    {
      id: "tb-chord-5th",
      token: `[${root},${fifth}]`,
      label: `${formatNote(scale.notes[0])}5`,
      sublabel: "Power",
      kind: "chord",
      accent: "plum",
      category: "chords",
    },
    {
      id: "tb-chord-sus2",
      token: `[${root},${second},${fifth}]`,
      label: `${formatNote(scale.notes[0])}sus2`,
      sublabel: "Open",
      kind: "chord",
      accent: "plum",
      category: "chords",
    },
  ];

  const arpFills: ToolboxItem[] = [
    { id: "tb-arp-up", token: `[${root} ${third}]`, label: "1 → 3", sublabel: "Climb", kind: "group", accent: "eucalyptus", category: "fills" },
    { id: "tb-arp-down", token: `[${fifth} ${third}]`, label: "5 → 3", sublabel: "Drop", kind: "group", accent: "eucalyptus", category: "fills" },
    { id: "tb-arp-oct", token: `[${root} ${highRoot}]`, label: "1 → 8", sublabel: "Octave", kind: "group", accent: "ochre", category: "fills" },
    { id: "tb-arp-tri", token: `[${root} ${third} ${fifth}]`, label: "1 3 5", sublabel: "Triad", kind: "group", accent: "sage", category: "fills" },
    { id: "tb-arp-high", token: `[${fifth} ${seventh}]`, label: "5 → 7", sublabel: "Lift", kind: "group", accent: "eucalyptus", category: "fills" },
    { id: "tb-arp-trill", token: `[${fifth} ${sixth} ${fifth}]`, label: "Trill", sublabel: "Frieren", kind: "group", accent: "terracotta", category: "fills" },
    { id: "tb-arp-off", token: `[~ ${fifth}]`, label: "· 5th", sublabel: "Offbeat", kind: "group", accent: "ochre", category: "fills" },
    { id: "tb-arp-broken", token: `[${root} ${fifth} ${highRoot}]`, label: "1 5 8", sublabel: "Harp", kind: "group", accent: "plum", category: "fills" },
  ];

  return [...timing, ...noteItems, ...chordItems, ...arpFills];
}

// ============================================================================
// TOOLBOX CHORDS & ADVANCED SINGLE-NODE LIBRARIES
// ============================================================================

const CHROMATIC_STRUDEL = [
  "c",
  "cs",
  "d",
  "eb",
  "e",
  "f",
  "fs",
  "g",
  "ab",
  "a",
  "bb",
  "b",
] as const;

const CHROMATIC_LABELS = [
  "C",
  "C#",
  "D",
  "E♭",
  "E",
  "F",
  "F#",
  "G",
  "A♭",
  "A",
  "B♭",
  "B",
] as const;

const NOTE_TO_SEMITONE: Record<string, number> = {
  c: 0,
  cs: 1,
  db: 1,
  d: 2,
  ds: 3,
  eb: 3,
  e: 4,
  f: 5,
  fs: 6,
  gb: 6,
  g: 7,
  gs: 8,
  ab: 8,
  a: 9,
  as: 10,
  bb: 10,
  b: 11,
};

function midiToStrudelNote(midi: number): string {
  const clamped = Math.max(24, Math.min(96, Math.round(midi)));
  const pc = ((clamped % 12) + 12) % 12;
  const oct = Math.floor(clamped / 12) - 1;
  return `${CHROMATIC_STRUDEL[pc]}${oct}`;
}

function getScaleMidiNotes(musicalKey: string, baseOctave: number): number[] {
  const scale = getScaleForKey(musicalKey);
  const rootPc = NOTE_TO_SEMITONE[scale.notes[0]] ?? 2;
  const rootMidi = (baseOctave + 1) * 12 + rootPc;
  const out: number[] = [];
  let prev = rootMidi - 1;
  for (const n of scale.notes) {
    const pc = NOTE_TO_SEMITONE[n] ?? 0;
    let midi = (baseOctave + 1) * 12 + pc;
    while (midi <= prev) midi += 12;
    out.push(midi);
    prev = midi;
  }
  return out;
}

function buildChordFromIntervals(rootMidi: number, intervals: number[]): string {
  return `[${intervals.map((iv) => midiToStrudelNote(rootMidi + iv)).join(",")}]`;
}

function classifyTriadQuality(thirdIv: number, fifthIv: number): string {
  if (thirdIv === 3 && fifthIv === 6) return "dim";
  if (thirdIv === 3) return "m";
  if (thirdIv === 4 && fifthIv === 8) return "aug";
  return "";
}

function classifySeventhQuality(
  thirdIv: number,
  fifthIv: number,
  seventhIv: number
): string {
  if (thirdIv === 3 && fifthIv === 6 && seventhIv === 10) return "m7♭5";
  if (thirdIv === 3 && fifthIv === 6 && seventhIv === 9) return "dim7";
  if (thirdIv === 3 && seventhIv === 10) return "m7";
  if (thirdIv === 3 && seventhIv === 11) return "mMaj7";
  if (thirdIv === 4 && seventhIv === 11) return "maj7";
  if (thirdIv === 4 && seventhIv === 10) return "7";
  return "7";
}

export interface ToolboxSectionGroup {
  title: string;
  items: ToolboxItem[];
}

export function getToolboxChordSections(
  mode: "notes" | "drums",
  musicalKey: string,
  octave: number
): ToolboxSectionGroup[] {
  if (mode === "drums") {
    return [
      {
        title: "Groove Stacks",
        items: [
          { id: "ch-d-bdhh", token: "[bd,hh]", label: "BD+HH", sublabel: "Pulse", kind: "chord", accent: "terracotta", category: "chords" },
          { id: "ch-d-sdhh", token: "[sd,hh]", label: "SD+HH", sublabel: "Backbeat", kind: "chord", accent: "ochre", category: "chords" },
          { id: "ch-d-bdoh", token: "[bd,oh]", label: "BD+OH", sublabel: "Lift", kind: "chord", accent: "eucalyptus", category: "chords" },
          { id: "ch-d-sdoh", token: "[sd,oh]", label: "SD+OH", sublabel: "Splash", kind: "chord", accent: "ochre", category: "chords" },
          { id: "ch-d-bdrd", token: "[bd,rd]", label: "BD+RD", sublabel: "Ride Kick", kind: "chord", accent: "sage", category: "chords" },
          { id: "ch-d-sdrd", token: "[sd,rd]", label: "SD+RD", sublabel: "Ride Snare", kind: "chord", accent: "sage", category: "chords" },
        ],
      },
      {
        title: "Accents & Crashes",
        items: [
          { id: "ch-d-bdcr", token: "[bd,cr]", label: "BD+CR", sublabel: "Impact", kind: "chord", accent: "plum", category: "chords" },
          { id: "ch-d-sdcp", token: "[sd,cp]", label: "SD+CP", sublabel: "Layered", kind: "chord", accent: "plum", category: "chords" },
          { id: "ch-d-sdrim", token: "[sd,rim]", label: "SD+RIM", sublabel: "Crack", kind: "chord", accent: "ochre", category: "chords" },
          { id: "ch-d-bdsd", token: "[bd,sd]", label: "BD+SD", sublabel: "Flam Hit", kind: "chord", accent: "terracotta", category: "chords" },
          { id: "ch-d-bdcp", token: "[bd,cp]", label: "BD+CP", sublabel: "Stomp", kind: "chord", accent: "terracotta", category: "chords" },
          { id: "ch-d-sdcr", token: "[sd,cr]", label: "SD+CR", sublabel: "Drop", kind: "chord", accent: "plum", category: "chords" },
        ],
      },
      {
        title: "Percussion Stacks",
        items: [
          { id: "ch-d-hhrim", token: "[hh,rim]", label: "HH+RIM", sublabel: "Tick", kind: "chord", accent: "eucalyptus", category: "chords" },
          { id: "ch-d-hhcb", token: "[hh,cb]", label: "HH+CB", sublabel: "Jungle", kind: "chord", accent: "plum", category: "chords" },
          { id: "ch-d-bdlt", token: "[bd,lt]", label: "BD+LT", sublabel: "Heavy", kind: "chord", accent: "terracotta", category: "chords" },
          { id: "ch-d-sdmt", token: "[sd,mt]", label: "SD+MT", sublabel: "Tribal", kind: "chord", accent: "ochre", category: "chords" },
          { id: "ch-d-full1", token: "[bd,hh,cr]", label: "FULL 1", sublabel: "Downbeat", kind: "chord", accent: "plum", category: "chords" },
          { id: "ch-d-full2", token: "[sd,cp,oh]", label: "FULL 2", sublabel: "Climax", kind: "chord", accent: "ochre", category: "chords" },
        ],
      },
    ];
  }

  const chordOctave = Math.max(2, Math.min(4, octave));
  const scaleMidis = getScaleMidiNotes(musicalKey, chordOctave);
  const degreeNote = (degIndex: number): number => {
    const octShift = Math.floor(degIndex / 7) * 12;
    const mod = ((degIndex % 7) + 7) % 7;
    return scaleMidis[mod] + octShift;
  };
  const labelForMidi = (midi: number): string =>
    CHROMATIC_LABELS[((midi % 12) + 12) % 12];
  const numerals = ["I", "II", "III", "IV", "V", "VI", "VII"];

  const diatonicTriads: ToolboxItem[] = scaleMidis.map((rootMidi, i) => {
    const thirdMidi = degreeNote(i + 2);
    const fifthMidi = degreeNote(i + 4);
    const q = classifyTriadQuality(thirdMidi - rootMidi, fifthMidi - rootMidi);
    const roman = q === "m" || q === "dim" ? numerals[i].toLowerCase() : numerals[i];
    return {
      id: `ch-tri-${i}-${chordOctave}`,
      token: `[${[rootMidi, thirdMidi, fifthMidi].map(midiToStrudelNote).join(",")}]`,
      label: `${labelForMidi(rootMidi)}${q}`,
      sublabel: roman,
      kind: "chord",
      accent: i === 0 ? "ochre" : "plum",
      category: "chords",
    };
  });

  const diatonicSevenths: ToolboxItem[] = scaleMidis.map((rootMidi, i) => {
    const thirdMidi = degreeNote(i + 2);
    const fifthMidi = degreeNote(i + 4);
    const seventhMidi = degreeNote(i + 6);
    const q = classifySeventhQuality(
      thirdMidi - rootMidi,
      fifthMidi - rootMidi,
      seventhMidi - rootMidi
    );
    const roman = q.startsWith("m") || q.startsWith("dim") ? numerals[i].toLowerCase() : numerals[i];
    return {
      id: `ch-7th-${i}-${chordOctave}`,
      token: `[${[rootMidi, thirdMidi, fifthMidi, seventhMidi].map(midiToStrudelNote).join(",")}]`,
      label: `${labelForMidi(rootMidi)}${q}`,
      sublabel: roman,
      kind: "chord",
      accent: i === 0 ? "ochre" : "plum",
      category: "chords",
    };
  });

  const root0 = scaleMidis[0];
  const deg3 = scaleMidis[2];
  const deg4 = scaleMidis[3];
  const deg5 = scaleMidis[4];
  const deg6 = scaleMidis[5];
  const deg7 = scaleMidis[6];
  const isMinorKey = degreeNote(2) - root0 === 3;

  const lushNinths: ToolboxItem[] = [
    {
      id: `ch-9-i-${chordOctave}`,
      token: buildChordFromIntervals(root0, isMinorKey ? [0, 3, 7, 10, 14] : [0, 4, 7, 11, 14]),
      label: `${labelForMidi(root0)}${isMinorKey ? "m9" : "maj9"}`,
      sublabel: "Liquid",
      kind: "chord",
      accent: "eucalyptus",
      category: "chords",
    },
    {
      id: `ch-add9-i-${chordOctave}`,
      token: buildChordFromIntervals(root0, isMinorKey ? [0, 3, 7, 14] : [0, 4, 7, 14]),
      label: `${labelForMidi(root0)}${isMinorKey ? "mAdd9" : "add9"}`,
      sublabel: "Frieren",
      kind: "chord",
      accent: "sage",
      category: "chords",
    },
    {
      id: `ch-11-i-${chordOctave}`,
      token: buildChordFromIntervals(root0, isMinorKey ? [0, 3, 7, 10, 17] : [0, 4, 7, 11, 18]),
      label: `${labelForMidi(root0)}${isMinorKey ? "m11" : "maj7#11"}`,
      sublabel: "Sky Pad",
      kind: "chord",
      accent: "eucalyptus",
      category: "chords",
    },
    {
      id: `ch-9-vi-${chordOctave}`,
      token: buildChordFromIntervals(deg6, [0, 4, 7, 11, 14]),
      label: `${labelForMidi(deg6)}maj9`,
      sublabel: "Nostalgic",
      kind: "chord",
      accent: "plum",
      category: "chords",
    },
    {
      id: `ch-9-iv-${chordOctave}`,
      token: buildChordFromIntervals(deg4, isMinorKey ? [0, 3, 7, 10, 14] : [0, 4, 7, 11, 14]),
      label: `${labelForMidi(deg4)}${isMinorKey ? "m9" : "maj9"}`,
      sublabel: "Drift",
      kind: "chord",
      accent: "sage",
      category: "chords",
    },
    {
      id: `ch-69-iii-${chordOctave}`,
      token: buildChordFromIntervals(deg3, [0, 4, 7, 9, 14]),
      label: `${labelForMidi(deg3)}6/9`,
      sublabel: "Rhodes",
      kind: "chord",
      accent: "ochre",
      category: "chords",
    },
  ];

  const susAndPower: ToolboxItem[] = [
    {
      id: `ch-sus2-i-${chordOctave}`,
      token: buildChordFromIntervals(root0, [0, 2, 7]),
      label: `${labelForMidi(root0)}sus2`,
      sublabel: "Open",
      kind: "chord",
      accent: "sage",
      category: "chords",
    },
    {
      id: `ch-sus4-i-${chordOctave}`,
      token: buildChordFromIntervals(root0, [0, 5, 7]),
      label: `${labelForMidi(root0)}sus4`,
      sublabel: "Float",
      kind: "chord",
      accent: "sage",
      category: "chords",
    },
    {
      id: `ch-sus4-v-${chordOctave}`,
      token: buildChordFromIntervals(deg5, [0, 5, 7, 10]),
      label: `${labelForMidi(deg5)}7sus4`,
      sublabel: "Resolve",
      kind: "chord",
      accent: "eucalyptus",
      category: "chords",
    },
    {
      id: `ch-p5-i-${chordOctave}`,
      token: buildChordFromIntervals(root0, [0, 7, 12]),
      label: `${labelForMidi(root0)}5`,
      sublabel: "Power",
      kind: "chord",
      accent: "terracotta",
      category: "chords",
    },
    {
      id: `ch-p5-iv-${chordOctave}`,
      token: buildChordFromIntervals(deg4, [0, 7, 12]),
      label: `${labelForMidi(deg4)}5`,
      sublabel: "Power IV",
      kind: "chord",
      accent: "terracotta",
      category: "chords",
    },
    {
      id: `ch-p5-v-${chordOctave}`,
      token: buildChordFromIntervals(deg5, [0, 7, 12]),
      label: `${labelForMidi(deg5)}5`,
      sublabel: "Power V",
      kind: "chord",
      accent: "terracotta",
      category: "chords",
    },
  ];

  const tensionAndBorrowed: ToolboxItem[] = [
    {
      id: `ch-dom-v-${chordOctave}`,
      token: buildChordFromIntervals(deg5, [0, 4, 7, 10]),
      label: `${labelForMidi(deg5)}7`,
      sublabel: "Dom V",
      kind: "chord",
      accent: "terracotta",
      category: "chords",
    },
    {
      id: `ch-b2-${chordOctave}`,
      token: buildChordFromIntervals(root0 + 1, [0, 4, 7, 11]),
      label: `${labelForMidi(root0 + 1)}maj7`,
      sublabel: "Phrygian ♭II",
      kind: "chord",
      accent: "terracotta",
      category: "chords",
    },
    {
      id: `ch-dim7-${chordOctave}`,
      token: buildChordFromIntervals(root0 - 1, [0, 3, 6, 9]),
      label: `${labelForMidi(root0 - 1)}dim7`,
      sublabel: "Boss Turn",
      kind: "chord",
      accent: "plum",
      category: "chords",
    },
    {
      id: `ch-aug-${chordOctave}`,
      token: buildChordFromIntervals(root0, [0, 4, 8]),
      label: `${labelForMidi(root0)}aug`,
      sublabel: "Eerie",
      kind: "chord",
      accent: "plum",
      category: "chords",
    },
    {
      id: `ch-b7-9-${chordOctave}`,
      token: buildChordFromIntervals(deg7, [0, 4, 7, 10, 14]),
      label: `${labelForMidi(deg7)}9`,
      sublabel: "Heroic",
      kind: "chord",
      accent: "ochre",
      category: "chords",
    },
    {
      id: `ch-iv-maj-${chordOctave}`,
      token: buildChordFromIntervals(deg4, [0, 4, 7, 11]),
      label: `${labelForMidi(deg4)}maj7`,
      sublabel: "Dorian IV",
      kind: "chord",
      accent: "ochre",
      category: "chords",
    },
  ];

  return [
    { title: "Diatonic Triads", items: diatonicTriads },
    { title: "7th Chords", items: diatonicSevenths },
    { title: "9ths & Liquid Voicings", items: lushNinths },
    { title: "Sus & Power", items: susAndPower },
    { title: "Borrowed & Tension", items: tensionAndBorrowed },
  ];
}

export function getToolboxAdvancedSections(
  mode: "notes" | "drums",
  musicalKey: string,
  octave: number
): ToolboxSectionGroup[] {
  const timing: ToolboxItem[] = [
    { id: "adv-rest", token: "~", label: "STOP", sublabel: "Rest", kind: "rest", accent: "eucalyptus", category: "timing" },
    { id: "adv-hold", token: "_", label: "HOLD", sublabel: "Sustain", kind: "hold", accent: "sage", category: "timing" },
  ];

  if (mode === "drums") {
    return [
      { title: "Timing", items: timing },
      {
        title: "All Kit Voices",
        items: [
          { id: "adv-bd", token: "bd", label: "BD", sublabel: "Kick", kind: "kick", accent: "terracotta", category: "drums" },
          { id: "adv-sd", token: "sd", label: "SD", sublabel: "Snare", kind: "snare", accent: "ochre", category: "drums" },
          { id: "adv-hh", token: "hh", label: "HH", sublabel: "Closed Hat", kind: "hat_closed", accent: "sage", category: "drums" },
          { id: "adv-oh", token: "oh", label: "OH", sublabel: "Open Hat", kind: "hat_open", accent: "eucalyptus", category: "drums" },
          { id: "adv-rim", token: "rim", label: "RIM", sublabel: "Rimshot", kind: "rim", accent: "eucalyptus", category: "drums" },
          { id: "adv-cp", token: "cp", label: "CP", sublabel: "Clap", kind: "clap", accent: "plum", category: "drums" },
          { id: "adv-cb", token: "cb", label: "CB", sublabel: "Cowbell", kind: "bell_perc", accent: "plum", category: "drums" },
          { id: "adv-lt", token: "lt", label: "LT", sublabel: "Low Tom", kind: "kick", accent: "terracotta", category: "drums" },
          { id: "adv-mt", token: "mt", label: "MT", sublabel: "Mid Tom", kind: "kick", accent: "ochre", category: "drums" },
          { id: "adv-ht", token: "ht", label: "HT", sublabel: "Hi Tom", kind: "kick", accent: "sage", category: "drums" },
          { id: "adv-cr", token: "cr", label: "CR", sublabel: "Crash", kind: "hat_open", accent: "plum", category: "drums" },
          { id: "adv-rd", token: "rd", label: "RD", sublabel: "Ride", kind: "hat_open", accent: "eucalyptus", category: "drums" },
        ],
      },
      {
        title: "Sample Variants",
        items: [
          { id: "adv-bd1", token: "bd:1", label: "BD:1", sublabel: "Kick Alt", kind: "kick", accent: "terracotta", category: "drums" },
          { id: "adv-bd2", token: "bd:2", label: "BD:2", sublabel: "Kick Soft", kind: "kick", accent: "terracotta", category: "drums" },
          { id: "adv-sd1", token: "sd:1", label: "SD:1", sublabel: "Snare Alt", kind: "snare", accent: "ochre", category: "drums" },
          { id: "adv-sd2", token: "sd:2", label: "SD:2", sublabel: "Snare Tight", kind: "snare", accent: "ochre", category: "drums" },
          { id: "adv-hh1", token: "hh:1", label: "HH:1", sublabel: "Hat Alt", kind: "hat_closed", accent: "sage", category: "drums" },
          { id: "adv-hh2", token: "hh:2", label: "HH:2", sublabel: "Hat Crisp", kind: "hat_closed", accent: "sage", category: "drums" },
          { id: "adv-oh1", token: "oh:1", label: "OH:1", sublabel: "Open Alt", kind: "hat_open", accent: "eucalyptus", category: "drums" },
          { id: "adv-rim1", token: "rim:1", label: "RIM:1", sublabel: "Rim Alt", kind: "rim", accent: "eucalyptus", category: "drums" },
          { id: "adv-cp1", token: "cp:1", label: "CP:1", sublabel: "Clap Alt", kind: "clap", accent: "plum", category: "drums" },
        ],
      },
    ];
  }

  const scale = getScaleForKey(musicalKey);
  const inKeySet = new Set(scale.notes.map((n) => NOTE_TO_SEMITONE[n]));
  const rootSemi = NOTE_TO_SEMITONE[scale.notes[0]] ?? 2;

  const buildOctaveNotes = (oct: number): ToolboxItem[] =>
    CHROMATIC_STRUDEL.map((strudelPitch, semi) => {
      const isRoot = semi === rootSemi;
      const inKey = inKeySet.has(semi);
      return {
        id: `adv-note-${strudelPitch}-${oct}`,
        token: `${strudelPitch}${oct}`,
        label: `${CHROMATIC_LABELS[semi]}${oct}`,
        sublabel: isRoot ? "Root" : inKey ? "In Key" : "Chrom",
        kind: "note",
        accent: isRoot ? "ochre" : inKey ? "sage" : "eucalyptus",
        category: "notes",
      };
    });

  const nextOct = Math.min(6, octave + 1);
  const groups: ToolboxSectionGroup[] = [
    { title: "Timing", items: timing },
    { title: `All Notes — Octave ${octave}`, items: buildOctaveNotes(octave) },
  ];
  if (nextOct !== octave) {
    groups.push({
      title: `All Notes — Octave ${nextOct}`,
      items: buildOctaveNotes(nextOct),
    });
  }
  return groups;
}

// ============================================================================
// FULL LOOP DURATION, ACTIVE BAR TRACKING & TIMELINE SIMULATION
// ============================================================================

export function computeFullLoopBars(
  sections: PatternSection[],
  layer: TrackLayer
): number {
  const active = sections.filter((s) => s.enabled && s.blocks.length > 0);
  const layerSpeed = (layer.halfTime ? 0.5 : 1) * layer.speed;
  const cycleLengthInBars = Math.max(0.25, 1 / layerSpeed);

  const altCount = active.filter((s) => s.combineMode === "alternate").length;
  const hasHalfSpeed = active.some((s) => s.speed === 0.5);

  const cyclesNeeded = Math.max(
    altCount > 1 ? altCount : 1,
    hasHalfSpeed ? 2 : 1
  );

  // Never clamp valid bar counts (e.g. 9 alternating bars at 0.5x = 18 cycles)
  const rawBars = cyclesNeeded * cycleLengthInBars;
  return Math.max(1, Math.min(128, rawBars));
}

export interface PlayingPatternState {
  sectionIds: Set<string>;
  blockIds: Set<string>;
}

function getSectionTotalWeight(blocks: PatternBlock[]): number {
  const sum = blocks.reduce((acc, b) => acc + Math.max(0.25, b.weight ?? 1), 0);
  return Math.max(0.25, sum);
}

/**
 * Builds a synthetic single-section TrackLayer for auditioning one individual Bar / Stack / Chain
 * section at the EXACT same real-time speed it plays inside the full layer.
 */
export function buildSingleSectionPreviewLayer(
  layer: TrackLayer,
  section: PatternSection,
  allSections: PatternSection[]
): TrackLayer {
  const soloSection: PatternSection = {
    ...section,
    enabled: true,
  };
  const compiled = compileSectionsToPattern([soloSection]);

  // For Bars ("alternate") and Stack ("stack"), one section already occupies 1 full layer cycle.
  // For Chain ("sequence"), sibling enabled chain sections share 1 cycle by weight, so scale speed
  // by 1 / share so the soloed step plays at its exact real speed in the full layer!
  let adjustedSpeed: number = layer.speed;
  if (section.combineMode === "sequence" && section.blocks.length > 0) {
    const seqPeers = allSections.filter(
      (s) =>
        s.combineMode === "sequence" &&
        s.blocks.length > 0 &&
        (s.enabled || s.id === section.id)
    );
    const totalWeight = seqPeers.reduce(
      (acc, s) => acc + getSectionTotalWeight(s.blocks),
      0
    );
    const secWeight = getSectionTotalWeight(section.blocks);
    const share = secWeight / Math.max(0.25, totalWeight);
    if (share > 0 && share < 0.999) {
      adjustedSpeed = layer.speed / share;
    }
  }

  return {
    ...layer,
    enabled: true,
    customCodeEnabled: false,
    speed: adjustedSpeed as TrackLayer["speed"],
    pattern: compiled,
    studioSections: [soloSection],
    studioSectionsPattern: compiled,
  };
}

function pickActiveBlockId(
  section: PatternSection,
  localFrac: number,
  cycleIndex: number
): string | null {
  if (section.blocks.length === 0) return null;
  const ordered = section.reverse
    ? [...section.blocks].reverse()
    : section.blocks;

  let progress = localFrac;
  if (section.speed === 0.5) {
    progress = ((cycleIndex % 2) + localFrac) / 2;
  }
  const effectiveRepeats = section.repeats * (section.speed === 2 ? 2 : 1);
  const repFrac = ((progress * effectiveRepeats) % 1 + 1) % 1;

  const totalW = getSectionTotalWeight(ordered);
  let cursor = 0;
  for (const blk of ordered) {
    const share = Math.max(0.25, blk.weight ?? 1) / totalW;
    if (repFrac >= cursor && repFrac < cursor + share + 1e-6) {
      return blk.id;
    }
    cursor += share;
  }
  return ordered[ordered.length - 1]?.id ?? null;
}

/**
 * Computes BOTH the currently playing sections AND the exact playing node (block)
 * inside each active section directly from Strudel's drift-free scheduler cycle.
 */
export function getPlayingState(
  sections: PatternSection[],
  layer: TrackLayer,
  currentCycle: number
): PlayingPatternState {
  const sectionIds = new Set<string>();
  const blockIds = new Set<string>();
  const active = sections.filter((s) => s.enabled && s.blocks.length > 0);
  if (active.length === 0) return { sectionIds, blockIds };

  const layerSpeed = (layer.halfTime ? 0.5 : 1) * layer.speed;
  const cyclePos = Math.max(0, currentCycle * layerSpeed);
  const cycleIndex = Math.floor(cyclePos);
  const cycleFrac = cyclePos - cycleIndex;

  // 1. Alternating Bars (< ... >)
  const alternating = active.filter((s) => s.combineMode === "alternate");
  if (alternating.length > 0) {
    const cur = alternating[cycleIndex % alternating.length];
    if (cur) {
      sectionIds.add(cur.id);
      const blkId = pickActiveBlockId(cur, cycleFrac, cycleIndex);
      if (blkId) blockIds.add(blkId);
    }
  }

  // 2. Chained Phrases (sequential within a cycle)
  const sequential = active.filter((s) => s.combineMode === "sequence");
  if (sequential.length > 0) {
    const totalSteps = sequential.reduce(
      (acc, sec) => acc + getSectionTotalWeight(sec.blocks),
      0
    );
    let cursor = 0;
    for (const sec of sequential) {
      const share = getSectionTotalWeight(sec.blocks) / totalSteps;
      if (cycleFrac >= cursor && cycleFrac < cursor + share + 1e-6) {
        sectionIds.add(sec.id);
        const localFrac = Math.max(
          0,
          Math.min(0.9999, (cycleFrac - cursor) / Math.max(0.0001, share))
        );
        const blkId = pickActiveBlockId(sec, localFrac, cycleIndex);
        if (blkId) blockIds.add(blkId);
        break;
      }
      cursor += share;
    }
  }

  // 3. Stacked Simultaneous Lanes (,)
  const stacked = active.filter((s) => s.combineMode === "stack");
  for (const sec of stacked) {
    sectionIds.add(sec.id);
    const blkId = pickActiveBlockId(sec, cycleFrac, cycleIndex);
    if (blkId) blockIds.add(blkId);
  }

  return { sectionIds, blockIds };
}

function estimatePitchNorm(block: PatternBlock): number {
  if (block.kind === "kick") return 0.12;
  if (block.kind === "snare" || block.kind === "clap") return 0.5;
  if (block.kind === "rim" || block.kind === "bell_perc") return 0.72;
  if (block.kind === "hat_closed" || block.kind === "hat_open") return 0.9;
  if (block.kind === "chord") return 0.45;
  const oct = block.token.match(/(\d)/);
  if (oct) {
    return Math.max(0.1, Math.min(0.95, (Number(oct[1]) - 1) / 5));
  }
  return 0.5;
}

function expandBlocksIntoWindow(
  blocks: PatternBlock[],
  start: number,
  end: number,
  section: PatternSection,
  isPercussive: boolean,
  out: TimelineEvent[]
): void {
  if (blocks.length === 0) return;

  const ordered = section.reverse ? [...blocks].reverse() : blocks;
  const repeats = section.repeats * (section.speed === 2 ? 2 : 1);
  const slotDur = (end - start) / repeats;

  for (let rep = 0; rep < repeats; rep++) {
    const repStart = start + rep * slotDur;
    const totalWeight = getSectionTotalWeight(ordered);
    let cursor = repStart;
    let lastEvent: TimelineEvent | null = null;

    for (let i = 0; i < ordered.length; i++) {
      const blk = ordered[i];
      const stepDur = slotDur * (Math.max(0.25, blk.weight ?? 1) / totalWeight);
      const s0 = cursor;
      const s1 = s0 + stepDur;
      cursor = s1;

      if (blk.kind === "rest") {
        lastEvent = null;
        continue;
      }
      if (blk.kind === "hold") {
        if (lastEvent) lastEvent.end = s1;
        continue;
      }

      if (
        isWrappedInSingleSquare(blk.token) &&
        !hasTopLevelComma(blk.token.slice(1, -1))
      ) {
        const subTokens = splitTopLevel(blk.token.slice(1, -1).trim(), " ");
        const subBlocks = subTokens.map((t) =>
          makeBlockFromToken(t, isPercussive ? "drums" : "notes")
        );
        const subRepeat = blk.repeat && blk.repeat > 1 ? blk.repeat : 1;
        const subTotalWeight = getSectionTotalWeight(subBlocks);
        const repSubDur = stepDur / Math.max(1, subRepeat);

        for (let r = 0; r < subRepeat; r++) {
          let subCursor = s0 + r * repSubDur;
          for (let j = 0; j < subBlocks.length; j++) {
            const sb = subBlocks[j];
            const sbDur =
              repSubDur * (Math.max(0.25, sb.weight ?? 1) / subTotalWeight);
            const t0 = subCursor;
            subCursor += sbDur;
            if (sb.kind === "rest") {
              lastEvent = null;
              continue;
            }
            if (sb.kind === "hold") {
              if (lastEvent) lastEvent.end = subCursor;
              continue;
            }
            const ev: TimelineEvent = {
              start: t0,
              end: subCursor,
              energy:
                section.dropChance > 0 && (i + j + rep) % 3 === 1 ? 0.35 : 0.88,
              pitchNorm: estimatePitchNorm(sb),
              isPercussive,
              accent: sb.accent,
              label: sb.label,
              sectionId: section.id,
            };
            out.push(ev);
            lastEvent = ev;
          }
        }
        continue;
      }

      const subReps =
        (blk.repeat && blk.repeat > 1 ? blk.repeat : 1) *
        (section.stutterEnd && i === ordered.length - 1 ? 2 : 1);
      const subDur = stepDur / subReps;
      const driftOffset = blk.timingDrift ?? 0;
      const velScale = blk.velocity ?? 1;

      for (let sr = 0; sr < subReps; sr++) {
        const t0 = Math.max(0, s0 + sr * subDur + driftOffset);
        const baseEnergy =
          blk.kind === "kick" || blk.kind === "chord"
            ? 1
            : blk.kind === "snare"
              ? 0.92
              : 0.78;
        const ev: TimelineEvent = {
          start: t0,
          end: Math.max(t0 + 0.015, t0 + subDur * (blk.clip ?? 1)),
          energy: Math.max(0.18, Math.min(1, baseEnergy * velScale)),
          pitchNorm: estimatePitchNorm(blk),
          isPercussive,
          accent: blk.accent,
          label: blk.label,
          sectionId: section.id,
        };
        out.push(ev);
        lastEvent = ev;
      }
    }
  }
}

export function simulateTimelineEvents(
  sections: PatternSection[],
  totalBars: number,
  layer: TrackLayer
): TimelineEvent[] {
  const active = sections.filter((s) => s.enabled && s.blocks.length > 0);
  if (active.length === 0) return [];

  const isPercussive = layer.mode === "drums";
  const layerSpeed = (layer.halfTime ? 0.5 : 1) * layer.speed;
  const out: TimelineEvent[] = [];

  const stacked = active.filter((s) => s.combineMode === "stack");
  const sequential = active.filter((s) => s.combineMode === "sequence");
  const alternating = active.filter((s) => s.combineMode === "alternate");

  const cycleLengthInBars = Math.max(0.25, 1 / layerSpeed);
  const cyclesNeeded = Math.ceil(totalBars / cycleLengthInBars);

  for (let c = 0; c < cyclesNeeded; c++) {
    const cycleStart = c * cycleLengthInBars;
    const cycleEnd = cycleStart + cycleLengthInBars;

    for (const sec of stacked) {
      const span = sec.speed === 0.5 ? cycleLengthInBars * 2 : cycleLengthInBars;
      if (sec.speed === 0.5 && c % 2 !== 0) continue;
      expandBlocksIntoWindow(
        sec.blocks,
        cycleStart,
        cycleStart + span,
        sec,
        isPercussive,
        out
      );
    }

    if (sequential.length > 0) {
      const totalSteps = sequential.reduce(
        (acc, sec) => acc + getSectionTotalWeight(sec.blocks),
        0
      );
      let cursor = cycleStart;
      for (const sec of sequential) {
        const share =
          (getSectionTotalWeight(sec.blocks) / totalSteps) *
          (cycleEnd - cycleStart);
        expandBlocksIntoWindow(
          sec.blocks,
          cursor,
          cursor + share,
          sec,
          isPercussive,
          out
        );
        cursor += share;
      }
    }

    if (alternating.length > 0) {
      const sec = alternating[c % alternating.length];
      expandBlocksIntoWindow(
        sec.blocks,
        cycleStart,
        cycleEnd,
        sec,
        isPercussive,
        out
      );
    }
  }

  return out.filter((ev) => ev.start < totalBars);
}
