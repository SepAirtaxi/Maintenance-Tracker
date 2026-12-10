import { useEffect, useState } from "react";
import { format } from "date-fns";
import type { Timestamp } from "firebase/firestore";
import {
  subscribeProductionMeeting,
  type ProductionMeeting,
} from "@/services/productionMeeting";

// NEW markers — what has been created since the last production meeting.
// Own fleet only; callers pass `sinceMs: null` for external aircraft.

// Switch-over: until "Meeting done" is first pressed, NEW counts from the
// start of Friday 04.12.2026 (Copenhagen), the last meeting held with the
// old PM tick boxes.
export const SWITCHOVER_MS = Date.UTC(2026, 11, 3, 23, 0, 0);

// A just-saved item has no created date for a moment (it's set by the
// server); it reads as not new until the date lands, a second later.
export function isNewSince(
  createdAt: Timestamp | null | undefined,
  sinceMs: number | null,
): boolean {
  if (sinceMs == null || !createdAt) return false;
  return createdAt.toMillis() > sinceMs;
}

export type NewCounts = {
  events: number;
  defects: number;
  notes: number;
  total: number;
};

export function countNew(
  items: {
    events: readonly { createdAt: Timestamp | null }[];
    defects: readonly { createdAt: Timestamp | null }[];
    notes: readonly { createdAt: Timestamp | null }[];
  },
  sinceMs: number | null,
): NewCounts {
  const n = (list: readonly { createdAt: Timestamp | null }[]) =>
    list.filter((x) => isNewSince(x.createdAt, sinceMs)).length;
  const events = n(items.events);
  const defects = n(items.defects);
  const notes = n(items.notes);
  return { events, defects, notes, total: events + defects + notes };
}

// "2 defects, 1 note" — for tooltips.
export function describeNewCounts(c: NewCounts): string {
  const part = (k: number, noun: string) =>
    k > 0 ? `${k} ${noun}${k === 1 ? "" : "s"}` : null;
  return (
    [part(c.events, "event"), part(c.defects, "defect"), part(c.notes, "note")]
      .filter(Boolean)
      .join(", ") || "nothing"
  );
}

export type MeetingMark = {
  loaded: boolean;
  meeting: ProductionMeeting | null;
  // Anything created after this is NEW. Null until loaded, so markers don't
  // flash in against the wrong date.
  sinceMs: number | null;
};

export function useMeetingMark(): MeetingMark {
  const [state, setState] = useState<{
    loaded: boolean;
    meeting: ProductionMeeting | null;
  }>({ loaded: false, meeting: null });
  useEffect(
    () =>
      subscribeProductionMeeting((meeting) =>
        setState({ loaded: true, meeting }),
      ),
    [],
  );
  const sinceMs = state.loaded
    ? (state.meeting?.lastAt?.toMillis() ?? SWITCHOVER_MS)
    : null;
  return { ...state, sinceMs };
}

// "04.12.2026" before the first press, then "11.12.2026 14:32".
export function formatMeetingMark(mark: MeetingMark): string {
  const at = mark.meeting?.lastAt;
  if (at) return format(at.toDate(), "dd.MM.yyyy HH:mm");
  return format(new Date(SWITCHOVER_MS), "dd.MM.yyyy");
}

// Undo is offered on the day of the press only — by the next day the mark
// has been lived with, and taking it back would surprise people.
export function canUndoMeeting(mark: MeetingMark): boolean {
  const m = mark.meeting;
  if (!m?.undoTo || !m.lastAt) return false;
  const d = m.lastAt.toDate();
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}
