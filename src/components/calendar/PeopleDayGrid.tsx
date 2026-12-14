import { Fragment, useEffect, useMemo, useState } from "react";
import { format, isToday, startOfDay } from "date-fns";
import { Plane } from "lucide-react";
import { cn } from "@/lib/utils";
import { OPTION_EDGE } from "@/components/calendar/OptionTag";
import { publicHoliday } from "@/lib/workdays";
import {
  crewOnDay,
  deptEventClock,
  deptEventSpanMs,
  entryCoversDay,
  entryLabel,
  groupByTeam,
  onListOn,
  packLanes,
} from "@/lib/manpower";
import { bookingSpanMs, formatBookingClock, isBookingOver } from "@/lib/bookingTime";
import {
  DEPT_BLOCK_CLASS,
  EntryText,
  PersonLabel,
  entryBlockClass,
} from "@/components/calendar/manpowerUi";
import type { Booking, DeptEvent, Staff, StaffEntry } from "@/types";

type Props = {
  day: Date;
  staff: Staff[];
  entries: StaffEntry[];
  bookings: Booking[];
  deptEvents: DeptEvent[];
  showDept: boolean;
  readOnly: boolean;
  onSelectEntry: (e: StaffEntry) => void;
  onSelectBooking: (b: Booking) => void;
  onSelectDeptEvent: (e: DeptEvent) => void;
  // A click on an hour in the department lane (the time is pre-filled).
  onCreateDept: (at: Date) => void;
  // A click on a person's row.
  onCreateForPerson: (staffId: string, day: Date) => void;
};

const LABEL_PX = 188;
const ROW_PX = 40;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// Same working window as the Aircraft tab's Day view; it widens when
// something on the day starts or ends outside it.
const H0 = 6;
const H1 = 22;

type Item =
  | { kind: "entry"; entry: StaffEntry; startMs: number; endMs: number }
  | { kind: "booking"; booking: Booking; startMs: number; endMs: number }
  // A department event the person is involved in (also in the lane above).
  | { kind: "dept"; event: DeptEvent; startMs: number; endMs: number };

// The People tab's Day view: one row per person through the hours of one
// day — who's away, who's in late or leaves early, who's on which aircraft
// and when. Same colours as the week and month views.
export default function PeopleDayGrid({
  day,
  staff,
  entries,
  bookings,
  deptEvents,
  showDept,
  readOnly,
  onSelectEntry,
  onSelectBooking,
  onSelectDeptEvent,
  onCreateDept,
  onCreateForPerson,
}: Props) {
  const dayStart = startOfDay(day).getTime();
  const dayEnd = dayStart + DAY;
  const at = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return dayStart + h * HOUR + m * 60_000;
  };

  // Ticks once a minute for the "now" line and lighter-once-over colours.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const groups = useMemo(
    () => groupByTeam(staff.filter((s) => onListOn(s, day))),
    [staff, dayStart],
  );

  // A late start runs from the start of the day to the arrival, leaving
  // early from the departure to the end; other times are exact; no times =
  // the whole day.
  const entrySpan = (e: StaffEntry): [number, number] => {
    if (e.type === "late" && e.endTime) return [dayStart, at(e.endTime)];
    if (e.type === "early" && e.startTime) return [at(e.startTime), dayEnd];
    if (e.startTime || e.endTime) {
      return [e.startTime ? at(e.startTime) : dayStart, e.endTime ? at(e.endTime) : dayEnd];
    }
    return [dayStart, dayEnd];
  };

  const deptItems = useMemo(
    () =>
      deptEvents
        .filter((e) => entryCoversDay(e, day))
        .map((e) => {
          if (e.startTime || e.endTime) {
            const { startMs, endMs } = deptEventSpanMs(e);
            return { e, startMs, endMs };
          }
          return { e, startMs: dayStart, endMs: dayEnd };
        }),
    [deptEvents, dayStart],
  );

  const itemsByPerson = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const g of groups) {
      for (const p of g.people) {
        const items: Item[] = [];
        for (const e of entries) {
          if (e.staffId !== p.id || !entryCoversDay(e, day)) continue;
          const [s, t] = entrySpan(e);
          items.push({ kind: "entry", entry: e, startMs: s, endMs: t });
        }
        for (const b of bookings) {
          const c = b.crew.find((x) => x.staffId === p.id);
          if (!c || !crewOnDay(c, b, day)) continue;
          const span = bookingSpanMs(b);
          items.push({
            kind: "booking",
            booking: b,
            startMs: Math.max(dayStart, span.startMs),
            endMs: Math.min(dayEnd, span.endMs),
          });
        }
        if (showDept) {
          for (const d of deptItems) {
            if (!d.e.attendeeIds.includes(p.id)) continue;
            items.push({
              kind: "dept",
              event: d.e,
              startMs: Math.max(dayStart, d.startMs),
              endMs: Math.min(dayEnd, d.endMs),
            });
          }
        }
        m.set(p.id, items);
      }
    }
    return m;
    // `entrySpan`/`at` only read dayStart.
  }, [groups, entries, bookings, deptItems, showDept, dayStart]);


  // Hours shown: 06–22, widened to whole hours around anything timed that
  // starts or ends outside them.
  const [h0, h1] = useMemo(() => {
    let lo = H0;
    let hi = H1;
    const consider = (startMs: number, endMs: number) => {
      if (startMs > dayStart && startMs < dayEnd) lo = Math.min(lo, Math.floor((startMs - dayStart) / HOUR));
      if (endMs > dayStart && endMs < dayEnd) hi = Math.max(hi, Math.ceil((endMs - dayStart) / HOUR));
    };
    for (const items of itemsByPerson.values()) items.forEach((it) => consider(it.startMs, it.endMs));
    if (showDept) deptItems.forEach((it) => consider(it.startMs, it.endMs));
    return [Math.max(0, lo), Math.min(24, hi)];
  }, [itemsByPerson, deptItems, showDept, dayStart]);

  const n = h1 - h0;
  const hours = Array.from({ length: n }, (_, i) => h0 + i);
  const posOf = (ms: number) => Math.min(n, Math.max(0, (ms - dayStart) / HOUR - h0));
  const style = (startMs: number, endMs: number) => {
    const a = posOf(startMs);
    const b = posOf(endMs);
    return {
      left: `calc(${LABEL_PX}px + (100% - ${LABEL_PX}px) * ${a} / ${n})`,
      width: `calc((100% - ${LABEL_PX}px) * ${Math.max(0, b - a)} / ${n})`,
      minWidth: 4,
    };
  };
  const gridTemplate = `${LABEL_PX}px repeat(${n}, minmax(0, 1fr))`;

  const deptLanes = useMemo(() => {
    const items = deptItems.map((it) => ({ ...it, start: it.startMs, end: it.endMs }));
    const { lanes, laneOf } = packLanes(items);
    return { items, lanes: Math.max(1, lanes), laneOf };
  }, [deptItems]);

  if (staff.length === 0) {
    return (
      <div className="border border-dashed border-foreground/25 bg-card p-8 text-center text-sm text-muted-foreground">
        No people on the list yet. Use <span className="font-semibold text-foreground">Manage people</span>{" "}
        to add them, or import the Excel list.
      </div>
    );
  }

  const hol = publicHoliday(day);
  const nowMs = now.getTime();
  const nowPos = isToday(day) && nowMs >= dayStart + h0 * HOUR && nowMs < dayStart + h1 * HOUR ? posOf(nowMs) : null;
  const cellBg = cn(hol?.official && "bg-foreground/[0.05]");

  return (
    <div className="relative select-none border border-foreground/20 bg-card">
      {/* Header: hours */}
      <div
        className="grid border-b border-foreground/15 bg-foreground/[0.04]"
        style={{ gridTemplateColumns: gridTemplate, height: 36 }}
      >
        <div className="flex flex-col justify-end border-r border-foreground/15 px-2 py-1">
          {hol && (
            <span className="truncate text-[8px] font-bold uppercase tracking-spec text-muted-foreground">
              {hol.name}
            </span>
          )}
          <span className="text-[10px] font-bold uppercase tracking-spec text-muted-foreground">Person</span>
        </div>
        {hours.map((h) => (
          <div key={h} className="flex items-end border-r border-foreground/10 px-1 py-1 last:border-r-0">
            <span className="font-mono text-[11px] font-semibold tabular-nums leading-none">
              {String(h).padStart(2, "0")}
            </span>
            <span className="font-mono text-[9px] tabular-nums leading-none text-muted-foreground">:00</span>
          </div>
        ))}
      </div>

      {/* Department lane */}
      {showDept && (
        <div
          className="relative grid border-b border-foreground/15"
          style={{ gridTemplateColumns: gridTemplate, height: deptLanes.lanes * 20 + 8 }}
        >
          <div className="flex items-center border-r border-foreground/15 px-2 text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
            Department
          </div>
          {hours.map((h) => (
            <button
              key={h}
              type="button"
              disabled={readOnly}
              onClick={() => onCreateDept(new Date(dayStart + h * HOUR))}
              aria-label={`Add department event at ${String(h).padStart(2, "0")}:00`}
              className={cn(
                "border-r border-foreground/[0.07] transition-colors last:border-r-0",
                cellBg,
                !readOnly && "hover:bg-accent/15",
              )}
            />
          ))}
          {deptLanes.items.map((it) => {
            const lane = deptLanes.laneOf.get(it) ?? 0;
            const clock = deptEventClock(it.e);
            return (
              <button
                key={it.e.id}
                type="button"
                onClick={() => onSelectDeptEvent(it.e)}
                title={[it.e.title, clock].filter(Boolean).join(" · ")}
                className={cn(
                  "absolute flex items-center gap-1 overflow-hidden whitespace-nowrap border px-1 text-left text-[11px] transition-colors",
                  DEPT_BLOCK_CLASS,
                )}
                style={{ ...style(it.startMs, it.endMs), top: 4 + lane * 20, height: 18 }}
              >
                {clock && <span className="font-mono text-[10px] font-semibold">{clock}</span>}
                <span className="font-medium">{it.e.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* People, by team */}
      {groups.map((g) => (
        <Fragment key={g.team}>
          <div className="border-b border-foreground/10 bg-foreground/[0.04] px-2 py-0.5">
            <span className="label-eyebrow-strong">
              {g.team} · {g.people.length}
            </span>
          </div>
          {g.people.map((p) => {
            const items = itemsByPerson.get(p.id) ?? [];
            const packed = packLanes(items.map((it) => ({ it, start: it.startMs, end: it.endMs })));
            const lanes = Math.max(1, packed.lanes);
            const laneH = (ROW_PX - 4) / lanes;
            const tiny = lanes > 1;
            return (
              <div
                key={p.id}
                className="relative grid border-b border-foreground/10 last:border-b-0"
                style={{ gridTemplateColumns: gridTemplate, height: ROW_PX }}
              >
                <PersonLabel person={p} />
                {hours.map((h) => (
                  <button
                    key={h}
                    type="button"
                    disabled={readOnly}
                    onClick={() => onCreateForPerson(p.id, day)}
                    aria-label={`Add for ${p.initials} on ${format(day, "PP")}`}
                    className={cn(
                      "border-r border-foreground/[0.07] transition-colors last:border-r-0",
                      cellBg,
                      readOnly ? "cursor-default" : "hover:bg-accent/15",
                    )}
                  />
                ))}
                {[...packed.laneOf.entries()].map(([{ it }, lane], i) => {
                  const pos = { ...style(it.startMs, it.endMs), top: 2 + lane * laneH, height: laneH - 1 };
                  if (it.kind === "booking") {
                    const b = it.booking;
                    const over = isBookingOver(b, now);
                    const clock = formatBookingClock(b);
                    return (
                      <button
                        key={`b-${b.id}-${i}`}
                        type="button"
                        onClick={() => onSelectBooking(b)}
                        title={[`${p.initials} on ${b.tailNumber}`, b.option ? "option" : null, clock, b.notes].filter(Boolean).join(" · ")}
                        className={cn(
                          "absolute z-10 flex items-center gap-1 overflow-hidden whitespace-nowrap border px-1 text-left transition-colors",
                          tiny ? "text-[10px]" : "text-[11px]",
                          over
                            ? "border-hangar-past-edge bg-hangar-past-bg text-hangar-past-fg hover:bg-hangar-past-bg/70"
                            : "border-hangar-edge bg-hangar-bg text-hangar-fg hover:bg-hangar-bg/75",
                          b.option && OPTION_EDGE,
                        )}
                        style={pos}
                      >
                        {!tiny && <Plane className="h-3 w-3 shrink-0 opacity-70" />}
                        <span className="font-mono font-bold tracking-stamp">{b.tailNumber}</span>
                        {clock && <span className="font-mono text-[10px] opacity-80">{clock}</span>}
                      </button>
                    );
                  }
                  if (it.kind === "dept") {
                    const ev = it.event;
                    const clock = deptEventClock(ev);
                    return (
                      <button
                        key={`d-${ev.id}-${i}`}
                        type="button"
                        onClick={() => onSelectDeptEvent(ev)}
                        title={[ev.title, clock].filter(Boolean).join(" · ")}
                        className={cn(
                          "absolute z-10 flex items-center gap-1 overflow-hidden whitespace-nowrap border px-1 text-left transition-colors",
                          tiny ? "text-[10px] leading-none" : "text-[11px]",
                          DEPT_BLOCK_CLASS,
                        )}
                        style={pos}
                      >
                        <span className="font-medium">{ev.title}</span>
                        {clock && !tiny && (
                          <span className="font-mono text-[10px] opacity-80">{clock}</span>
                        )}
                      </button>
                    );
                  }
                  const e = it.entry;
                  return (
                    <button
                      key={`e-${e.id}-${i}`}
                      type="button"
                      onClick={() => onSelectEntry(e)}
                      title={`${p.name} · ${entryLabel(e)}`}
                      className={cn(
                        "absolute z-10 flex items-center overflow-hidden whitespace-nowrap border px-1 text-left transition-colors",
                        tiny ? "text-[10px] leading-none" : "text-[11px]",
                        entryBlockClass(e),
                      )}
                      style={pos}
                    >
                      <EntryText entry={e} label={entryLabel(e)} />
                    </button>
                  );
                })}
              </div>
            );
          })}
        </Fragment>
      ))}

      {nowPos != null && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-accent"
          style={{ left: `calc(${LABEL_PX}px + (100% - ${LABEL_PX}px) * ${nowPos} / ${n})` }}
        />
      )}
    </div>
  );
}
