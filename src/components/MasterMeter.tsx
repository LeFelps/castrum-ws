import * as React from "react";
import { strudelEngine } from "@/audio/strudel-engine";

interface MasterMeterProps {
  isPlaying: boolean;
  width?: number;
  height?: number;
}

export const MasterMeter = React.memo(function MasterMeter({
  isPlaying,
  width = 84,
  height = 18,
}: MasterMeterProps) {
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

      const reading = isPlaying
        ? strudelEngine.getTelemetry().masterMeter
        : { peakL: 0, peakR: 0, rmsL: 0, rmsR: 0, clipping: false };

      const barH = Math.floor((h - 4) / 2);
      const drawBar = (y: number, level: number) => {
        ctx.fillStyle = "rgba(235, 227, 214, 0.1)";
        ctx.fillRect(0, y, w, barH);
        const clamped = Math.max(0, Math.min(1, level));
        const fillW = Math.round(clamped * w);
        ctx.fillStyle =
          clamped > 0.94 ? "#d47e6a" : clamped > 0.78 ? "#d9be8b" : "#a3b899";
        ctx.fillRect(0, y, fillW, barH);
      };

      drawBar(1, reading.peakL);
      drawBar(barH + 3, reading.peakR);

      if (isPlaying) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      aria-label="Master stereo level meter"
      className="rounded bg-background/60"
    />
  );
});
