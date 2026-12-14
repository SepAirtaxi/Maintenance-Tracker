import { addDays, startOfDay } from "date-fns";

// Day helpers for manpower planning. People work Monday to Friday (no
// weekend work), so the People and Week views only show working days, and a
// person's days are keyed as "YYYY-MM-DD" strings — no time zone drift.

export function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function keyToDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function isWeekend(d: Date): boolean {
  const g = d.getDay();
  return g === 0 || g === 6;
}

// Monday to Friday between two days, both inclusive.
export function weekdaysBetween(from: Date, to: Date): Date[] {
  const out: Date[] = [];
  let d = startOfDay(from);
  const end = startOfDay(to).getTime();
  while (d.getTime() <= end) {
    if (!isWeekend(d)) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

// The last day to show after the first day changed (all "YYYY-MM-DD"). A
// single-day range moves along with it; a longer one keeps its last day,
// unless that would now be before the first day.
export function followFirstDay(prevFrom: string, nextFrom: string, to: string): string {
  if (!nextFrom) return to;
  if (!to || to === prevFrom || to < nextFrom) return nextFrom;
  return to;
}

// ─── Danish public holidays ────────────────────────────────────────────────
// Official helligdage, plus the three days most workplaces treat as off
// (Grundlovsdag, Juleaften, Nytårsaften) marked `official: false` and shown
// more lightly. Nothing is blocked on a holiday — it's shading and a name.

export type PublicHoliday = { name: string; official: boolean };

// Easter Sunday (anonymous Gregorian algorithm).
function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

const holidayCache = new Map<number, Map<string, PublicHoliday>>();

function holidaysForYear(year: number): Map<string, PublicHoliday> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const m = new Map<string, PublicHoliday>();
  const add = (d: Date, name: string, official = true) =>
    m.set(dayKey(d), { name, official });
  const easter = easterSunday(year);
  add(new Date(year, 0, 1), "Nytårsdag");
  add(addDays(easter, -3), "Skærtorsdag");
  add(addDays(easter, -2), "Langfredag");
  add(easter, "Påskedag");
  add(addDays(easter, 1), "2. påskedag");
  add(addDays(easter, 39), "Kr. himmelfart");
  add(addDays(easter, 49), "Pinsedag");
  add(addDays(easter, 50), "2. pinsedag");
  add(new Date(year, 5, 5), "Grundlovsdag", false);
  add(new Date(year, 11, 24), "Juleaften", false);
  add(new Date(year, 11, 25), "Juledag");
  add(new Date(year, 11, 26), "2. juledag");
  add(new Date(year, 11, 31), "Nytårsaften", false);
  holidayCache.set(year, m);
  return m;
}

export function publicHoliday(d: Date): PublicHoliday | null {
  return holidaysForYear(d.getFullYear()).get(dayKey(d)) ?? null;
}
