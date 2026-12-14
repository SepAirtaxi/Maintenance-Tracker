import { Fragment, useEffect, useMemo, useState } from "react";
import {
  addDays,
  addHours,
  differenceInCalendarDays,
  format,
  getISOWeek,
  isSameDay,
  isToday,
  startOfDay,
} from "date-fns";
import { Building2, Check, MapPin, StickyNote, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { OPTION_EDGE, OptionTag } from "@/components/calendar/OptionTag";
import { getAircraftStatus } from "@/lib/aircraftStatus";
import { isExternal, isOwnFleet, isReleased } from "@/lib/fleet";
import {
  buildBookingGroups,
  describeBookingGroups,
} from "@/lib/bookingDisplay";
import {
  bookingSpanMs,
  formatBookingClock,
  isBookingOver,
} from "@/lib/bookingTime";
import {
  compareStaff,
  deptEventClock,
  deptEventSpanMs,
  describeDayKeys,
  packLanes,
} from "@/lib/manpower";
import { DEPT_BLOCK_CLASS } from "@/components/calendar/manpowerUi";
import {
  FLIGHTLOGGER_KIND_LABEL,
  type FlightloggerBooking,
} from "@/services/flightloggerBookings";
import type {
  Aircraft,
  Booking,
  Defect,
  DeptEvent,
  Location,
  MaintenanceEvent,
  Staff,
} from "@/types";

export type CalendarViewMode = "day" | "week" | "month";

type Props = {
  viewMode: CalendarViewMode;
  // The days on screen — one for the day view.
  days: Date[];
  fleet: Aircraft[];
  bookings: Booking[];
  // Ops-side bookings from Flightlogger, already filtered to the ones to
  // show (own fleet, no maintenance blocks). Empty when switched off.
  flightloggerBookings: FlightloggerBooking[];
  events: MaintenanceEvent[];
  defects: Defect[];
  locations: Location[];
  readOnly: boolean;
  onSelectBooking: (booking: Booking) => void;
  // Clicking a Flightlogger block shows its (read-only) details.
  onSelectFlightlogger: (booking: FlightloggerBooking) => void;
  // `at` is the clicked day (midnight), or day + hour in the day view.
  onCreateForCell: (tail: string, at: Date) => void;
  // Clicking a date in the week/month header opens that day.
  onOpenDay: (day: Date) => void;
  // Manpower planning (members only): crew initials on the blocks, and the
  // department row along the top when `deptEvents` is given.
  staffById?: ReadonlyMap<string, Staff>;
  deptEvents?: DeptEvent[];
  onSelectDeptEvent?: (e: DeptEvent) => void;
  onCreateDept?: (at: Date) => void;
};

const TAIL_COL_PX = 84;
// Marker for the divider row between own-fleet and external rows.
const EXTERNAL_HEADER = "external-header" as const;
const ROW_HEIGHT_PX = 36;
const HEADER_HEIGHT_PX = 36;

// In the week and month views each day column stands for these hours, so
// daytime work isn't squeezed into the middle of a 24-hour column. Timed
// bookings earlier or later pin to the column edge; all-day bookings fill
// the column. The day view widens past them when a booking needs it.
const DAY_START_H = 6;
const DAY_END_H = 22;

// ─── Time axis ─────────────────────────────────────────────────────────────
// Every view is one horizontal time scale: columns are days (week/month) or
// hours (day). Bookings of both kinds are drawn from their exact span, so
// all-day, timed and Flightlogger blocks share one way of being placed.

type Column = {
  key: string;
  // What a click on an empty cell books from.
  at: Date;
  weekend: boolean;
  today: boolean;
};

type Axis = {
  columns: Column[];
  startMs: number; // window start (inclusive)
  endMs: number; // window end (exclusive)
  // A moment → position in columns from the left, clamped to 0…columns.length.
  position: (ms: number) => number;
};

function hourOf(d: Date): number {
  return d.getHours() + d.getMinutes() / 60;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function buildDaysAxis(days: Date[]): Axis {
  const first = startOfDay(days[0]);
  const n = days.length;
  return {
    columns: days.map((d) => ({
      key: d.toISOString(),
      at: startOfDay(d),
      weekend: d.getDay() === 0 || d.getDay() === 6,
      today: isToday(d),
    })),
    startMs: first.getTime(),
    endMs: addDays(first, n).getTime(),
    position: (ms) => {
      if (!Number.isFinite(ms)) return ms > 0 ? n : 0;
      const t = new Date(ms);
      const i = differenceInCalendarDays(t, first);
      if (i < 0) return 0;
      if (i >= n) return n;
      const f = (hourOf(t) - DAY_START_H) / (DAY_END_H - DAY_START_H);
      return i + clamp(f, 0, 1);
    },
  };
}

function buildHoursAxis(day: Date, h0: number, h1: number): Axis {
  const d0 = startOfDay(day);
  const n = h1 - h0;
  return {
    columns: Array.from({ length: n }, (_, i) => {
      const at = addHours(d0, h0 + i);
      return { key: at.toISOString(), at, weekend: false, today: false };
    }),
    startMs: d0.getTime(),
    endMs: addDays(d0, 1).getTime(),
    position: (ms) => {
      if (!Number.isFinite(ms)) return ms > 0 ? n : 0;
      const t = new Date(ms);
      if (t < d0) return 0;
      if (!isSameDay(t, d0)) return n;
      return clamp(hourOf(t) - h0, 0, n);
    },
  };
}

// The day view shows 06–22 unless a timed booking starts or ends outside it
// on that day; then the range widens to whole hours around it.
function dayViewHours(
  day: Date,
  spans: Array<{ start: Date; end: Date }>,
): [number, number] {
  let h0 = DAY_START_H;
  let h1 = DAY_END_H;
  for (const { start, end } of spans) {
    if (isSameDay(start, day)) h0 = Math.min(h0, Math.floor(hourOf(start)));
    if (isSameDay(end, day)) h1 = Math.max(h1, Math.ceil(hourOf(end)));
  }
  return [clamp(h0, 0, 23), clamp(h1, 1, 24)];
}

function blockStyle(axis: Axis, startMs: number, endMs: number) {
  const n = axis.columns.length;
  const a = axis.position(startMs);
  const b = axis.position(endMs);
  return {
    left: `calc(${TAIL_COL_PX}px + (100% - ${TAIL_COL_PX}px) * ${a} / ${n})`,
    width: `calc((100% - ${TAIL_COL_PX}px) * ${Math.max(0, b - a)} / ${n})`,
  };
}

function inWindow(axis: Axis, startMs: number, endMs: number): boolean {
  return endMs > axis.startMs && startMs < axis.endMs;
}

function formatClock(start: Date, end: Date): string {
  if (isSameDay(start, end)) {
    return `${format(start, "HH:mm")}–${format(end, "HH:mm")}`;
  }
  return `${format(start, "dd.MM HH:mm")}–${format(end, "dd.MM HH:mm")}`;
}

function formatFlightloggerTitle(tail: string, fb: FlightloggerBooking): string {
  const range = isSameDay(fb.start, fb.end)
    ? `${format(fb.start, "EEE dd.MM HH:mm")}–${format(fb.end, "HH:mm")}`
    : `${format(fb.start, "EEE dd.MM HH:mm")}–${format(fb.end, "EEE dd.MM HH:mm")}`;
  const done = fb.status === "COMPLETED" ? " · completed" : "";
  return `${tail} · Flightlogger · ${FLIGHTLOGGER_KIND_LABEL[fb.kind]} · ${range}${done}`;
}

export default function CalendarGrid({
  viewMode,
  days,
  fleet,
  bookings,
  flightloggerBookings,
  events,
  defects,
  locations,
  readOnly,
  onSelectBooking,
  onSelectFlightlogger,
  onCreateForCell,
  onOpenDay,
  staffById,
  deptEvents,
  onSelectDeptEvent,
  onCreateDept,
}: Props) {
  // Ticks once a minute so the "now" line and lighter-once-over colours
  // keep up while the page stays open.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Pre-group bookings by tail so we don't re-filter on every cell.
  const bookingsByTail = useMemo(() => {
    const m = new Map<string, Booking[]>();
    for (const b of bookings) {
      const arr = m.get(b.tailNumber) ?? [];
      arr.push(b);
      m.set(b.tailNumber, arr);
    }
    return m;
  }, [bookings]);

  const flightloggerByTail = useMemo(() => {
    const m = new Map<string, FlightloggerBooking[]>();
    for (const fb of flightloggerBookings) {
      const arr = m.get(fb.tailNumber) ?? [];
      arr.push(fb);
      m.set(fb.tailNumber, arr);
    }
    return m;
  }, [flightloggerBookings]);

  const eventsById = useMemo(() => {
    const m = new Map<string, MaintenanceEvent>();
    for (const e of events) m.set(e.id, e);
    return m;
  }, [events]);

  const defectsById = useMemo(() => {
    const m = new Map<string, Defect>();
    for (const d of defects) m.set(d.id, d);
    return m;
  }, [defects]);

  const locationsById = useMemo(() => {
    const m = new Map<string, Location>();
    for (const l of locations) m.set(l.id, l);
    return m;
  }, [locations]);

  const axis = useMemo((): Axis => {
    if (viewMode !== "day") return buildDaysAxis(days);
    const day = days[0];
    const spans: Array<{ start: Date; end: Date }> = [];
    for (const b of bookings) {
      if (b.allDay || !b.to) continue;
      spans.push({ start: b.from.toDate(), end: b.to.toDate() });
    }
    for (const fb of flightloggerBookings) spans.push({ start: fb.start, end: fb.end });
    const [h0, h1] = dayViewHours(day, spans);
    return buildHoursAxis(day, h0, h1);
  }, [viewMode, days, bookings, flightloggerBookings]);

  // Own fleet on top, then a labelled External section. Released external
  // aircraft only appear while one of their bookings is in view, so past
  // visits stay findable without cluttering the planning rows.
  const rows = useMemo((): (Aircraft | typeof EXTERNAL_HEADER)[] => {
    const byTail = (a: Aircraft, b: Aircraft) =>
      a.tailNumber.localeCompare(b.tailNumber);
    const own = fleet.filter(isOwnFleet).sort(byTail);
    const ext = fleet
      .filter(isExternal)
      .filter(
        (a) =>
          !isReleased(a) ||
          (bookingsByTail.get(a.tailNumber) ?? []).some((b) => {
            const { startMs, endMs } = bookingSpanMs(b);
            return inWindow(axis, startMs, endMs);
          }),
      )
      .sort(byTail);
    return ext.length > 0 ? [...own, EXTERNAL_HEADER, ...ext] : own;
  }, [fleet, bookingsByTail, axis]);
  const externalRowCount = rows.length - 1 - rows.indexOf(EXTERNAL_HEADER);

  // Department events, packed into as few lanes as fit.
  const deptLane = useMemo(() => {
    if (!deptEvents) return null;
    // Whole-day blocks in the week/month views (a 1-hour meeting would be a
    // sliver there; the time is in the text). Exact hours in the day view.
    const items = deptEvents
      .map((e) => ({
        e,
        ...(viewMode === "day"
          ? deptEventSpanMs(e)
          : {
              startMs: startOfDay(e.from.toDate()).getTime(),
              endMs: addDays(startOfDay(e.to.toDate()), 1).getTime(),
            }),
      }))
      .filter((it) => inWindow(axis, it.startMs, it.endMs))
      .map((it) => ({
        ...it,
        start: axis.position(it.startMs),
        end: Math.max(axis.position(it.endMs), axis.position(it.startMs) + 0.02),
      }));
    const { lanes, laneOf } = packLanes(items);
    return { items, lanes: Math.max(1, lanes), laneOf };
  }, [deptEvents, axis, viewMode]);

  if (fleet.length === 0) {
    return (
      <div className="border border-dashed border-foreground/25 bg-card p-8 text-center">
        <p className="text-sm text-muted-foreground">
          No aircraft in the fleet yet.
        </p>
      </div>
    );
  }

  const colCount = axis.columns.length;
  const gridTemplate = `${TAIL_COL_PX}px repeat(${colCount}, minmax(0, 1fr))`;
  const nowMs = now.getTime();
  // A thin "now" line in the day and week views when today is on screen.
  const nowPos =
    viewMode !== "month" && nowMs >= axis.startMs && nowMs < axis.endMs
      ? axis.position(nowMs)
      : null;

  return (
    <div className="relative border border-foreground/20 bg-card overflow-hidden">
      {/* Header row */}
      <div
        className="grid border-b border-foreground/15 bg-foreground/[0.04]"
        style={{ gridTemplateColumns: gridTemplate, height: HEADER_HEIGHT_PX }}
      >
        <div className="border-r border-foreground/15 px-2 py-1 text-[10px] font-bold uppercase tracking-spec text-muted-foreground flex items-end">
          Tail
        </div>
        {viewMode === "day"
          ? axis.columns.map((c) => (
              <div
                key={c.key}
                className="border-r last:border-r-0 border-foreground/10 px-1 py-1 flex items-end"
              >
                <span className="font-mono text-[11px] font-semibold tabular-nums leading-none">
                  {format(c.at, "HH")}
                </span>
                <span className="font-mono text-[9px] tabular-nums leading-none text-muted-foreground">
                  :00
                </span>
              </div>
            ))
          : axis.columns.map((c) => {
              const isMonday = c.at.getDay() === 1;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => onOpenDay(c.at)}
                  title={`Open ${format(c.at, "EEEE d MMMM")}`}
                  className={cn(
                    "border-r last:border-r-0 border-foreground/10 px-1 py-1 text-center flex flex-col justify-end transition-colors hover:bg-foreground/[0.06]",
                    c.weekend && "bg-foreground/[0.03]",
                    c.today && "bg-accent/25 hover:bg-accent/35",
                  )}
                >
                  {c.today ? (
                    <span className="text-[8px] font-bold uppercase tracking-spec text-accent-foreground">
                      Today
                    </span>
                  ) : isMonday ? (
                    <span className="text-[8px] font-bold uppercase tracking-spec text-muted-foreground">
                      W{getISOWeek(c.at)}
                    </span>
                  ) : null}
                  <span className="flex items-baseline justify-center gap-1 leading-none">
                    <span className="text-[9px] uppercase tracking-spec text-muted-foreground">
                      {viewMode === "week" ? format(c.at, "EEE") : format(c.at, "EEEEE")}
                    </span>
                    <span
                      className={cn(
                        "font-mono text-xs tabular-nums",
                        c.today ? "font-bold text-foreground" : "font-semibold",
                      )}
                    >
                      {format(c.at, "d")}
                    </span>
                  </span>
                </button>
              );
            })}
      </div>

      {/* Department row */}
      {deptLane && (
        <div
          className="relative grid border-b border-foreground/15"
          style={{ gridTemplateColumns: gridTemplate, height: deptLane.lanes * 20 + 8 }}
        >
          <div className="flex items-center border-r border-foreground/15 px-2 text-[9px] font-bold uppercase tracking-spec text-muted-foreground">
            Dept.
          </div>
          {axis.columns.map((c) => (
            <button
              key={c.key}
              type="button"
              disabled={readOnly || !onCreateDept}
              onClick={() => onCreateDept?.(c.at)}
              aria-label={`Add department event ${format(c.at, "PP")}`}
              className={cn(
                "border-r last:border-r-0 border-foreground/[0.07] transition-colors",
                c.weekend && "bg-foreground/[0.03]",
                c.today && "bg-accent/10",
                !readOnly && onCreateDept ? "hover:bg-accent/15" : "cursor-default",
              )}
            />
          ))}
          {deptLane.items.map((it) => {
            const lane = deptLane.laneOf.get(it) ?? 0;
            const clock = deptEventClock(it.e);
            const n = axis.columns.length;
            return (
              <button
                key={it.e.id}
                type="button"
                onClick={() => onSelectDeptEvent?.(it.e)}
                title={[it.e.title, clock].filter(Boolean).join(" · ")}
                className={cn(
                  "absolute flex items-center gap-1 overflow-hidden whitespace-nowrap border px-1 text-left text-[11px] transition-colors",
                  DEPT_BLOCK_CLASS,
                )}
                style={{
                  left: `calc(${TAIL_COL_PX}px + (100% - ${TAIL_COL_PX}px) * ${it.start} / ${n})`,
                  width: `calc((100% - ${TAIL_COL_PX}px) * ${it.end - it.start} / ${n})`,
                  minWidth: 4,
                  top: 4 + lane * 20,
                  height: 18,
                }}
              >
                {clock && <span className="font-mono text-[10px] font-semibold">{clock}</span>}
                <span className="font-medium">{it.e.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Tail rows */}
      {rows.map((a, rowIdx) => {
        if (a === EXTERNAL_HEADER) {
          return (
            <div
              key="external-header"
              className="flex items-center gap-2 border-y border-ext-edge/50 bg-ext-bg px-2 py-1"
            >
              <span className="text-[10px] font-bold uppercase tracking-spec text-ext-fg">
                External aircraft · {externalRowCount}
              </span>
              <span className="text-[10px] text-ext-fg/70">
                customer aircraft — not own fleet
              </span>
            </div>
          );
        }
        const tailBookings = bookingsByTail.get(a.tailNumber) ?? [];
        const external = isExternal(a);
        // External aircraft carry no airworthiness status of ours.
        const status = external ? "airworthy" : getAircraftStatus(a);
        const grounded = status === "grounded";
        const outOfProduction = status === "out-of-production";
        const offline = grounded || outOfProduction;
        return (
          <div
            key={a.tailNumber}
            className={cn(
              "relative grid border-b last:border-b-0 border-foreground/10",
              grounded
                ? "bg-sev-red-bg/30"
                : outOfProduction
                  ? "bg-foreground/[0.05]"
                  : rowIdx % 2 === 1 && "bg-foreground/[0.02]",
            )}
            style={{ gridTemplateColumns: gridTemplate, height: ROW_HEIGHT_PX }}
          >
            <div
              className={cn(
                "border-r border-foreground/15 px-2 flex flex-col justify-center font-mono text-xs font-bold tabular-nums tracking-stamp",
                grounded && "text-sev-red-fg",
                outOfProduction && "text-muted-foreground",
                external && "border-l-[3px] border-l-ext-fill text-ext-fg",
              )}
              title={
                external
                  ? `${a.tailNumber} — external aircraft${
                      a.customer?.name ? ` (${a.customer.name})` : ""
                    }${isReleased(a) ? ", released" : ""}`
                  : undefined
              }
            >
              <span className="truncate leading-tight">{a.tailNumber}</span>
              {external && (
                <span className="truncate text-[8px] font-bold uppercase tracking-spec text-ext-fg/80 leading-none">
                  {isReleased(a) ? "Ext · released" : "External"}
                </span>
              )}
              {grounded && (
                <span className="text-[8px] font-bold uppercase tracking-spec text-sev-red-fg/80 leading-none">
                  Grounded
                </span>
              )}
              {outOfProduction && (
                <span className="text-[8px] font-bold uppercase tracking-spec text-muted-foreground leading-none">
                  Out of prod
                </span>
              )}
            </div>
            {axis.columns.map((c) => (
              <button
                key={c.key}
                type="button"
                disabled={readOnly}
                onClick={() => onCreateForCell(a.tailNumber, c.at)}
                className={cn(
                  "border-r last:border-r-0 border-foreground/[0.07] transition-colors",
                  !readOnly &&
                    (grounded
                      ? "hover:bg-sev-red-bg/50"
                      : outOfProduction
                        ? "hover:bg-foreground/[0.09]"
                        : "hover:bg-accent/15"),
                  c.weekend &&
                    (grounded
                      ? "bg-sev-red-bg/40"
                      : outOfProduction
                        ? "bg-foreground/[0.07]"
                        : "bg-foreground/[0.03]"),
                  c.today && !offline && "bg-accent/10",
                  readOnly && "cursor-default",
                )}
                aria-label={`Book ${a.tailNumber} ${
                  viewMode === "day"
                    ? `at ${format(c.at, "HH:mm")} on ${format(c.at, "PP")}`
                    : `on ${format(c.at, "PP")}`
                }`}
              />
            ))}

            {/* Flightlogger (ops) bookings — blue, drawn first so our
                hangar bookings sit on top if the two ever overlap. Text is
                always shown and simply cut off on a short block. */}
            {(flightloggerByTail.get(a.tailNumber) ?? []).map((fb) => {
              const startMs = fb.start.getTime();
              const endMs = fb.end.getTime();
              if (!inWindow(axis, startMs, endMs)) return null;
              const over = endMs <= nowMs;
              const title = formatFlightloggerTitle(a.tailNumber, fb);
              return (
                <button
                  key={`fl-${fb.id}`}
                  type="button"
                  title={title}
                  aria-label={title}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectFlightlogger(fb);
                  }}
                  className={cn(
                    "absolute top-1 bottom-1 min-w-[4px] border p-0 text-left overflow-hidden text-[11px] font-medium transition-colors cursor-pointer",
                    "focus:outline-none focus:ring-1 focus:ring-accent focus:ring-offset-0",
                    over
                      ? "border-fl-past-edge bg-fl-past-bg text-fl-past-fg hover:bg-fl-past-bg/70"
                      : "border-fl-edge bg-fl-bg text-fl-fg hover:bg-fl-bg/75",
                  )}
                  style={blockStyle(axis, startMs, endMs)}
                >
                  <span className="flex h-full items-center gap-1 whitespace-nowrap px-1.5">
                    <span>{FLIGHTLOGGER_KIND_LABEL[fb.kind]}</span>
                    <span className="font-mono text-[10px] tabular-nums opacity-80">
                      {formatClock(fb.start, fb.end)}
                    </span>
                  </span>
                </button>
              );
            })}

            {/* Our hangar bookings — green, lighter once over. */}
            {tailBookings.map((b) => {
              const { startMs, endMs } = bookingSpanMs(b);
              if (!inWindow(axis, startMs, endMs)) return null;
              const over = isBookingOver(b, now);
              const clippedLeft = startMs < axis.startMs;
              const openEnded = b.to == null;
              const clock = formatBookingClock(b);

              const linkedEvents = (b.eventIds ?? [])
                .map((id) => eventsById.get(id))
                .filter((e): e is MaintenanceEvent => !!e);
              const linkedDefects = (b.defectIds ?? [])
                .map((id) => defectsById.get(id))
                .filter((d): d is Defect => !!d);
              const linkedLocation = b.locationId
                ? locationsById.get(b.locationId) ?? null
                : null;
              const groups = buildBookingGroups(linkedEvents, linkedDefects, b);
              const notes = b.notes?.trim() || null;
              const description = describeBookingGroups(groups);
              const crew = staffById
                ? b.crew
                    .map((c) => ({ c, s: staffById.get(c.staffId) }))
                    .filter((x): x is { c: (typeof b.crew)[number]; s: Staff } => !!x.s)
                    .sort((x, y) => compareStaff(x.s, y.s))
                : [];
              const crewTitle =
                crew.length > 0
                  ? `Crew: ${crew
                      .map(({ c, s }) => (c.days ? `${s.initials} (${describeDayKeys(c.days)})` : s.initials))
                      .join(", ")}`
                  : null;

              const titleAttr = [
                a.tailNumber,
                b.option ? "Option (may still change)" : null,
                clock,
                linkedLocation
                  ? `at ${linkedLocation.name}${linkedLocation.kind === "external" ? " (external)" : ""}`
                  : null,
                description,
                notes,
                crewTitle,
              ]
                .filter(Boolean)
                .join(" · ");

              const chipClass = over
                ? "bg-hangar-past-fg/10 text-hangar-past-fg"
                : "bg-hangar-fg/10 text-hangar-fg";

              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectBooking(b);
                  }}
                  title={titleAttr}
                  className={cn(
                    "absolute top-1 bottom-1 min-w-[4px] border p-0 text-left overflow-hidden text-[11px] font-medium transition-colors",
                    "focus:outline-none focus:ring-1 focus:ring-accent focus:ring-offset-0",
                    over
                      ? "border-hangar-past-edge bg-hangar-past-bg text-hangar-past-fg hover:bg-hangar-past-bg/70"
                      : "border-hangar-edge bg-hangar-bg text-hangar-fg hover:bg-hangar-bg/75",
                    b.option && OPTION_EDGE,
                    clippedLeft && "border-l-0",
                  )}
                  style={{
                    ...blockStyle(axis, startMs, endMs),
                    ...(openEnded
                      ? {
                          maskImage:
                            "linear-gradient(to right, black 0%, black 70%, transparent 100%)",
                          WebkitMaskImage:
                            "linear-gradient(to right, black 0%, black 70%, transparent 100%)",
                        }
                      : null),
                  }}
                >
                  <span className="flex h-full w-full min-w-0 items-center gap-1 px-1.5">
                    {b.option && <OptionTag />}
                    {clock && (
                      <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums">
                        {clock}
                      </span>
                    )}
                    {crew.length > 0 && (
                      <span
                        className={cn(
                          "shrink-0 inline-flex items-center gap-1 px-1 py-0.5 font-mono text-[10px] font-bold",
                          chipClass,
                        )}
                      >
                        <Users className="h-2.5 w-2.5" />
                        {crew.map(({ c, s }) => (
                          <span key={s.id} className={cn(c.days && "opacity-60")}>
                            {s.initials}
                          </span>
                        ))}
                      </span>
                    )}
                    {linkedLocation && (
                      <span
                        className={cn(
                          "shrink-0 inline-flex items-center gap-0.5 px-1 py-0.5 text-[9px] font-semibold uppercase tracking-spec",
                          chipClass,
                        )}
                        title={`Location: ${linkedLocation.name}`}
                      >
                        {linkedLocation.kind === "external" ? (
                          <MapPin className="h-2.5 w-2.5" />
                        ) : (
                          <Building2 className="h-2.5 w-2.5" />
                        )}
                        {linkedLocation.name}
                      </span>
                    )}
                    {groups.length === 0 ? (
                      <span className="truncate">{notes ?? "Booking"}</span>
                    ) : (
                      groups.map((g, gi) => (
                        <Fragment key={gi}>
                          {gi > 0 && (
                            <span className="shrink-0 opacity-50">|</span>
                          )}
                          {g.wo && (
                            <span
                              className={cn(
                                "shrink-0 px-1 py-0.5 text-[10px] font-mono font-bold tracking-stamp",
                                chipClass,
                              )}
                            >
                              WO {g.wo}
                            </span>
                          )}
                          <span className="truncate shrink min-w-0">
                            {g.items.map((it, ii) => (
                              <span
                                key={ii}
                                className={cn(
                                  it.resolved && "line-through opacity-60",
                                )}
                              >
                                {ii > 0 ? " · " : ""}
                                {it.resolved && (
                                  <Check className="inline h-2.5 w-2.5 mr-0.5" />
                                )}
                                {it.label}
                              </span>
                            ))}
                          </span>
                        </Fragment>
                      ))
                    )}
                    {notes && groups.length > 0 && (
                      <span className="truncate italic opacity-80">
                        · {notes}
                      </span>
                    )}
                    {notes && (
                      <StickyNote
                        className={cn(
                          "h-3 w-3 shrink-0 ml-auto",
                          over ? "text-hangar-past-fg/70" : "text-hangar-fg/70",
                        )}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        );
      })}

      {nowPos != null && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-accent"
          style={{
            left: `calc(${TAIL_COL_PX}px + (100% - ${TAIL_COL_PX}px) * ${nowPos} / ${colCount})`,
          }}
        />
      )}
    </div>
  );
}
