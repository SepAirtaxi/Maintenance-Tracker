import { dayKey, keyToDate } from "@/lib/workdays";
import { expandSeries, type RepeatInput } from "@/lib/repeat";
import { bookingSpanMs } from "@/lib/bookingTime";
import { normaliseTailNumber } from "@/lib/tails";
import { normaliseInitials } from "@/services/staff";
import type { StaffEntryInput } from "@/services/staffEntries";
import type { DeptEventInput } from "@/services/deptEvents";
import type { BookingInput } from "@/services/bookings";
import type {
  Booking,
  CrewAssignment,
  DeptEvent,
  Staff,
  StaffEntry,
  StaffEntryType,
} from "@/types";

// Moving the department's Outlook calendar into the app (December 2026).
//
// Claude turns the Outlook CSV export into a cleaned import file (JSON):
// names matched to initials, typos and junk times corrected, the AOG rota
// rebuilt as repeating entries, and whatever is left out listed with the
// reason. This module reads that file, matches it against the live data and
// plans each write — it writes nothing itself (OutlookImport.tsx does, after
// a person has looked at the plan).
//
// Re-running is safe: anything already in the app is reported "already
// there" and skipped.

export const IMPORT_FORMAT = "outlook-import-1";

type FileRepeat = { everyWeeks: number; weekdays: number[]; until: string | null; skip: string[] };

// Every row carries the Outlook original (`outlook`) and, when it was
// corrected, what was changed (`fix`) — both shown in the preview.
type FileCommon = { outlook: string; fix?: string | null };

export type FileEntry = FileCommon & {
  initials: string;
  type: StaffEntryType;
  from: string; // YYYY-MM-DD
  to: string;
  startTime?: string | null;
  endTime?: string | null;
  text?: string | null;
  away?: boolean;
  repeat?: FileRepeat | null;
};

export type FileDeptEvent = FileCommon & {
  title: string;
  from: string;
  to: string;
  startTime?: string | null;
  endTime?: string | null;
  attendees?: string[];
  repeat?: FileRepeat | null;
};

export type FileBooking = FileCommon & {
  tail: string;
  from: string;
  to: string;
  crew?: string[];
  notes?: string | null;
  option?: boolean;
};

export type ImportFile = {
  format: typeof IMPORT_FORMAT;
  source?: string;
  entries: FileEntry[];
  deptEvents: FileDeptEvent[];
  bookings: FileBooking[];
  leftOut: { outlook: string; why: string }[];
};

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const TYPES: StaffEntryType[] = [
  "holiday",
  "sick",
  "course",
  "wfh",
  "birthday",
  "aog",
  "late",
  "early",
  "other",
];

function isDay(v: unknown): v is string {
  return typeof v === "string" && DAY_RE.test(v);
}

// Reads and checks the file. Throws a plain message if it isn't one.
export function parseImportFile(text: string): ImportFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That isn't an import file (it couldn't be read).");
  }
  const f = raw as Partial<ImportFile>;
  if (!f || f.format !== IMPORT_FORMAT) {
    throw new Error("That isn't an Outlook import file for this app.");
  }
  const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const file: ImportFile = {
    format: IMPORT_FORMAT,
    source: typeof f.source === "string" ? f.source : undefined,
    entries: list<FileEntry>(f.entries),
    deptEvents: list<FileDeptEvent>(f.deptEvents),
    bookings: list<FileBooking>(f.bookings),
    leftOut: list<{ outlook: string; why: string }>(f.leftOut),
  };
  const bad = (what: string, i: number) => new Error(`The file has a broken ${what} (number ${i + 1}).`);
  file.entries.forEach((e, i) => {
    if (!e || typeof e.initials !== "string" || !TYPES.includes(e.type) || !isDay(e.from) || !isDay(e.to)) {
      throw bad("person entry", i);
    }
  });
  file.deptEvents.forEach((e, i) => {
    if (!e || typeof e.title !== "string" || !isDay(e.from) || !isDay(e.to)) throw bad("department event", i);
  });
  file.bookings.forEach((b, i) => {
    if (!b || typeof b.tail !== "string" || !isDay(b.from) || !isDay(b.to)) throw bad("aircraft visit", i);
  });
  return file;
}

// ─── Plan ────────────────────────────────────────────────────────────────

// new: will be added · update: adds to an existing booking · there: already
// in the app, skipped · problem: can't be added, skipped.
export type PlanStatus = "new" | "update" | "there" | "problem";

export type PlannedEntry = {
  src: FileEntry;
  person: Staff | null;
  status: PlanStatus;
  note: string | null;
  input: StaffEntryInput | null;
};

export type PlannedDept = {
  src: FileDeptEvent;
  status: PlanStatus;
  note: string | null;
  input: DeptEventInput | null;
};

export type PlannedBooking = {
  src: FileBooking;
  status: PlanStatus;
  note: string | null;
  // new → the booking to create; update → the changes to an existing one.
  create: BookingInput | null;
  update: { bookingId: string; crew: CrewAssignment[]; option: boolean } | null;
};

export type ImportPlan = {
  entries: PlannedEntry[];
  deptEvents: PlannedDept[];
  bookings: PlannedBooking[];
};

export type LiveData = {
  staff: Staff[];
  entries: StaffEntry[]; // stored docs (series not expanded)
  deptEvents: DeptEvent[];
  bookings: Booking[];
  tails: string[]; // every aircraft in the app
};

const DAY = 86_400_000;

function toRepeat(r: FileRepeat | null | undefined): RepeatInput | null {
  if (!r) return null;
  return {
    everyWeeks: r.everyWeeks,
    weekdays: r.weekdays,
    until: r.until && isDay(r.until) ? keyToDate(r.until) : null,
    skip: Array.isArray(r.skip) ? r.skip.filter(isDay) : [],
  };
}

function fmt(key: string): string {
  const [y, m, d] = key.split("-");
  return `${d}.${m}.${y.slice(2)}`;
}

function bookingDays(b: Booking): string {
  const first = dayKey(b.from.toDate());
  const last = b.to ? dayKey(b.to.toDate()) : null;
  if (!last) return `${fmt(first)} → open`;
  return first === last ? fmt(first) : `${fmt(first)}–${fmt(last)}`;
}

export function planImport(file: ImportFile, live: LiveData): ImportPlan {
  const byInitials = new Map(live.staff.map((s) => [normaliseInitials(s.initials), s]));
  const person = (initials: string) => byInitials.get(normaliseInitials(initials)) ?? null;

  // ── Person entries ──
  const entries = file.entries.map((src): PlannedEntry => {
    const p = person(src.initials);
    if (!p) {
      return { src, person: null, status: "problem", note: `No one with the initials ${src.initials} on the people list`, input: null };
    }
    const from = keyToDate(src.from);
    const to = keyToDate(src.to);
    const input: StaffEntryInput = {
      staffId: p.id,
      type: src.type,
      text: src.text?.trim() || null,
      away: src.away ?? true,
      from,
      to,
      startTime: src.startTime && TIME_RE.test(src.startTime) ? src.startTime : null,
      endTime: src.endTime && TIME_RE.test(src.endTime) ? src.endTime : null,
      repeat: src.type === "birthday" ? null : toRepeat(src.repeat),
    };
    // Already there: a birthday on the same date (any year), or an entry of
    // the same kind for the same person starting that day — one-off or a
    // date of an existing series.
    const mine = live.entries.filter((e) => e.staffId === p.id && e.type === src.type);
    const there =
      src.type === "birthday"
        ? mine.some((e) => {
            const d = e.from.toDate();
            return d.getMonth() === from.getMonth() && d.getDate() === from.getDate();
          })
        : expandSeries(mine, from.getTime(), from.getTime() + DAY).some(
            (e) => dayKey(e.from.toDate()) === src.from,
          );
    return there
      ? { src, person: p, status: "there", note: "Already in the app", input: null }
      : { src, person: p, status: "new", note: null, input };
  });

  // ── Department events ──
  const deptEvents = file.deptEvents.map((src): PlannedDept => {
    const from = keyToDate(src.from);
    const missing: string[] = [];
    const attendeeIds: string[] = [];
    for (const i of src.attendees ?? []) {
      const p = person(i);
      if (p) attendeeIds.push(p.id);
      else missing.push(i);
    }
    const title = src.title.trim();
    const there = expandSeries(live.deptEvents, from.getTime(), from.getTime() + DAY).some(
      (e) => dayKey(e.from.toDate()) === src.from && e.title.trim().toLowerCase() === title.toLowerCase(),
    );
    if (there) return { src, status: "there", note: "Already in the app", input: null };
    return {
      src,
      status: "new",
      note: missing.length > 0 ? `Not on the people list, left out: ${missing.join(", ")}` : null,
      input: {
        title,
        from,
        to: keyToDate(src.to),
        startTime: src.startTime && TIME_RE.test(src.startTime) ? src.startTime : null,
        endTime: src.endTime && TIME_RE.test(src.endTime) ? src.endTime : null,
        attendeeIds,
        repeat: toRepeat(src.repeat),
      },
    };
  });

  // ── Aircraft visits ──
  const tails = new Set(live.tails.map((t) => normaliseTailNumber(t)));
  const bookings = file.bookings.map((src): PlannedBooking => {
    const tail = normaliseTailNumber(src.tail);
    if (!tails.has(tail)) {
      return {
        src,
        status: "problem",
        note: `${tail} isn't in the app — add it (External tab for a customer aircraft) and load the file again`,
        create: null,
        update: null,
      };
    }
    const notes: string[] = [];
    const crewIds: string[] = [];
    for (const i of src.crew ?? []) {
      const p = person(i);
      if (!p) notes.push(`${i} not on the people list, left off the crew`);
      else if (!p.aircraftTech) notes.push(`${p.initials} doesn't work on aircraft, left off the crew`);
      else crewIds.push(p.id);
    }
    const startMs = keyToDate(src.from).getTime();
    const endMs = keyToDate(src.to).getTime() + DAY;

    // The booking for this visit: same tail, overlapping the most days.
    let match: Booking | null = null;
    let best = 0;
    for (const b of live.bookings) {
      if (normaliseTailNumber(b.tailNumber) !== tail) continue;
      const span = bookingSpanMs(b);
      const overlap = Math.min(endMs, span.endMs) - Math.max(startMs, span.startMs);
      if (overlap > best) {
        best = overlap;
        match = b;
      }
    }

    if (!match) {
      return {
        src,
        status: "new",
        note: notes.length > 0 ? notes.join(" · ") : null,
        create: {
          tailNumber: tail,
          allDay: true,
          from: keyToDate(src.from),
          to: keyToDate(src.to),
          eventIds: [],
          defectIds: [],
          locationId: null,
          notes: src.notes?.trim() || null,
          crew: crewIds.map((staffId) => ({ staffId, days: null })),
          option: src.option === true,
        },
        update: null,
      };
    }

    const onAlready = new Set(match.crew.map((c) => c.staffId));
    const add = crewIds.filter((id) => !onAlready.has(id));
    const markOption = src.option === true && !match.option;
    const where = `Booking ${bookingDays(match)}`;
    if (add.length === 0 && !markOption) {
      notes.unshift(`${where} already has this`);
      return { src, status: "there", note: notes.join(" · "), create: null, update: null };
    }
    const initials = (id: string) => live.staff.find((s) => s.id === id)?.initials ?? id;
    const changes = [
      add.length > 0 ? `adds ${add.map(initials).join(", ")} to the crew` : null,
      markOption ? "marks it as an option" : null,
    ].filter(Boolean);
    notes.unshift(`${where}: ${changes.join(", ")}`);
    return {
      src,
      status: "update",
      note: notes.join(" · "),
      create: null,
      update: {
        bookingId: match.id,
        crew: [...match.crew, ...add.map((staffId) => ({ staffId, days: null }))],
        option: match.option || src.option === true,
      },
    };
  });

  return { entries, deptEvents, bookings };
}

// "11.12.26" or "11.12.26–14.12.26" for a row of the preview.
export function describeDays(from: string, to: string): string {
  return from === to ? fmt(from) : `${fmt(from)}–${fmt(to)}`;
}
