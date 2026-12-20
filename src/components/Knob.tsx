import * as React from "react";
import { InfoHover } from "@/components/InfoHover";
import type { HelpDocKey } from "@/data/help-docs";
import { cn } from "@/lib/utils";

interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  logarithmic?: boolean;
  bipolar?: boolean;
  accentHex?: string;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
  /** Optional commit hook fired once on pointer-up / double-click / wheel for coalesced Undo/Redo */
  onCommit?: (val: number) => void;
  docKey: HelpDocKey;
  disabled?: boolean;
  size?: number;
}

function toNormalized(
  value: number,
  min: number,
  max: number,
  logarithmic?: boolean
): number {
  const clamped = Math.max(min, Math.min(max, value));
  if (logarithmic && min > 0) {
    const ratio = Math.log(clamped / min) / Math.log(max / min);
    return Math.max(0, Math.min(1, ratio));
  }
  return (clamped - min) / (max - min);
}

function fromNormalized(
  norm: number,
  min: number,
  max: number,
  step?: number,
  logarithmic?: boolean
): number {
  const n = Math.max(0, Math.min(1, norm));
  let val =
    logarithmic && min > 0
      ? min * Math.pow(max / min, n)
      : min + n * (max - min);
  if (step && step > 0) {
    val = Math.round(val / step) * step;
  }
  return Math.max(min, Math.min(max, Number(val.toFixed(4))));
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const diff = Math.abs(endAngle - startAngle);
  const largeArcFlag = diff > 180 ? 1 : 0;
  const sweepFlag = endAngle >= startAngle ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} ${sweepFlag} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function Knob({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  logarithmic = false,
  bipolar = false,
  accentHex = "#a3b899",
  formatValue,
  onChange,
  onCommit,
  docKey,
  disabled = false,
  size = 46,
}: KnobProps) {
  const [dragging, setDragging] = React.useState(false);
  const dragStartRef = React.useRef<{ y: number; startNorm: number } | null>(
    null
  );
  const latestValRef = React.useRef(value);
  latestValRef.current = value;

  const norm = toNormalized(value, min, max, logarithmic);
  const minAngle = -135;
  const maxAngle = 135;
  const currentAngle = minAngle + norm * (maxAngle - minAngle);

  const cx = size / 2;
  const cy = size / 2;
  const trackR = size * 0.39;
  const dialR = size * 0.28;

  const pointerPos = polarToCartesian(cx, cy, dialR - 3, currentAngle);
  const trackPath = describeArc(cx, cy, trackR, minAngle, maxAngle);

  let activePath = "";
  if (bipolar) {
    if (Math.abs(currentAngle) > 1.5) {
      activePath = describeArc(cx, cy, trackR, 0, currentAngle);
    }
  } else if (norm > 0.008) {
    activePath = describeArc(cx, cy, trackR, minAngle, currentAngle);
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { y: e.clientY, startNorm: norm };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging || !dragStartRef.current || disabled) return;
    const dy = dragStartRef.current.y - e.clientY;
    const sensitivity = e.shiftKey ? 340 : 150;
    const nextNorm = Math.max(
      0,
      Math.min(1, dragStartRef.current.startNorm + dy / sensitivity)
    );
    const nextVal = fromNormalized(nextNorm, min, max, step, logarithmic);
    latestValRef.current = nextVal;
    onChange(nextVal);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    setDragging(false);
    dragStartRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
    onCommit?.(latestValRef.current);
  };

  const handleWheel = (e: React.WheelEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.035 : -0.035;
    const nextNorm = Math.max(0, Math.min(1, norm + delta));
    const nextVal = fromNormalized(nextNorm, min, max, step, logarithmic);
    onChange(nextVal);
    onCommit?.(nextVal);
  };

  const handleDoubleClick = () => {
    if (disabled || defaultValue === undefined) return;
    onChange(defaultValue);
    onCommit?.(defaultValue);
  };

  const display = formatValue ? formatValue(value) : String(value);

  return (
    <InfoHover docKey={docKey} side="top">
      <div
        className={cn(
          "flex flex-col items-center gap-1 select-none",
          disabled && "opacity-40 pointer-events-none"
        )}
      >
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          onDoubleClick={handleDoubleClick}
          className={cn(
            "relative flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring cursor-ns-resize transition-transform",
            dragging && "scale-105"
          )}
          style={{ width: size, height: size }}
          aria-label={`${label}: ${display}`}
        >
          <svg width={size} height={size} className="overflow-visible">
            <path
              d={trackPath}
              fill="none"
              stroke="rgba(235, 227, 214, 0.14)"
              strokeWidth={3.2}
              strokeLinecap="round"
            />
            {activePath && (
              <path
                d={activePath}
                fill="none"
                stroke={accentHex}
                strokeWidth={3.4}
                strokeLinecap="round"
              />
            )}
            <circle
              cx={cx}
              cy={cy}
              r={dialR}
              fill="oklch(0.24 0.015 56)"
              stroke={dragging ? accentHex : "rgba(235, 227, 214, 0.18)"}
              strokeWidth={1.3}
            />
            <circle cx={pointerPos.x} cy={pointerPos.y} r={2.2} fill={accentHex} />
          </svg>
        </button>
        <div className="flex flex-col items-center leading-none">
          <span className="text-[10px] font-medium text-muted-foreground tracking-wide">
            {label}
          </span>
          <span className="mt-0.5 font-mono text-[10px] text-foreground/90">
            {display}
          </span>
        </div>
      </div>
    </InfoHover>
  );
}
