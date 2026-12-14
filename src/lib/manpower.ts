import { addDays, startOfDay } from "date-fns";
import { bookingSpanMs } from "@/lib/bookingTime";
import { dayKey, isWeekend, keyToDate } from "@/lib/workdays";
import type {
  Booking,
  CrewAssignment,
  DeptEvent,
  Staff,
  StaffEntry,
  StaffEntryType,
} from "@/types";

// Manpower planning logic shared by the Week board, the People view, the
// crew picker and the aircraft card. Everything here reasons in whole
// working days (Monday–Friday); see lib/workdays.ts for day keys.

// ─── People on the list ──────────────────────────────────────────────────

// On the list at some point in [startMs, endMs) — temps and leavers drop
// off outside their first/last day.
export function onListBetween(s: Staff, startMs: number, endMs: number): boolean {
  if (s.firstDay && s.firstDay.toMillis() >= endMs) return false;
  if (s.lastDay && addDays(s.lastDay.toDate(), 1).getTime() <= startMs) return false;
  return true;
}

export function onListOn(s: Staff, day: Date): boolean {
  const d = startOfDay(day).getTime();
  return onListBetween(s, d, addDays(new Date(d), 1).getTime());
}

// Left for good: their last day is behind us.
export function isFormer(s: Staff, today: Date = new Date()): boolean {
  return !!s.lastDay && s.lastDay.toMillis() < startOfDay(today).getTime();
}

// Not started yet (a student arriving next month).
export function isUpcoming(s: Staff, today: Date = new Date()): boolean {
  return !!s.firstDay && s.firstDay.toMillis() > startOfDay(today).getTime();
}

export function firstName(s: Pick<Staff, "name">): string {
  return s.name.split(" ")[0] ?? s.name;
}

// Plain people before tagged ones (apprentices, contractors…), then by name.
export function compareStaff(a: Staff, b: Staff): number {
  if (!!a.label !== !!b.label) return a.label ? 1 : -1;
  return a.name.localeCompare(b.name, "da");
}

export type TeamGroup = { team: string; people: Staff[] };

// Teams with aircraft techs first (the hangar floor), then the rest, each
// alphabetical.
export function groupByTeam(staff: Staff[]): TeamGroup[] {
  const m = new Map<string, Staff[]>();
  for (const s of staff) {
    const arr = m.get(s.team) ?? [];
    arr.push(s);
    m.set(s.team, arr);
  }
  const groups = Array.from(m, ([team, people]) => ({
    team,
    people: people.sort(compareStaff),
  }));
  const hasTech = (g: TeamGroup) => g.people.some((p) => p.aircraftTech);
  return groups.sort((a, b) => {
    if (hasTech(a) !== hasTech(b)) return hasTech(a) ? -1 : 1;
    return a.team.localeCompare(b.team, "da");
  });
}

// ─── Person entries ──────────────────────────────────────────────────────

// `holiday` is shown as "Off work": one label for every kind of not working
// — ferie, fri, afspadsering (SEP, 2026-12-14/15); the note can say more.
export const ENTRY_TYPE_LABEL: Record<StaffEntryType, string> = {
  holiday: "Off work",
  sick: "Sick",
  course: "Course",
  wfh: "Working from home",
  birthday: "Birthday",
  aog: "AOG duty",
  late: "Late start",
  early: "Leaves early",
  other: "Other",
};

// Away by default for each shortcut (other = the user's choice). Working
// from home is at work — only office staff do it (SEP: mechanics never do).
export const ENTRY_TYPE_AWAY: Record<StaffEntryType, boolean> = {
  holiday: true,
  sick: true,
  course: true,
  wfh: false,
  birthday: false,
  aog: false,
  late: true,
  early: true,
  other: true,
};

// Department events pass through here too (no `type`). Birthdays repeat
// every year from the year they were entered.
export function entryCoversDay(
  e: Pick<StaffEntry, "from" | "to"> & { type?: StaffEntryType },
  day: Date,
): boolean {
  const d = startOfDay(day);
  if (e.type === "birthday") {
    const b = e.from.toDate();
    return (
      d.getFullYear() >= b.getFullYear() &&
      d.getMonth() === b.getMonth() &&
      d.getDate() === b.getDate()
    );
  }
  const ms = d.getTime();
  return e.from.toMillis() <= ms && ms <= e.to.toMillis();
}

export function entryClock(
  e: Pick<StaffEntry, "type" | "startTime" | "endTime">,
): string | null {
  if (e.type === "late") return e.endTime;
  if (e.type === "early") return e.startTime;
  if (e.startTime && e.endTime) return `${e.startTime}–${e.endTime}`;
  if (e.startTime) return `from ${e.startTime}`;
  if (e.endTime) return `until ${e.endTime}`;
  return null;
}

// "Off work", "Course: G1000", "Late start · 10:00", "Dentist · 10:00–12:00".
export function entryLabel(
  e: Pick<StaffEntry, "type" | "text" | "startTime" | "endTime">,
): string {
  const base =
    e.type === "other"
      ? e.text || "Note"
      : e.text
        ? `${ENTRY_TYPE_LABEL[e.type]}: ${e.text}`
        : ENTRY_TYPE_LABEL[e.type];
  const clock = entryClock(e);
  return clock ? `${base} · ${clock}` : base;
}

// Away for the whole day = not available. Part-day absences (late start,
// dentist 10–12) and at-work notes leave the person available.
export function isAwayAllDay(e: Pick<StaffEntry, "away" | "startTime" | "endTime">): boolean {
  return e.away && !e.startTime && !e.endTime;
}

// ─── Department events ───────────────────────────────────────────────────

export function deptEventClock(e: Pick<DeptEvent, "startTime" | "endTime">): string | null {
  if (e.startTime && e.endTime) return `${e.startTime}–${e.endTime}`;
  if (e.startTime) return e.startTime;
  if (e.endTime) return `until ${e.endTime}`;
  return null;
}

// Exact span for drawing on an hour-scaled axis. An event with only a start
// time is drawn an hour long.
export function deptEventSpanMs(e: DeptEvent): { startMs: number; endMs: number } {
  const from = e.from.toDate();
  const at = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return new Date(from.getFullYear(), from.getMonth(), from.getDate(), h, m).getTime();
  };
  if (e.startTime) {
    const startMs = at(e.startTime);
    return { startMs, endMs: e.endTime ? at(e.endTime) : startMs + 3_600_000 };
  }
  if (e.endTime) {
    return { startMs: startOfDay(from).getTime(), endMs: at(e.endTime) };
  }
  return {
    startMs: startOfDay(from).getTime(),
    endMs: addDays(e.to.toDate(), 1).getTime(),
  };
}

// ─── Crew on bookings ────────────────────────────────────────────────────

// Does the booking touch this calendar day at all (whole-day view)?
export function bookingTouchesDay(b: Booking, day: Date): boolean {
  const d0 = startOfDay(day).getTime();
  const d1 = addDays(new Date(d0), 1).getTime();
  const { startMs, endMs } = bookingSpanMs(b);
  return startMs < d1 && d0 < endMs;
}

// Working days the booking touches, as day keys. Open-ended bookings are
// cut at `horizon` (default 4 weeks after the later of start / today).
export function bookingWorkdayKeys(
  b: Pick<Booking, "from" | "to" | "allDay">,
  horizon?: Date,
): string[] {
  const { startMs, endMs } = bookingSpanMs(b);
  const first = startOfDay(new Date(startMs));
  const last = Number.isFinite(endMs)
    ? startOfDay(new Date(endMs - 1))
    : startOfDay(
        horizon ??
          addDays(new Date(Math.max(startMs, startOfDay(new Date()).getTime())), 27),
      );
  const out: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    if (!isWeekend(d)) out.push(dayKey(d));
  }
  return out;
}

// Is this person on the visit on this day?
export function crewOnDay(c: CrewAssignment, b: Booking, day: Date): boolean {
  if (isWeekend(day) || !bookingTouchesDay(b, day)) return false;
  return c.days === null || c.days.includes(dayKey(day));
}

export function crewIdsOnDay(b: Booking, day: Date): string[] {
  return b.crew.filter((c) => crewOnDay(c, b, day)).map((c) => c.staffId);
}

// The bookings a person is on, on one day (usually 0 or 1).
export function bookingsForPersonOnDay(
  staffId: string,
  bookings: Booking[],
  day: Date,
): Booking[] {
  return bookings.filter((b) =>
    b.crew.some((c) => c.staffId === staffId && crewOnDay(c, b, day)),
  );
}

// Add days to a person's allocation on a visit. If the result covers every
// working day of the visit it becomes "whole visit" again.
export function addCrewDays(
  b: Booking,
  staffId: string,
  keys: string[],
): CrewAssignment[] {
  const all = bookingWorkdayKeys(b);
  const want = keys.filter((k) => all.includes(k));
  const existing = b.crew.find((c) => c.staffId === staffId);
  if (existing?.days === null) return b.crew;
  const union = Array.from(new Set([...(existing?.days ?? []), ...want])).sort();
  const whole =
    Number.isFinite(bookingSpanMs(b).endMs) && all.every((k) => union.includes(k));
  const next: CrewAssignment = { staffId, days: whole ? null : union };
  return existing
    ? b.crew.map((c) => (c.staffId === staffId ? next : c))
    : [...b.crew, next];
}

// "Tue 12, Wed 13" / "Mon 11 – Wed 13" for a list of day keys.
export function describeDayKeys(keys: string[]): string {
  if (keys.length === 0) return "no days";
  const sorted = [...keys].sort();
  const fmt = (k: string) => {
    const d = keyToDate(k);
    return `${d.toLocaleDateString("en-GB", { weekday: "short" })} ${d.getDate()}`;
  };
  // Collapse runs of consecutive working days.
  const runs: string[][] = [];
  for (const k of sorted) {
    const run = runs[runs.length - 1];
    if (run) {
      let next = addDays(keyToDate(run[run.length - 1]), 1);
      while (isWeekend(next)) next = addDays(next, 1);
      if (dayKey(next) === k) {
        run.push(k);
        continue;
      }
    }
    runs.push([k]);
  }
  return runs
    .map((r) => (r.length >= 3 ? `${fmt(r[0])} – ${fmt(r[r.length - 1])}` : r.map(fmt).join(", ")))
    .join(", ");
}

// ─── Layout helpers ──────────────────────────────────────────────────────

// Greedy lane packing for blocks on one row: returns each item's lane and
// the number of lanes. `end` is exclusive.
export function packLanes<T extends { start: number; end: number }>(
  items: T[],
): { lanes: number; laneOf: Map<T, number> } {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const laneEnds: number[] = [];
  const laneOf = new Map<T, number>();
  for (const it of sorted) {
    let lane = laneEnds.findIndex((end) => end <= it.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(it.end);
    } else {
      laneEnds[lane] = it.end;
    }
    laneOf.set(it, lane);
  }
  return { lanes: laneEnds.length, laneOf };
}

// Merge consecutive columns holding the same thing into one segment. `keyOf`
// returns null for an empty column.
export function mergeRuns<C>(
  columns: C[],
  keyOf: (c: C) => string | null,
): Array<{ start: number; end: number; key: string; first: C }> {
  const out: Array<{ start: number; end: number; key: string; first: C }> = [];
  columns.forEach((c, i) => {
    const key = keyOf(c);
    if (key === null) return;
    const last = out[out.length - 1];
    if (last && last.key === key && last.end === i) last.end = i + 1;
    else out.push({ start: i, end: i + 1, key, first: c });
  });
  return out;
}
