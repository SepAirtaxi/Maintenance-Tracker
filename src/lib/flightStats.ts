import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  format,
  startOfDay,
  startOfMonth,
} from "date-fns";
import type { CounterReading } from "@/services/audit";
import type { Booking, Defect } from "@/types";

// Flight statistics for one aircraft, rebuilt from its TTAF / landings
// readings (the audit history) plus its bookings and defects.
//
// How flying is dated. Flightlogger is read at the first app load of the day,
// so a reading taken on Wednesday holds Tuesday's flying. Each increase is
// therefore credited to the day before the reading — unless the previous
// reading was taken that same day (a manual sync in the afternoon), in which
// case the flying can only have happened that day. When nobody opens the app
// for a few days, the flying of those days all lands on the day before the
// next reading; that only matters when it straddles the turn of a month.
//
// Nothing here guesses future utilisation — it is a record of what happened.

export type MonthCoverage =
  // The whole month is tracked and it has ended.
  | "full"
  // Tracking started part-way through the month.
  | "partial"
  // The current month — still running.
  | "in-progress";

export type MonthStat = {
  key: string; // "2026-07"
  year: number;
  month: number; // 0-11
  start: Date; // first counted day in the month
  end: Date; // last counted day in the month
  coverage: MonthCoverage;
  // Net TTAF increase credited to the month (integer minutes).
  minutes: number;
  // Landings credited to the month. Null when landings weren't yet tracked
  // over the whole counted span of the month (so it would understate).
  landings: number | null;
  // Calendar days covered by a hangar booking (counted days only).
  hangarDays: number;
  // Defects reported in the month.
  defects: number;
};

export type CumulativePoint = { day: Date; minutes: number };

export type FlightStats = {
  // First day whose flying is counted. Null = no TTAF reading at all.
  trackedFrom: Date | null;
  // TTAF at the start of trackedFrom (the first reading).
  startTtafMinutes: number | null;
  // Days counted, trackedFrom through today.
  trackedDays: number;
  // Chronological, the month of trackedFrom through the current month.
  months: MonthStat[];
  fullMonths: MonthStat[];
  currentMonth: MonthStat | null;
  // Flown since trackedFrom.
  totalMinutes: number;
  avgMonthMinutes: number | null;
  busiest: MonthStat | null;
  quietest: MonthStat | null;
  // Landings, and the flying over the same span, for the time-per-landing
  // ratio. Null when landings were never tracked.
  landingsFrom: Date | null;
  landingsTotal: number | null;
  landingsSpanMinutes: number | null;
  hangarDaysTotal: number;
  defectsTotal: number;
  // Flown since trackedFrom, one point per day.
  cumulative: CumulativePoint[];
};

const dayKey = (d: Date) => format(d, "yyyy-MM-dd");
const monthKey = (d: Date) => format(d, "yyyy-MM");

// Turns a reading series into "credit per day". Readings are oldest first;
// `pick` extracts the counter (null = this entry didn't carry it).
function creditByDay(
  readings: CounterReading[],
  pick: (r: CounterReading) => number | null,
): { from: Date | null; first: number | null; byDay: Map<string, number> } {
  const byDay = new Map<string, number>();
  let prev: { value: number; day: Date } | null = null;
  let from: Date | null = null;
  let first: number | null = null;
  for (const r of readings) {
    const value = pick(r);
    if (value == null) continue;
    const day = startOfDay(r.at);
    if (prev == null) {
      from = day;
      first = value;
    } else {
      const delta = value - prev.value;
      if (delta !== 0) {
        const dayBefore = addDays(day, -1);
        const credit = dayBefore < prev.day ? prev.day : dayBefore;
        const k = dayKey(credit);
        byDay.set(k, (byDay.get(k) ?? 0) + delta);
      }
    }
    prev = { value, day };
  }
  return { from, first, byDay };
}

export function computeFlightStats(
  readings: CounterReading[],
  bookings: Booking[],
  defects: Defect[],
  now: Date = new Date(),
): FlightStats {
  const today = startOfDay(now);
  const hours = creditByDay(readings, (r) => r.ttafMinutes);
  const ldg = creditByDay(readings, (r) => r.landings);

  const empty: FlightStats = {
    trackedFrom: hours.from,
    startTtafMinutes: hours.first,
    trackedDays: 0,
    months: [],
    fullMonths: [],
    currentMonth: null,
    totalMinutes: 0,
    avgMonthMinutes: null,
    busiest: null,
    quietest: null,
    landingsFrom: ldg.from,
    landingsTotal: null,
    landingsSpanMinutes: null,
    hangarDaysTotal: 0,
    defectsTotal: 0,
    cumulative: [],
  };
  const trackedFrom = hours.from;
  if (!trackedFrom || trackedFrom > today) return empty;

  // Days spent in a hangar booking, from tracking start through today. A
  // booking runs from its start day through its end day inclusive; an
  // open-ended one runs through today.
  const hangar = new Set<string>();
  for (const b of bookings) {
    const from = startOfDay(b.from.toDate());
    const to = b.to ? startOfDay(b.to.toDate()) : today;
    let d = from < trackedFrom ? trackedFrom : from;
    const last = to > today ? today : to;
    while (d <= last) {
      hangar.add(dayKey(d));
      d = addDays(d, 1);
    }
  }

  const defectsByMonth = new Map<string, number>();
  let defectsTotal = 0;
  for (const d of defects) {
    const at = d.reportedDate.toDate();
    if (at < trackedFrom) continue;
    const k = monthKey(at);
    defectsByMonth.set(k, (defectsByMonth.get(k) ?? 0) + 1);
    defectsTotal++;
  }

  // Walk every counted day once — it feeds the months, the cumulative line
  // and the landings-aligned flight time in one pass.
  const months: MonthStat[] = [];
  const cumulative: CumulativePoint[] = [];
  let running = 0;
  let landingsSpanMinutes = 0;
  let landingsTotal = 0;
  let current: MonthStat | null = null;
  for (let d = trackedFrom; d <= today; d = addDays(d, 1)) {
    const k = dayKey(d);
    const mk = monthKey(d);
    if (!current || current.key !== mk) {
      const mStart = startOfMonth(d);
      const mEnd = endOfMonth(d);
      const counted = d; // first counted day in this month
      const isCurrent = mEnd >= today;
      const landingsCover = ldg.from != null && ldg.from <= counted;
      current = {
        key: mk,
        year: d.getFullYear(),
        month: d.getMonth(),
        start: counted,
        end: isCurrent ? today : startOfDay(mEnd),
        coverage: isCurrent
          ? "in-progress"
          : counted > mStart
            ? "partial"
            : "full",
        minutes: 0,
        landings: landingsCover ? 0 : null,
        hangarDays: 0,
        defects: defectsByMonth.get(mk) ?? 0,
      };
      months.push(current);
    }
    const mins = hours.byDay.get(k) ?? 0;
    const lands = ldg.byDay.get(k) ?? 0;
    current.minutes += mins;
    if (current.landings != null) current.landings += lands;
    if (hangar.has(k)) current.hangarDays++;
    running += mins;
    cumulative.push({ day: d, minutes: running });
    if (ldg.from != null && d >= ldg.from) {
      landingsSpanMinutes += mins;
      landingsTotal += lands;
    }
  }

  const fullMonths = months.filter((m) => m.coverage === "full");
  const avgMonthMinutes =
    fullMonths.length > 0
      ? fullMonths.reduce((s, m) => s + m.minutes, 0) / fullMonths.length
      : null;
  let busiest: MonthStat | null = null;
  let quietest: MonthStat | null = null;
  for (const m of fullMonths) {
    if (!busiest || m.minutes > busiest.minutes) busiest = m;
    if (!quietest || m.minutes < quietest.minutes) quietest = m;
  }

  return {
    trackedFrom,
    startTtafMinutes: hours.first,
    trackedDays: differenceInCalendarDays(today, trackedFrom) + 1,
    months,
    fullMonths,
    currentMonth: months.find((m) => m.coverage === "in-progress") ?? null,
    totalMinutes: running,
    avgMonthMinutes,
    busiest,
    // A "quietest" only means something next to at least one other month.
    quietest: fullMonths.length >= 2 ? quietest : null,
    landingsFrom: ldg.from,
    landingsTotal: ldg.from != null ? landingsTotal : null,
    landingsSpanMinutes: ldg.from != null ? landingsSpanMinutes : null,
    hangarDaysTotal: hangar.size,
    defectsTotal,
    cumulative,
  };
}
