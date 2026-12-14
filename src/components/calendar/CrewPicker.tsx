import { useMemo } from "react";
import { format } from "date-fns";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { keyToDate } from "@/lib/workdays";
import {
  bookingWorkdayKeys,
  compareStaff,
  crewOnDay,
  describeDayKeys,
  entryCoversDay,
  entryLabel,
  firstName,
  isAwayAllDay,
  onListBetween,
} from "@/lib/manpower";
import { ChoiceChip } from "@/components/calendar/manpowerUi";
import type { Booking, CrewAssignment, Staff, StaffEntry } from "@/types";

type Props = {
  staff: Staff[];
  entries: StaffEntry[];
  bookings: Booking[];
  // The booking being edited (left out of "also booked"); null when new.
  bookingId: string | null;
  // Working days of the visit as day keys; null while the dates are
  // incomplete (then only "whole visit" is possible).
  visitDays: string[] | null;
  value: CrewAssignment[];
  onChange: (next: CrewAssignment[]) => void;
};

type Availability = {
  away: Array<{ key: string; label: string }>;
  elsewhere: Array<{ tail: string; keys: string[] }>;
};

// Who's on the visit. Tick people (aircraft techs) — they're on the whole
// visit. "Some days" opens day buttons for that one person. Anyone away or
// on another aircraft is shown as information, never blocked.
export default function CrewPicker({
  staff,
  entries,
  bookings,
  bookingId,
  visitDays,
  value,
  onChange,
}: Props) {
  const days = visitDays ?? [];
  const spanStart = days.length > 0 ? keyToDate(days[0]).getTime() : Date.now();
  const spanEnd =
    days.length > 0 ? keyToDate(days[days.length - 1]).getTime() + 86_400_000 : Date.now() + 86_400_000;

  const techs = useMemo(
    () =>
      staff
        .filter(
          (s) =>
            value.some((c) => c.staffId === s.id) ||
            (s.aircraftTech && onListBetween(s, spanStart, spanEnd)),
        )
        .sort(compareStaff),
    [staff, value, spanStart, spanEnd],
  );

  const availability = useMemo(() => {
    const m = new Map<string, Availability>();
    for (const s of techs) {
      const away: Availability["away"] = [];
      for (const key of days) {
        const d = keyToDate(key);
        const e = entries.find(
          (x) => x.staffId === s.id && isAwayAllDay(x) && entryCoversDay(x, d),
        );
        if (e) away.push({ key, label: entryLabel(e) });
      }
      const elsewhere: Availability["elsewhere"] = [];
      for (const b of bookings) {
        if (b.id === bookingId) continue;
        const c = b.crew.find((x) => x.staffId === s.id);
        if (!c) continue;
        const keys = days.filter((k) => crewOnDay(c, b, keyToDate(k)));
        if (keys.length > 0) elsewhere.push({ tail: b.tailNumber, keys });
      }
      m.set(s.id, { away, elsewhere });
    }
    return m;
  }, [techs, days, entries, bookings, bookingId]);

  const toggle = (id: string) => {
    if (value.some((c) => c.staffId === id)) onChange(value.filter((c) => c.staffId !== id));
    else onChange([...value, { staffId: id, days: null }]);
  };
  const setDays = (id: string, next: string[] | null) =>
    onChange(value.map((c) => (c.staffId === id ? { ...c, days: next } : c)));

  const staffById = new Map(staff.map((s) => [s.id, s]));
  const selected = value
    .map((c) => ({ c, s: staffById.get(c.staffId) }))
    .filter((x): x is { c: CrewAssignment; s: Staff } => !!x.s)
    .sort((a, b) => compareStaff(a.s, b.s));

  // One info line per kind, only for the people that have something on.
  const awayInfo = techs
    .map((s) => ({ s, a: availability.get(s.id)! }))
    .filter(({ a }) => a.away.length > 0)
    .map(({ s, a }) => {
      const all = a.away.length === days.length;
      const labels = Array.from(new Set(a.away.map((x) => x.label))).join(", ");
      return `${s.initials} ${labels}${all ? "" : ` (${describeDayKeys(a.away.map((x) => x.key))})`}`;
    });
  const elsewhereInfo = techs
    .flatMap((s) =>
      (availability.get(s.id)?.elsewhere ?? []).map(
        (e) =>
          `${s.initials} on ${e.tail}${e.keys.length === days.length ? "" : ` (${describeDayKeys(e.keys)})`}`,
      ),
    );

  if (techs.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Nobody marked "Works on aircraft" on the people list yet.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {techs.map((s) => {
          const a = availability.get(s.id)!;
          const awayAll = days.length > 0 && a.away.length === days.length;
          const busy = a.away.length > 0 || a.elsewhere.length > 0;
          const on = value.some((c) => c.staffId === s.id);
          return (
            <ChoiceChip
              key={s.id}
              selected={on}
              dim={awayAll}
              onClick={() => toggle(s.id)}
              title={[
                s.name,
                ...a.away.map((x) => `${x.label} ${format(keyToDate(x.key), "EEE d")}`),
                ...a.elsewhere.map((e) => `On ${e.tail} ${describeDayKeys(e.keys)}`),
              ].join("\n")}
            >
              <span className="font-mono font-bold">{s.initials}</span>
              <span className={cn("opacity-80", on && "opacity-100")}>{firstName(s)}</span>
              {busy && !on && (
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    awayAll ? "bg-foreground/30" : "bg-foreground/50",
                  )}
                  aria-label="Away or on another aircraft some of these days"
                />
              )}
            </ChoiceChip>
          );
        })}
      </div>

      {(awayInfo.length > 0 || elsewhereInfo.length > 0) && (
        <div className="space-y-0.5 text-[11px] text-muted-foreground">
          {awayInfo.length > 0 && (
            <p>
              <span className="font-semibold text-foreground/70">Away: </span>
              {awayInfo.join(" · ")}
            </p>
          )}
          {elsewhereInfo.length > 0 && (
            <p>
              <span className="font-semibold text-foreground/70">On other aircraft: </span>
              {elsewhereInfo.join(" · ")}
            </p>
          )}
        </div>
      )}

      {selected.length > 0 && (
        <div className="border border-foreground/15">
          {selected.map(({ c, s }) => (
            <div
              key={s.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-foreground/10 px-2 py-1.5 last:border-b-0"
            >
              <span className="flex min-w-[9rem] items-baseline gap-1.5">
                <span className="font-mono text-xs font-bold">{s.initials}</span>
                <span className="truncate text-xs">{s.name}</span>
              </span>
              {c.days === null ? (
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  Whole visit
                  {visitDays && visitDays.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setDays(s.id, [...visitDays])}
                      className="underline underline-offset-2 hover:text-foreground"
                    >
                      Only some days
                    </button>
                  )}
                </span>
              ) : (
                <span className="flex flex-wrap items-center gap-1">
                  {days.map((k) => {
                    const on = c.days!.includes(k);
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setDays(
                            s.id,
                            on ? c.days!.filter((x) => x !== k) : [...c.days!, k].sort(),
                          )
                        }
                        className={cn(
                          "border px-1.5 py-0.5 font-mono text-[10px] tabular-nums transition-colors",
                          on
                            ? "border-hangar-edge bg-hangar-bg text-hangar-fg"
                            : "border-foreground/20 text-muted-foreground hover:border-foreground/50",
                        )}
                      >
                        {format(keyToDate(k), "EEE d")}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setDays(s.id, null)}
                    className="ml-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  >
                    Whole visit
                  </button>
                </span>
              )}
              <button
                type="button"
                onClick={() => toggle(s.id)}
                className="ml-auto inline-flex h-6 w-6 items-center justify-center text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
                aria-label={`Take ${s.initials} off`}
                title={`Take ${s.initials} off this visit`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Tidy a crew list against the visit's days before saving: partial days
// outside the visit go, a person left with no days goes, and someone ticked
// for every day becomes "whole visit". Open-ended visits keep explicit days.
export function finaliseCrew(
  crew: CrewAssignment[],
  visit: Pick<Booking, "from" | "to" | "allDay">,
): CrewAssignment[] {
  const all = bookingWorkdayKeys(visit);
  const finite = visit.to != null;
  const out: CrewAssignment[] = [];
  for (const c of crew) {
    if (c.days === null) {
      out.push(c);
      continue;
    }
    const days = c.days.filter((k) => all.includes(k));
    if (days.length === 0) continue;
    out.push({ staffId: c.staffId, days: finite && all.every((k) => days.includes(k)) ? null : days });
  }
  return out;
}
