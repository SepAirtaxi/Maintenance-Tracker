import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Plane } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatBookingRange } from "@/lib/format";
import { bookingWorkdayKeys } from "@/lib/manpower";
import { setBookingCrew, upcomingBookingsForTail } from "@/services/bookings";
import CrewPicker, { finaliseCrew } from "@/components/calendar/CrewPicker";
import type { Booking, CrewAssignment, Staff, StaffEntry } from "@/types";

export type CrewTarget = {
  kind: "event" | "defect";
  id: string;
  tailNumber: string;
  label: string;
};

type Props = {
  target: CrewTarget | null;
  bookings: Booking[];
  staff: Staff[];
  entries: StaffEntry[];
  onClose: () => void;
  // No hangar visit yet: open the booking dialog with this item ticked.
  onBook: (target: CrewTarget) => void;
};

// Crew for one event or defect, straight from the Overview. The crew sits on
// the hangar visit the item is booked into (the same picker as in the
// booking dialog), so changing it here changes it in the Calendar too.
export default function CrewDialog({ target, bookings, staff, entries, onClose, onBook }: Props) {
  // The item's current and upcoming visits — the same ones the card shows.
  const visits = useMemo(() => {
    if (!target) return [];
    return upcomingBookingsForTail(bookings, target.tailNumber).filter((b) =>
      (target.kind === "event" ? b.eventIds : b.defectIds).includes(target.id),
    );
  }, [target, bookings]);

  const [draft, setDraft] = useState<Record<string, CrewAssignment[]>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fresh draft each time the dialog opens on an item.
  const targetKey = target ? `${target.kind}:${target.id}` : null;
  useEffect(() => {
    if (!targetKey) return;
    setDraft(Object.fromEntries(visits.map((b) => [b.id, b.crew])));
    setSaving(false);
    setError(null);
    // Only on open — live booking updates mustn't wipe what's being picked.
  }, [targetKey]);

  const changed = (b: Booking) =>
    JSON.stringify(finaliseCrew(draft[b.id] ?? b.crew, b)) !== JSON.stringify(b.crew);

  const onSave = async () => {
    setSaving(true);
    setError(null);
    try {
      for (const b of visits) {
        if (changed(b)) await setBookingCrew(b.id, finaliseCrew(draft[b.id] ?? b.crew, b));
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save the crew.");
      setSaving(false);
    }
  };

  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-baseline gap-2">
            <span>Crew</span>
            <span className="font-mono text-sm font-bold tracking-stamp text-muted-foreground">
              {target?.tailNumber}
            </span>
          </DialogTitle>
          <DialogDescription className="truncate" title={target?.label}>
            {target?.kind === "defect" ? "Defect" : "Event"}: {target?.label}
          </DialogDescription>
        </DialogHeader>

        {visits.length === 0 ? (
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              Not booked into the hangar yet. The crew goes on the hangar visit — book
              one, and pick the crew in the same go.
            </p>
            <Button type="button" variant="outline" onClick={() => target && onBook(target)}>
              <CalendarPlus className="h-4 w-4" />
              Book a hangar visit
            </Button>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            {visits.map((b) => (
              <div key={b.id} className="space-y-2">
                <div className="flex items-center gap-2 border-b border-foreground/15 pb-1 text-xs">
                  <Plane className="h-3 w-3 text-hangar-fg" />
                  <span className="font-semibold">Hangar visit</span>
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {formatBookingRange(b.from, b.to, b.allDay)}
                  </span>
                </div>
                <CrewPicker
                  staff={staff}
                  entries={entries}
                  bookings={bookings}
                  bookingId={b.id}
                  visitDays={bookingWorkdayKeys(b)}
                  value={draft[b.id] ?? b.crew}
                  onChange={(next) => setDraft((d) => ({ ...d, [b.id]: next }))}
                />
              </div>
            ))}
            {visits.length > 1 && (
              <p className="text-xs text-muted-foreground">
                Booked into {visits.length} visits — each has its own crew.
              </p>
            )}
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {visits.length === 0 ? "Close" : "Cancel"}
          </Button>
          {visits.length > 0 && (
            <Button type="button" onClick={onSave} disabled={saving || !visits.some(changed)}>
              {saving ? "Saving…" : "Save crew"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
