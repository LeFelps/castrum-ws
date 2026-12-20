import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { ACCENT_COLORS } from "@/data/instruments";
import type { ToolboxItem } from "@/types/pattern-builder";

interface DraggableToolButtonProps {
  item: ToolboxItem;
  isSelected: boolean;
  onSelect: () => void;
}

function DraggableToolButton({
  item,
  isSelected,
  onSelect,
}: DraggableToolButtonProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `toolbox:${item.id}`,
      data: { type: "toolbox", token: item.token, item },
    });

  const accent = ACCENT_COLORS[item.accent];
  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    borderColor: isSelected ? accent.hex : undefined,
    backgroundColor: isSelected ? accent.softBg : undefined,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <button
      ref={setNodeRef}
      type="button"
      style={style}
      {...attributes}
      {...listeners}
      onClick={onSelect}
      className="flex flex-col items-start rounded-lg border border-border/70 bg-card/70 px-2.5 py-1.5 text-left transition-colors hover:border-primary/50"
      title={`${item.label} (${item.token}) — click to select brush & audition, or drag onto any bar slot`}
    >
      <span className="text-xs font-semibold leading-tight">{item.label}</span>
      <span className="font-mono text-[9.5px] text-muted-foreground">
        {item.token}
      </span>
    </button>
  );
}

interface ToolboxSidebarProps {
  items: ToolboxItem[];
  activeBrushToken: string;
  onSelectBrush: (item: ToolboxItem) => void;
}

export function ToolboxSidebar({
  items,
  activeBrushToken,
  onSelectBrush,
}: ToolboxSidebarProps) {
  const categories = Array.from(new Set(items.map((i) => i.category)));

  return (
    <aside className="flex w-60 shrink-0 flex-col gap-3 overflow-y-auto border-r border-border/70 bg-card/50 p-3">
      <div className="space-y-0.5">
        <div className="text-xs font-semibold">Toolbox Brush</div>
        <p className="text-[10.5px] text-muted-foreground">
          Click to audition &amp; paint onto slots, or drag directly into any bar division.
        </p>
      </div>

      {categories.map((cat) => {
        const group = items.filter((i) => i.category === cat);
        return (
          <div key={cat} className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {cat}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {group.map((item) => (
                <DraggableToolButton
                  key={item.id}
                  item={item}
                  isSelected={activeBrushToken === item.token}
                  onSelect={() => onSelectBrush(item)}
                />
              ))}
            </div>
          </div>
        );
      })}
    </aside>
  );
}
