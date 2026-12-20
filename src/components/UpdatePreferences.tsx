import type { UpdateState } from "../../electron/services/updates";
import { castrumApi } from "@/bridge/castrum-api";
import { cn } from "@/lib/utils";

export function UpdatePreferences({ state, onInstall }: {
  state: UpdateState;
  onInstall: () => void;
}) {
  const { channel, status, version, target, percent } = state;
  const busy = ["checking", "downloading", "installing"].includes(status);
  const labels = {
    disabled: "Updates require an installed desktop build.",
    idle: "Checks automatically every six hours.",
    current: "You’re up to date.",
    checking: "Checking for updates…",
    downloading: `Downloading v${target} · ${percent}%`,
    ready: `v${target} is ready to install.`,
    manual: `v${target} is available on GitHub.`,
    installing: "Restarting…",
    error: "Update failed.",
  };
  return (
    <div className="mt-1 space-y-2 border-t border-border px-2.5 py-2 text-[11.5px]">
      <div className="flex justify-between">
        <span className="font-medium">Updates</span>
        <span className="text-muted-foreground">v{version}</span>
      </div>
      <div role="group" aria-label="Update channel" className="flex rounded-md bg-background p-0.5">
        {(["stable", "nightly"] as const).map((option) => (
          <button
            key={option}
            type="button"
            disabled={busy}
            aria-pressed={channel === option}
            onClick={() => void castrumApi.checkUpdates(option)}
            className={cn("flex-1 rounded py-1 capitalize disabled:opacity-60",
              channel === option ? "bg-primary text-primary-foreground" : "hover:bg-accent")}
          >{option}</button>
        ))}
      </div>
      <p className="text-muted-foreground leading-relaxed">
        {channel === "nightly" ? "Early builds may be unstable." : "Recommended for everyday use."}
      </p>
      <p role="status" className="whitespace-normal">{state.message ?? labels[status]}</p>
      {status === "downloading" && (
        <progress className="block h-1 w-full" aria-label="Update download" value={percent} max={100} />
      )}
      {!busy && status !== "disabled" && (
        <button
          type="button"
          className="w-full rounded-md border border-border py-1.5 hover:bg-accent"
          onClick={() => {
            if (status === "ready") onInstall();
            else if (status === "manual") void castrumApi.installUpdate();
            else void castrumApi.checkUpdates();
          }}
        >
          {status === "ready" ? "Restart and install" :
            status === "manual" ? "Download for macOS" : "Check for updates"}
        </button>
      )}
    </div>
  );
}
