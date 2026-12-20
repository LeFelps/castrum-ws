import * as React from "react";
import { Info, Sparkles } from "lucide-react";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { HELP_DOCS, type HelpDoc, type HelpDocKey } from "@/data/help-docs";
import { usePreferencesStore } from "@/stores/preferences-store";
import { cn } from "@/lib/utils";

interface InfoHoverProps {
  docKey?: HelpDocKey;
  doc?: HelpDoc;
  children: React.ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  showIcon?: boolean;
  disabled?: boolean;
  className?: string;
}

export function InfoHover({
  docKey,
  doc,
  children,
  side = "top",
  align = "center",
  showIcon = false,
  disabled = false,
  className,
}: InfoHoverProps) {
  const showHelperTooltips = usePreferencesStore((s) => s.showHelperTooltips);
  const resolved: HelpDoc | null = doc ?? (docKey ? HELP_DOCS[docKey] : null);
  if (!resolved || !showHelperTooltips) {
    return className ? (
      <div className={cn("inline-flex items-center gap-1", className)}>
        {children}
      </div>
    ) : (
      <>{children}</>
    );
  }

  return (
    <HoverCard
      open={disabled ? false : undefined}
      openDelay={260}
      closeDelay={110}
    >
      <HoverCardTrigger asChild>
        <div
          className={cn(
            "inline-flex items-center gap-1 group/info",
            className
          )}
        >
          {children}
          {showIcon && (
            <Info className="h-3 w-3 shrink-0 text-muted-foreground/60 transition-colors group-hover/info:text-primary" />
          )}
        </div>
      </HoverCardTrigger>
      <HoverCardContent side={side} align={align} className="w-76">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-xs font-semibold text-foreground leading-snug">
              {resolved.title}
            </h4>
            {resolved.strudelTag && (
              <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-primary">
                {resolved.strudelTag}
              </span>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {resolved.summary}
          </p>
          <div className="flex items-start gap-1.5 rounded-md border border-border/70 bg-background/60 px-2.5 py-2">
            <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-[#d9be8b]" />
            <p className="text-[10.5px] leading-relaxed text-foreground/85">
              {resolved.vibeTip}
            </p>
          </div>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
