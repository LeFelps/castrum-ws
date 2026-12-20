import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Bookmark,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Copy,
  FastForward,
  GripVertical,
  Group,
  Hand,
  Layers,
  Link2,
  ListOrdered,
  Minus,
  Music2,
  PanelRight,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Ungroup,
  X,
  Zap,
} from "lucide-react";
import { InfoHover } from "@/components/InfoHover";
import { PatternTimelineCanvas } from "./PatternTimelineCanvas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ACCENT_COLORS } from "@/data/instruments";
import {
  WEIGHT_STEPS,
  compileSectionsToPattern,
  computeTransposedToken,
  createEmptySection,
  expandTokenToBlocks,
  formatWeightLabel,
  getNodeControlOverrideKey,
  getPlayingState,
  getToolboxAdvancedSections,
  getToolboxChordSections,
  getToolboxItems,
  groupBlocksIntoOne,
  invertChordBlock,
  nextId,
  parsePatternToSections,
  reverseGroupBlock,
  setDrumVariantOnBlock,
  toggleChordArpBlock,
  transposeBlock,
  ungroupBlock,
} from "@/audio/pattern-builder/pattern-builder";
import { strudelEngine, type PlaybackSnapshot } from "@/audio/strudel-engine";
import type { SavedCustomPattern, TrackLayer } from "@/types/track";
import type {
  PatternBlockKind,
  PatternSection,
  SectionCombineMode,
  SectionSpeed,
  ToolboxItem,
} from "@/types/pattern-builder";
import { cn } from "@/lib/utils";

interface PatternStudioDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layer: TrackLayer;
  allLayers: TrackLayer[];
  layerIndex: number;
  trackId: string;
  bpm: number;
  musicalKey: string;
  playback: PlaybackSnapshot;
  savedCustomPatterns: SavedCustomPattern[];
  onChangePattern: (
    nextPattern: string,
    patternName?: string,
    studioSections?: PatternSection[]
  ) => void;
  onSaveCustomPattern: (name: string, pattern: string) => void;
  onDeleteCustomPattern: (id: string) => void;
  onPlayCustomLayers: (layerIndices: number[]) => void;
  onPlaySection: (
    section: PatternSection,
    allSections: PatternSection[]
  ) => void;
  onStop: () => void;
}

type DragPayload =
  | {
      source: "toolbox";
      token: string;
    }
  | {
      source: "block";
      token: string;
      fromSectionId: string;
      fromBlockId: string;
    }
  | {
      source: "section_card";
      sectionId: string;
    };

function BlockIcon({
  kind,
  className,
}: {
  kind: PatternBlockKind;
  className?: string;
}) {
  const cls = cn("h-3.5 w-3.5 shrink-0", className);
  switch (kind) {
    case "kick":
      return <CircleDot className={cls} />;
    case "snare":
      return <Zap className={cls} />;
    case "hat_closed":
      return <Sparkles className={cls} />;
    case "hat_open":
      return <Sun className={cls} />;
    case "rim":
      return <Minus className={cls} />;
    case "clap":
      return <Hand className={cls} />;
    case "bell_perc":
      return <Bell className={cls} />;
    case "chord":
      return <Layers className={cls} />;
    case "group":
      return <FastForward className={cls} />;
    case "rest":
      return <Pause className={cls} />;
    case "hold":
      return <Minus className={cls} />;
    case "note":
    default:
      return <Music2 className={cls} />;
  }
}

const SECTION_TABS: {
  mode: SectionCombineMode;
  label: string;
  addLabel: string;
  docKey: "tabBars" | "tabStack" | "tabChain";
  emptyHint: string;
  accentHex: string;
  paneBgClass: string;
  activeTabClass: string;
}[] = [
  {
    mode: "alternate",
    label: "Bars",
    addLabel: "Add Bar",
    docKey: "tabBars",
    emptyHint: "Each bar plays in order across the loop.",
    accentHex: "#b59ab3",
    paneBgClass: "bg-background",
    activeTabClass: "border-border bg-background text-foreground shadow-sm",
  },
  {
    mode: "stack",
    label: "Stack",
    addLabel: "Add Stack Lane",
    docKey: "tabStack",
    emptyHint: "Stack lanes play simultaneously on every bar.",
    accentHex: "#8cc492",
    paneBgClass: "bg-[#101d15]",
    activeTabClass: "border-[#4b7a55]/85 bg-[#16291d] text-[#d2ebd4] shadow-sm",
  },
  {
    mode: "sequence",
    label: "Chain",
    addLabel: "Add Chain Step",
    docKey: "tabChain",
    emptyHint: "Chain steps play back-to-back inside every bar.",
    accentHex: "#d9827e",
    paneBgClass: "bg-[#201214]",
    activeTabClass: "border-[#96504d]/85 bg-[#2e181b] text-[#f0d1cf] shadow-sm",
  },
];

type ToolboxTab = "recommended" | "chords" | "advanced";

function TabIcon({
  mode,
  className,
}: {
  mode: SectionCombineMode;
  className?: string;
}) {
  if (mode === "alternate") return <ListOrdered className={className} />;
  if (mode === "stack") return <Layers className={className} />;
  return <Link2 className={className} />;
}

export function PatternStudioDialog({
  open,
  onOpenChange,
  layer,
  allLayers,
  layerIndex,
  trackId,
  bpm,
  musicalKey,
  playback,
  savedCustomPatterns,
  onChangePattern,
  onSaveCustomPattern,
  onDeleteCustomPattern,
  onPlayCustomLayers,
  onPlaySection,
  onStop,
}: PatternStudioDialogProps) {
  const [sections, setSections] = React.useState<PatternSection[]>([]);
  const [activeTab, setActiveTab] =
    React.useState<SectionCombineMode>("alternate");
  const [initialPatternSnapshot, setInitialPatternSnapshot] =
    React.useState<string>("");
  const [expandedBehaviorIds, setExpandedBehaviorIds] = React.useState<
    Set<string>
  >(new Set());
  const [selectedSectionId, setSelectedSectionId] = React.useState<
    string | null
  >(null);
  const [hoveredSectionId, setHoveredSectionId] = React.useState<string | null>(
    null
  );
  const [toolboxTab, setToolboxTab] = React.useState<ToolboxTab>("recommended");
  const [toolboxOctave, setToolboxOctave] = React.useState<number>(() =>
    layer.role === "bass" ? 2 : layer.role === "atmosphere" ? 3 : 4
  );
  const [auditioningToolId, setAuditioningToolId] = React.useState<
    string | null
  >(null);
  const [saveName, setSaveName] = React.useState("");
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [mixSidebarOpen, setMixSidebarOpen] = React.useState(false);
  const [studioPlayIndices, setStudioPlayIndices] = React.useState<number[]>(
    () => [layerIndex]
  );

  const studioContentRef = React.useRef<HTMLDivElement | null>(null);

  // Node multi-selection & left-click context menu
  const [selectionSectionId, setSelectionSectionId] = React.useState<
    string | null
  >(null);
  const [selectedBlockIds, setSelectedBlockIds] = React.useState<Set<string>>(
    () => new Set()
  );
  const [selectionAnchorIdx, setSelectionAnchorIdx] = React.useState<
    number | null
  >(null);
  const [nodeMenu, setNodeMenu] = React.useState<{
    sectionId: string;
    blockId: string;
    anchorX: number;
    anchorY: number;
    x: number;
    y: number;
  } | null>(null);
  const nodeMenuRef = React.useRef<HTMLDivElement | null>(null);
  const [nodeMenuTab, setNodeMenuTab] = React.useState<
    "timing" | "tone" | "fx"
  >("timing");

  // Drag-resize tracking for node duration (@weight)
  const resizingRef = React.useRef<{
    sectionId: string;
    blockId: string;
    startX: number;
    startWeightIndex: number;
    didResize: boolean;
  } | null>(null);
  const [resizingBlockId, setResizingBlockId] = React.useState<string | null>(
    null
  );

  const dragPayloadRef = React.useRef<DragPayload | null>(null);
  const [draggingBlockId, setDraggingBlockId] = React.useState<string | null>(
    null
  );
  const [draggingSectionId, setDraggingSectionId] = React.useState<
    string | null
  >(null);
  const [dragOverSectionInsertIdx, setDragOverSectionInsertIdx] =
    React.useState<number | null>(null);
  const [dragOverTabMode, setDragOverTabMode] =
    React.useState<SectionCombineMode | null>(null);
  const [recentlyMovedTabMode, setRecentlyMovedTabMode] =
    React.useState<SectionCombineMode | null>(null);
  const [dragOverSectionId, setDragOverSectionId] = React.useState<
    string | null
  >(null);
  const [dragOverBlockTarget, setDragOverBlockTarget] = React.useState<{
    sectionId: string;
    insertIndex: number;
  } | null>(null);

  React.useEffect(() => {
    if (!open) return;
    // Restore lossless studioSections only when it matches the layer's current pattern
    // AND is a block-based snapshot (not a legacy grid-mode snapshot whose edits live in `divisions`).
    const hasValidSnapshot =
      layer.studioSections &&
      layer.studioSections.length > 0 &&
      (layer.studioSectionsPattern ?? "") === layer.pattern &&
      layer.studioSections.every(
        (s) =>
          s.editorMode !== "grid" &&
          !(s.divisions && s.divisions.length > 0 && s.blocks.length === 0)
      );

    const parsed = hasValidSnapshot
      ? (JSON.parse(JSON.stringify(layer.studioSections)) as PatternSection[])
      : parsePatternToSections(layer.pattern, layer.mode);
    setSections(parsed);
    setInitialPatternSnapshot(layer.pattern);
    const defaultTab: SectionCombineMode = parsed.some(
      (s) => s.combineMode === "alternate"
    )
      ? "alternate"
      : parsed.some((s) => s.combineMode === "stack")
        ? "stack"
        : "sequence";
    setActiveTab(defaultTab);
    setSelectedSectionId(
      parsed.find((s) => s.combineMode === defaultTab)?.id ??
        parsed[0]?.id ??
        null
    );
    setExpandedBehaviorIds(new Set());
    setSaveOpen(false);
    setSaveName("");
    setSelectedBlockIds(new Set());
    setSelectionSectionId(null);
    setSelectionAnchorIdx(null);
    setNodeMenu(null);
    setToolboxTab("recommended");
    setToolboxOctave(
      layer.role === "bass" ? 2 : layer.role === "atmosphere" ? 3 : 4
    );
    // Initialize studio mix selection from currently playing layers if active, else just this layer
    if (
      playback.mode !== "stopped" &&
      playback.trackId === trackId &&
      playback.activeLayerIndices.length > 0
    ) {
      setStudioPlayIndices(playback.activeLayerIndices);
    } else {
      setStudioPlayIndices([layerIndex]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, layer.id]);

  const tabSections = React.useMemo(
    () => sections.filter((s) => s.combineMode === activeTab),
    [sections, activeTab]
  );

  React.useEffect(() => {
    if (
      tabSections.length > 0 &&
      !tabSections.some((s) => s.id === selectedSectionId)
    ) {
      setSelectedSectionId(tabSections[0].id);
    }
  }, [tabSections, selectedSectionId]);

  const isThisTrackPlaying =
    playback.mode !== "stopped" && playback.trackId === trackId;
  const isLayerSounding =
    isThisTrackPlaying && playback.activeLayerIndices.includes(layerIndex);
  const previewingSectionId = isThisTrackPlaying
    ? (playback.previewSectionId ?? null)
    : null;

  const handleDialogOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && previewingSectionId) {
        onStop();
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange, onStop, previewingSectionId]
  );

  const handleToggleStudioLayer = (idx: number) => {
    setStudioPlayIndices((prev) => {
      const exists = prev.includes(idx);
      const next = exists
        ? prev.filter((i) => i !== idx)
        : [...prev, idx].sort((a, b) => a - b);
      if (isThisTrackPlaying) {
        if (next.length === 0) onStop();
        else onPlayCustomLayers(next);
      }
      return next;
    });
  };

  const handleSetStudioPreset = (indices: number[]) => {
    setStudioPlayIndices(indices);
    if (isThisTrackPlaying) {
      if (indices.length === 0) onStop();
      else onPlayCustomLayers(indices);
    }
  };

  // Drift-free active Bar + active Node highlighting synced directly to DOM (ZERO React re-renders!)
  React.useEffect(() => {
    const clearAllPlaying = () => {
      const root = studioContentRef.current;
      if (!root) return;
      root.querySelectorAll("[data-playing='true']").forEach((el) => {
        el.removeAttribute("data-playing");
      });
    };

    if (!open || !isLayerSounding) {
      clearAllPlaying();
      return;
    }

    let prevSections = new Set<string>();
    let prevBlocks = new Set<string>();
    let prevTabs = new Set<string>();

    const tick = () => {
      const root = studioContentRef.current;
      if (!root) return;
      const cycle = strudelEngine.getCurrentCycle();
      const curSections = sectionsRef.current;
      let stateSections = curSections;
      let stateLayer = layer;
      if (previewingSectionId) {
        const previewSec = curSections.find((s) => s.id === previewingSectionId);
        const previewLayer = strudelEngine.getPreviewLayer();
        if (previewSec && previewLayer) {
          stateSections = [{ ...previewSec, enabled: true }];
          stateLayer = previewLayer;
        }
      }
      const { sectionIds, blockIds } = getPlayingState(
        stateSections,
        stateLayer,
        cycle
      );

      const nextTabs = new Set<string>();
      for (const s of curSections) {
        if (s.enabled && sectionIds.has(s.id)) {
          nextTabs.add(s.combineMode);
        }
      }

      // Diff section DOM attributes
      for (const id of prevSections) {
        if (!sectionIds.has(id)) {
          root
            .querySelector(`[data-studio-section="${CSS.escape(id)}"]`)
            ?.removeAttribute("data-playing");
        }
      }
      for (const id of sectionIds) {
        if (!prevSections.has(id)) {
          root
            .querySelector(`[data-studio-section="${CSS.escape(id)}"]`)
            ?.setAttribute("data-playing", "true");
        }
      }
      prevSections = sectionIds;

      // Diff block DOM attributes
      for (const id of prevBlocks) {
        if (!blockIds.has(id)) {
          root
            .querySelector(`[data-studio-block="${CSS.escape(id)}"]`)
            ?.removeAttribute("data-playing");
        }
      }
      for (const id of blockIds) {
        if (!prevBlocks.has(id)) {
          root
            .querySelector(`[data-studio-block="${CSS.escape(id)}"]`)
            ?.setAttribute("data-playing", "true");
        }
      }
      prevBlocks = blockIds;

      // Diff tab dot DOM attributes
      for (const mode of prevTabs) {
        if (!nextTabs.has(mode)) {
          root
            .querySelector(`[data-studio-tab="${mode}"]`)
            ?.removeAttribute("data-playing");
        }
      }
      for (const mode of nextTabs) {
        if (!prevTabs.has(mode)) {
          root
            .querySelector(`[data-studio-tab="${mode}"]`)
            ?.setAttribute("data-playing", "true");
        }
      }
      prevTabs = nextTabs;
    };

    tick();
    const id = window.setInterval(tick, 45);
    return () => {
      window.clearInterval(id);
      clearAllPlaying();
    };
  }, [isLayerSounding, layer, open, previewingSectionId]);

  const sectionsRef = React.useRef<PatternSection[]>(sections);
  sectionsRef.current = sections;

  const pendingCommitTimerRef = React.useRef<number | null>(null);
  const pendingCommitPayloadRef = React.useRef<{
    compiled: string;
    explicitName?: string;
    next: PatternSection[];
  } | null>(null);

  const flushPendingCommit = React.useCallback(() => {
    if (pendingCommitTimerRef.current !== null) {
      window.clearTimeout(pendingCommitTimerRef.current);
      pendingCommitTimerRef.current = null;
    }
    const payload = pendingCommitPayloadRef.current;
    if (payload) {
      pendingCommitPayloadRef.current = null;
      React.startTransition(() => {
        onChangePattern(payload.compiled, payload.explicitName, payload.next);
      });
    }
  }, [onChangePattern]);

  React.useEffect(() => {
    if (!open) {
      flushPendingCommit();
    }
    return () => flushPendingCommit();
  }, [open, flushPendingCommit]);

  const commitSections = React.useCallback(
    (
      updater: (prev: PatternSection[]) => PatternSection[],
      explicitName?: string
    ) => {
      const next = updater(sectionsRef.current);
      sectionsRef.current = next;
      setSections(next);
      const compiled = compileSectionsToPattern(next);
      pendingCommitPayloadRef.current = { compiled, explicitName, next };
      if (pendingCommitTimerRef.current !== null) {
        window.clearTimeout(pendingCommitTimerRef.current);
      }
      pendingCommitTimerRef.current = window.setTimeout(() => {
        pendingCommitTimerRef.current = null;
        const payload = pendingCommitPayloadRef.current;
        if (!payload) return;
        pendingCommitPayloadRef.current = null;
        React.startTransition(() => {
          onChangePattern(payload.compiled, payload.explicitName, payload.next);
        });
      }, 75);
    },
    [onChangePattern]
  );

  const compiledPattern = React.useMemo(
    () => compileSectionsToPattern(sections),
    [sections]
  );

  const toolboxItems = React.useMemo(
    () => getToolboxItems(layer.mode, musicalKey, toolboxOctave),
    [layer.mode, musicalKey, toolboxOctave]
  );

  const chordSections = React.useMemo(
    () => getToolboxChordSections(layer.mode, musicalKey, toolboxOctave),
    [layer.mode, musicalKey, toolboxOctave]
  );

  const advancedSections = React.useMemo(
    () => getToolboxAdvancedSections(layer.mode, musicalKey, toolboxOctave),
    [layer.mode, musicalKey, toolboxOctave]
  );

  const matchingSavedPatterns = React.useMemo(
    () => savedCustomPatterns.filter((p) => p.mode === layer.mode),
    [savedCustomPatterns, layer.mode]
  );

  const toggleBehaviorPanel = (sectionId: string) => {
    setExpandedBehaviorIds((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  };

  const handleUpdateSection = (
    sectionId: string,
    patch: Partial<PatternSection>
  ) => {
    commitSections((prev) =>
      prev.map((sec) => (sec.id === sectionId ? { ...sec, ...patch } : sec))
    );
  };

  const handleAddSectionInTab = (mode: SectionCombineMode) => {
    const countInMode = sections.filter((s) => s.combineMode === mode).length;
    const fresh = createEmptySection(countInMode, layer.mode, mode);
    commitSections((prev) => [...prev, fresh]);
    setActiveTab(mode);
    setSelectedSectionId(fresh.id);
  };

  const handleDuplicateSection = (sectionId: string) => {
    const idx = sections.findIndex((s) => s.id === sectionId);
    if (idx < 0) return;
    const src = sections[idx];
    const copy: PatternSection = {
      ...src,
      id: nextId("sec"),
      name: `${src.name} (Copy)`,
      blocks: src.blocks.map((b) => ({ ...b, id: nextId("blk") })),
    };
    commitSections((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    setSelectedSectionId(copy.id);
  };

  const handleDeleteSection = (sectionId: string) => {
    if (sections.length <= 1) return;
    commitSections((prev) => prev.filter((s) => s.id !== sectionId));
  };

  const handleReorderSectionInTab = (
    draggedId: string,
    insertTabIdx: number
  ) => {
    const fromTabIdx = tabSections.findIndex((s) => s.id === draggedId);
    if (fromTabIdx < 0) return;
    if (insertTabIdx === fromTabIdx || insertTabIdx === fromTabIdx + 1) return;

    const targetTabIdx =
      insertTabIdx > fromTabIdx ? insertTabIdx - 1 : insertTabIdx;

    commitSections((prev) => {
      const inTab = prev.filter((s) => s.combineMode === activeTab);
      const fromPos = inTab.findIndex((s) => s.id === draggedId);
      if (fromPos < 0) return prev;
      const reordered = [...inTab];
      const [moved] = reordered.splice(fromPos, 1);
      reordered.splice(
        Math.max(0, Math.min(reordered.length, targetTabIdx)),
        0,
        moved
      );

      let cursor = 0;
      return prev.map((sec) =>
        sec.combineMode === activeTab ? reordered[cursor++] : sec
      );
    });
  };

  const handleMoveSectionWithinTab = (
    sectionId: string,
    direction: -1 | 1
  ) => {
    const inTabIdx = tabSections.findIndex((s) => s.id === sectionId);
    const swapIdx = inTabIdx + direction;
    if (inTabIdx < 0 || swapIdx < 0 || swapIdx >= tabSections.length) return;
    const targetId = tabSections[swapIdx].id;

    commitSections((prev) => {
      const next = [...prev];
      const a = next.findIndex((s) => s.id === sectionId);
      const b = next.findIndex((s) => s.id === targetId);
      if (a < 0 || b < 0) return prev;
      const tmp = next[a];
      next[a] = next[b];
      next[b] = tmp;
      return next;
    });
  };

  const handleAuditionTool = (item: ToolboxItem) => {
    setAuditioningToolId(item.id);
    window.setTimeout(() => {
      setAuditioningToolId((cur) => (cur === item.id ? null : cur));
    }, 180);
    void strudelEngine.auditionToken(item.token, layer);
  };

  const handleAppendToolboxItem = (
    item: ToolboxItem,
    targetSectionId?: string | null
  ) => {
    const expanded = expandTokenToBlocks(item.token, layer.mode);
    if (expanded.length === 0) return;

    const destId =
      targetSectionId ??
      (tabSections.some((s) => s.id === selectedSectionId)
        ? selectedSectionId
        : tabSections[0]?.id);

    if (!destId) {
      const fresh = createEmptySection(0, layer.mode, activeTab);
      fresh.blocks = expanded;
      commitSections((prev) => [...prev, fresh]);
      setSelectedSectionId(fresh.id);
      return;
    }

    commitSections((prev) =>
      prev.map((sec) =>
        sec.id === destId
          ? { ...sec, blocks: [...sec.blocks, ...expanded] }
          : sec
      )
    );
  };

  const clearNodeSelection = React.useCallback(() => {
    setSelectedBlockIds(new Set());
    setSelectionSectionId(null);
    setSelectionAnchorIdx(null);
    setNodeMenu(null);
  }, []);

  // Dismiss left-click context menu on Escape
  React.useEffect(() => {
    if (!nodeMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNodeMenu(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nodeMenu]);

  const handleSetBlockPacing = (
    sectionId: string,
    targetIds: Set<string>,
    pacing: { repeat: number; slow?: number }
  ) => {
    commitSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          blocks: sec.blocks.map((blk) => {
            if (!targetIds.has(blk.id)) return blk;
            if (blk.kind === "rest" || blk.kind === "hold") return blk;
            return {
              ...blk,
              repeat: pacing.repeat,
              slow: pacing.slow,
            };
          }),
        };
      })
    );
  };

  const handleSetBlockDropChance = (
    sectionId: string,
    targetIds: Set<string>,
    dropChance: number
  ) => {
    commitSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          blocks: sec.blocks.map((blk) => {
            if (!targetIds.has(blk.id)) return blk;
            if (blk.kind === "rest" || blk.kind === "hold") return blk;
            return {
              ...blk,
              dropChance: dropChance > 0 ? dropChance : undefined,
            };
          }),
        };
      })
    );
  };

  const handleSetBlockEuclid = (
    sectionId: string,
    targetIds: Set<string>,
    euclid: string | undefined
  ) => {
    commitSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          blocks: sec.blocks.map((blk) => {
            if (!targetIds.has(blk.id)) return blk;
            if (blk.kind === "rest" || blk.kind === "hold") return blk;
            return { ...blk, euclid };
          }),
        };
      })
    );
  };

  const handlePatchBlocks = (
    sectionId: string,
    targetIds: Set<string>,
    patch: Partial<PatternSection["blocks"][number]>,
    allowRestOrHold = false
  ) => {
    commitSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          blocks: sec.blocks.map((blk) => {
            if (!targetIds.has(blk.id)) return blk;
            if (!allowRestOrHold && (blk.kind === "rest" || blk.kind === "hold")) {
              return blk;
            }
            return { ...blk, ...patch };
          }),
        };
      })
    );
  };

  const handleResetBlockOverrides = (
    sectionId: string,
    targetIds: Set<string>
  ) => {
    handlePatchBlocks(
      sectionId,
      targetIds,
      {
        repeat: 1,
        slow: undefined,
        weight: 1,
        dropChance: undefined,
        euclid: undefined,
        euclidRot: undefined,
        altToken: undefined,
        timingDrift: undefined,
        velocity: undefined,
        panOffset: undefined,
        clip: undefined,
        filterTone: undefined,
        delayThrow: undefined,
        roomThrow: undefined,
        pitchBend: undefined,
        reverseHit: undefined,
        octaveSparkle: undefined,
      },
      true
    );
  };

  const handleTransformBlocks = (
    sectionId: string,
    targetIds: Set<string>,
    fn: (blk: PatternSection["blocks"][number]) => PatternSection["blocks"][number]
  ) => {
    commitSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          blocks: sec.blocks.map((blk) => (targetIds.has(blk.id) ? fn(blk) : blk)),
        };
      })
    );
  };

  const handleSetBlockWeight = (
    sectionId: string,
    targetIds: Set<string>,
    weight: number
  ) => {
    commitSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          blocks: sec.blocks.map((blk) =>
            targetIds.has(blk.id) ? { ...blk, weight } : blk
          ),
        };
      })
    );
  };

  const handleGroupSelectedBlocks = (sectionId: string) => {
    const sec = sections.find((s) => s.id === sectionId);
    if (!sec) return;
    const chosen = sec.blocks.filter((b) => selectedBlockIds.has(b.id));
    if (chosen.length < 2) return;

    const firstIdx = sec.blocks.findIndex((b) => selectedBlockIds.has(b.id));
    const grouped = groupBlocksIntoOne(chosen, layer.mode);

    commitSections((prev) =>
      prev.map((s) => {
        if (s.id !== sectionId) return s;
        const remaining = s.blocks.filter((b) => !selectedBlockIds.has(b.id));
        remaining.splice(Math.max(0, firstIdx), 0, grouped);
        return { ...s, blocks: remaining };
      })
    );
    setSelectedBlockIds(new Set([grouped.id]));
    setSelectionSectionId(sectionId);
    setSelectionAnchorIdx(Math.max(0, firstIdx));
    setNodeMenu(null);
  };

  const handleUngroupBlock = (sectionId: string, blockId: string) => {
    commitSections((prev) =>
      prev.map((s) => {
        if (s.id !== sectionId) return s;
        const idx = s.blocks.findIndex((b) => b.id === blockId);
        if (idx < 0) return s;
        const unpacked = ungroupBlock(s.blocks[idx], layer.mode);
        const nextBlocks = [...s.blocks];
        nextBlocks.splice(idx, 1, ...unpacked);
        return { ...s, blocks: nextBlocks };
      })
    );
    clearNodeSelection();
  };

  const handleDuplicateSelectedBlocks = (
    sectionId: string,
    targetIds: Set<string>
  ) => {
    commitSections((prev) =>
      prev.map((s) => {
        if (s.id !== sectionId) return s;
        const copies = s.blocks
          .filter((b) => targetIds.has(b.id))
          .map((b) => ({ ...b, id: nextId("blk") }));
        if (copies.length === 0) return s;
        let lastIdx = -1;
        s.blocks.forEach((b, i) => {
          if (targetIds.has(b.id)) lastIdx = i;
        });
        const nextBlocks = [...s.blocks];
        nextBlocks.splice(lastIdx + 1, 0, ...copies);
        return { ...s, blocks: nextBlocks };
      })
    );
    setNodeMenu(null);
  };

  const handleRemoveBlocks = (sectionId: string, targetIds: Set<string>) => {
    commitSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          blocks: sec.blocks.filter((b) => !targetIds.has(b.id)),
        };
      })
    );
    clearNodeSelection();
  };

  // Left-click selects ONLY (Click / Shift+Click / Ctrl+Click) — never opens context menu
  const handleNodeClick = (
    e: React.MouseEvent<HTMLDivElement>,
    section: PatternSection,
    blockId: string,
    blkIdx: number
  ) => {
    e.stopPropagation();
    if (resizingRef.current?.didResize) {
      resizingRef.current = null;
      return;
    }

    setNodeMenu(null);

    // 1. Shift+Click -> Select all in range
    if (
      e.shiftKey &&
      selectionSectionId === section.id &&
      selectionAnchorIdx !== null
    ) {
      const start = Math.min(selectionAnchorIdx, blkIdx);
      const end = Math.max(selectionAnchorIdx, blkIdx);
      const rangeIds = new Set<string>();
      for (let i = start; i <= end; i++) {
        if (section.blocks[i]) rangeIds.add(section.blocks[i].id);
      }
      setSelectedBlockIds(rangeIds);
      setSelectionSectionId(section.id);
      return;
    }

    // 2. Ctrl/Cmd+Click -> Add / toggle another node in selection
    if (e.ctrlKey || e.metaKey) {
      const next =
        selectionSectionId === section.id
          ? new Set(selectedBlockIds)
          : new Set<string>();
      if (next.has(blockId)) {
        next.delete(blockId);
      } else {
        next.add(blockId);
      }
      setSelectedBlockIds(next);
      setSelectionSectionId(next.size > 0 ? section.id : null);
      setSelectionAnchorIdx(blkIdx);
      return;
    }

    // 3. Plain Left-Click -> Select single node
    setSelectedBlockIds(new Set([blockId]));
    setSelectionSectionId(section.id);
    setSelectionAnchorIdx(blkIdx);
  };

  // Keep Node Context Menu strictly inside viewport bounds when opened, switching tabs, or toggling rows
  React.useLayoutEffect(() => {
    if (!nodeMenu || !nodeMenuRef.current) return;
    const rect = nodeMenuRef.current.getBoundingClientRect();
    const margin = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const clampedX = Math.max(
      margin,
      Math.min(vw - margin - rect.width, nodeMenu.anchorX)
    );
    const fitsBelow = nodeMenu.anchorY + 6 + rect.height <= vh - margin;
    const preferredY = fitsBelow
      ? nodeMenu.anchorY + 6
      : nodeMenu.anchorY - rect.height - 6;
    const clampedY = Math.max(
      margin,
      Math.min(vh - margin - rect.height, preferredY)
    );

    if (
      Math.abs(clampedX - nodeMenu.x) > 0.5 ||
      Math.abs(clampedY - nodeMenu.y) > 0.5
    ) {
      setNodeMenu((prev) =>
        prev ? { ...prev, x: clampedX, y: clampedY } : null
      );
    }
  }, [
    nodeMenu?.anchorX,
    nodeMenu?.anchorY,
    nodeMenu?.blockId,
    nodeMenu?.sectionId,
    nodeMenuTab,
    sections,
  ]);

  // Right-click opens node context menu (preserves multi-selection if already selected)
  const handleNodeContextMenu = (
    e: React.MouseEvent<HTMLDivElement>,
    section: PatternSection,
    blockId: string,
    blkIdx: number
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const alreadySelected =
      selectionSectionId === section.id && selectedBlockIds.has(blockId);
    if (!alreadySelected) {
      setSelectedBlockIds(new Set([blockId]));
      setSelectionSectionId(section.id);
      setSelectionAnchorIdx(blkIdx);
    }

    const anchorX = e.clientX;
    const anchorY = e.clientY;
    const menuX = Math.max(12, Math.min(window.innerWidth - 332, anchorX));
    const menuY =
      anchorY + 420 > window.innerHeight
        ? Math.max(12, window.innerHeight - 432)
        : anchorY + 6;

    setNodeMenu({
      sectionId: section.id,
      blockId,
      anchorX,
      anchorY,
      x: menuX,
      y: menuY,
    });
  };

  const handleStartResizeNode = (
    e: React.PointerEvent<HTMLDivElement>,
    sectionId: string,
    blockId: string,
    currentWeight: number
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setNodeMenu(null);
    e.currentTarget.setPointerCapture(e.pointerId);

    // Find closest index in WEIGHT_STEPS
    let closestIdx = 1;
    let bestDiff = Infinity;
    WEIGHT_STEPS.forEach((w, idx) => {
      const d = Math.abs(w - currentWeight);
      if (d < bestDiff) {
        bestDiff = d;
        closestIdx = idx;
      }
    });

    resizingRef.current = {
      sectionId,
      blockId,
      startX: e.clientX,
      startWeightIndex: closestIdx,
      didResize: false,
    };
    setResizingBlockId(blockId);
  };

  const handleMoveResizeNode = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = resizingRef.current;
    if (!st) return;
    e.stopPropagation();
    const dx = e.clientX - st.startX;
    const stepDelta = Math.round(dx / 28);
    if (stepDelta !== 0) {
      st.didResize = true;
    }
    const nextIdx = Math.max(
      0,
      Math.min(WEIGHT_STEPS.length - 1, st.startWeightIndex + stepDelta)
    );
    const nextWeight = WEIGHT_STEPS[nextIdx];
    const targetIds =
      selectionSectionId === st.sectionId && selectedBlockIds.has(st.blockId)
        ? selectedBlockIds
        : new Set([st.blockId]);
    handleSetBlockWeight(st.sectionId, targetIds, nextWeight);
  };

  const handleEndResizeNode = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizingRef.current) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if released
    }
    const didResize = resizingRef.current.didResize;
    setResizingBlockId(null);
    if (!didResize) {
      resizingRef.current = null;
    } else {
      window.setTimeout(() => {
        resizingRef.current = null;
      }, 60);
    }
  };

  const handleRemoveBlock = (sectionId: string, blockId: string) => {
    handleRemoveBlocks(sectionId, new Set([blockId]));
  };

  const clearDragState = () => {
    dragPayloadRef.current = null;
    setDraggingBlockId(null);
    setDraggingSectionId(null);
    setDragOverSectionInsertIdx(null);
    setDragOverTabMode(null);
    setDragOverSectionId(null);
    setDragOverBlockTarget(null);
  };

  const handleDropIntoSection = (
    targetSectionId: string,
    insertIndex?: number
  ) => {
    const payload = dragPayloadRef.current;
    clearDragState();
    if (!payload) return;

    if (payload.source === "toolbox") {
      const newBlocks = expandTokenToBlocks(payload.token, layer.mode);
      if (newBlocks.length === 0) return;
      commitSections((prev) =>
        prev.map((sec) => {
          if (sec.id !== targetSectionId) return sec;
          const nextBlocks = [...sec.blocks];
          const pos =
            insertIndex !== undefined
              ? Math.max(0, Math.min(nextBlocks.length, insertIndex))
              : nextBlocks.length;
          nextBlocks.splice(pos, 0, ...newBlocks);
          return { ...sec, blocks: nextBlocks };
        })
      );
      setSelectedSectionId(targetSectionId);
      return;
    }

    if (payload.source === "block") {
      const { fromSectionId, fromBlockId } = payload;
      commitSections((prev) => {
        const srcSection = prev.find((s) => s.id === fromSectionId);
        const movingBlock = srcSection?.blocks.find(
          (b) => b.id === fromBlockId
        );
        if (!movingBlock) return prev;

        const srcIdx = srcSection!.blocks.findIndex(
          (b) => b.id === fromBlockId
        );

        return prev.map((sec) => {
          if (sec.id === fromSectionId && sec.id === targetSectionId) {
            const without = sec.blocks.filter((b) => b.id !== fromBlockId);
            let pos =
              insertIndex !== undefined ? insertIndex : without.length;
            if (insertIndex !== undefined && srcIdx < insertIndex) {
              pos = Math.max(0, pos - 1);
            }
            pos = Math.max(0, Math.min(without.length, pos));
            without.splice(pos, 0, movingBlock);
            return { ...sec, blocks: without };
          }
          if (sec.id === fromSectionId) {
            return {
              ...sec,
              blocks: sec.blocks.filter((b) => b.id !== fromBlockId),
            };
          }
          if (sec.id === targetSectionId) {
            const nextBlocks = [...sec.blocks];
            const pos =
              insertIndex !== undefined
                ? Math.max(0, Math.min(nextBlocks.length, insertIndex))
                : nextBlocks.length;
            nextBlocks.splice(pos, 0, movingBlock);
            return { ...sec, blocks: nextBlocks };
          }
          return sec;
        });
      });
      setSelectedSectionId(targetSectionId);
    }
  };

  const handleDropOntoTab = (targetMode: SectionCombineMode) => {
    const payload = dragPayloadRef.current;
    clearDragState();
    if (!payload) return;

    if (payload.source === "section_card") {
      handleUpdateSection(payload.sectionId, { combineMode: targetMode });
      // Stay in the current tab — do NOT navigate to targetMode; flash subtle feedback on target tab
      setRecentlyMovedTabMode(targetMode);
      window.setTimeout(() => {
        setRecentlyMovedTabMode((cur) => (cur === targetMode ? null : cur));
      }, 550);
    }
  };

  const handleRevertToInitial = () => {
    const parsed = parsePatternToSections(initialPatternSnapshot, layer.mode);
    setSections(parsed);
    onChangePattern(initialPatternSnapshot, undefined, parsed);
  };

  const handleConfirmSavePattern = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = saveName.trim();
    if (!trimmed) return;
    onSaveCustomPattern(trimmed, compiledPattern);
    onChangePattern(compiledPattern, trimmed, sections);
    setSaveName("");
    setSaveOpen(false);
  };

  const handleLoadSavedPattern = (saved: SavedCustomPattern) => {
    const parsed = parsePatternToSections(saved.pattern, layer.mode);
    setSections(parsed);
    onChangePattern(saved.pattern, saved.name, parsed);
  };

  const recommendedGroups = React.useMemo(() => {
    const groups: { title: string; items: ToolboxItem[] }[] = [];
    const byCat = (cat: ToolboxItem["category"]) =>
      toolboxItems.filter((i) => i.category === cat);

    groups.push({ title: "Timing", items: byCat("timing") });
    if (layer.mode === "drums") {
      groups.push({ title: "Kit", items: byCat("drums") });
      groups.push({ title: "Fills", items: byCat("fills") });
    } else {
      groups.push({ title: `Notes (${musicalKey})`, items: byCat("notes") });
      groups.push({ title: "Chords", items: byCat("chords") });
      groups.push({ title: "Arps & Motifs", items: byCat("fills") });
    }
    return groups.filter((g) => g.items.length > 0);
  }, [layer.mode, musicalKey, toolboxItems]);

  const activeToolboxGroups = React.useMemo(() => {
    if (toolboxTab === "chords") return chordSections;
    if (toolboxTab === "advanced") return advancedSections;
    return recommendedGroups;
  }, [toolboxTab, chordSections, advancedSections, recommendedGroups]);

  const activeTabMeta =
    SECTION_TABS.find((t) => t.mode === activeTab) ?? SECTION_TABS[0];
  const layerAccent = ACCENT_COLORS[layer.color];

  const getSectionTimingHint = (secIdx: number): string => {
    if (activeTab === "alternate") {
      return `Bar ${secIdx + 1} / ${tabSections.length}`;
    }
    if (activeTab === "stack") return "Every bar";
    if (tabSections.length <= 1) return "Full bar";
    return `${secIdx + 1}/${tabSections.length} of bar`;
  };

  const toolboxActionsRef = React.useRef({
    handleAuditionTool,
    handleAppendToolboxItem,
    handleLoadSavedPattern,
    onDeleteCustomPattern,
    clearDragState,
  });
  toolboxActionsRef.current = {
    handleAuditionTool,
    handleAppendToolboxItem,
    handleLoadSavedPattern,
    onDeleteCustomPattern,
    clearDragState,
  };

  // Memoize the entire Toolbox sidebar so playback highlight ticks never re-render it
  const memoizedToolbox = React.useMemo(
    () => (
      <aside className="flex w-[268px] shrink-0 flex-col border-r border-border/80 bg-card/45 sm:w-[296px]">
        <div className="flex items-center justify-between border-b border-border/70 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-foreground">
              Toolbox
            </span>
            <span className="text-[10px] text-muted-foreground">
              L play • R add
            </span>
          </div>

          {layer.mode === "notes" && (
            <div
              className="flex items-center gap-0.5 rounded-md border border-border bg-background/70 p-0.5"
              title="Octave (1–5) for melodic notes & chords"
            >
              <span className="px-1 text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
                Oct
              </span>
              {[1, 2, 3, 4, 5].map((oct) => (
                <button
                  key={oct}
                  type="button"
                  title={`Octave ${oct}`}
                  onClick={() => setToolboxOctave(oct)}
                  className={cn(
                    "h-5 w-5 rounded font-mono text-[10px] transition-colors cursor-pointer",
                    toolboxOctave === oct
                      ? "bg-primary font-semibold text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  {oct}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 3-Tab Switcher: Recommended / Chords / Advanced */}
        <div className="border-b border-border/70 px-2.5 py-1.5">
          <div className="grid grid-cols-3 gap-0.5 rounded-lg border border-border/70 bg-background/60 p-0.5">
            {(
              [
                { id: "recommended", label: "Recommended" },
                { id: "chords", label: "Chords" },
                { id: "advanced", label: "Advanced" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setToolboxTab(tab.id)}
                className={cn(
                  "rounded-md py-1 text-[10.5px] font-medium transition-colors cursor-pointer",
                  toolboxTab === tab.id
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto p-3">
          {activeToolboxGroups.map((group) => (
            <div key={group.title} className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.title}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {group.items.map((item) => {
                  const acc = ACCENT_COLORS[item.accent];
                  const isRest = item.kind === "rest";
                  const isFlashing = auditioningToolId === item.id;
                  return (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={(e) => {
                        dragPayloadRef.current = {
                          source: "toolbox",
                          token: item.token,
                        };
                        e.dataTransfer.effectAllowed = "copy";
                        e.dataTransfer.setData("text/plain", item.token);
                      }}
                      onDragEnd={() => toolboxActionsRef.current.clearDragState()}
                      onClick={() => toolboxActionsRef.current.handleAuditionTool(item)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        toolboxActionsRef.current.handleAppendToolboxItem(item);
                      }}
                      title="Left-click to play • Right-click to add • Drag to place"
                      className={cn(
                        "flex h-[56px] flex-col items-center justify-center gap-0.5 rounded-lg border px-1 text-center transition-transform duration-150 select-none cursor-grab active:cursor-grabbing hover:-translate-y-0.5",
                        isRest
                          ? "border-dashed border-border bg-background/55 hover:border-foreground/40"
                          : "bg-card/85",
                        isFlashing && "scale-95 ring-2 ring-primary"
                      )}
                      style={
                        !isRest
                          ? {
                              borderColor: acc.border,
                              backgroundColor: acc.softBg,
                            }
                          : undefined
                      }
                    >
                      <BlockIcon kind={item.kind} />
                      <span
                        className="max-w-full truncate font-mono text-[10px] font-semibold leading-tight"
                        style={{ color: isRest ? undefined : acc.text }}
                      >
                        {item.label}
                      </span>
                      <span className="max-w-full truncate text-[8.5px] leading-none text-muted-foreground">
                        {item.sublabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {toolboxTab === "recommended" &&
            matchingSavedPatterns.length > 0 && (
              <div className="space-y-1.5 border-t border-border/70 pt-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Saved Patterns
                </div>
                <div className="space-y-1">
                  {matchingSavedPatterns.map((saved) => (
                    <div
                      key={saved.id}
                      className="flex items-center justify-between gap-1 rounded-md border border-border/70 bg-background/60 px-2 py-1"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          toolboxActionsRef.current.handleLoadSavedPattern(saved)
                        }
                        className="min-w-0 flex-1 truncate text-left text-[11px] font-medium text-foreground hover:text-primary cursor-pointer"
                      >
                        {saved.name}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          toolboxActionsRef.current.onDeleteCustomPattern(saved.id)
                        }
                        className="text-muted-foreground hover:text-destructive cursor-pointer"
                        title="Delete saved pattern"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </div>
      </aside>
    ),
    [
      layer.mode,
      toolboxOctave,
      toolboxTab,
      activeToolboxGroups,
      auditioningToolId,
      matchingSavedPatterns,
    ]
  );

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleDialogOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/75" />
        <DialogPrimitive.Content
          ref={studioContentRef}
          className="fixed inset-3 z-50 flex flex-col overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-2xl outline-none sm:inset-5"
          aria-describedby={undefined}
        >
          {/* 1. Compact Studio Header */}
          <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-card px-5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold"
                style={{
                  backgroundColor: layerAccent.softBg,
                  color: layerAccent.text,
                  border: `1px solid ${layerAccent.border}`,
                }}
              >
                L{layerIndex + 1}
              </div>
              <DialogPrimitive.Title className="truncate text-sm font-semibold text-foreground">
                {layer.name}
              </DialogPrimitive.Title>
              <span className="font-mono text-[11px] text-muted-foreground">
                {bpm} BPM • {layer.mode === "drums" ? "Drums" : musicalKey}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {saveOpen ? (
                <form
                  onSubmit={handleConfirmSavePattern}
                  className="flex items-center gap-1.5"
                >
                  <Input
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                    placeholder="Pattern name..."
                    autoFocus
                    className="h-7 w-40 text-xs"
                  />
                  <Button type="submit" size="sm" disabled={!saveName.trim()}>
                    Save
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setSaveOpen(false)}
                  >
                    Cancel
                  </Button>
                </form>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSaveOpen(true)}
                  className="gap-1.5"
                >
                  <Bookmark className="h-3.5 w-3.5 text-primary" />
                  Save Pattern
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant={
                  isThisTrackPlaying && !previewingSectionId
                    ? "default"
                    : "outline"
                }
                onClick={() => {
                  if (isThisTrackPlaying && !previewingSectionId) {
                    onStop();
                  } else {
                    const targets =
                      studioPlayIndices.length > 0
                        ? studioPlayIndices
                        : [layerIndex];
                    onPlayCustomLayers(targets);
                  }
                }}
                className="gap-1.5"
              >
                {isThisTrackPlaying && !previewingSectionId ? (
                  <>
                    <Square className="h-3 w-3 fill-current" />
                    Stop
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3 fill-current" />
                    Play
                  </>
                )}
              </Button>

              <Button
                type="button"
                size="sm"
                variant={mixSidebarOpen ? "secondary" : "outline"}
                onClick={() => setMixSidebarOpen((prev) => !prev)}
                className="gap-1.5"
                title="Choose which layers play inside the studio"
              >
                <PanelRight className="h-3.5 w-3.5 text-primary" />
                Layers ({studioPlayIndices.length}/{allLayers.length})
              </Button>

              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleRevertToInitial}
                disabled={compiledPattern === initialPatternSnapshot}
                title="Revert changes"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={() => handleDialogOpenChange(false)}
              >
                Done
              </Button>

              <DialogPrimitive.Close className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer">
                <X className="h-4 w-4" />
                <span className="sr-only">Close</span>
              </DialogPrimitive.Close>
            </div>
          </header>

          {/* 2. Edge-to-Edge Full-Loop Wave Timeline (no card margins or borders) */}
          <section className="shrink-0 border-b border-border/80 bg-[#14100d]">
            <PatternTimelineCanvas
              sections={sections}
              layer={layer}
              isPlaying={isLayerSounding && !previewingSectionId}
              highlightedSectionId={hoveredSectionId ?? previewingSectionId}
            />
          </section>

          {/* 3. Main Workspace: Left Toolbox | Vertical Icon Tab Rail | Vertical Sections */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Left Source Toolbox with 3 Tabs (Recommended | Chords | Advanced) */}
            {memoizedToolbox}

            {/* Vertical Icon-Only Tab Bar (Bars / Stack / Chain) with Drag-to-Move Drop Targets */}
            <nav
              aria-label="Section mode tabs"
              className="flex w-14 shrink-0 flex-col items-center gap-2 border-r border-border/80 bg-card/65 py-3"
            >
              {SECTION_TABS.map((tab) => {
                const count = sections.filter(
                  (s) => s.combineMode === tab.mode
                ).length;
                const isSelectedTab = activeTab === tab.mode;
                const isDragTarget = dragOverTabMode === tab.mode;
                const isRecentlyMoved = recentlyMovedTabMode === tab.mode;

                return (
                  <InfoHover key={tab.mode} docKey={tab.docKey} side="right">
                    <button
                      type="button"
                      data-studio-tab={tab.mode}
                      onClick={() => setActiveTab(tab.mode)}
                      onDragOver={(e) => {
                        if (dragPayloadRef.current?.source === "section_card") {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dragOverTabMode !== tab.mode) {
                            setDragOverTabMode(tab.mode);
                          }
                          if (dragOverSectionInsertIdx !== null) {
                            setDragOverSectionInsertIdx(null);
                          }
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverTabMode === tab.mode) {
                          setDragOverTabMode(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleDropOntoTab(tab.mode);
                      }}
                      aria-label={tab.label}
                      className={cn(
                        "relative flex h-11 w-11 items-center justify-center rounded-xl border transition-all duration-150 cursor-pointer",
                        isDragTarget
                          ? "scale-105 border-primary bg-primary/25 text-primary ring-2 ring-primary/60"
                          : isRecentlyMoved
                            ? "scale-105 border-primary bg-primary/20 text-primary"
                            : isSelectedTab
                              ? tab.activeTabClass
                              : "border-transparent bg-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                      )}
                    >
                      {/* Active left accent bar */}
                      {isSelectedTab && !isDragTarget && (
                        <span
                          className="absolute -left-[6px] top-2 bottom-2 w-1 rounded-r-full"
                          style={{ backgroundColor: tab.accentHex }}
                        />
                      )}

                      <TabIcon mode={tab.mode} className="h-4.5 w-4.5" />

                      {/* Count badge */}
                      {count > 0 && (
                        <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-border bg-popover px-1 font-mono text-[9px] font-semibold text-foreground">
                          {count}
                        </span>
                      )}

                      {/* Live playing indicator dot (toggled via data-playing DOM attr) */}
                      <span
                        className="studio-tab-dot absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full animate-pulse"
                        style={{ backgroundColor: tab.accentHex }}
                      />
                    </button>
                  </InfoHover>
                );
              })}
            </nav>

            {/* Right Vertical Sections List for Active Tab (Distinct Mode Background Color) */}
            <main
              className={cn(
                "flex-1 overflow-y-auto p-4 pb-12 transition-colors duration-200",
                activeTabMeta.paneBgClass
              )}
              onClick={clearNodeSelection}
            >
              <div className="mx-auto max-w-4xl space-y-3">
                {tabSections.length === 0 ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect =
                        dragPayloadRef.current?.source === "section_card"
                          ? "move"
                          : "copy";
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const payload = dragPayloadRef.current;
                      clearDragState();
                      if (payload?.source === "section_card") {
                        handleUpdateSection(payload.sectionId, {
                          combineMode: activeTab,
                        });
                      } else if (payload?.source === "toolbox") {
                        const expanded = expandTokenToBlocks(
                          payload.token,
                          layer.mode
                        );
                        if (expanded.length > 0) {
                          const fresh = createEmptySection(
                            0,
                            layer.mode,
                            activeTab
                          );
                          fresh.blocks = expanded;
                          commitSections((prev) => [...prev, fresh]);
                          setSelectedSectionId(fresh.id);
                        }
                      }
                    }}
                    className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border/80 bg-card/40 px-6 py-12 text-center"
                  >
                    <TabIcon
                      mode={activeTab}
                      className="h-6 w-6 text-muted-foreground/70"
                    />
                    <p className="text-xs text-muted-foreground">
                      {activeTabMeta.emptyHint}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => handleAddSectionInTab(activeTab)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {activeTabMeta.addLabel}
                    </Button>
                  </div>
                ) : (
                  <>
                    <div
                      className="space-y-2.5"
                      onDragOver={(e) => {
                        if (dragPayloadRef.current?.source === "section_card") {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                        }
                      }}
                      onDrop={(e) => {
                        if (dragPayloadRef.current?.source === "section_card") {
                          e.preventDefault();
                          const draggedId = dragPayloadRef.current.sectionId;
                          const targetIdx = dragOverSectionInsertIdx;
                          clearDragState();
                          if (targetIdx !== null) {
                            handleReorderSectionInTab(draggedId, targetIdx);
                          }
                        }
                      }}
                    >
                      {tabSections.map((section, secIdx) => {
                        const secAccent = ACCENT_COLORS[section.accent];
                        const isSelected = selectedSectionId === section.id;
                        const isBehaviorOpen = expandedBehaviorIds.has(
                          section.id
                        );
                        const isDropTarget = dragOverSectionId === section.id;
                        const isDraggingThisSection =
                          draggingSectionId === section.id;
                        const draggedSecIdx = draggingSectionId
                          ? tabSections.findIndex(
                              (s) => s.id === draggingSectionId
                            )
                          : -1;
                        const showSecSlotBefore =
                          draggingSectionId !== null &&
                          dragOverSectionInsertIdx === secIdx &&
                          secIdx !== draggedSecIdx &&
                          secIdx !== draggedSecIdx + 1;

                        return (
                          <React.Fragment key={section.id}>
                            {/* Smooth animated horizontal bar-reorder insertion preview */}
                            <div
                              onDragOver={(e) => {
                                if (
                                  dragPayloadRef.current?.source !==
                                  "section_card"
                                ) {
                                  return;
                                }
                                e.preventDefault();
                                e.stopPropagation();
                                if (dragOverSectionInsertIdx !== secIdx) {
                                  setDragOverSectionInsertIdx(secIdx);
                                }
                              }}
                              onDrop={(e) => {
                                if (
                                  dragPayloadRef.current?.source !==
                                  "section_card"
                                ) {
                                  return;
                                }
                                e.preventDefault();
                                e.stopPropagation();
                                const draggedId =
                                  dragPayloadRef.current.sectionId;
                                clearDragState();
                                handleReorderSectionInTab(draggedId, secIdx);
                              }}
                              className={cn(
                                "overflow-hidden rounded-full transition-[height,opacity,margin] duration-150 ease-out",
                                showSecSlotBefore
                                  ? "my-1.5 h-2.5 bg-primary/25 ring-1 ring-primary/70 opacity-100"
                                  : "my-0 h-0 opacity-0 pointer-events-none"
                              )}
                            />

                            <section
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedSectionId(section.id);
                                setNodeMenu(null);
                              }}
                              onMouseEnter={() =>
                                setHoveredSectionId(section.id)
                              }
                              onMouseLeave={() =>
                                setHoveredSectionId((cur) =>
                                  cur === section.id ? null : cur
                                )
                              }
                              onDragOver={(e) => {
                                if (
                                  dragPayloadRef.current?.source ===
                                  "section_card"
                                ) {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.dataTransfer.dropEffect = "move";
                                  const rect =
                                    e.currentTarget.getBoundingClientRect();
                                  const nextInsert =
                                    e.clientY < rect.top + rect.height / 2
                                      ? secIdx
                                      : secIdx + 1;
                                  if (
                                    dragOverSectionInsertIdx !== nextInsert
                                  ) {
                                    setDragOverSectionInsertIdx(nextInsert);
                                  }
                                  return;
                                }
                                e.preventDefault();
                                e.dataTransfer.dropEffect =
                                  dragPayloadRef.current?.source === "toolbox"
                                    ? "copy"
                                    : "move";
                                if (dragOverSectionId !== section.id) {
                                  setDragOverSectionId(section.id);
                                }
                                if (
                                  dragOverBlockTarget?.sectionId !== section.id
                                ) {
                                  setDragOverBlockTarget({
                                    sectionId: section.id,
                                    insertIndex: section.blocks.length,
                                  });
                                }
                              }}
                              onDragLeave={(e) => {
                                if (
                                  !e.currentTarget.contains(
                                    e.relatedTarget as Node
                                  )
                                ) {
                                  if (dragOverSectionId === section.id) {
                                    setDragOverSectionId(null);
                                  }
                                  if (
                                    dragOverBlockTarget?.sectionId ===
                                    section.id
                                  ) {
                                    setDragOverBlockTarget(null);
                                  }
                                }
                              }}
                              onDrop={(e) => {
                                if (
                                  dragPayloadRef.current?.source ===
                                  "section_card"
                                ) {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const draggedId =
                                    dragPayloadRef.current.sectionId;
                                  const rect =
                                    e.currentTarget.getBoundingClientRect();
                                  const nextInsert =
                                    e.clientY < rect.top + rect.height / 2
                                      ? secIdx
                                      : secIdx + 1;
                                  clearDragState();
                                  handleReorderSectionInTab(
                                    draggedId,
                                    nextInsert
                                  );
                                  return;
                                }
                                e.preventDefault();
                                const targetIdx =
                                  dragOverBlockTarget?.sectionId === section.id
                                    ? dragOverBlockTarget.insertIndex
                                    : undefined;
                                handleDropIntoSection(section.id, targetIdx);
                              }}
                              data-studio-section={section.id}
                              className={cn(
                                "rounded-xl border bg-card/85 transition-[transform,opacity,border-color,box-shadow] duration-150 ease-out",
                                !section.enabled && "opacity-50",
                                isDraggingThisSection &&
                                  "opacity-40 scale-[0.985] ring-1 ring-primary/50",
                                isDropTarget
                                  ? "border-primary ring-2 ring-primary/35"
                                  : isSelected
                                    ? "border-border"
                                    : "border-border/70"
                              )}
                              style={
                                {
                                  "--sec-hex": secAccent.hex,
                                  "--sec-border": secAccent.border,
                                  "--sec-soft": secAccent.softBg,
                                } as React.CSSProperties
                              }
                            >
                              {/* Draggable Section Header (Drag vertically to reorder, or onto vertical tabs to change mode) */}
                              <div
                                draggable
                                onDragStart={(e) => {
                                  const target = e.target as HTMLElement | null;
                                  if (
                                    target?.closest(
                                      "input, button, [role='switch']"
                                    )
                                  ) {
                                    e.preventDefault();
                                    return;
                                  }
                                  setDraggingSectionId(section.id);
                                  dragPayloadRef.current = {
                                    source: "section_card",
                                    sectionId: section.id,
                                  };
                                  e.dataTransfer.effectAllowed = "move";
                                  e.dataTransfer.setData(
                                    "text/plain",
                                    section.id
                                  );
                                }}
                                onDragEnd={clearDragState}
                                className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-3 py-2 cursor-grab active:cursor-grabbing"
                                title="Drag to reorder bars, or drop onto a vertical mode tab (Bars / Stack / Chain)"
                              >
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                <GripVertical className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />

                                <span
                                  className="studio-sec-badge flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold"
                                  style={{
                                    backgroundColor: secAccent.softBg,
                                    color: secAccent.text,
                                    border: `1px solid ${secAccent.border}`,
                                  }}
                                >
                                  {secIdx + 1}
                                </span>

                                <input
                                  type="text"
                                  value={section.name}
                                  onChange={(e) =>
                                    handleUpdateSection(section.id, {
                                      name: e.target.value,
                                    })
                                  }
                                  onClick={(e) => e.stopPropagation()}
                                  aria-label={`Section ${secIdx + 1} name`}
                                  className="min-w-[90px] max-w-[180px] rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-semibold text-foreground hover:border-border/70 focus:border-ring focus:bg-background/70 focus:outline-none"
                                />

                                <span className="font-mono text-[10px] text-muted-foreground">
                                  {getSectionTimingHint(secIdx)}
                                </span>

                                <span
                                  className="studio-sec-dot h-2 w-2 rounded-full animate-pulse"
                                  style={{ backgroundColor: secAccent.hex }}
                                />
                              </div>

                              <div className="flex items-center gap-1">
                                {/* Play / Stop Individual Bar at Exact Full-Layer Speed */}
                                <Button
                                  type="button"
                                  variant={
                                    previewingSectionId === section.id
                                      ? "default"
                                      : "outline"
                                  }
                                  size="icon-sm"
                                  disabled={section.blocks.length === 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (previewingSectionId === section.id) {
                                      onStop();
                                    } else {
                                      onPlaySection(section, sections);
                                    }
                                  }}
                                  title={
                                    previewingSectionId === section.id
                                      ? "Stop bar preview"
                                      : "Play only this bar at its exact full-layer speed"
                                  }
                                  aria-label={
                                    previewingSectionId === section.id
                                      ? `Stop ${section.name}`
                                      : `Play ${section.name}`
                                  }
                                  className="h-6 w-6 mr-1"
                                >
                                  {previewingSectionId === section.id ? (
                                    <Square className="h-2.5 w-2.5 fill-current" />
                                  ) : (
                                    <Play className="h-3 w-3 fill-current" />
                                  )}
                                </Button>

                                <Switch
                                  checked={section.enabled}
                                  onCheckedChange={(enabled) =>
                                    handleUpdateSection(section.id, { enabled })
                                  }
                                  onClick={(e) => e.stopPropagation()}
                                  className="mr-1"
                                />
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveSectionWithinTab(section.id, -1);
                                  }}
                                  disabled={secIdx === 0}
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveSectionWithinTab(section.id, 1);
                                  }}
                                  disabled={secIdx === tabSections.length - 1}
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDuplicateSection(section.id);
                                  }}
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteSection(section.id);
                                  }}
                                  disabled={sections.length <= 1}
                                  className="hover:text-destructive"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>

                            {/* Visual Icon Boxes Lane (with Live Per-Node Highlighting & Visual Drop Insertion Slot!) */}
                            <div className="p-3">
                              <div
                                onDragOver={(e) => {
                                  if (
                                    dragPayloadRef.current?.source ===
                                    "section_card"
                                  ) {
                                    return;
                                  }
                                  if (e.target === e.currentTarget) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setDragOverSectionId(section.id);
                                    setDragOverBlockTarget({
                                      sectionId: section.id,
                                      insertIndex: section.blocks.length,
                                    });
                                  }
                                }}
                                className={cn(
                                  "flex min-h-[68px] flex-wrap items-center gap-1.5 rounded-lg border border-dashed p-2 transition-colors",
                                  isDropTarget
                                    ? "border-primary bg-primary/10"
                                    : "border-border/70 bg-background/50"
                                )}
                              >
                                {section.blocks.length === 0 ? (
                                  isDropTarget ? (
                                    <div
                                      onDragOver={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                      }}
                                      onDrop={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        handleDropIntoSection(section.id, 0);
                                      }}
                                      className="flex h-[58px] w-16 items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary/20 font-mono text-[10px] font-semibold text-primary shadow-[0_0_12px_rgba(163,184,153,0.35)]"
                                    >
                                      Drop
                                    </div>
                                  ) : (
                                    <div className="flex w-full items-center justify-center py-2 text-[11px] text-muted-foreground">
                                      Drop or right-click toolbox elements
                                    </div>
                                  )
                                ) : (
                                  <>
                                    {section.blocks.map((block, blkIdx) => {
                                      const blkAccent =
                                        ACCENT_COLORS[block.accent];
                                      const isRest = block.kind === "rest";
                                      const activeInsertIdx =
                                        dragOverBlockTarget?.sectionId ===
                                        section.id
                                          ? dragOverBlockTarget.insertIndex
                                          : null;

                                      const draggingSameSec =
                                        dragPayloadRef.current?.source ===
                                          "block" &&
                                        dragPayloadRef.current.fromSectionId ===
                                          section.id;
                                      const draggedSrcIdx = draggingSameSec
                                        ? section.blocks.findIndex(
                                            (b) =>
                                              b.id ===
                                              (dragPayloadRef.current?.source ===
                                              "block"
                                                ? dragPayloadRef.current
                                                    .fromBlockId
                                                : "")
                                          )
                                        : -1;

                                      const showSlotBefore =
                                        activeInsertIdx === blkIdx &&
                                        !(
                                          draggingSameSec &&
                                          (blkIdx === draggedSrcIdx ||
                                            blkIdx === draggedSrcIdx + 1)
                                        );

                                      const isBeingDragged =
                                        draggingBlockId === block.id;
                                      const isNodeSelected =
                                        selectionSectionId === section.id &&
                                        selectedBlockIds.has(block.id);
                                      const weight = block.weight ?? 1;
                                      const visualWidthPx = Math.max(
                                        48,
                                        Math.min(248, Math.round(60 * weight))
                                      );
                                      const isResizingThis =
                                        resizingBlockId === block.id;

                                        return (
                                          <React.Fragment key={block.id}>
                                            {/* Smooth animated node insertion preview slot */}
                                            <div
                                              onDragOver={(e) => {
                                                if (!showSlotBefore) return;
                                                e.preventDefault();
                                                e.stopPropagation();
                                              }}
                                              onDrop={(e) => {
                                                if (!showSlotBefore) return;
                                                e.preventDefault();
                                                e.stopPropagation();
                                                handleDropIntoSection(
                                                  section.id,
                                                  blkIdx
                                                );
                                              }}
                                              className={cn(
                                                "flex h-[58px] shrink-0 items-center justify-center overflow-hidden rounded-lg transition-[width,opacity,margin] duration-150 ease-out",
                                                showSlotBefore
                                                  ? "mx-0.5 w-7 border-2 border-dashed border-primary bg-primary/20 opacity-100 shadow-[0_0_12px_rgba(163,184,153,0.4)]"
                                                  : "mx-0 w-0 border-0 opacity-0 pointer-events-none"
                                              )}
                                            >
                                              <span className="h-7 w-[2.5px] rounded-full bg-primary" />
                                            </div>

                                            <div
                                              draggable={!isResizingThis}
                                              onDragStart={(e) => {
                                                if (resizingRef.current) {
                                                  e.preventDefault();
                                                  return;
                                                }
                                                e.stopPropagation();
                                                setNodeMenu(null);
                                                setDraggingBlockId(block.id);
                                                dragPayloadRef.current = {
                                                  source: "block",
                                                  token: block.token,
                                                  fromSectionId: section.id,
                                                  fromBlockId: block.id,
                                                };
                                                e.dataTransfer.effectAllowed =
                                                  "move";
                                                e.dataTransfer.setData(
                                                  "text/plain",
                                                  block.token
                                                );
                                              }}
                                              onDragOver={(e) => {
                                                if (
                                                  dragPayloadRef.current
                                                    ?.source === "section_card"
                                                ) {
                                                  return;
                                                }
                                                e.preventDefault();
                                                e.stopPropagation();
                                                const rect =
                                                  e.currentTarget.getBoundingClientRect();
                                                const insertIdx =
                                                  e.clientX <
                                                  rect.left + rect.width / 2
                                                    ? blkIdx
                                                    : blkIdx + 1;
                                                setDragOverSectionId(section.id);
                                                if (
                                                  dragOverBlockTarget?.sectionId !==
                                                    section.id ||
                                                  dragOverBlockTarget.insertIndex !==
                                                    insertIdx
                                                ) {
                                                  setDragOverBlockTarget({
                                                    sectionId: section.id,
                                                    insertIndex: insertIdx,
                                                  });
                                                }
                                              }}
                                              onDrop={(e) => {
                                                if (
                                                  dragPayloadRef.current
                                                    ?.source === "section_card"
                                                ) {
                                                  return;
                                                }
                                                e.preventDefault();
                                                e.stopPropagation();
                                                const rect =
                                                  e.currentTarget.getBoundingClientRect();
                                                const insertIdx =
                                                  e.clientX <
                                                  rect.left + rect.width / 2
                                                    ? blkIdx
                                                    : blkIdx + 1;
                                                handleDropIntoSection(
                                                  section.id,
                                                  insertIdx
                                                );
                                              }}
                                              onDragEnd={clearDragState}
                                              onClick={(e) =>
                                                handleNodeClick(
                                                  e,
                                                  section,
                                                  block.id,
                                                  blkIdx
                                                )
                                              }
                                              onContextMenu={(e) =>
                                                handleNodeContextMenu(
                                                  e,
                                                  section,
                                                  block.id,
                                                  blkIdx
                                                )
                                              }
                                              data-studio-block={block.id}
                                              data-rest={isRest ? "true" : undefined}
                                              className={cn(
                                                "group/blk relative flex h-[58px] flex-col items-center justify-center gap-0.5 rounded-lg border px-2 pr-3 text-center transition-[transform,box-shadow,background-color,opacity,width] duration-150 ease-out select-none cursor-grab active:cursor-grabbing",
                                                isRest
                                                  ? "border-dashed border-border bg-background/80 text-muted-foreground"
                                                  : "bg-card",
                                                isBeingDragged &&
                                                  "opacity-35 scale-95",
                                                isNodeSelected &&
                                                  "ring-2 ring-[#ebe3d6] ring-offset-1 ring-offset-background z-10"
                                              )}
                                            style={
                                              {
                                                width: `${visualWidthPx}px`,
                                                "--blk-hex": blkAccent.hex,
                                                "--blk-border": blkAccent.border,
                                                ...(!isRest
                                                  ? {
                                                      borderColor:
                                                        blkAccent.border,
                                                      backgroundColor:
                                                        blkAccent.softBg,
                                                    }
                                                  : undefined),
                                              } as React.CSSProperties
                                            }
                                          >
                                            <GripVertical className="pointer-events-none absolute left-0.5 top-1 h-2.5 w-2.5 opacity-0 group-hover/blk:opacity-60" />

                                            {/* Duration weight badge when resized (!= 1) */}
                                            {Math.abs(weight - 1) > 0.001 && (
                                              <span className="pointer-events-none absolute left-1 bottom-0.5 rounded bg-background/85 px-1 font-mono text-[8.5px] font-semibold text-foreground/90">
                                                @{formatWeightLabel(weight)}
                                              </span>
                                            )}

                                            {/* Remove button */}
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleRemoveBlock(
                                                  section.id,
                                                  block.id
                                                );
                                              }}
                                              aria-label={`Remove ${block.label}`}
                                              className="absolute -right-1.5 -top-1.5 z-20 flex h-4 w-4 items-center justify-center rounded-full border border-border bg-popover text-muted-foreground opacity-0 shadow-sm hover:border-destructive hover:text-destructive group-hover/blk:opacity-100 cursor-pointer"
                                            >
                                              <X className="h-2.5 w-2.5" />
                                            </button>

                                            {/* Modifier badges: repeat / slow / probability / euclid */}
                                            {((block.repeat && block.repeat > 1) ||
                                              (block.slow && block.slow > 1)) && (
                                              <span className="pointer-events-none absolute bottom-0.5 right-2 rounded bg-background/85 px-1 font-mono text-[8.5px] font-bold text-primary">
                                                {block.repeat && block.repeat > 1
                                                  ? `×${block.repeat}`
                                                  : `÷${block.slow}`}
                                              </span>
                                            )}

                                            {block.dropChance &&
                                              block.dropChance > 0 && (
                                                <span className="pointer-events-none absolute left-1 top-0.5 rounded bg-background/85 px-1 font-mono text-[8px] font-semibold text-[#d9be8b]">
                                                  {Math.round(
                                                    (1 - block.dropChance) * 100
                                                  )}
                                                  %
                                                </span>
                                              )}

                                            {block.euclid && (
                                              <span className="pointer-events-none absolute right-2 top-0.5 rounded bg-background/85 px-1 font-mono text-[7.5px] font-semibold text-[#8faab0]">
                                                ({block.euclid}
                                                {block.euclidRot
                                                  ? `,${block.euclidRot}`
                                                  : ""}
                                                )
                                              </span>
                                            )}

                                            {/* Timing drift or Tone/FX indicator */}
                                            {block.timingDrift &&
                                            Math.abs(block.timingDrift) >
                                              0.0001 ? (
                                              <span
                                                title={
                                                  block.timingDrift < 0
                                                    ? "Rushed ahead of beat"
                                                    : "Delayed behind beat"
                                                }
                                                className="pointer-events-none absolute left-1 top-0.5 rounded bg-background/85 px-1 font-mono text-[8px] font-bold text-[#d4957e]"
                                              >
                                                {block.timingDrift < 0
                                                  ? "◀"
                                                  : "▶"}
                                              </span>
                                            ) : (
                                              (getNodeControlOverrideKey(block)
                                                .length > 0 ||
                                                block.altToken) && (
                                                <span
                                                  title="Custom node FX / dynamics"
                                                  className="pointer-events-none absolute left-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-primary"
                                                />
                                              )
                                            )}

                                            {/* Direct Horizontal Drag-Resize Handle on Right Edge */}
                                            <div
                                              onPointerDown={(e) =>
                                                handleStartResizeNode(
                                                  e,
                                                  section.id,
                                                  block.id,
                                                  weight
                                                )
                                              }
                                              onPointerMove={
                                                handleMoveResizeNode
                                              }
                                              onPointerUp={handleEndResizeNode}
                                              onPointerCancel={
                                                handleEndResizeNode
                                              }
                                              onClick={(e) =>
                                                e.stopPropagation()
                                              }
                                              title="Drag to resize node duration in bar"
                                              className="absolute inset-y-1 right-0 z-10 flex w-2.5 items-center justify-center cursor-ew-resize opacity-35 transition-opacity hover:opacity-100 group-hover/blk:opacity-80"
                                            >
                                              <span className="h-5 w-[2.5px] rounded-full bg-current" />
                                            </div>

                                            {block.kind === "group" &&
                                            block.childrenTokens &&
                                            block.childrenTokens.length > 0 ? (
                                              <div className="flex max-w-full flex-col items-center gap-0.5 overflow-hidden">
                                                <span className="font-mono text-[8.5px] uppercase tracking-wider opacity-70">
                                                  [{block.childrenTokens.length}]
                                                </span>
                                                <span
                                                  className="studio-blk-label max-w-full truncate font-mono text-[10px] font-semibold leading-tight"
                                                  style={{
                                                    color: blkAccent.text,
                                                  }}
                                                >
                                                  {block.label}
                                                </span>
                                              </div>
                                            ) : (
                                              <>
                                                <BlockIcon kind={block.kind} />
                                                <span
                                                  className="studio-blk-label max-w-full truncate font-mono text-[10px] font-semibold leading-tight"
                                                  style={{
                                                    color: isRest
                                                      ? undefined
                                                      : blkAccent.text,
                                                  }}
                                                >
                                                  {block.label}
                                                </span>
                                              </>
                                            )}
                                          </div>
                                        </React.Fragment>
                                      );
                                    })}

                                    {/* Smooth animated end-of-bar visual insertion slot */}
                                    {(() => {
                                      const showEndSlot =
                                        dragOverBlockTarget?.sectionId ===
                                          section.id &&
                                        dragOverBlockTarget.insertIndex ===
                                          section.blocks.length &&
                                        !(
                                          dragPayloadRef.current?.source ===
                                            "block" &&
                                          dragPayloadRef.current
                                            .fromSectionId === section.id &&
                                          section.blocks[
                                            section.blocks.length - 1
                                          ]?.id ===
                                            dragPayloadRef.current.fromBlockId
                                        );
                                      return (
                                        <div
                                          onDragOver={(e) => {
                                            if (!showEndSlot) return;
                                            e.preventDefault();
                                            e.stopPropagation();
                                          }}
                                          onDrop={(e) => {
                                            if (!showEndSlot) return;
                                            e.preventDefault();
                                            e.stopPropagation();
                                            handleDropIntoSection(
                                              section.id,
                                              section.blocks.length
                                            );
                                          }}
                                          className={cn(
                                            "flex h-[58px] shrink-0 items-center justify-center overflow-hidden rounded-lg transition-[width,opacity,margin] duration-150 ease-out",
                                            showEndSlot
                                              ? "mx-0.5 w-7 border-2 border-dashed border-primary bg-primary/20 opacity-100 shadow-[0_0_12px_rgba(163,184,153,0.4)]"
                                              : "mx-0 w-0 border-0 opacity-0 pointer-events-none"
                                          )}
                                        >
                                          <span className="h-7 w-[2.5px] rounded-full bg-primary" />
                                        </div>
                                      );
                                    })()}
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Collapsible Behavior Controls (Properly Labeled & Aligned; No "Move To") */}
                            <div className="border-t border-border/60">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleBehaviorPanel(section.id);
                                }}
                                aria-expanded={isBehaviorOpen}
                                className="flex w-full items-center justify-between px-3 py-1.5 text-[11px] text-muted-foreground hover:bg-accent/40 hover:text-foreground cursor-pointer"
                              >
                                <span className="inline-flex items-center gap-1.5 font-medium">
                                  <SlidersHorizontal className="h-3 w-3 text-primary" />
                                  Behavior
                                </span>
                                <span className="inline-flex items-center gap-2 font-mono text-[10px]">
                                  <span>
                                    ×{section.repeats} •{" "}
                                    {section.speed === 0.5
                                      ? "½×"
                                      : `${section.speed}×`}
                                    {section.dropChance > 0
                                      ? ` • ${Math.round(section.dropChance * 100)}%`
                                      : ""}
                                  </span>
                                  {isBehaviorOpen ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )}
                                </span>
                              </button>

                              {isBehaviorOpen && (
                                <div
                                  className="flex flex-wrap items-start gap-x-5 gap-y-2.5 border-t border-border/50 bg-background/45 px-3.5 py-2.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {/* Repeats */}
                                  <div className="space-y-1">
                                    <InfoHover
                                      docKey="sectionRepeats"
                                      side="top"
                                      showIcon
                                    >
                                      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                                        Repeats
                                      </span>
                                    </InfoHover>
                                    <div className="flex h-7 items-center gap-0.5 rounded-md border border-border bg-card p-0.5">
                                      {([1, 2, 3, 4] as const).map((rep) => (
                                        <button
                                          key={rep}
                                          type="button"
                                          onClick={() =>
                                            handleUpdateSection(section.id, {
                                              repeats: rep,
                                            })
                                          }
                                          className={cn(
                                            "h-full rounded px-2 font-mono text-[10.5px] transition-colors cursor-pointer",
                                            section.repeats === rep
                                              ? "bg-primary font-semibold text-primary-foreground"
                                              : "text-muted-foreground hover:text-foreground"
                                          )}
                                        >
                                          ×{rep}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Speed */}
                                  <div className="space-y-1">
                                    <InfoHover
                                      docKey="sectionSpeed"
                                      side="top"
                                      showIcon
                                    >
                                      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                                        Speed
                                      </span>
                                    </InfoHover>
                                    <div className="flex h-7 items-center gap-0.5 rounded-md border border-border bg-card p-0.5">
                                      {(
                                        [
                                          { val: 0.5, label: "½×" },
                                          { val: 1, label: "1×" },
                                          { val: 2, label: "2×" },
                                        ] as {
                                          val: SectionSpeed;
                                          label: string;
                                        }[]
                                      ).map((sp) => (
                                        <button
                                          key={sp.val}
                                          type="button"
                                          onClick={() =>
                                            handleUpdateSection(section.id, {
                                              speed: sp.val,
                                            })
                                          }
                                          className={cn(
                                            "h-full rounded px-2 font-mono text-[10.5px] transition-colors cursor-pointer",
                                            section.speed === sp.val
                                              ? "bg-primary font-semibold text-primary-foreground"
                                              : "text-muted-foreground hover:text-foreground"
                                          )}
                                        >
                                          {sp.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Drop Chance */}
                                  <div className="space-y-1">
                                    <InfoHover
                                      docKey="sectionDropChance"
                                      side="top"
                                      showIcon
                                    >
                                      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                                        Drop
                                      </span>
                                    </InfoHover>
                                    <div className="flex h-7 items-center gap-0.5 rounded-md border border-border bg-card p-0.5">
                                      {(
                                        [
                                          { val: 0, label: "0%" },
                                          { val: 0.25, label: "25%" },
                                          { val: 0.5, label: "50%" },
                                        ] as const
                                      ).map((dr) => (
                                        <button
                                          key={dr.val}
                                          type="button"
                                          onClick={() =>
                                            handleUpdateSection(section.id, {
                                              dropChance: dr.val,
                                            })
                                          }
                                          className={cn(
                                            "h-full rounded px-2 font-mono text-[10.5px] transition-colors cursor-pointer",
                                            section.dropChance === dr.val
                                              ? "bg-primary font-semibold text-primary-foreground"
                                              : "text-muted-foreground hover:text-foreground"
                                          )}
                                        >
                                          {dr.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Reverse (Labeled & Aligned) */}
                                  <div className="space-y-1">
                                    <InfoHover
                                      docKey="sectionReverse"
                                      side="top"
                                      showIcon
                                    >
                                      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                                        Reverse
                                      </span>
                                    </InfoHover>
                                    <label className="flex h-7 items-center gap-2 rounded-md border border-border bg-card px-2.5 text-[11px] cursor-pointer select-none">
                                      <Switch
                                        checked={section.reverse}
                                        onCheckedChange={(reverse) =>
                                          handleUpdateSection(section.id, {
                                            reverse,
                                          })
                                        }
                                      />
                                      <span className="font-mono text-[10.5px] text-muted-foreground">
                                        {section.reverse ? "On" : "Off"}
                                      </span>
                                    </label>
                                  </div>

                                  {/* Stutter (Labeled & Aligned) */}
                                  <div className="space-y-1">
                                    <InfoHover
                                      docKey="sectionStutter"
                                      side="top"
                                      showIcon
                                    >
                                      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                                        Stutter
                                      </span>
                                    </InfoHover>
                                    <label className="flex h-7 items-center gap-2 rounded-md border border-border bg-card px-2.5 text-[11px] cursor-pointer select-none">
                                      <Switch
                                        checked={section.stutterEnd}
                                        onCheckedChange={(stutterEnd) =>
                                          handleUpdateSection(section.id, {
                                            stutterEnd,
                                          })
                                        }
                                      />
                                      <span className="font-mono text-[10.5px] text-muted-foreground">
                                        {section.stutterEnd ? "On" : "Off"}
                                      </span>
                                    </label>
                                  </div>
                                </div>
                              )}
                            </div>
                          </section>
                          </React.Fragment>
                        );
                      })}

                      {/* Smooth animated bar-reorder insertion preview after final bar */}
                      <div
                        onDragOver={(e) => {
                          if (
                            dragPayloadRef.current?.source !== "section_card"
                          ) {
                            return;
                          }
                          e.preventDefault();
                          e.stopPropagation();
                          if (
                            dragOverSectionInsertIdx !== tabSections.length
                          ) {
                            setDragOverSectionInsertIdx(tabSections.length);
                          }
                        }}
                        onDrop={(e) => {
                          if (
                            dragPayloadRef.current?.source !== "section_card"
                          ) {
                            return;
                          }
                          e.preventDefault();
                          e.stopPropagation();
                          const draggedId = dragPayloadRef.current.sectionId;
                          clearDragState();
                          handleReorderSectionInTab(
                            draggedId,
                            tabSections.length
                          );
                        }}
                        className={cn(
                          "overflow-hidden rounded-full transition-[height,opacity,margin] duration-150 ease-out",
                          draggingSectionId !== null &&
                            dragOverSectionInsertIdx === tabSections.length &&
                            tabSections[tabSections.length - 1]?.id !==
                              draggingSectionId
                            ? "my-1.5 h-2.5 bg-primary/25 ring-1 ring-primary/70 opacity-100"
                            : "my-0 h-0 opacity-0 pointer-events-none"
                        )}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAddSectionInTab(activeTab)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-card/35 py-3 text-xs font-medium text-muted-foreground hover:border-primary/50 hover:bg-card/70 hover:text-primary cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      {activeTabMeta.addLabel}
                    </button>
                  </>
                )}
              </div>
            </main>

            {/* Collapsible Right Sidebar: Choose which layers play inside the Studio */}
            {mixSidebarOpen && (
              <aside className="flex w-[240px] shrink-0 flex-col border-l border-border/80 bg-card/65">
                <div className="flex items-center justify-between border-b border-border/70 px-3.5 py-2.5">
                  <span className="text-xs font-semibold text-foreground">
                    Studio Playback Mix
                  </span>
                  <button
                    type="button"
                    onClick={() => setMixSidebarOpen(false)}
                    className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                    aria-label="Collapse layers sidebar"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Quick Mix Presets */}
                <div className="grid grid-cols-3 gap-1 border-b border-border/70 p-2.5">
                  <button
                    type="button"
                    onClick={() => handleSetStudioPreset([layerIndex])}
                    className="rounded-md border border-border bg-background/70 py-1 text-[10.5px] font-medium text-foreground hover:bg-accent cursor-pointer"
                  >
                    Only L{layerIndex + 1}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleSetStudioPreset(
                        Array.from({ length: layerIndex + 1 }, (_, i) => i)
                      )
                    }
                    className="rounded-md border border-border bg-background/70 py-1 text-[10.5px] font-medium text-foreground hover:bg-accent cursor-pointer"
                  >
                    1–{layerIndex + 1}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleSetStudioPreset(
                        allLayers
                          .map((l, i) => (l.enabled ? i : -1))
                          .filter((i) => i >= 0)
                      )
                    }
                    className="rounded-md border border-border bg-background/70 py-1 text-[10.5px] font-medium text-foreground hover:bg-accent cursor-pointer"
                  >
                    All
                  </button>
                </div>

                {/* Per-Layer Toggle List */}
                <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
                  {allLayers.map((l, idx) => {
                    const checked = studioPlayIndices.includes(idx);
                    const acc = ACCENT_COLORS[l.color];
                    const isEditingThis = idx === layerIndex;
                    return (
                      <label
                        key={l.id}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors cursor-pointer select-none",
                          checked
                            ? "border-border bg-background/80 text-foreground"
                            : "border-transparent bg-background/30 text-muted-foreground hover:bg-background/50"
                        )}
                        style={
                          checked
                            ? { borderColor: acc.border }
                            : undefined
                        }
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: acc.hex }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="font-mono text-[10px] font-semibold">
                                L{idx + 1}
                              </span>
                              <span className="truncate text-[11.5px] font-medium">
                                {l.name}
                              </span>
                            </div>
                            {isEditingThis && (
                              <span className="text-[9.5px] text-primary">
                                Editing
                              </span>
                            )}
                          </div>
                        </div>

                        <Switch
                          checked={checked}
                          onCheckedChange={() => handleToggleStudioLayer(idx)}
                        />
                      </label>
                    );
                  })}
                </div>
              </aside>
            )}
          </div>

          {/* Right-Click Tabbed Node Context Menu (Timing | Tone | Pitch & FX) */}
          {nodeMenu &&
            (() => {
              const sec = sections.find((s) => s.id === nodeMenu.sectionId);
              const blk = sec?.blocks.find((b) => b.id === nodeMenu.blockId);
              if (!sec || !blk) return null;

              const activeTargets =
                selectionSectionId === sec.id &&
                selectedBlockIds.has(blk.id) &&
                selectedBlockIds.size > 0
                  ? selectedBlockIds
                  : new Set([blk.id]);
              const selCount = activeTargets.size;
              const isGroup = blk.kind === "group";
              const isChord = blk.kind === "chord";
              const isRestOrHold = blk.kind === "rest" || blk.kind === "hold";
              const isSingleDrum =
                layer.mode === "drums" && !isRestOrHold && !isGroup && !isChord;
              const currentDrumVar = (() => {
                const parts = blk.token.split(":");
                return parts.length > 1 ? Number(parts[1]) || 0 : 0;
              })();

              const hasTimingMods =
                Boolean(blk.timingDrift && Math.abs(blk.timingDrift) > 0.0001) ||
                Boolean(blk.repeat && blk.repeat > 1) ||
                Boolean(blk.slow && blk.slow > 1) ||
                Math.abs((blk.weight ?? 1) - 1) > 0.01 ||
                Boolean(blk.euclid) ||
                Boolean(blk.dropChance && blk.dropChance > 0);
              const hasToneMods =
                (blk.velocity !== undefined &&
                  Math.abs(blk.velocity - 1) > 0.02) ||
                blk.panOffset !== undefined ||
                (blk.clip !== undefined && Math.abs(blk.clip - 1) > 0.02) ||
                Boolean(blk.filterTone && blk.filterTone !== "normal") ||
                Boolean(blk.delayThrow && blk.delayThrow > 0.01) ||
                Boolean(blk.roomThrow && blk.roomThrow > 0.01);
              const hasFxMods =
                Boolean(blk.pitchBend && Math.abs(blk.pitchBend) > 0.05) ||
                Boolean(blk.reverseHit) ||
                Boolean(blk.octaveSparkle) ||
                Boolean(blk.altToken);
              const hasAnyMods = hasTimingMods || hasToneMods || hasFxMods;

              const driftValue = blk.timingDrift ?? 0;

              return (
                <div
                  ref={nodeMenuRef}
                  style={{ left: nodeMenu.x, top: nodeMenu.y }}
                  onClick={(e) => e.stopPropagation()}
                  className="fixed z-[60] w-[320px] max-h-[calc(100vh-24px)] overflow-y-auto rounded-xl border border-border bg-popover p-2.5 text-popover-foreground shadow-2xl space-y-2.5"
                >
                  {/* Header */}
                  <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-1.5">
                    <span className="font-mono text-[11px] font-semibold text-foreground truncate">
                      {selCount > 1 ? `${selCount} nodes selected` : blk.label}
                    </span>
                    <div className="flex items-center gap-1">
                      {hasAnyMods && (
                        <button
                          type="button"
                          onClick={() =>
                            handleResetBlockOverrides(sec.id, activeTargets)
                          }
                          title="Reset all node customizations"
                          className="rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNodeMenu(null)}
                        className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {/* 3 Context Menu Tabs: Timing | Tone | Pitch & FX */}
                  <div className="grid grid-cols-3 gap-0.5 rounded-lg border border-border/70 bg-background/60 p-0.5">
                    {(
                      [
                        { id: "timing", label: "Timing", activeDot: hasTimingMods },
                        { id: "tone", label: "Tone", activeDot: hasToneMods },
                        { id: "fx", label: "Pitch & FX", activeDot: hasFxMods },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setNodeMenuTab(t.id)}
                        className={cn(
                          "relative flex items-center justify-center gap-1 rounded-md py-1 text-[10.5px] font-medium transition-colors cursor-pointer",
                          nodeMenuTab === t.id
                            ? "bg-card text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <span>{t.label}</span>
                        {t.activeDot && (
                          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                        )}
                      </button>
                    ))}
                  </div>

                  {/* TAB 1: TIMING (Drift Rush/Delay, Repeat/Pacing, Size, Euclidean + Rotation, Chance) */}
                  {nodeMenuTab === "timing" && (
                    <div className="space-y-2.5">
                      {/* Timing Drift (Rush / Delay Off-Beat) */}
                      {!isRestOrHold && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                              Timing Drift (Rush / Delay)
                            </span>
                            <span className="font-mono text-[10px] text-primary">
                              {Math.abs(driftValue) < 0.0005
                                ? "On Grid"
                                : driftValue < 0
                                  ? `Rush ${Math.round(driftValue * 1000)}m`
                                  : `Delay +${Math.round(driftValue * 1000)}m`}
                            </span>
                          </div>
                          <div className="grid grid-cols-6 gap-0.5 rounded-md border border-border bg-card p-0.5">
                            {(
                              [
                                { label: "−1/32", val: -0.03125 },
                                { label: "−1/64", val: -0.015625 },
                                { label: "0", val: 0 },
                                { label: "+1/64", val: 0.015625 },
                                { label: "+1/32", val: 0.03125 },
                                { label: "+1/16", val: 0.0625 },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() =>
                                  handlePatchBlocks(sec.id, activeTargets, {
                                    timingDrift:
                                      opt.val === 0 ? undefined : opt.val,
                                  })
                                }
                                className={cn(
                                  "rounded py-0.5 font-mono text-[9.5px] transition-colors cursor-pointer",
                                  Math.abs(driftValue - opt.val) < 0.002
                                    ? "bg-primary font-semibold text-primary-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          <input
                            type="range"
                            min={-0.0625}
                            max={0.09375}
                            step={0.003125}
                            value={driftValue}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              handlePatchBlocks(sec.id, activeTargets, {
                                timingDrift:
                                  Math.abs(v) < 0.001 ? undefined : v,
                              });
                            }}
                            aria-label="Fine timing drift"
                            className="h-1.5 w-full cursor-pointer accent-[#a3b899]"
                          />
                        </div>
                      )}

                      {/* Repeat / Pacing */}
                      {!isRestOrHold && (
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                            Repeat / Pacing
                          </span>
                          <div className="grid grid-cols-7 gap-0.5 rounded-md border border-border bg-card p-0.5">
                            {(
                              [
                                { label: "÷2", repeat: 1, slow: 2 },
                                { label: "1×", repeat: 1, slow: undefined },
                                { label: "×2", repeat: 2, slow: undefined },
                                { label: "×3", repeat: 3, slow: undefined },
                                { label: "×4", repeat: 4, slow: undefined },
                                { label: "×6", repeat: 6, slow: undefined },
                                { label: "×8", repeat: 8, slow: undefined },
                              ] as const
                            ).map((opt) => {
                              const isCurrent =
                                opt.slow === 2
                                  ? blk.slow === 2 && (blk.repeat ?? 1) === 1
                                  : !blk.slow && (blk.repeat ?? 1) === opt.repeat;
                              return (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() =>
                                    handleSetBlockPacing(sec.id, activeTargets, {
                                      repeat: opt.repeat,
                                      slow: opt.slow,
                                    })
                                  }
                                  className={cn(
                                    "rounded py-0.5 font-mono text-[10px] transition-colors cursor-pointer",
                                    isCurrent
                                      ? "bg-primary font-semibold text-primary-foreground"
                                      : "text-muted-foreground hover:text-foreground"
                                  )}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Size in Bar (@weight) */}
                      <div className="space-y-1">
                        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                          Size in Bar
                        </span>
                        <div className="grid grid-cols-9 gap-0.5 rounded-md border border-border bg-card p-0.5">
                          {WEIGHT_STEPS.map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() =>
                                handleSetBlockWeight(sec.id, activeTargets, w)
                              }
                              className={cn(
                                "rounded py-0.5 font-mono text-[9.5px] transition-colors cursor-pointer",
                                Math.abs((blk.weight ?? 1) - w) < 0.01
                                  ? "bg-primary font-semibold text-primary-foreground"
                                  : "text-muted-foreground hover:text-foreground"
                              )}
                            >
                              {formatWeightLabel(w)}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Euclidean Rhythm + Rotation */}
                      {!isRestOrHold && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                              Euclidean Rhythm
                            </span>
                            {blk.euclid && (
                              <div className="flex items-center gap-0.5">
                                <span className="mr-1 text-[9.5px] text-muted-foreground">
                                  Rot
                                </span>
                                {[0, 1, 2, 3].map((rot) => (
                                  <button
                                    key={rot}
                                    type="button"
                                    onClick={() =>
                                      handlePatchBlocks(sec.id, activeTargets, {
                                        euclidRot: rot === 0 ? undefined : rot,
                                      })
                                    }
                                    className={cn(
                                      "rounded px-1.5 py-0.5 font-mono text-[9.5px] cursor-pointer",
                                      (blk.euclidRot ?? 0) === rot
                                        ? "bg-primary font-semibold text-primary-foreground"
                                        : "bg-card text-muted-foreground hover:text-foreground"
                                    )}
                                  >
                                    +{rot}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="grid grid-cols-5 gap-0.5 rounded-md border border-border bg-card p-0.5">
                            {(
                              [
                                { label: "Off", val: undefined },
                                { label: "3,8", val: "3,8" },
                                { label: "5,8", val: "5,8" },
                                { label: "5,16", val: "5,16" },
                                { label: "7,16", val: "7,16" },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() =>
                                  handleSetBlockEuclid(
                                    sec.id,
                                    activeTargets,
                                    opt.val
                                  )
                                }
                                className={cn(
                                  "rounded py-0.5 font-mono text-[9.5px] transition-colors cursor-pointer",
                                  blk.euclid === opt.val
                                    ? "bg-primary font-semibold text-primary-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Play Chance */}
                      {!isRestOrHold && (
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                            Play Chance
                          </span>
                          <div className="grid grid-cols-4 gap-0.5 rounded-md border border-border bg-card p-0.5">
                            {(
                              [
                                { label: "100%", drop: 0 },
                                { label: "75%", drop: 0.25 },
                                { label: "50%", drop: 0.5 },
                                { label: "25%", drop: 0.75 },
                              ] as const
                            ).map((opt) => {
                              const isCurrent =
                                Math.abs((blk.dropChance ?? 0) - opt.drop) <
                                0.02;
                              return (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() =>
                                    handleSetBlockDropChance(
                                      sec.id,
                                      activeTargets,
                                      opt.drop
                                    )
                                  }
                                  className={cn(
                                    "rounded py-0.5 font-mono text-[10px] transition-colors cursor-pointer",
                                    isCurrent
                                      ? "bg-primary font-semibold text-primary-foreground"
                                      : "text-muted-foreground hover:text-foreground"
                                  )}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 2: TONE & DYNAMICS (Velocity, Pan, Gate/Clip, Filter Accent, Echo Throw, Reverb Throw) */}
                  {nodeMenuTab === "tone" &&
                    (isRestOrHold ? (
                      <p className="py-3 text-center text-[11px] text-muted-foreground">
                        Tone controls apply to notes, chords, and drum hits.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {/* Velocity / Accent */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                            Velocity / Accent
                          </span>
                          <div className="grid grid-cols-4 gap-0.5 rounded-md border border-border bg-card p-0.5">
                            {(
                              [
                                { label: "Ghost", val: 0.35 },
                                { label: "Soft", val: 0.65 },
                                { label: "Norm", val: 1 },
                                { label: "Accent", val: 1.35 },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() =>
                                  handlePatchBlocks(sec.id, activeTargets, {
                                    velocity: opt.val === 1 ? undefined : opt.val,
                                  })
                                }
                                className={cn(
                                  "rounded py-0.5 font-mono text-[10px] transition-colors cursor-pointer",
                                  Math.abs((blk.velocity ?? 1) - opt.val) < 0.03
                                    ? "bg-primary font-semibold text-primary-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Stereo Pan */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                            Stereo Pan
                          </span>
                          <div className="grid grid-cols-5 gap-0.5 rounded-md border border-border bg-card p-0.5">
                            {(
                              [
                                { label: "Hard L", val: -0.85 },
                                { label: "Soft L", val: -0.4 },
                                { label: "Layer", val: undefined },
                                { label: "Soft R", val: 0.4 },
                                { label: "Hard R", val: 0.85 },
                              ] as const
                            ).map((opt) => {
                              const isCurrent =
                                opt.val === undefined
                                  ? blk.panOffset === undefined
                                  : blk.panOffset !== undefined &&
                                    Math.abs(blk.panOffset - opt.val) < 0.05;
                              return (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() =>
                                    handlePatchBlocks(sec.id, activeTargets, {
                                      panOffset: opt.val,
                                    })
                                  }
                                  className={cn(
                                    "rounded py-0.5 font-mono text-[9.5px] transition-colors cursor-pointer",
                                    isCurrent
                                      ? "bg-primary font-semibold text-primary-foreground"
                                      : "text-muted-foreground hover:text-foreground"
                                  )}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Note Gate / Length */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                            Note Gate / Length
                          </span>
                          <div className="grid grid-cols-4 gap-0.5 rounded-md border border-border bg-card p-0.5">
                            {(
                              [
                                { label: "Stac 30%", val: 0.3 },
                                { label: "Short 60%", val: 0.6 },
                                { label: "Norm", val: 1 },
                                { label: "Ring 145%", val: 1.45 },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() =>
                                  handlePatchBlocks(sec.id, activeTargets, {
                                    clip: opt.val === 1 ? undefined : opt.val,
                                  })
                                }
                                className={cn(
                                  "rounded py-0.5 font-mono text-[9.5px] transition-colors cursor-pointer",
                                  Math.abs((blk.clip ?? 1) - opt.val) < 0.04
                                    ? "bg-primary font-semibold text-primary-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Filter Accent */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                            Filter Accent
                          </span>
                          <div className="grid grid-cols-4 gap-0.5 rounded-md border border-border bg-card p-0.5">
                            {(
                              [
                                { label: "Muffled", val: "muffled" },
                                { label: "Warm", val: "warm" },
                                { label: "Normal", val: "normal" },
                                { label: "Bright", val: "bright" },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() =>
                                  handlePatchBlocks(sec.id, activeTargets, {
                                    filterTone:
                                      opt.val === "normal"
                                        ? undefined
                                        : opt.val,
                                  })
                                }
                                className={cn(
                                  "rounded py-0.5 font-mono text-[10px] transition-colors cursor-pointer",
                                  (blk.filterTone ?? "normal") === opt.val
                                    ? "bg-primary font-semibold text-primary-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Dub Echo Throw & Reverb Throw */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                              Echo Throw
                            </span>
                            <div className="grid grid-cols-3 gap-0.5 rounded-md border border-border bg-card p-0.5">
                              {(
                                [
                                  { label: "Off", val: 0 },
                                  { label: "40%", val: 0.4 },
                                  { label: "75%", val: 0.75 },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() =>
                                    handlePatchBlocks(sec.id, activeTargets, {
                                      delayThrow:
                                        opt.val === 0 ? undefined : opt.val,
                                    })
                                  }
                                  className={cn(
                                    "rounded py-0.5 font-mono text-[9.5px] transition-colors cursor-pointer",
                                    Math.abs((blk.delayThrow ?? 0) - opt.val) <
                                      0.03
                                      ? "bg-primary font-semibold text-primary-foreground"
                                      : "text-muted-foreground hover:text-foreground"
                                  )}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                              Reverb Throw
                            </span>
                            <div className="grid grid-cols-3 gap-0.5 rounded-md border border-border bg-card p-0.5">
                              {(
                                [
                                  { label: "Off", val: 0 },
                                  { label: "55%", val: 0.55 },
                                  { label: "90%", val: 0.9 },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() =>
                                    handlePatchBlocks(sec.id, activeTargets, {
                                      roomThrow:
                                        opt.val === 0 ? undefined : opt.val,
                                    })
                                  }
                                  className={cn(
                                    "rounded py-0.5 font-mono text-[9.5px] transition-colors cursor-pointer",
                                    Math.abs((blk.roomThrow ?? 0) - opt.val) <
                                      0.03
                                      ? "bg-primary font-semibold text-primary-foreground"
                                      : "text-muted-foreground hover:text-foreground"
                                  )}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}

                  {/* TAB 3: PITCH & FX (Transpose, Voicing, Drum Variant, Pitch Bend, Reverse Hit, Sparkle, Alternate Bar) */}
                  {nodeMenuTab === "fx" &&
                    (isRestOrHold ? (
                      <p className="py-3 text-center text-[11px] text-muted-foreground">
                        Pitch & FX controls apply to notes, chords, and drum hits.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {/* Melodic Pitch & Voicing */}
                        {layer.mode === "notes" && (
                          <div className="space-y-1.5">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                              Pitch & Voicing
                            </span>
                            <div className="grid grid-cols-4 gap-1">
                              {(
                                [
                                  { label: "−Oct", semi: -12 },
                                  { label: "−1 st", semi: -1 },
                                  { label: "+1 st", semi: 1 },
                                  { label: "+Oct", semi: 12 },
                                ] as const
                              ).map((t) => (
                                <button
                                  key={t.label}
                                  type="button"
                                  onClick={() =>
                                    handleTransformBlocks(
                                      sec.id,
                                      activeTargets,
                                      (b) => transposeBlock(b, t.semi, "notes")
                                    )
                                  }
                                  className="rounded-md border border-border bg-card py-1 font-mono text-[10px] text-foreground hover:border-primary/60 hover:bg-accent cursor-pointer"
                                >
                                  {t.label}
                                </button>
                              ))}
                            </div>

                            {(isChord || isGroup) && selCount === 1 && (
                              <div className="flex items-center gap-1">
                                {isChord && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleTransformBlocks(
                                          sec.id,
                                          activeTargets,
                                          (b) => invertChordBlock(b, -1)
                                        )
                                      }
                                      className="flex-1 rounded-md border border-border bg-card py-1 text-[10px] text-foreground hover:border-primary/60 hover:bg-accent cursor-pointer"
                                    >
                                      Inv ↓
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleTransformBlocks(
                                          sec.id,
                                          activeTargets,
                                          (b) => invertChordBlock(b, 1)
                                        )
                                      }
                                      className="flex-1 rounded-md border border-border bg-card py-1 text-[10px] text-foreground hover:border-primary/60 hover:bg-accent cursor-pointer"
                                    >
                                      Inv ↑
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleTransformBlocks(
                                      sec.id,
                                      activeTargets,
                                      (b) => toggleChordArpBlock(b, layer.mode)
                                    )
                                  }
                                  className="flex-1 rounded-md border border-border bg-card py-1 text-[10px] text-foreground hover:border-primary/60 hover:bg-accent cursor-pointer"
                                >
                                  {isChord ? "To Arp" : "To Chord"}
                                </button>
                                {isGroup && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleTransformBlocks(
                                        sec.id,
                                        activeTargets,
                                        (b) => reverseGroupBlock(b, layer.mode)
                                      )
                                    }
                                    className="flex-1 rounded-md border border-border bg-card py-1 text-[10px] text-foreground hover:border-primary/60 hover:bg-accent cursor-pointer"
                                  >
                                    Reverse
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Drum Sample Variant & Group Ops */}
                        {isSingleDrum && (
                          <div className="space-y-1">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                              Kit Sample Variant
                            </span>
                            <div className="grid grid-cols-5 gap-0.5 rounded-md border border-border bg-card p-0.5">
                              {[0, 1, 2, 3, 4].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() =>
                                    handleTransformBlocks(
                                      sec.id,
                                      activeTargets,
                                      (b) => setDrumVariantOnBlock(b, v)
                                    )
                                  }
                                  className={cn(
                                    "rounded py-0.5 font-mono text-[10px] transition-colors cursor-pointer",
                                    currentDrumVar === v
                                      ? "bg-primary font-semibold text-primary-foreground"
                                      : "text-muted-foreground hover:text-foreground"
                                  )}
                                >
                                  :{v}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {layer.mode === "drums" &&
                          (isGroup || isChord) &&
                          selCount === 1 && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleTransformBlocks(
                                    sec.id,
                                    activeTargets,
                                    (b) => toggleChordArpBlock(b, "drums")
                                  )
                                }
                                className="flex-1 rounded-md border border-border bg-card py-1 text-[10px] text-foreground hover:border-primary/60 hover:bg-accent cursor-pointer"
                              >
                                {isChord ? "To Roll" : "To Stack"}
                              </button>
                              {isGroup && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleTransformBlocks(
                                      sec.id,
                                      activeTargets,
                                      (b) => reverseGroupBlock(b, "drums")
                                    )
                                  }
                                  className="flex-1 rounded-md border border-border bg-card py-1 text-[10px] text-foreground hover:border-primary/60 hover:bg-accent cursor-pointer"
                                >
                                  Reverse
                                </button>
                              )}
                            </div>
                          )}

                        {/* Pitch Bend / Dive / Scoop */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                            Pitch Bend / Dive
                          </span>
                          <div className="grid grid-cols-5 gap-0.5 rounded-md border border-border bg-card p-0.5">
                            {(
                              [
                                { label: "−12", val: -12 },
                                { label: "−2", val: -2 },
                                { label: "Flat", val: 0 },
                                { label: "+2", val: 2 },
                                { label: "+12", val: 12 },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() =>
                                  handlePatchBlocks(sec.id, activeTargets, {
                                    pitchBend:
                                      opt.val === 0 ? undefined : opt.val,
                                  })
                                }
                                className={cn(
                                  "rounded py-0.5 font-mono text-[10px] transition-colors cursor-pointer",
                                  (blk.pitchBend ?? 0) === opt.val
                                    ? "bg-primary font-semibold text-primary-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Alternate Every Other Bar (<a b>) */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                            Alternate Every Other Bar
                          </span>
                          <div className="grid grid-cols-5 gap-0.5 rounded-md border border-border bg-card p-0.5">
                            {(layer.mode === "notes"
                              ? ([
                                  { label: "Off", token: undefined },
                                  {
                                    label: "+5th",
                                    token: computeTransposedToken(blk.token, 7),
                                  },
                                  {
                                    label: "+Oct",
                                    token: computeTransposedToken(blk.token, 12),
                                  },
                                  {
                                    label: "−Oct",
                                    token: computeTransposedToken(blk.token, -12),
                                  },
                                  { label: "Rest", token: "~" },
                                ] as const)
                              : ([
                                  { label: "Off", token: undefined },
                                  { label: "Rim", token: "rim" },
                                  { label: "OH", token: "oh" },
                                  { label: "Clap", token: "cp" },
                                  { label: "Rest", token: "~" },
                                ] as const)
                            ).map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() =>
                                  handlePatchBlocks(sec.id, activeTargets, {
                                    altToken: opt.token,
                                  })
                                }
                                className={cn(
                                  "rounded py-0.5 font-mono text-[9.5px] transition-colors cursor-pointer",
                                  blk.altToken === opt.token
                                    ? "bg-primary font-semibold text-primary-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Sparkle + Reverse Hit Toggles */}
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              handlePatchBlocks(sec.id, activeTargets, {
                                octaveSparkle: !blk.octaveSparkle,
                              })
                            }
                            className={cn(
                              "flex-1 rounded-md border py-1 text-[10px] font-medium transition-colors cursor-pointer",
                              blk.octaveSparkle
                                ? "border-primary bg-primary/20 text-primary"
                                : "border-border bg-card text-muted-foreground hover:text-foreground"
                            )}
                          >
                            {layer.mode === "notes"
                              ? "Octave Sparkle"
                              : "Random Roll ×2"}
                          </button>

                          {layer.mode === "drums" && (
                            <button
                              type="button"
                              onClick={() =>
                                handlePatchBlocks(sec.id, activeTargets, {
                                  reverseHit: !blk.reverseHit,
                                })
                              }
                              className={cn(
                                "flex-1 rounded-md border py-1 text-[10px] font-medium transition-colors cursor-pointer",
                                blk.reverseHit
                                  ? "border-primary bg-primary/20 text-primary"
                                  : "border-border bg-card text-muted-foreground hover:text-foreground"
                              )}
                            >
                              Reverse Sample
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                  {/* Group / Ungroup */}
                  {(selCount >= 2 || isGroup) && (
                    <div className="flex items-center gap-1.5 border-t border-border/60 pt-2">
                      {selCount >= 2 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-7 flex-1 gap-1 text-[11px]"
                          onClick={() => handleGroupSelectedBlocks(sec.id)}
                        >
                          <Group className="h-3.5 w-3.5 text-primary" />
                          Group ({selCount})
                        </Button>
                      )}
                      {isGroup && selCount === 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-7 flex-1 gap-1 text-[11px]"
                          onClick={() => handleUngroupBlock(sec.id, blk.id)}
                        >
                          <Ungroup className="h-3.5 w-3.5 text-primary" />
                          Ungroup
                        </Button>
                      )}
                    </div>
                  )}

                  {/* Quick Actions */}
                  <div className="flex items-center gap-1 border-t border-border/70 pt-2">
                    {!isRestOrHold && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 flex-1 gap-1 text-[11px]"
                        onClick={() =>
                          void strudelEngine.auditionToken(blk.token, layer)
                        }
                      >
                        <Play className="h-3 w-3 fill-current" />
                        Play
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 flex-1 gap-1 text-[11px]"
                      onClick={() =>
                        handleDuplicateSelectedBlocks(sec.id, activeTargets)
                      }
                    >
                      <Copy className="h-3 w-3" />
                      Dup
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 flex-1 gap-1 text-[11px] hover:text-destructive"
                      onClick={() => handleRemoveBlocks(sec.id, activeTargets)}
                    >
                      <Trash2 className="h-3 w-3" />
                      Del
                    </Button>
                  </div>
                </div>
              );
            })()}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
