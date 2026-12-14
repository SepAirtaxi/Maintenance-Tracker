import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { format, getISOWeek, isToday } from "date-fns";
import { Plane } from "lucide-react";
import { cn } from "@/lib/utils";
import { OPTION_EDGE } from "@/components/calendar/OptionTag";
import { publicHoliday } from "@/lib/workdays";
import {
  crewOnDay,
  deptEventClock,
  entryCoversDay,
  entryLabel,
  groupByTeam,
  mergeRuns,
  onListBetween,
  onListOn,
  packLanes,
} from "@/lib/manpower";
import { isBookingOver } from "@/lib/bookingTime";
import {
  DEPT_BLOCK_CLASS,
  EntryText,
  PersonLabel,
  entryBlockClass,
} from "@/components/calendar/manpowerUi";
import type { Booking, DeptEvent, Staff, StaffEntry } from "@/types";

type Props = {
  // Working days on screen (weekends left out).
  days: Date[];
  compact: boolean; // month view: narrow columns
  staff: Staff[];
  entries: StaffEntry[];
  bookings: Booking[];
  deptEvents: DeptEvent[];
  showDept: boolean;
  readOnly: boolean;
  onSelectEntry: (e: StaffEntry) => void;
  onSelectBooking: (b: Booking) => void;
  onSelectDeptEvent: (e: DeptEvent) => void;
  onCreateDept: (day: Date) => void;
  // A click, or a drag across several days, on a person's row.
  onCreateForPerson: (staffId: string, from: Date, to: Date) => void;
  onOpenDay: (day: Date) => void;
};

const LABEL_PX = 188;
const ROW_PX = 40;

type Block =
  | { kind: "entry"; entry: StaffEntry; start: number; end: number }
  | { kind: "booking"; booking: Booking; start: number; end: number }
  // A department event the person is involved in (also in the lane above).
  | { kind: "dept"; event: DeptEvent; start: number; end: number };

// One row per person, grouped by team, Monday–Friday only. Grey blocks are
// away / notes, green blocks the aircraft they're on. Empty = at work and
// (for aircraft techs) free.
export default function PeopleGrid({
  days,
  compact,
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
  onOpenDay,
}: Props) {
  const n = days.length;
  const windowStart = days[0]?.getTime() ?? 0;
  const windowEnd = (days[n - 1]?.getTime() ?? 0) + 86_400_000;
  const now = new Date();

  const groups = useMemo(
    () => groupByTeam(staff.filter((s) => onListBetween(s, windowStart, windowEnd))),
    [staff, windowStart, windowEnd],
  );

  // Blocks per person: entries merged over consecutive visible days, and
  // each booking they're on merged the same way.
  const blocksByPerson = useMemo(() => {
    const m = new Map<string, { blocks: Block[]; lanes: number; laneOf: Map<Block, number> }>();
    for (const g of groups) {
      for (const p of g.people) {
        const blocks: Block[] = [];
        for (const e of entries) {
          if (e.staffId !== p.id) continue;
          for (const run of mergeRuns(days, (d) => (entryCoversDay(e, d) ? "x" : null))) {
            blocks.push({ kind: "entry", entry: e, start: run.start, end: run.end });
          }
        }
        for (const b of bookings) {
          const c = b.crew.find((x) => x.staffId === p.id);
          if (!c) continue;
          for (const run of mergeRuns(days, (d) => (crewOnDay(c, b, d) ? "x" : null))) {
            blocks.push({ kind: "booking", booking: b, start: run.start, end: run.end });
          }
        }
        if (showDept) {
          for (const e of deptEvents) {
            if (!e.attendeeIds.includes(p.id)) continue;
            for (const run of mergeRuns(days, (d) => (entryCoversDay(e, d) ? "x" : null))) {
              blocks.push({ kind: "dept", event: e, start: run.start, end: run.end });
            }
          }
        }
        // Aircraft first so they take the top lane, then away / notes.
        const order = { booking: 0, entry: 1, dept: 2 } as const;
        blocks.sort((a, b) => order[a.kind] - order[b.kind]);
        const { lanes, laneOf } = packLanes(blocks);
        m.set(p.id, { blocks, lanes, laneOf });
      }
    }
    return m;
  }, [groups, entries, bookings, deptEvents, showDept, days]);

  const deptLane = useMemo(() => {
    const items = deptEvents
      .map((e) => {
        const run = mergeRuns(days, (d) => (entryCoversDay(e, d) ? "x" : null))[0];
        return run ? { e, start: run.start, end: run.end } : null;
      })
      .filter((x): x is { e: DeptEvent; start: number; end: number } => !!x);
    const { lanes, laneOf } = packLanes(items);
    return { items, lanes: Math.max(1, lanes), laneOf };
  }, [deptEvents, days]);

  // ── Drag to pick several days on one row ──
  const [sel, setSel] = useState<{ staffId: string; a: number; b: number } | null>(null);
  const selRef = useRef(sel);
  selRef.current = sel;
  useEffect(() => {
    if (!sel) return undefined;
    const up = () => {
      const s = selRef.current;
      setSel(null);
      if (!s) return;
      const lo = Math.min(s.a, s.b);
      const hi = Math.max(s.a, s.b);
      onCreateForPerson(s.staffId, days[lo], days[hi]);
    };
    window.addEventListener("pointerup", up, { once: true });
    return () => window.removeEventListener("pointerup", up);
    // Only (re)arm when a drag starts.
  }, [sel !== null]);

  const gridTemplate = `${LABEL_PX}px repeat(${n}, minmax(0, 1fr))`;
  const pos = (start: number, end: number) => ({
    left: `calc(${LABEL_PX}px + (100% - ${LABEL_PX}px) * ${start} / ${n})`,
    width: `calc((100% - ${LABEL_PX}px) * ${end - start} / ${n})`,
  });

  if (staff.length === 0) {
    return (
      <div className="border border-dashed border-foreground/25 bg-card p-8 text-center text-sm text-muted-foreground">
        No people on the list yet. Use <span className="font-semibold text-foreground">Manage people</span>{" "}
        to add them, or import the Excel list.
      </div>
    );
  }

  const dayBg = (d: Date) =>
    cn(
      isToday(d) && "bg-accent/10",
      publicHoliday(d)?.official && "bg-foreground/[0.05]",
    );

  return (
    <div className="relative select-none border border-foreground/20 bg-card">
      {/* Header */}
      <div
        className="grid border-b border-foreground/15 bg-foreground/[0.04]"
        style={{ gridTemplateColumns: gridTemplate, height: 36 }}
      >
        <div className="flex items-end border-r border-foreground/15 px-2 py-1 text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
          Person
        </div>
        {days.map((d, i) => {
          const hol = publicHoliday(d);
          const monday = d.getDay() === 1;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onOpenDay(d)}
              title={`${format(d, "EEEE d MMMM")}${hol ? ` · ${hol.name}` : ""} — open the day`}
              className={cn(
                "flex flex-col justify-end overflow-hidden border-r border-foreground/10 px-1 py-1 text-center transition-colors last:border-r-0 hover:bg-foreground/[0.06]",
                monday && "border-l border-l-foreground/25",
                isToday(d) && "bg-accent/25 hover:bg-accent/35",
              )}
            >
              <span className="truncate text-[8px] font-bold uppercase tracking-spec text-muted-foreground">
                {isToday(d) ? "Today" : hol ? hol.name : monday ? `W${getISOWeek(d)}` : " "}
              </span>
              <span className="flex items-baseline justify-center gap-1 leading-none">
                <span className="text-[9px] uppercase tracking-spec text-muted-foreground">
                  {compact ? format(d, "EEEEE") : format(d, "EEE")}
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums">{format(d, "d")}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Department lane */}
      {showDept && (
        <div
          className="relative grid border-b border-foreground/15"
          style={{ gridTemplateColumns: gridTemplate, height: deptLane.lanes * 20 + 8 }}
        >
          <div className="flex items-center border-r border-foreground/15 px-2 text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
            Department
          </div>
          {days.map((d, i) => (
            <button
              key={i}
              type="button"
              disabled={readOnly}
              onClick={() => onCreateDept(d)}
              aria-label={`Add department event on ${format(d, "PP")}`}
              className={cn(
                "border-r border-foreground/[0.07] transition-colors last:border-r-0",
                d.getDay() === 1 && "border-l border-l-foreground/25",
                dayBg(d),
                !readOnly && "hover:bg-accent/15",
              )}
            />
          ))}
          {deptLane.items.map((it) => {
            const lane = deptLane.laneOf.get(it) ?? 0;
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
                style={{ ...pos(it.start, it.end), top: 4 + lane * 20, height: 18 }}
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
            const info = blocksByPerson.get(p.id);
            const lanes = Math.max(1, info?.lanes ?? 1);
            const laneH = (ROW_PX - 4) / lanes;
            return (
              <div
                key={p.id}
                className="relative grid border-b border-foreground/10 last:border-b-0"
                style={{ gridTemplateColumns: gridTemplate, height: ROW_PX }}
              >
                <PersonLabel person={p} />
                {days.map((d, i) => {
                  const onList = onListOn(p, d);
                  const inSel =
                    sel?.staffId === p.id && i >= Math.min(sel.a, sel.b) && i <= Math.max(sel.a, sel.b);
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={readOnly || !onList}
                      onPointerDown={(e) => {
                        if (e.button !== 0 || readOnly || !onList) return;
                        e.preventDefault();
                        setSel({ staffId: p.id, a: i, b: i });
                      }}
                      onPointerEnter={() =>
                        setSel((s) => (s && s.staffId === p.id ? { ...s, b: i } : s))
                      }
                      aria-label={`${p.initials} on ${format(d, "PP")}`}
                      className={cn(
                        "border-r border-foreground/[0.07] transition-colors last:border-r-0",
                        d.getDay() === 1 && "border-l border-l-foreground/25",
                        dayBg(d),
                        !onList && "bg-[repeating-linear-gradient(135deg,transparent_0_4px,hsl(var(--foreground)/0.06)_4px_5px)]",
                        !readOnly && onList && "hover:bg-accent/15",
                        inSel && "bg-accent/30",
                        (readOnly || !onList) && "cursor-default",
                      )}
                    />
                  );
                })}
                {info?.blocks.map((blk, bi) => {
                  const lane = info.laneOf.get(blk) ?? 0;
                  const style = { ...pos(blk.start, blk.end), top: 2 + lane * laneH, height: laneH - 1 };
                  const tiny = lanes > 1;
                  if (blk.kind === "booking") {
                    const b = blk.booking;
                    const over = isBookingOver(b, now);
                    const partial = b.crew.find((c) => c.staffId === p.id)?.days != null;
                    return (
                      <button
                        key={`b-${b.id}-${bi}`}
                        type="button"
                        onClick={() => onSelectBooking(b)}
                        title={`${p.initials} on ${b.tailNumber}${b.option ? " (option)" : ""}${partial ? " (some days)" : ""}${b.notes ? ` · ${b.notes}` : ""}`}
                        className={cn(
                          "absolute flex items-center gap-1 overflow-hidden whitespace-nowrap border px-1 text-left transition-colors",
                          tiny ? "text-[10px]" : "text-[11px]",
                          over
                            ? "border-hangar-past-edge bg-hangar-past-bg text-hangar-past-fg hover:bg-hangar-past-bg/70"
                            : "border-hangar-edge bg-hangar-bg text-hangar-fg hover:bg-hangar-bg/75",
                          b.option && OPTION_EDGE,
                        )}
                        style={style}
                      >
                        {!tiny && <Plane className="h-3 w-3 shrink-0 opacity-70" />}
                        <span className="font-mono font-bold tracking-stamp">{b.tailNumber}</span>
                      </button>
                    );
                  }
                  if (blk.kind === "dept") {
                    const ev = blk.event;
                    const clock = deptEventClock(ev);
                    return (
                      <button
                        key={`d-${ev.id}-${bi}`}
                        type="button"
                        onClick={() => onSelectDeptEvent(ev)}
                        title={[ev.title, clock].filter(Boolean).join(" · ")}
                        className={cn(
                          "absolute flex items-center gap-1 overflow-hidden whitespace-nowrap border px-1 text-left transition-colors",
                          tiny ? "text-[10px] leading-none" : "text-[11px]",
                          DEPT_BLOCK_CLASS,
                        )}
                        style={style}
                      >
                        {clock && !tiny && (
                          <span className="font-mono text-[10px] font-semibold">{clock}</span>
                        )}
                        <span className="font-medium">{ev.title}</span>
                      </button>
                    );
                  }
                  const e = blk.entry;
                  return (
                    <button
                      key={`e-${e.id}-${bi}`}
                      type="button"
                      onClick={() => onSelectEntry(e)}
                      title={`${p.name} · ${entryLabel(e)}`}
                      className={cn(
                        "absolute flex items-center overflow-hidden whitespace-nowrap border px-1 text-left transition-colors",
                        tiny ? "text-[10px] leading-none" : "text-[11px]",
                        entryBlockClass(e),
                      )}
                      style={style}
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
    </div>
  );
}
