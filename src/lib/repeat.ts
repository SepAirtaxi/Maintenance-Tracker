import { Timestamp } from "firebase/firestore";
import {
  addDays,
  differenceInCalendarDays,
  format,
  startOfDay,
  startOfWeek,
} from "date-fns";
import { dayKey, keyToDate } from "@/lib/workdays";
import type { Repeat } from "@/types";

// Repeating person entries and department events (2026-12-14).
//
// One stored doc is the series: its from/to are the first occurrence, and
// `repeat` says how it goes on (every N weeks, on which weekdays, until when,
// which dates were taken out). Everything that draws entries works on plain
// one-offs, so a series is expanded into occurrences for the days on screen
// first — `expandSeries`. Changing "just this one" takes that date out of the
// series (`skip`) and saves the changed copy as its own one-off.

type Seriesish = {
  id: string;
  from: Timestamp;
  to: Timestamp;
  repeat: Repeat | null;
  seriesId?: string;
  occurrenceKey?: string;
};

export const REPEAT_EVERY_OPTIONS = [1, 2, 3, 4] as const;

const WEEKDAY_NAME = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Read a stored `repeat` map; anything malformed reads as "doesn't repeat".
export function parseRepeat(raw: unknown): Repeat | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const every = Number(r.everyWeeks);
  if (!Number.isInteger(every) || every < 1 || every > 52) return null;
  const weekdays = Array.isArray(r.weekdays)
    ? (r.weekdays.filter((d) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6) as number[])
    : [];
  return {
    everyWeeks: every,
    weekdays,
    until: r.until instanceof Timestamp ? r.until : null,
    skip: Array.isArray(r.skip) ? (r.skip.filter((k) => typeof k === "string") as string[]) : [],
  };
}

// What the dialogs hand to the services.
export type RepeatInput = {
  everyWeeks: number;
  weekdays: number[];
  until: Date | null;
  skip: string[];
};

// Check and shape a repeat for storing. A multi-day item repeats on its first
// day's weekday only; a single-day one on the picked weekdays (the first
// day's weekday if none).
export function cleanRepeat(
  input: RepeatInput | null,
  from: Date,
  to: Date,
): { everyWeeks: number; weekdays: number[]; until: Timestamp | null; skip: string[] } | null {
  if (!input) return null;
  if (!REPEAT_EVERY_OPTIONS.includes(input.everyWeeks as 1)) {
    throw new Error("Pick how often it repeats.");
  }
  const singleDay = startOfDay(from).getTime() === startOfDay(to).getTime();
  const weekdays = singleDay && input.weekdays.length > 0
    ? [...new Set(input.weekdays)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    : [from.getDay()];
  const until = input.until ? startOfDay(input.until) : null;
  if (until && until < startOfDay(from)) {
    throw new Error("It can't stop repeating before it starts.");
  }
  return {
    everyWeeks: input.everyWeeks,
    weekdays,
    until: until ? Timestamp.fromDate(until) : null,
    skip: [...new Set(input.skip)],
  };
}

// Start days of a series' occurrences that touch [winStartMs, winEndMs).
export function occurrenceStarts(
  item: Pick<Seriesish, "from" | "to" | "repeat">,
  winStartMs: number,
  winEndMs: number,
): Date[] {
  const r = item.repeat;
  if (!r) return [];
  const first = startOfDay(item.from.toDate());
  const span = Math.max(0, differenceInCalendarDays(item.to.toDate(), first));
  const until = r.until ? startOfDay(r.until.toDate()) : null;
  const skip = new Set(r.skip);
  const weekdays = (r.weekdays.length > 0 ? r.weekdays : [first.getDay()])
    .map((d) => (d + 6) % 7) // Monday = 0
    .sort((a, b) => a - b);
  const anchor = startOfWeek(first, { weekStartsOn: 1 });
  const winStart = new Date(winStartMs);
  const winEnd = new Date(winEndMs);
  // Jump straight to the series week just before the window.
  const lead = addDays(winStart, -span - 7);
  let week = Math.max(0, Math.floor(differenceInCalendarDays(lead, anchor) / 7));
  week -= week % r.everyWeeks;
  const out: Date[] = [];
  for (let guard = 0; guard < 2000; guard++, week += r.everyWeeks) {
    const monday = addDays(anchor, week * 7);
    if (monday >= winEnd) break;
    if (until && monday > until) break;
    for (const offset of weekdays) {
      const start = addDays(monday, offset);
      if (start < first) continue;
      if (until && start > until) break;
      if (start >= winEnd) break;
      if (addDays(start, span + 1) <= winStart) continue;
      if (skip.has(dayKey(start))) continue;
      out.push(start);
    }
  }
  return out;
}

// One-offs as they are, series as their occurrences in the window. Each
// occurrence is a copy with its own dates and id ("<id>@<YYYY-MM-DD>") and
// `seriesId` / `occurrenceKey` set, so it draws, keys and clicks like a
// one-off.
export function expandSeries<T extends Seriesish>(items: T[], winStartMs: number, winEndMs: number): T[] {
  const out: T[] = [];
  for (const it of items) {
    if (!it.repeat) {
      out.push(it);
      continue;
    }
    const span = Math.max(0, differenceInCalendarDays(it.to.toDate(), it.from.toDate()));
    for (const start of occurrenceStarts(it, winStartMs, winEndMs)) {
      const key = dayKey(start);
      out.push({
        ...it,
        id: `${it.id}@${key}`,
        seriesId: it.id,
        occurrenceKey: key,
        from: Timestamp.fromDate(start),
        to: Timestamp.fromDate(addDays(start, span)),
      });
    }
  }
  return out;
}

// The planning horizon for things that need "who's away when" without a
// calendar window on screen (the crew picker): a year back, two ahead.
export function planningWindow(now: Date = new Date()): [number, number] {
  const today = startOfDay(now);
  return [addDays(today, -365).getTime(), addDays(today, 730).getTime()];
}

// "Every week on Friday", "Every 2 weeks on Mon, Wed · until 30.06.2027".
export function describeRepeat(r: Repeat, from: Date): string {
  const days = r.weekdays.length > 0 ? r.weekdays : [from.getDay()];
  const on =
    days.length === 1
      ? WEEKDAY_NAME[days[0]]
      : days.map((d) => WEEKDAY_SHORT[d]).join(", ");
  const every = r.everyWeeks === 1 ? "Every week" : `Every ${r.everyWeeks} weeks`;
  const until = r.until ? ` · until ${format(r.until.toDate(), "dd.MM.yyyy")}` : "";
  return `${every} on ${on}${until}`;
}

// The occurrence's own first/last day, from its key and the series' length.
export function occurrenceRange(
  series: Pick<Seriesish, "from" | "to">,
  key: string,
): { from: Date; to: Date } {
  const from = keyToDate(key);
  const span = Math.max(0, differenceInCalendarDays(series.to.toDate(), series.from.toDate()));
  return { from, to: addDays(from, span) };
}
