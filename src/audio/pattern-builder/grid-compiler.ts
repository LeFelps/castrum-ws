import type { ProjectSamplesManifest } from "@/types/project";
import type {
  BarDivision,
  EarthyAccent,
  PatternBlock,
  PatternBlockKind,
  PatternSection,
  SectionCombineMode,
  ToolboxItem,
} from "@/types/pattern-builder";

let uidCounter = 1;
export function nextBuilderId(prefix = "pb"): string {
  return `${prefix}_${Date.now().toString(36)}_${uidCounter++}`;
}

export function inferBlockMeta(
  token: string,
  mode: "notes" | "drums"
): { label: string; sublabel?: string; kind: PatternBlockKind; accent: EarthyAccent } {
  const clean = token.trim();
  if (clean === "~" || clean === "-") {
    return { label: "Rest", kind: "rest", accent: "eucalyptus" };
  }
  if (clean === "_") {
    return { label: "Hold", kind: "hold", accent: "ochre" };
  }
  if (mode === "drums") {
    const base = clean.split(":")[0].toLowerCase();
    if (base === "bd") return { label: "Kick", sublabel: clean, kind: "kick", accent: "terracotta" };
    if (base === "sd") return { label: "Snare", sublabel: clean, kind: "snare", accent: "ochre" };
    if (base === "hh") return { label: "Hat", sublabel: clean, kind: "hat_closed", accent: "sage" };
    if (base === "oh") return { label: "Open", sublabel: clean, kind: "hat_open", accent: "eucalyptus" };
    if (base === "rim") return { label: "Rim", sublabel: clean, kind: "rim", accent: "ochre" };
    if (base === "cp") return { label: "Clap", sublabel: clean, kind: "clap", accent: "plum" };
    if (base === "cb" || base === "cr" || base === "rd") {
      return { label: base.toUpperCase(), sublabel: clean, kind: "bell_perc", accent: "plum" };
    }
    return { label: clean.slice(0, 6), sublabel: clean, kind: "group", accent: "sage" };
  }
  if (clean.startsWith("[") && clean.includes(",")) {
    const first = clean.slice(1, -1).split(",")[0]?.trim() ?? clean;
    return { label: `${first.toUpperCase()} chd`, sublabel: clean, kind: "chord", accent: "plum" };
  }
  return { label: clean.toUpperCase(), sublabel: clean, kind: "note", accent: "sage" };
}

export function createBlockFromToken(
  token: string,
  mode: "notes" | "drums"
): PatternBlock {
  const meta = inferBlockMeta(token, mode);
  return {
    id: nextBuilderId("blk"),
    token: token.trim(),
    label: meta.label,
    sublabel: meta.sublabel,
    kind: meta.kind,
    accent: meta.accent,
  };
}

/**
 * Creates a bar divided into `divisionCount` sub-sections (default 4 beats),
 * each with `stepsPerDivision` equal slots (default 1 = 4 quarter-note slots).
 */
export function createBarDivisions(
  divisionCount = 4,
  stepsPerDivision = 1
): BarDivision[] {
  const count = Math.max(1, Math.min(16, Math.floor(divisionCount)));
  const steps = Math.max(1, Math.min(32, Math.floor(stepsPerDivision)));
  return Array.from({ length: count }, () => ({
    id: nextBuilderId("div"),
    weight: 1,
    steps,
    slots: Array.from({ length: steps }, () => null),
  }));
}

/**
 * Resizes a division's step density while preserving existing placed nodes
 * at their closest proportional slot positions.
 */
export function setDivisionSteps(
  division: BarDivision,
  nextSteps: number
): BarDivision {
  const clamped = Math.max(1, Math.min(32, Math.floor(nextSteps)));
  if (clamped === division.steps && division.slots.length === clamped) {
    return division;
  }
  const nextSlots: (PatternBlock | null)[] = Array.from({ length: clamped }, () => null);
  const oldLen = Math.max(1, division.slots.length);

  division.slots.forEach((slot, oldIdx) => {
    if (!slot) return;
    const mapped = Math.min(
      clamped - 1,
      Math.round((oldIdx / oldLen) * clamped)
    );
    if (!nextSlots[mapped]) {
      nextSlots[mapped] = slot;
    } else {
      // Find nearest free slot to avoid silently dropping a user's node
      const freeIdx = nextSlots.findIndex((s) => s === null);
      if (freeIdx >= 0) nextSlots[freeIdx] = slot;
    }
  });

  return {
    ...division,
    steps: clamped,
    slots: nextSlots,
  };
}

/**
 * Splits a division into two equal-weight sub-divisions, distributing its slots cleanly.
 */
export function splitDivision(
  divisions: BarDivision[],
  index: number
): BarDivision[] {
  const target = divisions[index];
  if (!target || divisions.length >= 16) return divisions;

  const halfWeight = Number((target.weight / 2).toFixed(3));
  const leftCount = Math.max(1, Math.ceil(target.slots.length / 2));
  const rightCount = Math.max(1, target.slots.length - leftCount);

  const leftSlots = target.slots.slice(0, leftCount);
  const rightSlots =
    target.slots.length > 1
      ? target.slots.slice(leftCount)
      : Array.from({ length: rightCount }, () => null);

  const left: BarDivision = {
    id: nextBuilderId("div"),
    weight: halfWeight,
    steps: leftSlots.length,
    slots: leftSlots,
  };
  const right: BarDivision = {
    id: nextBuilderId("div"),
    weight: halfWeight,
    steps: rightSlots.length,
    slots: rightSlots,
  };

  return [
    ...divisions.slice(0, index),
    left,
    right,
    ...divisions.slice(index + 1),
  ];
}

/**
 * Merges `divisions[index]` with `divisions[index + 1]` into a single combined division.
 */
export function mergeDivisions(
  divisions: BarDivision[],
  index: number
): BarDivision[] {
  if (index < 0 || index >= divisions.length - 1) return divisions;
  const a = divisions[index];
  const b = divisions[index + 1];
  const mergedSlots = [...a.slots, ...b.slots].slice(0, 32);
  const merged: BarDivision = {
    id: nextBuilderId("div"),
    weight: Number((a.weight + b.weight).toFixed(3)),
    steps: mergedSlots.length,
    slots: mergedSlots,
  };
  return [
    ...divisions.slice(0, index),
    merged,
    ...divisions.slice(index + 2),
  ];
}

function formatBlockToken(block: PatternBlock | null): string {
  if (!block) return "~";
  let token = block.token.trim() || "~";
  if (block.altToken?.trim()) {
    token = `<${token} ${block.altToken.trim()}>`;
  }
  if (block.euclid?.trim()) {
    const rot = block.euclidRot ? `,${block.euclidRot}` : "";
    token = `${token}(${block.euclid.trim()}${rot})`;
  }
  if (block.repeat && block.repeat > 1) {
    token = `${token}*${block.repeat}`;
  }
  if (block.slow && block.slow > 1) {
    token = `${token}/${block.slow}`;
  }
  if (block.dropChance && block.dropChance > 0) {
    token = `${token}?${block.dropChance}`;
  }
  return token;
}

/**
 * Compiles structured BarDivision[] into minimal, human-clean Strudel mini-notation.
 * - Single-slot divisions emit bare tokens (no redundant brackets).
 * - Multi-slot divisions emit `[t1 t2 ...]` unless all slots are empty (`~`).
 * - Uniform weights omit `@N`; non-uniform weights attach `@weight` accurately.
 */
export function compileDivisionsToMini(divisions: BarDivision[]): string {
  if (divisions.length === 0) return "~";

  const hasNonUniformWeights = divisions.some(
    (d) => Math.abs(d.weight - divisions[0].weight) > 0.001
  );
  const minWeight = Math.min(...divisions.map((d) => Math.max(0.125, d.weight)));

  const parts = divisions.map((div) => {
    const tokens = div.slots.map(formatBlockToken);
    const allEmpty = tokens.every((t) => t === "~");

    let expr: string;
    if (allEmpty) {
      expr = "~";
    } else if (tokens.length === 1) {
      expr = tokens[0];
    } else {
      expr = `[${tokens.join(" ")}]`;
    }

    if (hasNonUniformWeights) {
      const rel = Number((div.weight / minWeight).toFixed(2));
      if (Math.abs(rel - 1) > 0.01) {
        expr = `${expr}@${rel}`;
      }
    }
    return expr;
  });

  if (parts.every((p) => p === "~")) return "~";
  return parts.join(" ");
}

/**
 * Compiles a full PatternSection[] array into Strudel mini-notation.
 */
export function compileSectionsToMini(sections: PatternSection[]): string {
  const enabled = sections.filter((s) => s.enabled);
  if (enabled.length === 0) return "";

  const compileOne = (sec: PatternSection): string => {
    let body =
      sec.editorMode !== "freeform" && sec.divisions && sec.divisions.length > 0
        ? compileDivisionsToMini(sec.divisions)
        : sec.blocks.map(formatBlockToken).join(" ").trim() || "~";

    if (sec.reverse && body !== "~") {
      body = `[${body}]`;
    }
    if (sec.repeats > 1) {
      body = `[${body}]*${sec.repeats}`;
    }
    if (sec.speed === 2) {
      body = `[${body}]*2`;
    } else if (sec.speed === 0.5) {
      body = `[${body}]/2`;
    }
    return body;
  };

  const alternateSecs = enabled.filter((s) => s.combineMode === "alternate");
  const stackSecs = enabled.filter((s) => s.combineMode === "stack");
  const seqSecs = enabled.filter((s) => s.combineMode === "sequence");

  const topLanes: string[] = [];

  if (alternateSecs.length > 0) {
    const altBodies = alternateSecs.map((sec) => {
      const body = compileOne(sec);
      if (alternateSecs.length === 1) return body;
      const topTokens = splitTopLevelTokens(body, "space");
      return topTokens.length > 1 ? `[${body}]` : body;
    });
    topLanes.push(altBodies.length === 1 ? altBodies[0] : `<${altBodies.join(" ")}>`);
  }

  if (seqSecs.length > 0) {
    topLanes.push(seqSecs.map(compileOne).join(" "));
  }

  for (const s of stackSecs) {
    topLanes.push(compileOne(s));
  }

  return topLanes.filter(Boolean).join(", ");
}

/** Splits top-level tokens respecting [...] and <...> nesting */
export function splitTopLevelTokens(input: string, delimiter: "space" | "comma"): string[] {
  const result: string[] = [];
  let current = "";
  let squareDepth = 0;
  let angleDepth = 0;
  let parenDepth = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "[") squareDepth++;
    else if (ch === "]") squareDepth = Math.max(0, squareDepth - 1);
    else if (ch === "<") angleDepth++;
    else if (ch === ">") angleDepth = Math.max(0, angleDepth - 1);
    else if (ch === "(") parenDepth++;
    else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);

    const atTop = squareDepth === 0 && angleDepth === 0 && parenDepth === 0;
    const isDelim =
      delimiter === "comma" ? ch === "," : /\s/.test(ch);

    if (atTop && isDelim) {
      if (current.trim()) result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) result.push(current.trim());
  return result;
}

function tokensToDivisions(tokens: string[], mode: "notes" | "drums"): BarDivision[] {
  if (tokens.length === 0) return createBarDivisions(4, 1);

  return tokens.map((raw) => {
    const trimmed = raw.trim();
    // Unwrap simple subdivision group `[a b c]` (not simultaneous chord `[d3,f3,a3]`)
    if (
      trimmed.startsWith("[") &&
      trimmed.endsWith("]") &&
      !trimmed.includes(",")
    ) {
      const inner = splitTopLevelTokens(trimmed.slice(1, -1), "space");
      const slots = inner.map((t) =>
        t === "~" || t === "-" ? null : createBlockFromToken(t, mode)
      );
      return {
        id: nextBuilderId("div"),
        weight: 1,
        steps: Math.max(1, slots.length),
        slots: slots.length > 0 ? slots : [null],
      };
    }

    return {
      id: nextBuilderId("div"),
      weight: 1,
      steps: 1,
      slots: [
        trimmed === "~" || trimmed === "-"
          ? null
          : createBlockFromToken(trimmed, mode),
      ],
    };
  });
}

/**
 * Parses an existing Strudel mini-notation pattern into structured PatternSection[]
 * with Grid-Slot BarDivision[] ready for immediate visual editing.
 */
export function parseMiniToSections(
  pattern: string,
  mode: "notes" | "drums"
): PatternSection[] {
  const trimmed = pattern.trim();
  const accents: EarthyAccent[] = ["sage", "terracotta", "ochre", "eucalyptus", "plum"];

  if (!trimmed) {
    return [
      {
        id: nextBuilderId("sec"),
        name: "Bar 1",
        accent: "sage",
        enabled: true,
        combineMode: "alternate",
        repeats: 1,
        speed: 1,
        reverse: false,
        dropChance: 0,
        stutterEnd: false,
        editorMode: "grid",
        divisions: createBarDivisions(4, 1),
        blocks: [],
      },
    ];
  }

  const lanes = splitTopLevelTokens(trimmed, "comma");
  const sections: PatternSection[] = [];

  lanes.forEach((lane, laneIdx) => {
    const accent = accents[laneIdx % accents.length];
    const cleanLane = lane.trim();

    // Alternating bars `<bar1 bar2 bar3>`
    if (cleanLane.startsWith("<") && cleanLane.endsWith(">")) {
      const barExprs = splitTopLevelTokens(cleanLane.slice(1, -1), "space");
      barExprs.forEach((barExpr, barIdx) => {
        const innerTokens =
          barExpr.startsWith("[") && barExpr.endsWith("]") && !barExpr.includes(",")
            ? splitTopLevelTokens(barExpr.slice(1, -1), "space")
            : [barExpr];
        const divisions = tokensToDivisions(innerTokens, mode);
        sections.push({
          id: nextBuilderId("sec"),
          name: `Bar ${barIdx + 1}`,
          accent: accents[barIdx % accents.length],
          enabled: true,
          combineMode: "alternate",
          repeats: 1,
          speed: 1,
          reverse: false,
          dropChance: 0,
          stutterEnd: false,
          editorMode: "grid",
          divisions,
          blocks: innerTokens.map((t) => createBlockFromToken(t, mode)),
        });
      });
      return;
    }

    const tokens = splitTopLevelTokens(cleanLane, "space");
    const combineMode: SectionCombineMode = lanes.length > 1 ? "stack" : "alternate";
    const divisions = tokensToDivisions(tokens, mode);
    sections.push({
      id: nextBuilderId("sec"),
      name: lanes.length > 1 ? `Lane ${laneIdx + 1}` : "Bar 1",
      accent,
      enabled: true,
      combineMode,
      repeats: 1,
      speed: 1,
      reverse: false,
      dropChance: 0,
      stutterEnd: false,
      editorMode: "grid",
      divisions,
      blocks: tokens.map((t) => createBlockFromToken(t, mode)),
    });
  });

  return sections;
}

const SCALE_NOTES: Record<string, string[]> = {
  "D Dorian": ["d3", "e3", "f3", "g3", "a3", "b3", "c4", "d4", "e4", "f4", "g4", "a4", "c5", "d5"],
  "C Minor": ["c3", "d3", "eb3", "f3", "g3", "ab3", "bb3", "c4", "d4", "eb4", "f4", "g4", "bb4", "c5"],
  "A Minor": ["a2", "b2", "c3", "d3", "e3", "f3", "g3", "a3", "b3", "c4", "d4", "e4", "g4", "a4"],
  "F Major": ["f3", "g3", "a3", "bb3", "c4", "d4", "e4", "f4", "g4", "a4", "c5", "d5"],
};

export function buildToolboxItems(
  mode: "notes" | "drums",
  musicalKey: string,
  customSamples: ProjectSamplesManifest
): ToolboxItem[] {
  const items: ToolboxItem[] = [
    {
      id: "tool_hold",
      token: "_",
      label: "Hold",
      sublabel: "Sustain previous slot",
      kind: "hold",
      accent: "ochre",
      category: "timing",
    },
  ];

  if (mode === "drums") {
    const drumDefs: [string, string, string, PatternBlockKind, EarthyAccent][] = [
      ["bd", "Kick", "Bass drum", "kick", "terracotta"],
      ["sd", "Snare", "Main snare", "snare", "ochre"],
      ["hh", "Closed Hat", "Tight hi-hat", "hat_closed", "sage"],
      ["oh", "Open Hat", "Open hi-hat lift", "hat_open", "eucalyptus"],
      ["rim", "Rimshot", "Ghost accent", "rim", "ochre"],
      ["cp", "Clap", "Handclap", "clap", "plum"],
      ["cb", "Cowbell", "Metallic hit", "bell_perc", "plum"],
      ["lt", "Low Tom", "Low tom", "kick", "terracotta"],
      ["mt", "Mid Tom", "Mid tom", "snare", "terracotta"],
      ["ht", "High Tom", "High tom", "rim", "terracotta"],
      ["cr", "Crash", "Crash cymbal", "bell_perc", "eucalyptus"],
      ["rd", "Ride", "Ride cymbal", "hat_open", "eucalyptus"],
    ];
    for (const [token, label, sublabel, kind, accent] of drumDefs) {
      items.push({
        id: `drum_${token}`,
        token,
        label,
        sublabel,
        kind,
        accent,
        category: "drums",
      });
    }

    for (const sample of customSamples.samples) {
      if (sample.kind === "oneshot") {
        items.push({
          id: `sample_${sample.id}`,
          token: sample.id,
          label: sample.label.slice(0, 10),
          sublabel: `Custom (${sample.file})`,
          kind: "group",
          accent: "plum",
          category: "samples",
        });
      }
    }
    return items;
  }

  // Melodic mode
  const notes = SCALE_NOTES[musicalKey] ?? SCALE_NOTES["D Dorian"];
  for (const n of notes) {
    items.push({
      id: `note_${n}`,
      token: n,
      label: n.toUpperCase(),
      sublabel: musicalKey,
      kind: "note",
      accent: "sage",
      category: "notes",
    });
  }

  const chords: [string, string][] = [
    ["[d3,f3,a3,c4]", "Dm7"],
    ["[c3,e3,g3,b3]", "Cmaj7"],
    ["[bb2,d3,f3,a3]", "Bbmaj7"],
    ["[a2,c3,e3,g3]", "Am7"],
    ["[f3,a3,c4,e4]", "Fmaj7"],
    ["[g3,b3,d4,f4]", "G7"],
  ];
  for (const [token, label] of chords) {
    items.push({
      id: `chord_${label}`,
      token,
      label,
      sublabel: token,
      kind: "chord",
      accent: "plum",
      category: "chords",
    });
  }

  return items;
}
