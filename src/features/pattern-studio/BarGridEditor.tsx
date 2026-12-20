import * as React from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { Columns2, Merge, Trash2 } from "lucide-react";
import {
  compileDivisionsToMini,
  createBarDivisions,
  createBlockFromToken,
  mergeDivisions,
  parseMiniToSections,
  setDivisionSteps,
  splitDivision,
  splitTopLevelTokens,
} from "@/audio/pattern-builder/grid-compiler";
import { ACCENT_COLORS } from "@/data/instruments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  BarDivision,
  PatternBlock,
  PatternSection,
} from "@/types/pattern-builder";

const LOCAL_DENSITY_OPTIONS = [1, 2, 3, 4, 6, 8];

interface GridSlotCellProps {
  sectionId: string;
  divIndex: number;
  slotIndex: number;
  block: PatternBlock | null;
  onPaint: () => void;
  onClear: () => void;
  onExtendHold?: () => void;
  canExtendHold?: boolean;
}

function GridSlotCell({
  sectionId,
  divIndex,
  slotIndex,
  block,
  onPaint,
  onClear,
  onExtendHold,
  canExtendHold,
}: GridSlotCellProps) {
  const slotId = `slot:${sectionId}:${divIndex}:${slotIndex}`;
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: slotId,
    data: { type: "slot", sectionId, divIndex, slotIndex },
  });

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    transform,
    isDragging,
  } = useDraggable({
    id: `node:${sectionId}:${divIndex}:${slotIndex}`,
    disabled: !block,
    data: { type: "slot-node", sectionId, divIndex, slotIndex, block },
  });

  const accent = block ? ACCENT_COLORS[block.accent] : null;
  const dragStyle: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div
      ref={setDropRef}
      onClick={(e) => {
        e.stopPropagation();
        onPaint();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClear();
      }}
      className={`group relative flex h-12 min-w-[38px] flex-1 cursor-pointer items-center justify-center rounded-md border transition-colors ${
        isOver
          ? "border-primary bg-primary/20"
          : block
            ? "border-border bg-card"
            : "border-dashed border-border/55 bg-background/35 hover:border-primary/45 hover:bg-background/60"
      }`}
      title={
        block
          ? `${block.label} (${block.token}) — click to replace with brush, right-click to clear, drag to move`
          : "Empty step (implicit rest) — left-click to assign active brush"
      }
    >
      {block ? (
        <div
          ref={setDragRef}
          style={{
            ...dragStyle,
            backgroundColor: accent?.softBg,
            borderColor: accent?.border,
          }}
          {...attributes}
          {...listeners}
          className="flex h-full w-full flex-col items-center justify-center rounded-md border px-1 text-center select-none"
        >
          <span
            className="truncate text-[11px] font-semibold leading-tight"
            style={{ color: accent?.text }}
          >
            {block.label}
          </span>
          {canExtendHold && onExtendHold && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onExtendHold();
              }}
              title="Extend hold (_) into next empty slot"
              className="mt-0.5 rounded bg-background/70 px-1 text-[9px] text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
            >
              +hold
            </button>
          )}
        </div>
      ) : (
        <span className="text-[10px] text-muted-foreground/30 select-none">·</span>
      )}
    </div>
  );
}

interface BarGridEditorProps {
  section: PatternSection;
  mode: "notes" | "drums";
  onChangeSection: (next: PatternSection) => void;
  onPaintSlot: (divIndex: number, slotIndex: number) => void;
  onClearSlot: (divIndex: number, slotIndex: number) => void;
  onExtendHoldSlot: (divIndex: number, slotIndex: number) => void;
  onDeleteSection?: () => void;
}

export function BarGridEditor({
  section,
  mode,
  onChangeSection,
  onPaintSlot,
  onClearSlot,
  onExtendHoldSlot,
  onDeleteSection,
}: BarGridEditorProps) {
  const divisions: BarDivision[] =
    section.divisions && section.divisions.length > 0
      ? section.divisions
      : createBarDivisions(4, 1);

  const isFreeform = section.editorMode === "freeform";
  const [freeformDraft, setFreeformDraft] = React.useState(() =>
    section.blocks.map((b) => b.token).join(" ")
  );

  const switchToFreeform = () => {
    const mini =
      section.divisions && section.divisions.length > 0
        ? compileDivisionsToMini(section.divisions)
        : section.blocks.map((b) => b.token).join(" ");
    const tokens = splitTopLevelTokens(mini, "space");
    setFreeformDraft(mini);
    onChangeSection({
      ...section,
      editorMode: "freeform",
      blocks: tokens.map((t) => createBlockFromToken(t, mode)),
    });
  };

  const switchToGrid = () => {
    const parsed = parseMiniToSections(freeformDraft, mode);
    const nextDivisions =
      parsed[0]?.divisions && parsed[0].divisions.length > 0
        ? parsed[0].divisions
        : createBarDivisions(4, 1);
    onChangeSection({
      ...section,
      editorMode: "grid",
      divisions: nextDivisions,
    });
  };

  const applyUniformDensity = (totalSteps: number) => {
    const divCount = totalSteps === 12 ? 3 : 4;
    const perDiv = Math.max(1, Math.round(totalSteps / divCount));
    onChangeSection({
      ...section,
      editorMode: "grid",
      divisions: createBarDivisions(divCount, perDiv),
    });
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card/85 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Input
            value={section.name}
            onChange={(e) => onChangeSection({ ...section, name: e.target.value })}
            className="h-7 w-32 text-xs font-semibold"
          />

          <div className="flex items-center gap-1 rounded-md border border-border/70 bg-background/50 p-0.5 text-[10px]">
            <button
              type="button"
              onClick={switchToGrid}
              className={`rounded px-2 py-0.5 ${
                !isFreeform ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              Grid Slots
            </button>
            <button
              type="button"
              onClick={switchToFreeform}
              className={`rounded px-2 py-0.5 ${
                isFreeform ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              Freeform
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isFreeform && (
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <span>Bar Density:</span>
              {[4, 8, 12, 16].map((n) => (
                <Button
                  key={n}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 font-mono text-[10px]"
                  onClick={() => applyUniformDensity(n)}
                >
                  {n}
                </Button>
              ))}
            </div>
          )}

          {onDeleteSection && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
              onClick={onDeleteSection}
              title="Remove bar / lane"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {isFreeform ? (
        <div className="space-y-1">
          <Input
            value={freeformDraft}
            onChange={(e) => {
              const raw = e.target.value;
              setFreeformDraft(raw);
              const tokens = splitTopLevelTokens(raw, "space");
              onChangeSection({
                ...section,
                blocks: tokens.map((token) => createBlockFromToken(token, mode)),
              });
            }}
            placeholder="Raw mini-notation for this bar (e.g. bd(3,8) [~ sd] hh*4)"
            className="font-mono text-xs"
          />
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {divisions.map((div, divIdx) => (
            <div
              key={div.id}
              style={{ flexGrow: Math.max(1, div.weight * 2) }}
              className="min-w-[130px] flex-1 space-y-1.5 rounded-lg border border-border/70 bg-background/45 p-2"
            >
              {/* Division Header: Local Density Picker + Split / Merge */}
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[10px] text-muted-foreground">
                  Beat {divIdx + 1}
                </span>

                <div className="flex items-center gap-0.5">
                  {LOCAL_DENSITY_OPTIONS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        const nextDivs = divisions.map((d, i) =>
                          i === divIdx ? setDivisionSteps(d, n) : d
                        );
                        onChangeSection({ ...section, divisions: nextDivs });
                      }}
                      className={`h-5 min-w-[18px] rounded px-1 font-mono text-[9.5px] transition-colors ${
                        div.steps === n
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "text-muted-foreground hover:bg-accent"
                      }`}
                      title={`Set Beat ${divIdx + 1} density to ${n} nodes`}
                    >
                      {n}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      onChangeSection({
                        ...section,
                        divisions: splitDivision(divisions, divIdx),
                      })
                    }
                    className="ml-1 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                    title="Split this sub-section into two"
                  >
                    <Columns2 className="h-3 w-3" />
                  </button>

                  {divIdx < divisions.length - 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeSection({
                          ...section,
                          divisions: mergeDivisions(divisions, divIdx),
                        })
                      }
                      className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                      title="Merge with next sub-section"
                    >
                      <Merge className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Slots inside this division */}
              <div className="flex gap-1">
                {div.slots.map((block, slotIdx) => {
                  const hasNextEmpty =
                    mode === "notes" &&
                    block !== null &&
                    block.token !== "_" &&
                    slotIdx + 1 < div.slots.length &&
                    div.slots[slotIdx + 1] === null;
                  return (
                    <GridSlotCell
                      key={`${div.id}_${slotIdx}`}
                      sectionId={section.id}
                      divIndex={divIdx}
                      slotIndex={slotIdx}
                      block={block}
                      onPaint={() => onPaintSlot(divIdx, slotIdx)}
                      onClear={() => onClearSlot(divIdx, slotIdx)}
                      canExtendHold={hasNextEmpty}
                      onExtendHold={() => onExtendHoldSlot(divIdx, slotIdx)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
