import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface UnsavedChangesDialogProps {
  open: boolean;
  dirtyCount: number;
  actionLabel: string;
  onSaveAndContinue: () => void;
  onDiscardAndContinue: () => void;
  onCancel: () => void;
}

export function UnsavedChangesDialog({
  open,
  dirtyCount,
  actionLabel,
  onSaveAndContinue,
  onDiscardAndContinue,
  onCancel,
}: UnsavedChangesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#d9be8b]" />
            Unsaved Changes
          </DialogTitle>
          <DialogDescription>
            You have {dirtyCount} unsaved{" "}
            {dirtyCount === 1 ? "track" : "tracks"}. Save before{" "}
            {actionLabel}?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:justify-end">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={onDiscardAndContinue}
          >
            Discard Changes
          </Button>
          <Button type="button" onClick={onSaveAndContinue}>
            Save &amp; Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
