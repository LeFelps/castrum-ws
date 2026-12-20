import { compileLayerExpression } from "@/audio/strudel-compiler";
import { Switch } from "@/components/ui/switch";
import type { TrackLayer } from "@/types/track";

interface LayerCodeTabProps {
  layer: TrackLayer;
  onCommitUpdate: (patch: Partial<TrackLayer>) => void;
}

export function LayerCodeTab({ layer, onCommitUpdate }: LayerCodeTabProps) {
  const compiledPreview = compileLayerExpression(layer, { forExport: true });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-lg border border-border/60 bg-background/40 px-3 py-2">
        <div>
          <div className="text-xs font-medium">Custom Raw Strudel Override</div>
          <div className="text-[11px] text-muted-foreground">
            Bypass knobs/pattern builder and evaluate custom Strudel code directly
          </div>
        </div>
        <Switch
          checked={layer.customCodeEnabled}
          onCheckedChange={(customCodeEnabled) =>
            onCommitUpdate({
              customCodeEnabled,
              customCode:
                customCodeEnabled && !layer.customCode.trim()
                  ? compiledPreview
                  : layer.customCode,
            })
          }
        />
      </div>

      {layer.customCodeEnabled ? (
        <textarea
          value={layer.customCode}
          onChange={(e) => onCommitUpdate({ customCode: e.target.value })}
          rows={4}
          spellCheck={false}
          className="w-full rounded-lg border border-border bg-background/80 p-3 font-mono text-xs focus:border-ring focus:outline-none"
          placeholder='note("d4 f4 a4 c5").s("triangle").lpf(2400).gain(0.7)'
        />
      ) : (
        <div className="space-y-1">
          <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Live Compiled Strudel Expression
          </div>
          <pre className="overflow-x-auto rounded-lg border border-border/60 bg-background/60 p-3 font-mono text-[11px] text-foreground/85">
            {compiledPreview}
          </pre>
        </div>
      )}
    </div>
  );
}
