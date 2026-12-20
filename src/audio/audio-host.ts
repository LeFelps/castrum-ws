import type { AudioCommand, AudioEvent } from "@/audio/audio-protocol";
import { LocalStrudelEngine } from "@/audio/strudel-engine-local";

const engine = new LocalStrudelEngine();

let uiPort: MessagePort | null = null;
let telemetryTimerId: number | null = null;

function postEvent(msg: AudioEvent): void {
  if (!uiPort) return;
  try {
    uiPort.postMessage(msg);
  } catch {
    // Port closed during reload
  }
}

function downsampleWaveform(src: Float32Array, targetLen = 128): Float32Array {
  if (src.length <= targetLen) {
    return new Float32Array(src);
  }
  const out = new Float32Array(targetLen);
  const step = src.length / targetLen;
  for (let i = 0; i < targetLen; i++) {
    out[i] = src[Math.floor(i * step)] ?? 0;
  }
  return out;
}

function startTelemetryLoop(): void {
  if (telemetryTimerId !== null) return;
  telemetryTimerId = window.setInterval(() => {
    if (!uiPort) return;
    const snap = engine.getSnapshot();
    if (snap.mode === "stopped") {
      stopTelemetryLoop();
      return;
    }
    const telemetry = engine.getTelemetry();
    const cps = engine.getActiveBpm() / 60 / 4;
    const waveforms: Record<number, Float32Array> = {};
    const activeIds =
      snap.activeLayerIndices.length > 0
        ? snap.activeLayerIndices.map((idx) => idx + 1)
        : Array.from({ length: engine.getActiveLayerCount() }, (_, i) => i + 1);
    for (const id of activeIds) {
      const data = engine.getLayerWaveform(id);
      if (data && data.length > 0) {
        waveforms[id] = downsampleWaveform(data, 128);
      }
    }
    postEvent({
      type: "telemetry",
      telemetry,
      cps,
      waveforms,
    });
  }, 33);
}

function stopTelemetryLoop(): void {
  if (telemetryTimerId !== null) {
    window.clearInterval(telemetryTimerId);
    telemetryTimerId = null;
  }
}

engine.subscribe((snapshot) => {
  postEvent({
    type: "snapshot",
    snapshot,
    previewLayer: engine.getPreviewLayer(),
  });
  if (snapshot.mode !== "stopped") {
    startTelemetryLoop();
  } else {
    stopTelemetryLoop();
  }
});

async function handleCommand(cmd: AudioCommand): Promise<void> {
  switch (cmd.type) {
    case "ensureInitialized":
      await engine.ensureInitialized();
      break;
    case "syncProjectSamples":
      await engine.syncProjectSamples(cmd.manifest);
      break;
    case "setMonitorVolume":
      engine.setMonitorVolume(cmd.vol);
      break;
    case "applyMasterBusConfig":
      engine.applyMasterBusConfig(cmd.config);
      break;
    case "setLoopRange":
      engine.setLoopRange(cmd.range);
      break;
    case "stop":
      engine.stop();
      break;
    case "playTrack":
      await engine.playTrack(cmd.track);
      break;
    case "playSolo":
      await engine.playSolo(cmd.track, cmd.layerIndex);
      break;
    case "playCustomLayers":
      await engine.playCustomLayers(cmd.track, cmd.layerIndices);
      break;
    case "playSectionPreview":
      await engine.playSectionPreview(
        cmd.track,
        cmd.layerIndex,
        cmd.section,
        cmd.allSections
      );
      break;
    case "playCumulative":
      await engine.playCumulative(cmd.track, cmd.upToIndex);
      break;
    case "setAdaptiveIntensity":
      await engine.setAdaptiveIntensity(cmd.track, cmd.intensityPct);
      break;
    case "playEscalation":
      await engine.playEscalation(cmd.track);
      break;
    case "syncTrackEdits":
      engine.syncTrackEdits(cmd.track);
      break;
    case "auditionToken":
      await engine.auditionToken(cmd.token, cmd.layer);
      break;
  }
}

function attachPort(port: MessagePort): void {
  if (uiPort) {
    try {
      uiPort.close();
    } catch {
      // Ignore
    }
  }
  uiPort = port;
  uiPort.onmessage = (event: MessageEvent<AudioCommand>) => {
    const cmd = event.data;
    if (!cmd || typeof cmd !== "object") return;
    void handleCommand(cmd).catch((err) => {
      console.error("[AudioHost] Command failed:", cmd.type, err);
    });
  };
  uiPort.start();

  // Immediately push current state to newly connected UI window
  const snap = engine.getSnapshot();
  postEvent({
    type: "snapshot",
    snapshot: snap,
    previewLayer: engine.getPreviewLayer(),
  });
  if (snap.mode !== "stopped") {
    startTelemetryLoop();
  }
}

window.addEventListener("message", (event) => {
  if (event.data === "castrum:audio-port" && event.ports[0]) {
    attachPort(event.ports[0]);
  }
});

// Pre-warm audio engine in background so first Play is instant
void engine.ensureInitialized().catch(() => {
  // Will retry on first user playback command
});
