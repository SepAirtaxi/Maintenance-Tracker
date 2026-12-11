import { addDays, startOfDay } from "date-fns";
import type { Booking } from "@/types";

// Time helpers for hangar bookings, which are either all-day (the default)
// or timed (exact start/end). See the `allDay` note on `Booking` in types.ts.
//
// Two ways of looking at a booking:
//   • Exact span — what the calendar draws and the overlap check uses.
//   • Whole days — what the rest of the app reasons in (in hangar today,
//     rolled out, closeout nudge, booking chips). A timed booking counts for
//     every day it touches, so 08:00–12:00 today reads "in hangar" all day.
//     For all-day bookings both views agree, so nothing changes for them.

type BookingTimes = Pick<Booking, "from" | "to" | "allDay">;

// Exact span in millis, end EXCLUSIVE. All-day runs from midnight of the
// first day to midnight after the last. Open-ended → Infinity.
export function bookingSpanMs(b: BookingTimes): { startMs: number; endMs: number } {
  if (b.allDay) {
    return {
      startMs: startOfDay(b.from.toDate()).getTime(),
      endMs: b.to
        ? addDays(startOfDay(b.to.toDate()), 1).getTime()
        : Number.POSITIVE_INFINITY,
    };
  }
  return {
    startMs: b.from.toMillis(),
    endMs: b.to ? b.to.toMillis() : Number.POSITIVE_INFINITY,
  };
}

// Midnight of the first day the booking touches — use this (not
// `from.toMillis()`) wherever a booking is compared by day.
export function bookingFirstDayMs(b: Pick<Booking, "from">): number {
  return startOfDay(b.from.toDate()).getTime();
}

// True once the booking has finished (calendar shows it lighter).
export function isBookingOver(b: BookingTimes, now: Date = new Date()): boolean {
  return bookingSpanMs(b).endMs <= now.getTime();
}

// "08:00–12:00" for a same-day timed booking, "18.12 08:00–19.12 12:00"
// across days; null for all-day bookings.
export function formatBookingClock(b: BookingTimes): string | null {
  if (b.allDay || !b.to) return null;
  const f = b.from.toDate();
  const t = b.to.toDate();
  const hm = (d: Date) =>
    `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (f.toDateString() === t.toDateString()) return `${hm(f)}–${hm(t)}`;
  const dm = (d: Date) =>
    `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
  return `${dm(f)} ${hm(f)}–${dm(t)} ${hm(t)}`;
}
