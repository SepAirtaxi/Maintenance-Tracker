import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { releaseAircraft } from "@/services/aircraft";
import type { Aircraft } from "@/types";

export type ReleaseTarget = {
  aircraft: Aircraft;
  openEvents: number;
  openDefects: number;
  // Bookings that are running now or still to come.
  liveBookings: number;
};

// Release = the job is done, take the aircraft off the active External tab.
// Never blocked: a customer may decline a defect, so open items are listed as
// a heads-up and simply wait on the aircraft until it's reactivated.
export default function ReleaseAircraftDialog({
  target,
  onClose,
}: {
  target: ReleaseTarget | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const leftovers = target
    ? [
        target.openEvents > 0 &&
          `${target.openEvents} open event${target.openEvents === 1 ? "" : "s"}`,
        target.openDefects > 0 &&
          `${target.openDefects} open defect${target.openDefects === 1 ? "" : "s"}`,
        target.liveBookings > 0 &&
          `${target.liveBookings} current or upcoming booking${
            target.liveBookings === 1 ? "" : "s"
          }`,
      ].filter((s): s is string => !!s)
    : [];

  const onConfirm = async () => {
    if (!target || !user) return;
    setWorking(true);
    setError(null);
    try {
      await releaseAircraft(target.aircraft.tailNumber, user.uid);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to release.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Release {target?.aircraft.tailNumber}?</DialogTitle>
          <DialogDescription>
            The aircraft leaves the active External tab and moves to the
            Released list. Nothing is deleted. If the customer comes back,
            reactivate it and the full history is still there.
          </DialogDescription>
        </DialogHeader>

        {leftovers.length > 0 && (
          <div className="flex gap-2.5 border border-sev-yellow-edge/60 border-l-4 border-l-sev-yellow-edge bg-sev-yellow-bg px-3 py-2.5 text-sm text-sev-yellow-fg">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-semibold">Still on this aircraft:</p>
              <ul className="list-disc pl-4 text-xs">
                {leftovers.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              <p className="text-xs">
                They stay as they are (out of sight) and reappear on
                reactivation. Close them first if the work is actually done.
              </p>
            </div>
          </div>
        )}

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={onConfirm} disabled={working}>
            {working ? "Releasing…" : "Release"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
