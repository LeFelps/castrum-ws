import * as React from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { buildStrudelCCUrl, compileTrackCode } from "@/audio/strudel-compiler";
import { castrumApi } from "@/bridge/castrum-api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TrackDocument } from "@/types/track";

interface StrudelCodeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  track: TrackDocument;
}

export function StrudelCodeDialog({
  open,
  onOpenChange,
  track,
}: StrudelCodeDialogProps) {
  const [copied, setCopied] = React.useState(false);

  const code = React.useMemo(
    () => compileTrackCode(track, { forExport: true }),
    [track]
  );

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleOpenStrudelCC = () => {
    void castrumApi.openExternal(buildStrudelCCUrl(code));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Strudel Code Export — {track.title}</DialogTitle>
          <DialogDescription>
            Clean, self-contained Strudel script compatible with strudel.cc.
          </DialogDescription>
        </DialogHeader>

        <pre className="max-h-96 overflow-auto rounded-xl border border-border bg-background/80 p-4 font-mono text-xs leading-relaxed text-foreground/90">
          {code}
        </pre>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-primary" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Code
              </>
            )}
          </Button>
          <Button size="sm" onClick={handleOpenStrudelCC}>
            <ExternalLink className="h-3.5 w-3.5" />
            Open in strudel.cc
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
