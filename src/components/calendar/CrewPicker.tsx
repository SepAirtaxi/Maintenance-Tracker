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
import { isBookingOver } from "@/lib/bookingTime";
import { ChoiceChip, EntryText, entryBlockClass } from "@/components/calendar/manpowerUi";
import { OPTION_EDGE, OPTION_TITLE } from "@/components/calendar/OptionTag";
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

// Something that takes a person off this visit on some of its days: away
// the whole day (one item per reason), or crew on another booking.
type Busy =
  | { kind: "away"; label: string; entry: StaffEntry; keys: string[] }
  | { kind: "aircraft"; booking: Booking; keys: string[] };

type Availability = {
  // Visit days the person is away all day (all of them = greyed chip).
  awayDays: number;
  // In date order.
  items: Busy[];
};

// Who's on the visit. Tick people (aircraft techs) — they're on the whole
// visit. "Some days" opens day buttons for that one person. Anyone away or
// on another aircraft is shown as information, never blocked: one line per
// person, their other commitments as tags in date order.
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
      const mine = entries.filter((x) => x.staffId === s.id && isAwayAllDay(x));
      // Same reason on several days (a repeating course) = one tag.
      const byLabel = new Map<string, { entry: StaffEntry; keys: string[] }>();
      const awayDays = new Set<string>();
      for (const key of days) {
        const d = keyToDate(key);
        for (const e of mine) {
          if (!entryCoversDay(e, d)) continue;
          awayDays.add(key);
          const label = entryLabel(e);
          const g = byLabel.get(label) ?? { entry: e, keys: [] };
          if (!g.keys.includes(key)) g.keys.push(key);
          byLabel.set(label, g);
        }
      }
      const items: Busy[] = Array.from(byLabel, ([label, g]) => ({
        kind: "away" as const,
        label,
        entry: g.entry,
        keys: g.keys,
      }));
      for (const b of bookings) {
        if (b.id === bookingId) continue;
        const c = b.crew.find((x) => x.staffId === s.id);
        if (!c) continue;
        const keys = days.filter((k) => crewOnDay(c, b, keyToDate(k)));
        if (keys.length > 0) items.push({ kind: "aircraft", booking: b, keys });
      }
      items.sort(
        (a, b) =>
          a.keys[0].localeCompare(b.keys[0]) ||
          (a.kind === b.kind ? 0 : a.kind === "away" ? -1 : 1),
      );
      m.set(s.id, { awayDays: awayDays.size, items });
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

  // Only the people that have something on, in the chips' order.
  const busyPeople = techs.filter((s) => (availability.get(s.id)?.items.length ?? 0) > 0);
  const when = (keys: string[]) =>
    keys.length === days.length ? "whole visit" : describeDayKeys(keys);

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
          const awayAll = days.length > 0 && a.awayDays === days.length;
          const busy = a.items.length > 0;
          const on = value.some((c) => c.staffId === s.id);
          return (
            <ChoiceChip
              key={s.id}
              selected={on}
              dim={awayAll}
              onClick={() => toggle(s.id)}
              title={[
                s.name,
                ...a.items.map((x) =>
                  x.kind === "away"
                    ? `${x.label}: ${when(x.keys)}`
                    : `On ${x.booking.tailNumber}: ${when(x.keys)}`,
                ),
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

      {busyPeople.length > 0 && (
        <div className="space-y-1 pt-0.5">
          <p className="label-eyebrow">Away or on another aircraft during this visit</p>
          <div className="border-y border-foreground/10">
            {busyPeople.map((s) => {
              const on = value.some((c) => c.staffId === s.id);
              return (
                <div
                  key={s.id}
                  className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-2 border-b border-foreground/10 py-1 last:border-b-0"
                >
                  {/* Initials in navy when the person is on this visit too,
                      like their chip above. */}
                  <span
                    className="flex min-w-0 items-center gap-1.5 py-px"
                    title={on ? `${s.name} · on this visit` : s.name}
                  >
                    <span
                      className={cn(
                        "w-9 shrink-0 px-1 font-mono text-[11px] font-bold leading-4 tracking-stamp",
                        on && "bg-primary text-primary-foreground",
                      )}
                    >
                      {s.initials}
                    </span>
                    <span className="truncate text-[11px] leading-4 text-muted-foreground">
                      {firstName(s)}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-wrap gap-1">
                    {availability.get(s.id)!.items.map((x, i) => (
                      <BusyTag key={i} item={x} when={when(x.keys)} />
                    ))}
                  </span>
                </div>
              );
            })}
          </div>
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

// One commitment as a small tag, in the People tab's colours: green for
// another aircraft (dashed if an option, lighter once over), grey / heather
// for away. Information only — not clickable.
function BusyTag({ item, when }: { item: Busy; when: string }) {
  const dates =
    when === "whole visit" ? (
      <span className="shrink-0 text-[10px]">whole visit</span>
    ) : (
      <span className="min-w-0 truncate font-mono text-[10px] tabular-nums">{when}</span>
    );
  const shape =
    "inline-flex max-w-full items-baseline gap-1.5 border px-1.5 py-px text-[11px] leading-4";
  if (item.kind === "aircraft") {
    const b = item.booking;
    return (
      <span
        title={`On ${b.tailNumber}: ${when}${b.option ? ` · ${OPTION_TITLE}` : ""}`}
        className={cn(
          shape,
          isBookingOver(b)
            ? "border-hangar-past-edge bg-hangar-past-bg text-hangar-past-fg"
            : "border-hangar-edge bg-hangar-bg text-hangar-fg",
          b.option && OPTION_EDGE,
        )}
      >
        <span className="shrink-0 font-mono font-bold tracking-stamp">{b.tailNumber}</span>
        {dates}
      </span>
    );
  }
  return (
    <span
      title={`${item.label}: ${when}`}
      className={cn(shape, entryBlockClass(item.entry), "hover:brightness-100")}
    >
      <span className="min-w-0 truncate">
        <EntryText entry={item.entry} label={item.label} />
      </span>
      {dates}
    </span>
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
