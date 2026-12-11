import { format, isSameDay } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  FLIGHTLOGGER_KIND_LABEL,
  type FlightloggerBooking,
} from "@/services/flightloggerBookings";

type Props = {
  booking: FlightloggerBooking | null;
  // When the calendar last fetched from Flightlogger.
  fetchedAt: Date | null;
  onClose: () => void;
};

const STATUS_LABEL: Record<string, string> = {
  OPEN: "Open",
  COMPLETED: "Completed",
  PARTIALLY_COMPLETED: "Partially completed",
};

function durationLabel(start: Date, end: Date): string {
  const mins = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  return (
    [d > 0 ? `${d} d` : null, h > 0 ? `${h} h` : null, m > 0 ? `${m} min` : null]
      .filter(Boolean)
      .join(" ") || "0 min"
  );
}

// Read-only details of an ops booking from Flightlogger — the click
// alternative to the block's hover text. Nothing here is editable: the
// booking lives in Flightlogger.
export default function FlightloggerBookingDialog({
  booking,
  fetchedAt,
  onClose,
}: Props) {
  if (!booking) return null;
  const { start, end } = booking;
  const when = isSameDay(start, end)
    ? `${format(start, "EEE dd.MM.yyyy")} · ${format(start, "HH:mm")}–${format(end, "HH:mm")}`
    : `${format(start, "EEE dd.MM.yyyy HH:mm")} – ${format(end, "EEE dd.MM.yyyy HH:mm")}`;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span
              aria-hidden
              className="h-3 w-3 shrink-0 border border-fl-edge bg-fl-bg"
            />
            <span className="font-mono">{booking.tailNumber}</span>
            <span className="text-muted-foreground font-normal text-sm">
              · Flightlogger booking
            </span>
          </DialogTitle>
          <DialogDescription>
            Booked by ops in Flightlogger — shown here read-only.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2 border border-foreground/15 bg-card px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              When
            </div>
            <div className="font-mono text-sm tabular-nums mt-0.5">{when}</div>
          </div>
          <div className="border border-foreground/15 bg-card px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Type
            </div>
            <div className="text-sm mt-0.5">
              {FLIGHTLOGGER_KIND_LABEL[booking.kind]}
            </div>
          </div>
          <div className="border border-foreground/15 bg-card px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Duration
            </div>
            <div className="font-mono text-sm tabular-nums mt-0.5">
              {durationLabel(start, end)}
            </div>
          </div>
          <div className="col-span-2 border border-foreground/15 bg-card px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Status in Flightlogger
            </div>
            <div className="text-sm mt-0.5">
              {STATUS_LABEL[booking.status] ?? booking.status}
            </div>
          </div>
        </div>

        <DialogFooter className="items-center sm:justify-between">
          <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
            {fetchedAt ? `Fetched ${format(fetchedAt, "dd.MM.yyyy HH:mm")}` : ""}
          </span>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
