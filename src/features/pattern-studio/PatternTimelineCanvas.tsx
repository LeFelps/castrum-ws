import * as React from "react";
import { ACCENT_COLORS } from "@/data/instruments";
import {
  computeFullLoopBars,
  simulateTimelineEvents,
} from "@/audio/pattern-builder/pattern-builder";
import { strudelEngine } from "@/audio/strudel-engine";
import type { TrackLayer } from "@/types/track";
import type { PatternSection, TimelineEvent } from "@/types/pattern-builder";

interface PatternTimelineCanvasProps {
  sections: PatternSection[];
  layer: TrackLayer;
  isPlaying: boolean;
  highlightedSectionId?: string | null;
}

const TIMELINE_HEIGHT = 82;

function rasterizeEvents(
  events: TimelineEvent[],
  cols: number,
  totalBars: number,
  layer: TrackLayer,
  highlightedSectionId?: string | null
) {
  const envPos = new Float32Array(cols);
  const envHighlight = new Float32Array(cols);
  const colAccent: (string | null)[] = new Array(cols).fill(null);

  const attackRatio =
    layer.mode === "drums"
      ? 0.04
      : Math.min(0.45, Math.max(0.03, layer.attack / 1.4));
  const tailFactor =
    layer.mode === "drums"
      ? 0.12 + layer.room * 0.16
      : 0.16 + Math.min(0.45, layer.release * 0.22 + layer.room * 0.18);
  const warmthFactor = Math.min(
    1,
    Math.max(0.18, Math.log(layer.lpf / 180) / Math.log(16000 / 180))
  );

  for (const ev of events) {
    const dur = Math.max(0.035, ev.end - ev.start);
    const visualLen = ev.isPercussive
      ? Math.min(dur * 0.82, 0.09 + (1 - ev.pitchNorm) * 0.09)
      : Math.min(dur * (0.85 + tailFactor), dur + 0.18);

    const cStart = Math.max(0, Math.floor((ev.start / totalBars) * cols));
    const cEnd = Math.min(
      cols - 1,
      Math.ceil(((ev.start + visualLen) / totalBars) * cols)
    );
    const evColor = ACCENT_COLORS[ev.accent].hex;
    const isHighlighted =
      highlightedSectionId && ev.sectionId === highlightedSectionId;

    for (let c = cStart; c <= cEnd; c++) {
      const barPos = (c / cols) * totalBars;
      const local = (barPos - ev.start) / Math.max(0.001, visualLen);
      if (local < 0 || local > 1) continue;

      let env = 0;
      if (ev.isPercussive) {
        env =
          local < 0.06
            ? local / 0.06
            : Math.pow(1 - (local - 0.06) / 0.94, 2.35);
      } else if (local < attackRatio) {
        env = local / attackRatio;
      } else {
        const decayT = (local - attackRatio) / Math.max(0.01, 1 - attackRatio);
        env = Math.pow(1 - decayT, 1.25);
      }

      const carrierFreq = 26 + ev.pitchNorm * 85 * warmthFactor;
      const waveRipple =
        0.62 + 0.38 * Math.abs(Math.sin(local * carrierFreq + ev.start * 31.7));

      const contrib = ev.energy * env * waveRipple;
      envPos[c] = Math.min(1.15, envPos[c] + contrib);
      if (isHighlighted) {
        envHighlight[c] = Math.min(1.15, envHighlight[c] + contrib);
      }
      if (!colAccent[c] || contrib > 0.35) {
        colAccent[c] = evColor;
      }
    }
  }

  return { envPos, envHighlight, colAccent };
}

export const PatternTimelineCanvas = React.memo(function PatternTimelineCanvas({
  sections,
  layer,
  isPlaying,
  highlightedSectionId,
}: PatternTimelineCanvasProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const staticCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const sizeRef = React.useRef<{ width: number; height: number }>({
    width: 0,
    height: TIMELINE_HEIGHT,
  });
  const [resizeTick, setResizeTick] = React.useState(0);
  const [staticVersion, setStaticVersion] = React.useState(0);

  const totalBars = React.useMemo(
    () => computeFullLoopBars(sections, layer),
    [sections, layer]
  );

  const accent = ACCENT_COLORS[layer.color];

  const activeEvents = React.useMemo(
    () => simulateTimelineEvents(sections, totalBars, layer),
    [sections, totalBars, layer]
  );

  // Measure synchronously before paint to prevent initial resize jump
  React.useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const nextW = Math.max(240, Math.floor(el.clientWidth));
      if (nextW !== sizeRef.current.width) {
        sizeRef.current = { width: nextW, height: TIMELINE_HEIGHT };
        setResizeTick((t) => t + 1);
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Pass 1: Render static waveform + ruler ONCE onto an offscreen canvas when pattern/size changes
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (sizeRef.current.width === 0) {
      sizeRef.current.width = Math.max(240, Math.floor(el.clientWidth));
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = sizeRef.current;
    if (width <= 0) return;

    if (!staticCanvasRef.current) {
      staticCanvasRef.current = document.createElement("canvas");
    }
    const off = staticCanvasRef.current;
    if (off.width !== width * dpr || off.height !== height * dpr) {
      off.width = width * dpr;
      off.height = height * dpr;
    }
    const ctx = off.getContext("2d");
    if (!ctx) return;

    const cols = 480;
    const raster = rasterizeEvents(
      activeEvents,
      cols,
      totalBars,
      layer,
      highlightedSectionId
    );

    const layerSpeed = (layer.halfTime ? 0.5 : 1) * layer.speed;
    const patternBarLen = Math.max(0.25, 1 / layerSpeed);
    const patternBarCount = Math.max(1, Math.round(totalBars / patternBarLen));

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const rulerH = 16;
    const waveTop = rulerH + 3;
    const waveH = height - waveTop - 4;
    const midY = waveTop + waveH / 2;
    const colW = width / cols;
    const maxHalfH = waveH * 0.45;
    const gainScale = Math.min(1, Math.max(0.4, layer.gain));

    // Top bar ruler
    ctx.fillStyle = "rgba(255, 248, 238, 0.03)";
    ctx.fillRect(0, 0, width, rulerH);
    ctx.strokeStyle = "rgba(235, 227, 214, 0.1)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, rulerH);
    ctx.lineTo(width, rulerH);
    ctx.stroke();

    // Ruler markers aligned directly to pattern bars
    ctx.font = "500 9px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textBaseline = "middle";
    const labelStep = patternBarCount > 20 ? 2 : 1;

    for (let pb = 0; pb <= patternBarCount; pb++) {
      const x = (pb / patternBarCount) * width;
      ctx.strokeStyle = "rgba(235, 227, 214, 0.16)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();

      if (pb < patternBarCount && pb % labelStep === 0) {
        ctx.fillStyle = "rgba(235, 227, 214, 0.74)";
        ctx.fillText(`B${pb + 1}`, x + 4, rulerH / 2);
      }

      if (pb < patternBarCount && width / patternBarCount >= 72) {
        for (let sub = 1; sub < 4; sub++) {
          const sx = ((pb + sub / 4) / patternBarCount) * width;
          ctx.strokeStyle = "rgba(235, 227, 214, 0.045)";
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(sx, rulerH);
          ctx.lineTo(sx, height);
          ctx.stroke();
        }
      }
    }

    // Silence / STOP gaps
    let silenceStart = -1;
    for (let c = 0; c <= cols; c++) {
      const isSilent = c < cols ? raster.envPos[c] < 0.035 : false;
      if (isSilent && silenceStart === -1) {
        silenceStart = c;
      } else if (!isSilent && silenceStart !== -1) {
        const spanCols = c - silenceStart;
        if (spanCols >= 4) {
          const sx = silenceStart * colW;
          const sw = spanCols * colW;
          ctx.fillStyle = "rgba(10, 8, 6, 0.48)";
          ctx.fillRect(sx, waveTop, sw, waveH);

          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = "rgba(166, 154, 139, 0.28)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx + 2, midY);
          ctx.lineTo(sx + sw - 2, midY);
          ctx.stroke();
          ctx.restore();
        }
        silenceStart = -1;
      }
    }

    // Center line
    ctx.strokeStyle = "rgba(235, 227, 214, 0.09)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    // Active layer wave
    for (let c = 0; c < cols; c++) {
      const amp = raster.envPos[c] * gainScale;
      if (amp < 0.035) continue;

      const barHalf = Math.max(1.5, Math.min(maxHalfH, amp * maxHalfH));
      const x = c * colW;
      const fillHex = raster.colAccent[c] ?? accent.hex;

      ctx.fillStyle = `${fillHex}42`;
      ctx.fillRect(x, midY - barHalf, Math.max(1.2, colW * 0.85), barHalf * 2);

      const coreHalf = barHalf * 0.68;
      ctx.fillStyle = fillHex;
      ctx.fillRect(x, midY - coreHalf, Math.max(1, colW * 0.72), coreHalf * 2);

      if (raster.envHighlight[c] > 0.04) {
        const hlHalf = Math.min(
          maxHalfH,
          raster.envHighlight[c] * gainScale * maxHalfH
        );
        ctx.fillStyle = "#f5efe6";
        ctx.fillRect(x, midY - hlHalf, Math.max(1, colW * 0.6), hlHalf * 2);
      }
    }

    ctx.restore();
    setStaticVersion((v) => v + 1);
  }, [accent.hex, activeEvents, highlightedSectionId, layer, resizeTick, totalBars]);

  // Pass 2: Lightweight 60fps composite — single bitmap blit + 1 vertical playhead line
  React.useEffect(() => {
    const canvas = canvasRef.current;
    const off = staticCanvasRef.current;
    if (!canvas || !off) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const rulerH = 16;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { width, height } = sizeRef.current;
      if (width <= 0) return;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(off, 0, 0);

      if (isPlaying) {
        const currentCycle = strudelEngine.getCurrentCycle();
        const normPos =
          (((currentCycle % totalBars) + totalBars) % totalBars) / totalBars;
        const px = normPos * width;

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.fillStyle = "rgba(235, 227, 214, 0.09)";
        ctx.fillRect(Math.max(0, px - 10), rulerH, 10, height - rulerH);

        ctx.strokeStyle = "#ebe3d6";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height);
        ctx.stroke();
        ctx.restore();

        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, totalBars, staticVersion]);

  return (
    <div ref={containerRef} className="relative h-[82px] w-full min-w-0 bg-[#14100d]">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
    </div>
  );
});
