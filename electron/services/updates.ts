import type { AppUpdater } from "electron-updater";
import { prerelease } from "semver";

export type UpdateChannel = "stable" | "nightly";
export type UpdateState = {
  channel: UpdateChannel;
  version: string;
  status: "disabled" | "idle" | "checking" | "current" | "downloading" | "ready" | "manual" | "error" | "installing";
  target?: string;
  percent?: number;
  message?: string;
};

const releases = "https://github.com/LeFelps/castrum-ws/releases";
export function releasePage(channel: UpdateChannel) {
  return channel === "nightly" ? releases + "/tag/nightly" : releases + "/latest";
}

type Updater = Pick<AppUpdater, "setFeedURL" | "checkForUpdates" | "downloadUpdate" |
  "allowPrerelease" | "allowDowngrade" | "autoDownload" | "autoInstallOnAppQuit" |
  "disableDifferentialDownload" | "on" | "quitAndInstall">;

export class Updates {
  state: UpdateState;

  constructor(
    private updater: Updater,
    version: string,
    channel: UpdateChannel,
    enabled: boolean,
    private manual: boolean,
    private notify: (state: UpdateState) => void,
    private save: (channel: UpdateChannel) => void,
  ) {
    this.state = { version, channel, status: enabled ? "idle" : "disabled" };
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.disableDifferentialDownload = true;
    updater.on("download-progress", ({ percent }) => {
      if (this.state.status === "downloading") {
        this.update("downloading", { target: this.state.target, percent: Math.floor(percent) });
      }
    });
    updater.on("error", (error) => {
      console.warn("Update failed", error.message);
      if (this.state.status === "installing") this.update("error", { message: "Installation failed." });
    });
  }

  private update(status: UpdateState["status"], details: Partial<UpdateState> = {}) {
    const { version, channel } = this.state;
    this.state = { version, channel, status, ...details };
    this.notify(this.state);
  }

  async check(channel = this.state.channel) {
    const { status, version } = this.state;
    if (channel !== "stable" && channel !== "nightly") return;
    if (["checking", "downloading", "installing"].includes(status)) return;
    if (channel !== this.state.channel) {
      try {
        this.save(channel);
      } catch {
        this.update(status, { ...this.state, message: "Could not save update channel." });
        return;
      }
      this.update(status === "disabled" ? "disabled" : "idle", { channel });
    }
    if (this.state.status === "disabled" || this.state.status === "ready") return;
    this.update("checking");
    try {
      const nightly = channel === "nightly";
      const path = nightly ? "download/nightly" : "latest/download";
      this.updater.setFeedURL({ provider: "generic", url: releases + "/" + path + "/" });
      this.updater.allowPrerelease = nightly;
      // Only allow a rollback when leaving a nightly build for stable.
      this.updater.allowDowngrade = !nightly && prerelease(version)?.[0] === "nightly";
      const result = await this.updater.checkForUpdates();
      if (!result) throw new Error("Updater unavailable");
      const target = result.updateInfo.version;
      const label = prerelease(target);
      if (nightly ? label?.[0] !== "nightly" : label !== null) throw new Error("Wrong channel");
      if (!result.isUpdateAvailable) return this.update("current");
      if (this.manual) return this.update("manual", { target });
      this.update("downloading", { target, percent: 0 });
      await this.updater.downloadUpdate();
      this.update("ready", { target });
    } catch (error) {
      console.warn("Update check or download failed", error);
      this.update("error", { message: "Update unavailable. Try again later." });
    }
  }

  install() {
    if (this.state.status !== "ready") return;
    this.update("installing");
    this.updater.quitAndInstall();
  }
}
