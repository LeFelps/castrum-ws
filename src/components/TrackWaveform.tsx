import * as React from "react";
import { ACCENT_COLORS } from "@/data/instruments";
import { strudelEngine } from "@/audio/strudel-engine";
import type { TrackLayer } from "@/types/track";
import { cn } from "@/lib/utils";

interface TrackWaveformProps {
  layer: TrackLayer;
  analyzerId: number;
  isActive: boolean;
  liveMultiplier: number; // 0..1
  className?: string;
}

export const TrackWaveform = React.memo(function TrackWaveform({
  layer,
  analyzerId,
  isActive,
  liveMultiplier,
  className,
}: TrackWaveformProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const sizeRef = React.useRef<{ width: number; height: number }>({
    width: 0,
    height: 54,
  });
  const [resizeTick, setResizeTick] = React.useState(0);
  const accent = ACCENT_COLORS[layer.color];

  // Measure synchronously before first paint so waveform renders crisp immediately without resizing
  React.useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const nextW = Math.max(120, Math.floor(el.clientWidth));
      if (nextW !== sizeRef.current.width) {
        sizeRef.current = { width: nextW, height: 54 };
        setResizeTick((t) => t + 1);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  React.useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const el = containerRef.current;
    if (!canvas || !el) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (sizeRef.current.width === 0) {
      sizeRef.current.width = Math.max(120, Math.floor(el.clientWidth));
    }

    let rafId = 0;
    let phase = 0;

    let seed = 17;
    for (let i = 0; i < layer.pattern.length; i++) {
      seed = (seed * 31 + layer.pattern.charCodeAt(i)) % 9973;
    }

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { width, height } = sizeRef.current;
      if (width <= 0) return;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const midY = height / 2;

      ctx.strokeStyle = "rgba(235, 227, 214, 0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      for (let g = 1; g < 8; g++) {
        const gx = (width / 8) * g;
        ctx.strokeStyle =
          g % 2 === 0
            ? "rgba(235, 227, 214, 0.06)"
            : "rgba(235, 227, 214, 0.025)";
        ctx.beginPath();
        ctx.moveTo(gx, 4);
        ctx.lineTo(gx, height - 4);
        ctx.stroke();
      }

      const liveData = isActive
        ? strudelEngine.getLayerWaveform(analyzerId)
        : null;

      let hasLiveSignal = false;
      if (liveData && liveData.length > 0) {
        let peak = 0;
        for (let i = 0; i < liveData.length; i += 4) {
          const abs = Math.abs(liveData[i]);
          if (abs > peak) peak = abs;
        }
        hasLiveSignal = peak > 0.0025;
      }

      if (hasLiveSignal && liveData) {
        let startIdx = 0;
        for (let i = 1; i < liveData.length / 2; i++) {
          if (liveData[i - 1] < 0 && liveData[i] >= 0) {
            startIdx = i;
            break;
          }
        }
        const sliceLen = Math.min(liveData.length - startIdx, 220);

        ctx.beginPath();
        ctx.moveTo(0, midY);
        for (let i = 0; i < sliceLen; i++) {
          const x = (i / Math.max(1, sliceLen - 1)) * width;
          const sample = Math.max(-1, Math.min(1, liveData[startIdx + i] * 2.1));
          const y = midY - sample * (height * 0.42);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, midY);
        ctx.closePath();
        ctx.fillStyle = accent.softBg;
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < sliceLen; i++) {
          const x = (i / Math.max(1, sliceLen - 1)) * width;
          const sample = Math.max(-1, Math.min(1, liveData[startIdx + i] * 2.1));
          const y = midY - sample * (height * 0.42);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = accent.hex;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (isActive) {
        // Playing, currently in a pause/silence -> crisp flat straight line only
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(width, midY);
        ctx.strokeStyle = accent.hex;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.75;
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (layer.pattern.trim().length === 0) {
        // Empty layer while stopped -> clean muted straight line
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(width, midY);
        ctx.strokeStyle = "rgba(235, 227, 214, 0.22)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        phase += 0;
        const warmth = Math.min(
          1,
          Math.log(layer.lpf / 180) / Math.log(16000 / 180)
        );
        const ampScale =
          (layer.enabled ? 1 : 0.2) *
          Math.min(1, layer.gain / 1.1) *
          0.55;

        const bars = 64;
        const barW = width / bars;

        for (let i = 0; i < bars; i++) {
          const t = i / bars;
          const rhythmicEnv =
            layer.mode === "drums"
              ? Math.pow(
                  Math.abs(Math.sin(t * Math.PI * 8 + (seed % 7))),
                  1.9
                ) *
                  0.8 +
                0.2
              : 0.45 +
                0.55 *
                  Math.abs(
                    Math.sin(t * Math.PI * (2 + (seed % 4)) + phase * 0.6)
                  );
          const harmonic =
            Math.sin(t * Math.PI * (6 + warmth * 12) + phase) * 0.35 + 0.65;
          const barH = Math.max(
            3,
            rhythmicEnv * harmonic * ampScale * (height * 0.78)
          );

          ctx.fillStyle = layer.enabled
            ? `${accent.hex}66`
            : "rgba(235, 227, 214, 0.14)";

          const x = i * barW + barW * 0.22;
          const w = Math.max(1.5, barW * 0.54);
          ctx.beginPath();
          ctx.roundRect(x, midY - barH / 2, w, barH, 2);
          ctx.fill();
        }
      }

      ctx.restore();

      // Only animate while actively playing — zero idle CPU usage!
      if (isActive) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    accent.hex,
    accent.softBg,
    analyzerId,
    isActive,
    layer.enabled,
    layer.gain,
    layer.lpf,
    layer.mode,
    layer.pattern,
    liveMultiplier,
    resizeTick,
  ]);

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative h-[54px] w-full min-w-0 overflow-hidden rounded-lg border bg-background/80 transition-colors",
        isActive ? "border-border" : "border-border/60",
        className
      )}
      style={isActive ? { borderColor: accent.border } : undefined}
    >
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
      {isActive && (
        <div className="pointer-events-none absolute right-2 top-1.5">
          <span
            className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-medium tabular-nums"
            style={{
              backgroundColor: accent.softBg,
              color: accent.text,
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full animate-pulse"
              style={{ backgroundColor: accent.hex }}
            />
            {Math.round(liveMultiplier * 100)}%
          </span>
        </div>
      )}
    </div>
  );
});
