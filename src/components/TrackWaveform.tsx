import * as React from "react";
import { strudelEngine } from "@/audio/strudel-engine";

interface TrackWaveformProps {
  analyzerId: number;
  accentHex: string;
  isActive: boolean;
}

export const TrackWaveform = React.memo(function TrackWaveform({
  analyzerId,
  accentHex,
  isActive,
}: TrackWaveformProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Subtle center baseline
      ctx.strokeStyle = "rgba(235, 227, 214, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const data = isActive ? strudelEngine.getLayerWaveform(analyzerId) : null;
      if (data && data.length > 0) {
        ctx.strokeStyle = accentHex;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const step = Math.max(1, Math.floor(data.length / w));
        for (let x = 0; x < w; x++) {
          const sample = data[Math.min(data.length - 1, x * step)] ?? 0;
          const y = h / 2 + sample * (h * 0.42);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      if (isActive) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [analyzerId, accentHex, isActive]);

  return (
    <canvas
      ref={canvasRef}
      width={112}
      height={26}
      className="h-[26px] w-[112px] shrink-0 rounded bg-background/50"
    />
  );
});
