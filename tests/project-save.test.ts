import { afterEach, expect, it, vi } from "vitest";
import { castrumApi } from "@/bridge/castrum-api";
import { useProjectStore } from "@/stores/project-store";
import { createDefaultProject } from "@/types/project";
import { createDefaultTrack } from "@/types/track";

const state = useProjectStore.getState;

function setup(versioned: boolean) {
  const save = vi.spyOn(castrumApi, "saveTrack").mockImplementation(async (_, track) => track);
  const commit = vi.spyOn(castrumApi, "commitProject").mockResolvedValue({ branch: "main" });
  useProjectStore.setState({
    project: createDefaultProject("Test"),
    projectDir: "/test",
    git: versioned ? { branch: "main" } : undefined,
    tracks: [createDefaultTrack("a", "A"), createDefaultTrack("b", "B")],
    dirtyTrackIds: new Set(["a", "b"]),
  });
  return { save, commit };
}

afterEach(() => {
  vi.restoreAllMocks();
  useProjectStore.setState(useProjectStore.getInitialState(), true);
});

it("keeps ordinary single-track saves independent", async () => {
  const { save, commit } = setup(false);
  await state().saveTrack("a");
  expect(save).toHaveBeenCalledTimes(1);
  expect(commit).not.toHaveBeenCalled();
  expect(state().dirtyTrackIds).toEqual(new Set(["b"]));
});

it("commits the whole project once and retains edits made during the save", async () => {
  const { save, commit } = setup(true);
  const saving = state().saveTrack("a");
  state().updateTrackLocal("a", (track) => ({ ...track, bpm: 150 }));
  await saving;
  expect(save).toHaveBeenCalledTimes(2);
  expect(commit).toHaveBeenCalledTimes(1);
  expect(state().tracks[0].bpm).toBe(150);
  expect(state().dirtyTrackIds).toEqual(new Set(["a"]));
});

it("allows retry after the local files were saved but the commit failed", async () => {
  const { save, commit } = setup(true);
  commit.mockRejectedValueOnce(new Error("staged changes"));
  await state().saveAllDirty();
  expect(state().saveError).toContain("staged changes");
  expect(state().dirtyTrackIds.size).toBe(0);
  await state().saveAllDirty();
  expect(commit).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledTimes(2);
  expect(state().saveError).toBeNull();
});
