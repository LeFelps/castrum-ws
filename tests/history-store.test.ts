import { beforeEach, describe, expect, it } from "vitest";
import { useProjectStore } from "@/stores/project-store";
import { useTrackHistoryStore } from "@/stores/track-history-store";
import { createDefaultTrack } from "@/types/track";

describe("useTrackHistoryStore undo/redo and coalesced knob drags", () => {
  beforeEach(() => {
    const track = createDefaultTrack("t1", "Initial Title");
    useProjectStore.setState({
      tracks: [track],
      selectedTrackId: "t1",
      dirtyTrackIds: new Set(),
      trackRevisions: {},
    });
    useTrackHistoryStore.getState().resetForTrack(null);
    useTrackHistoryStore.getState().resetForTrack("t1");
  });

  it("supports discrete commitEdit, undo, and redo", () => {
    const history = useTrackHistoryStore.getState();
    history.commitEdit("t1", (t) => ({ ...t, title: "Renamed" }));
    expect(useProjectStore.getState().tracks[0].title).toBe("Renamed");

    useTrackHistoryStore.getState().undo();
    expect(useProjectStore.getState().tracks[0].title).toBe("Initial Title");

    useTrackHistoryStore.getState().redo();
    expect(useProjectStore.getState().tracks[0].title).toBe("Renamed");
  });

  it("coalesces continuous previewEdit knob drags into a single undo entry", () => {
    const h = useTrackHistoryStore.getState();
    h.previewEdit("t1", (t) => ({ ...t, bpm: 135 }));
    h.previewEdit("t1", (t) => ({ ...t, bpm: 140 }));
    h.previewEdit("t1", (t) => ({ ...t, bpm: 148 }));
    useTrackHistoryStore.getState().commitPreview();

    expect(useProjectStore.getState().tracks[0].bpm).toBe(148);
    expect(useTrackHistoryStore.getState().past).toHaveLength(1);

    useTrackHistoryStore.getState().undo();
    expect(useProjectStore.getState().tracks[0].bpm).toBe(132);
  });
});
