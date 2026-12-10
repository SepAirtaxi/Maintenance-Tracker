import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { NewTag } from "@/components/overview/NewTag";
import { formatMeetingMark, type MeetingMark } from "@/lib/newSinceMeeting";
import { markMeetingDone } from "@/services/productionMeeting";

// "Meeting done?" — confirms ending the production meeting, which clears
// every NEW marker in the own fleet. Opened from the Overview header and
// from the presenter's laptop remote.
export default function MeetingDoneDialog({
  open,
  mark,
  newTotal,
  onClose,
}: {
  open: boolean;
  mark: MeetingMark;
  // Items currently marked NEW across the own fleet — omitted where it
  // isn't known (the presenter remote).
  newTotal?: number;
  onClose: () => void;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onConfirm = async () => {
    setWorking(true);
    setError(null);
    try {
      await markMeetingDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setWorking(false);
    }
  };

  const since = formatMeetingMark(mark);
  const by = mark.meeting?.lastBy;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setError(null);
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Production meeting done?</DialogTitle>
          <DialogDescription>
            Clears every <NewTag className="mx-0.5 align-middle" /> marker in
            the own fleet. Anything added from now on is marked NEW until the
            next meeting.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-y border-foreground/10 py-2 text-xs">
          <dt className="label-eyebrow self-center">Last meeting</dt>
          <dd className="font-mono tabular-nums">
            {since}
            {by ? ` · ${by}` : ""}
          </dd>
          {newTotal != null && (
            <>
              <dt className="label-eyebrow self-center">Marked NEW now</dt>
              <dd className="font-mono tabular-nums">{newTotal}</dd>
            </>
          )}
        </dl>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void onConfirm()}
            disabled={working}
          >
            {working ? "Saving…" : "Meeting done"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
