import { EventEmitter } from "node:events";
import type { AppUpdater } from "electron-updater";
import { describe, expect, it, vi } from "vitest";
import { Updates, type UpdateState } from "../electron/services/updates";

function setup(version = "0.1.0", manual = false, enabled = true) {
  const updater = Object.assign(new EventEmitter(), {
    setFeedURL: vi.fn(),
    checkForUpdates: vi.fn(async () => ({
      isUpdateAvailable: true, updateInfo: { version: "0.1.1" },
    })),
    downloadUpdate: vi.fn(async () => ["file"]),
    quitAndInstall: vi.fn(),
  });
  const save = vi.fn();
  const states: UpdateState[] = [];
  const updates = new Updates(updater as unknown as AppUpdater, version, "stable",
    enabled, manual, state => states.push(state), save);
  return { updates, updater, save, states };
}

describe("desktop updates", () => {
  it("downloads stable builds but waits for an explicit restart", async () => {
    const { updates, updater, states } = setup();
    updates.install();
    updater.downloadUpdate.mockImplementationOnce(async () => {
      updater.emit("download-progress", { percent: 41.1 });
      return ["file"];
    });
    await updates.check();
    expect(updater).toMatchObject({ autoInstallOnAppQuit: false, allowDowngrade: false });
    expect(states.map(s => s.status)).toEqual(["checking", "downloading", "downloading", "ready"]);
    expect(states[2].percent).toBe(41);
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    updates.install();
    updates.install();
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1);
  });

  it("persists nightly, uses an isolated feed and ignores concurrent checks", async () => {
    const { updates, updater, save } = setup();
    updater.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: true, updateInfo: { version: "0.1.1-nightly.3" },
    });
    await Promise.all([updates.check("nightly"), updates.check("stable")]);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("nightly");
    expect(updater.setFeedURL).toHaveBeenCalledWith(expect.objectContaining({
      url: "https://github.com/LeFelps/castrum-ws/releases/download/nightly/",
    }));
    expect(updates.state.status).toBe("ready");
    updater.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: false, updateInfo: { version: "0.1.0" },
    });
    await updates.check("stable");
    updates.install();
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    expect(updates.state.status).toBe("current");
  });

  it("rejects prereleases from the stable feed and recovers from errors", async () => {
    const { updates, updater } = setup();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      updater.checkForUpdates.mockResolvedValueOnce({
        isUpdateAvailable: true, updateInfo: { version: "0.1.1-nightly.1" },
      });
      await updates.check();
      expect(updater.downloadUpdate).not.toHaveBeenCalled();
      expect(updates.state.status).toBe("error");
      updater.downloadUpdate.mockRejectedValueOnce(new Error("offline"));
      await updates.check();
      expect(updates.state.status).toBe("error");
      await updates.check();
      expect(updates.state.status).toBe("ready");
    } finally {
      warn.mockRestore();
    }
  });

  it("allows returning to stable from nightly and offers a manual macOS download", async () => {
    const { updates, updater } = setup("0.1.2-nightly.7", true);
    await updates.check();
    expect(updater).toMatchObject({ allowDowngrade: true });
    expect(updates.state.status).toBe("manual");
    expect(updater.downloadUpdate).not.toHaveBeenCalled();
  });

  it("does not contact a feed in development", async () => {
    const { updates, updater } = setup("0.1.0", false, false);
    await updates.check("nightly");
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
    expect(updates.state).toMatchObject({ channel: "nightly", status: "disabled" });
  });
});
