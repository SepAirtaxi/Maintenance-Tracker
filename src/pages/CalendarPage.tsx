import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format, getISOWeek } from "date-fns";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import BookingDialog from "@/components/calendar/BookingDialog";
import BookingViewDialog from "@/components/calendar/BookingViewDialog";
import FlightloggerBookingDialog from "@/components/calendar/FlightloggerBookingDialog";
import CalendarGrid, {
  type CalendarViewMode,
} from "@/components/calendar/CalendarGrid";
import { useAuth } from "@/context/AuthContext";
import { subscribeAircraft } from "@/services/aircraft";
import { subscribeBookings } from "@/services/bookings";
import { subscribeEvents } from "@/services/events";
import { subscribeDefects } from "@/services/defects";
import { subscribeLocations } from "@/services/locations";
import {
  fetchFlightloggerBookings,
  type FlightloggerBooking,
  type FlightloggerBookingsResult,
} from "@/services/flightloggerBookings";
import { isOwnFleet } from "@/lib/fleet";
import type {
  Aircraft,
  Booking,
  Defect,
  Location,
  MaintenanceEvent,
} from "@/types";

type ViewMode = CalendarViewMode;

type FlightloggerState =
  | { status: "loading" }
  | { status: "ok"; result: FlightloggerBookingsResult }
  | { status: "failed"; error: string };

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

// Monday-anchored week start. JS getDay() is 0=Sun..6=Sat; we want Mon as the
// first column, so shift so that Monday → 0 and Sunday → 6.
function startOfWeekMonday(d: Date): Date {
  const day = d.getDay();
  const offset = (day + 6) % 7;
  return addDays(startOfDay(d), -offset);
}

function addDays(d: Date, days: number): Date {
  const result = new Date(d);
  result.setDate(result.getDate() + days);
  return result;
}

function addMonths(d: Date, months: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + months, 1);
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getVisibleDays(viewMode: ViewMode, anchor: Date): Date[] {
  if (viewMode === "day") return [startOfDay(anchor)];
  if (viewMode === "week") {
    return Array.from({ length: 7 }, (_, i) => addDays(anchor, i));
  }
  const start = startOfMonth(anchor);
  const n = daysInMonth(start.getFullYear(), start.getMonth());
  return Array.from({ length: n }, (_, i) => addDays(start, i));
}

type RangeLabel = { range: string; week: string };

// Where a view starts when you switch to it while looking at `day`.
function anchorFor(viewMode: ViewMode, day: Date): Date {
  if (viewMode === "day") return startOfDay(day);
  if (viewMode === "week") return startOfWeekMonday(day);
  return startOfMonth(day);
}

function formatRangeLabel(days: Date[], viewMode: ViewMode): RangeLabel {
  if (days.length === 0) return { range: "", week: "" };
  if (viewMode === "day") {
    return {
      range: format(days[0], "EEE d MMM yyyy"),
      week: `Week ${getISOWeek(days[0])}`,
    };
  }
  if (viewMode === "week") {
    const first = days[0];
    const last = days[days.length - 1];
    let range: string;
    if (first.getFullYear() === last.getFullYear()) {
      // Same year — drop the year for everyday compactness.
      range = `${format(first, "MMM d")} to ${format(last, "MMM d")}`;
    } else {
      // Cross-year week — keep year on both sides to remove ambiguity.
      range = `${format(first, "MMM d yyyy")} to ${format(last, "MMM d yyyy")}`;
    }
    return { range, week: `Week ${getISOWeek(first)}` };
  }
  // Month view: collect distinct ISO week numbers shown in this month.
  const weekNums = Array.from(new Set(days.map((d) => getISOWeek(d))));
  const week =
    weekNums.length === 0
      ? ""
      : weekNums.length === 1
        ? `Week ${weekNums[0]}`
        : `Week ${weekNums[0]} - ${weekNums[weekNums.length - 1]}`;
  return { range: format(days[0], "MMMM yyyy"), week };
}

export default function CalendarPage() {
  const { isViewer } = useAuth();
  const [fleet, setFleet] = useState<Aircraft[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [events, setEvents] = useState<MaintenanceEvent[]>([]);
  const [defects, setDefects] = useState<Defect[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);

  const [viewMode, setViewMode] = useState<ViewMode>("week");
  const [anchor, setAnchor] = useState<Date>(() => startOfWeekMonday(new Date()));

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [prefillTail, setPrefillTail] = useState<string>("");
  const [prefillFrom, setPrefillFrom] = useState<Date | null>(null);
  const [viewingBooking, setViewingBooking] = useState<Booking | null>(null);
  const [viewingFlightlogger, setViewingFlightlogger] =
    useState<FlightloggerBooking | null>(null);

  useEffect(() => subscribeAircraft(setFleet), []);
  useEffect(() => subscribeBookings(setBookings), []);
  useEffect(() => subscribeEvents(setEvents), []);
  useEffect(() => subscribeDefects(setDefects), []);
  useEffect(() => subscribeLocations(setLocations), []);

  const days = useMemo(() => getVisibleDays(viewMode, anchor), [viewMode, anchor]);

  // Ops-side bookings from Flightlogger, read-only. Fetched for the window
  // on screen whenever it changes; the refresh button forces a new fetch.
  const [showFlightlogger, setShowFlightlogger] = useState(true);
  const [flightlogger, setFlightlogger] = useState<FlightloggerState>({
    status: "loading",
  });
  const flRequest = useRef(0);
  const loadFlightlogger = useCallback(
    (force: boolean) => {
      const first = days[0];
      const last = days[days.length - 1];
      const from = startOfDay(first);
      const to = addDays(startOfDay(last), 1);
      const id = ++flRequest.current;
      setFlightlogger({ status: "loading" });
      fetchFlightloggerBookings(from, to, { force })
        .then((result) => {
          if (id === flRequest.current) setFlightlogger({ status: "ok", result });
        })
        .catch((err: unknown) => {
          if (id === flRequest.current)
            setFlightlogger({
              status: "failed",
              error: err instanceof Error ? err.message : String(err),
            });
        });
    },
    [days],
  );
  useEffect(() => {
    if (showFlightlogger) loadFlightlogger(false);
  }, [showFlightlogger, loadFlightlogger]);

  // Own fleet only, and Flightlogger's own maintenance blocks are left out:
  // our hangar booking is the record of the visit (agreed at the Friday
  // meeting), so showing ops' copy would only double it up in the row.
  const flightloggerBookings = useMemo(() => {
    if (!showFlightlogger || flightlogger.status !== "ok") return [];
    const ownTails = new Set(fleet.filter(isOwnFleet).map((a) => a.tailNumber));
    return flightlogger.result.bookings.filter(
      (b) => b.kind !== "maintenance" && ownTails.has(b.tailNumber),
    );
  }, [showFlightlogger, flightlogger, fleet]);
  const rangeLabel = useMemo(
    () => formatRangeLabel(days, viewMode),
    [days, viewMode],
  );

  const step = (dir: 1 | -1) => {
    setAnchor((a) =>
      viewMode === "day"
        ? addDays(a, dir)
        : viewMode === "week"
          ? addDays(a, 7 * dir)
          : addMonths(a, dir),
    );
  };
  const goPrev = () => step(-1);
  const goNext = () => step(1);
  const goToday = () => setAnchor(anchorFor(viewMode, new Date()));

  // Switching keeps your place: the day/week/month around what's on screen —
  // today if it's in view, else the first day shown.
  const switchViewMode = (next: ViewMode) => {
    if (next === viewMode) return;
    const today = startOfDay(new Date());
    const inView = days.some((d) => d.getTime() === today.getTime());
    setViewMode(next);
    setAnchor(anchorFor(next, inView ? today : days[0]));
  };

  const openDay = (day: Date) => {
    setViewMode("day");
    setAnchor(startOfDay(day));
  };

  const openCreate = (tail = "", from: Date | null = null) => {
    setEditingBooking(null);
    setPrefillTail(tail);
    setPrefillFrom(from);
    setDialogOpen(true);
  };

  const openEdit = (b: Booking) => {
    setEditingBooking(b);
    setPrefillTail("");
    setPrefillFrom(null);
    setDialogOpen(true);
  };

  const openView = (b: Booking) => {
    setViewingBooking(b);
  };

  const promoteViewToEdit = () => {
    if (!viewingBooking) return;
    const target = viewingBooking;
    setViewingBooking(null);
    openEdit(target);
  };

  // Stable object, so the dialog doesn't reset its form whenever this page
  // re-renders (a Flightlogger fetch landing, a booking snapshot…).
  const prefill = useMemo(
    () => ({ tailNumber: prefillTail, from: prefillFrom }),
    [prefillTail, prefillFrom],
  );

  // Keep the view dialog showing live data if the booking is updated upstream.
  const liveViewingBooking = useMemo(() => {
    if (!viewingBooking) return null;
    return bookings.find((b) => b.id === viewingBooking.id) ?? viewingBooking;
  }, [bookings, viewingBooking]);

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <span className="font-mono text-[10px] uppercase tracking-spec text-muted-foreground">
              02 / Calendar
            </span>
            <span className="h-px flex-1 bg-foreground/15 w-12" />
          </div>
          <h1 className="font-display text-2xl font-medium tracking-tight leading-none">
            Maintenance Calendar
          </h1>
          <p className="text-xs text-muted-foreground">
            One row per tail · green = hangar bookings, blue = Flightlogger
            (ops) bookings, lighter once over · click a date for its day view,
            an empty cell to book.
          </p>
        </div>
        {!isViewer && (
          <Button size="sm" onClick={() => openCreate()}>
            <Plus className="h-3.5 w-3.5" />
            New booking
          </Button>
        )}
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-stretch border border-foreground/20 bg-card">
        <div className="justify-self-start flex items-stretch">
          <button
            type="button"
            onClick={goToday}
            className="inline-flex items-center gap-1.5 border-r border-foreground/15 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-spec text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground transition-colors"
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Today
          </button>
          <button
            type="button"
            onClick={() => setShowFlightlogger((v) => !v)}
            aria-pressed={showFlightlogger}
            title={
              showFlightlogger
                ? "Hide Flightlogger (ops) bookings"
                : "Show Flightlogger (ops) bookings"
            }
            className={cn(
              "inline-flex items-center gap-1.5 border-r border-foreground/15 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-spec transition-colors hover:bg-foreground/[0.06]",
              showFlightlogger
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "h-2.5 w-4 border",
                showFlightlogger
                  ? "border-fl-edge bg-fl-bg"
                  : "border-foreground/25",
              )}
            />
            Flightlogger
          </button>
          {showFlightlogger && (
            <div className="flex items-center gap-1 pl-2.5 pr-1 font-mono text-[10px] tabular-nums text-muted-foreground">
              {flightlogger.status === "loading" && <span>fetching…</span>}
              {flightlogger.status === "ok" && (
                <span
                  title={`Fetched ${format(flightlogger.result.fetchedAt, "dd.MM.yyyy HH:mm")} · ${flightloggerBookings.length} booking${flightloggerBookings.length === 1 ? "" : "s"} in view`}
                >
                  {format(flightlogger.result.fetchedAt, "HH:mm")}
                </span>
              )}
              {flightlogger.status === "failed" && (
                <span
                  className="inline-flex items-center gap-1 text-sev-red-fg"
                  title={flightlogger.error}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-sev-red-edge" />
                  failed
                </span>
              )}
              <button
                type="button"
                onClick={() => loadFlightlogger(true)}
                disabled={flightlogger.status === "loading"}
                title="Fetch Flightlogger bookings again"
                aria-label="Fetch Flightlogger bookings again"
                className="inline-flex h-6 w-6 items-center justify-center text-foreground/70 hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-40 transition-colors"
              >
                <RefreshCw
                  className={cn(
                    "h-3 w-3",
                    flightlogger.status === "loading" && "animate-spin",
                  )}
                />
              </button>
            </div>
          )}
        </div>
        <div className="flex items-stretch justify-self-center divide-x divide-foreground/15 border-l border-r border-foreground/15">
          <button
            type="button"
            onClick={goPrev}
            title={viewMode === "week" ? "Previous week" : "Previous month"}
            className="inline-flex h-9 w-10 items-center justify-center text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="flex w-64 flex-col items-center justify-center text-center leading-tight px-3">
            <span className="font-mono text-sm font-semibold tabular-nums">
              {rangeLabel.range}
            </span>
            {rangeLabel.week && (
              <span className="text-[10px] uppercase tracking-spec text-muted-foreground tabular-nums">
                {rangeLabel.week}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={goNext}
            title={viewMode === "week" ? "Next week" : "Next month"}
            className="inline-flex h-9 w-10 items-center justify-center text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="inline-flex justify-self-end items-stretch border-l border-foreground/15 divide-x divide-foreground/15">
          {(["day", "week", "month"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => switchViewMode(m)}
              aria-pressed={viewMode === m}
              className={cn(
                "px-3 py-1.5 text-[11px] font-semibold uppercase tracking-spec transition-colors",
                viewMode === m
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground",
              )}
            >
              {m === "day" ? "Day" : m === "week" ? "Week" : "Month"}
            </button>
          ))}
        </div>
      </div>

      <CalendarGrid
        days={days}
        fleet={fleet}
        bookings={bookings}
        flightloggerBookings={flightloggerBookings}
        events={events}
        defects={defects}
        locations={locations}
        viewMode={viewMode}
        readOnly={isViewer}
        onSelectBooking={(b) => openView(b)}
        onSelectFlightlogger={setViewingFlightlogger}
        onCreateForCell={(tail, at) =>
          isViewer ? undefined : openCreate(tail, at)
        }
        onOpenDay={openDay}
      />

      <BookingDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        fleet={fleet}
        events={events}
        defects={defects}
        booking={editingBooking}
        prefill={prefill}
      />

      <FlightloggerBookingDialog
        booking={viewingFlightlogger}
        fetchedAt={
          flightlogger.status === "ok" ? flightlogger.result.fetchedAt : null
        }
        onClose={() => setViewingFlightlogger(null)}
      />

      <BookingViewDialog
        booking={liveViewingBooking}
        events={events}
        defects={defects}
        locations={locations}
        onClose={() => setViewingBooking(null)}
        onEdit={promoteViewToEdit}
        readOnly={isViewer}
      />
    </div>
  );
}
