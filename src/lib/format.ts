import { format } from "date-fns";
import { Timestamp } from "firebase/firestore";

export function formatDate(ts: Timestamp | null | undefined): string {
  if (!ts) return "—";
  return format(ts.toDate(), "dd.MM.yyyy");
}

export function formatDateTime(ts: Timestamp | null | undefined): string {
  if (!ts) return "—";
  return format(ts.toDate(), "dd.MM.yyyy HH:mm");
}

// Booking-aware: a missing `to` means open-ended (release date unknown).
// Timed bookings (allDay false) carry their clock times; a same-day one
// reads "18.12.2026 08:00–12:00".
export function formatBookingRange(
  from: Timestamp | null | undefined,
  to: Timestamp | null | undefined,
  allDay = true,
): string {
  if (!from) return "—";
  if (!to) return `${formatDate(from)} – open`;
  if (allDay) return `${formatDate(from)} – ${formatDate(to)}`;
  const f = from.toDate();
  const t = to.toDate();
  if (f.toDateString() === t.toDateString()) {
    return `${formatDate(from)} ${format(f, "HH:mm")}–${format(t, "HH:mm")}`;
  }
  return `${formatDateTime(from)} – ${formatDateTime(to)}`;
}
