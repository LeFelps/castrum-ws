import { create } from "zustand";
import { useProjectStore } from "@/stores/project-store";
import type { TrackDocument } from "@/types/track";

const MAX_HISTORY = 60;

interface TrackHistoryState {
  activeTrackId: string | null;
  past: TrackDocument[];
  future: TrackDocument[];
  /** Snapshot captured at the start of a continuous knob/slider drag */
  pendingDragBase: TrackDocument | null;

  resetForTrack: (trackId: string | null) => void;
  clearHistory: () => void;
  /** Immediate discrete edit (pushes previous state onto undo stack) */
  commitEdit: (trackId: string, updater: (t: TrackDocument) => TrackDocument) => void;
  /** Continuous knob/slider drag preview (coalesced into 1 undo entry on commitPreview) */
  previewEdit: (trackId: string, updater: (t: TrackDocument) => TrackDocument) => void;
  commitPreview: () => void;
  undo: () => void;
  redo: () => void;
}

export const useTrackHistoryStore = create<TrackHistoryState>((set, get) => ({
  activeTrackId: null,
  past: [],
  future: [],
  pendingDragBase: null,

  resetForTrack: (trackId) => {
    if (get().activeTrackId === trackId) return;
    set({
      activeTrackId: trackId,
      past: [],
      future: [],
      pendingDragBase: null,
    });
  },

  clearHistory: () => {
    set({
      past: [],
      future: [],
      pendingDragBase: null,
    });
  },

  commitEdit: (trackId, updater) => {
    const projectStore = useProjectStore.getState();
    const current = projectStore.tracks.find((t) => t.id === trackId);
    if (!current) return;

    const { activeTrackId, past } = get();
    const basePast = activeTrackId === trackId ? past : [];
    const nextPast = [...basePast, structuredClone(current)].slice(-MAX_HISTORY);

    projectStore.updateTrackLocal(trackId, updater);
    set({
      activeTrackId: trackId,
      past: nextPast,
      future: [],
      pendingDragBase: null,
    });
  },

  previewEdit: (trackId, updater) => {
    const projectStore = useProjectStore.getState();
    const current = projectStore.tracks.find((t) => t.id === trackId);
    if (!current) return;

    const state = get();
    const pendingDragBase =
      state.activeTrackId === trackId && state.pendingDragBase
        ? state.pendingDragBase
        : structuredClone(current);

    projectStore.updateTrackLocal(trackId, updater);
    set({
      activeTrackId: trackId,
      pendingDragBase,
    });
  },

  commitPreview: () => {
    const { pendingDragBase, past } = get();
    if (!pendingDragBase) return;
    set({
      past: [...past, pendingDragBase].slice(-MAX_HISTORY),
      future: [],
      pendingDragBase: null,
    });
  },

  undo: () => {
    const { activeTrackId, past, future } = get();
    if (!activeTrackId || past.length === 0) return;

    const projectStore = useProjectStore.getState();
    const current = projectStore.tracks.find((t) => t.id === activeTrackId);
    if (!current) return;

    const previous = past[past.length - 1];
    projectStore.updateTrackLocal(activeTrackId, () => structuredClone(previous));
    set({
      past: past.slice(0, -1),
      future: [structuredClone(current), ...future].slice(0, MAX_HISTORY),
      pendingDragBase: null,
    });
  },

  redo: () => {
    const { activeTrackId, past, future } = get();
    if (!activeTrackId || future.length === 0) return;

    const projectStore = useProjectStore.getState();
    const current = projectStore.tracks.find((t) => t.id === activeTrackId);
    if (!current) return;

    const next = future[0];
    projectStore.updateTrackLocal(activeTrackId, () => structuredClone(next));
    set({
      past: [...past, structuredClone(current)].slice(-MAX_HISTORY),
      future: future.slice(1),
      pendingDragBase: null,
    });
  },
}));
