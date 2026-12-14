import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format, getISOWeek } from "date-fns";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import BookingDialog from "@/components/calendar/BookingDialog";
import BookingViewDialog from "@/components/calendar/BookingViewDialog";
import FlightloggerBookingDialog from "@/components/calendar/FlightloggerBookingDialog";
import CalendarGrid, {
  type CalendarViewMode,
} from "@/components/calendar/CalendarGrid";
import WeekBoard from "@/components/calendar/WeekBoard";
import PeopleGrid from "@/components/calendar/PeopleGrid";
import PeopleDayGrid from "@/components/calendar/PeopleDayGrid";
import {
  DeptEventViewDialog,
  PersonEntryViewDialog,
} from "@/components/calendar/EntryViewDialogs";
import PersonEntryDialog, {
  type PersonEntryPrefill,
} from "@/components/calendar/PersonEntryDialog";
import DeptEventDialog from "@/components/calendar/DeptEventDialog";
import NewEntryChooser, {
  type NewEntryKind,
} from "@/components/calendar/NewEntryChooser";
import StaffManagerDialog from "@/components/calendar/StaffManagerDialog";
import { useManpower } from "@/components/calendar/useManpower";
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
import { isWeekend } from "@/lib/workdays";
import { expandSeries, planningWindow } from "@/lib/repeat";
import type {
  Aircraft,
  Booking,
  Defect,
  DeptEvent,
  Location,
  MaintenanceEvent,
  StaffEntry,
} from "@/types";

// The calendar is one set of entries — aircraft visits, people entries and
// department events — seen through three tabs, each answering one question:
//   Week     — what's happening this week? (the Outlook replacement)
//   Aircraft — when is each plane in, and who's on it?
//   People   — who's available, and what's everyone doing?
type Tab = "week" | "aircraft" | "people";
type Scale = CalendarViewMode; // day | week | month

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

// Where a scale starts for the day in focus.
function anchorFor(scale: Scale, day: Date): Date {
  if (scale === "day") return startOfDay(day);
  if (scale === "week") return startOfWeekMonday(day);
  return startOfMonth(day);
}

function getVisibleDays(scale: Scale, anchor: Date): Date[] {
  if (scale === "day") return [startOfDay(anchor)];
  if (scale === "week") {
    return Array.from({ length: 7 }, (_, i) => addDays(anchor, i));
  }
  const n = daysInMonth(anchor.getFullYear(), anchor.getMonth());
  return Array.from({ length: n }, (_, i) => addDays(anchor, i));
}

type RangeLabel = { range: string; week: string };

function formatRangeLabel(days: Date[], scale: Scale): RangeLabel {
  if (days.length === 0) return { range: "", week: "" };
  if (scale === "day") {
    return {
      range: format(days[0], "EEE d MMM yyyy"),
      week: `Week ${getISOWeek(days[0])}`,
    };
  }
  if (scale === "week") {
    const first = days[0];
    const last = days[days.length - 1];
    const range =
      first.getFullYear() === last.getFullYear()
        ? `${format(first, "MMM d")} to ${format(last, "MMM d")}`
        : `${format(first, "MMM d yyyy")} to ${format(last, "MMM d yyyy")}`;
    return { range, week: `Week ${getISOWeek(first)}` };
  }
  const weekNums = Array.from(new Set(days.map((d) => getISOWeek(d))));
  const week =
    weekNums.length === 0
      ? ""
      : weekNums.length === 1
        ? `Week ${weekNums[0]}`
        : `Week ${weekNums[0]} - ${weekNums[weekNums.length - 1]}`;
  return { range: format(days[0], "MMMM yyyy"), week };
}

const TAB_LABEL: Record<Tab, string> = {
  week: "Week",
  aircraft: "Aircraft",
  people: "People",
};

const PEOPLE_DAY_HINT =
  "One row per person through the day · heather = away, sand = at work but worth knowing, green = on an aircraft · click a row to add.";

const TAB_HINT: Record<Tab, string> = {
  week:
    "The week at a glance · only exceptions are listed — anyone not under Away is at work · click a day in a row to add to it.",
  aircraft:
    "One row per tail · green = hangar bookings, blue = Flightlogger (ops) bookings, lighter once over · click a date for its day view, an empty cell to book.",
  people:
    "One row per person, Monday–Friday · heather = away, sand = at work but worth knowing, green = on an aircraft · click a day, or drag across several, to add.",
};

export default function CalendarPage() {
  const { isViewer, seesPeople } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [fleet, setFleet] = useState<Aircraft[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [events, setEvents] = useState<MaintenanceEvent[]>([]);
  const [defects, setDefects] = useState<Defect[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  // People data: every signed-in account (members + shared view-only login).
  const manpower = useManpower(seesPeople);
  const { staff, entries, deptEvents } = manpower;

  useEffect(() => subscribeAircraft(setFleet), []);
  useEffect(() => subscribeBookings(setBookings), []);
  useEffect(() => subscribeEvents(setEvents), []);
  useEffect(() => subscribeDefects(setDefects), []);
  useEffect(() => subscribeLocations(setLocations), []);

  // Everyone signed in sees all three tabs (`seesPeople` is kept as a gate
  // in case a login without people access ever comes back).
  const rawTab = searchParams.get("view");
  const tab: Tab = !seesPeople
    ? "aircraft"
    : rawTab === "aircraft" || rawTab === "people"
      ? rawTab
      : "week";
  const setTab = (next: Tab) => {
    const params = new URLSearchParams(searchParams);
    if (next === "week") params.delete("view");
    else params.set("view", next);
    setSearchParams(params, { replace: true });
  };

  const [focus, setFocus] = useState<Date>(() => startOfDay(new Date()));
  const [aircraftScale, setAircraftScale] = useState<Scale>("week");
  const [peopleScale, setPeopleScale] = useState<Scale>("week");
  const scale: Scale =
    tab === "week" ? "week" : tab === "aircraft" ? aircraftScale : peopleScale;

  const allDays = useMemo(
    () => getVisibleDays(scale, anchorFor(scale, focus)),
    [scale, focus],
  );
  // People work Monday–Friday: the Week and People tabs leave weekends out.
  const workDays = useMemo(() => allDays.filter((d) => !isWeekend(d)), [allDays]);
  const rangeLabel = useMemo(() => formatRangeLabel(allDays, scale), [allDays, scale]);

  // Repeating entries and department events, spelled out for the days on
  // screen (the grids only know one-offs). The crew picker gets a wider
  // window — it asks "who's away" for any visit.
  const windowMs = useMemo((): [number, number] => {
    const first = startOfDay(allDays[0]).getTime();
    const last = addDays(startOfDay(allDays[allDays.length - 1]), 1).getTime();
    return [first, last];
  }, [allDays]);
  const viewEntries = useMemo(
    () => expandSeries(entries, windowMs[0], windowMs[1]),
    [entries, windowMs],
  );
  const viewDeptEvents = useMemo(
    () => expandSeries(deptEvents, windowMs[0], windowMs[1]),
    [deptEvents, windowMs],
  );
  // What the Outlook import (People manager) checks against.
  const importLive = useMemo(
    () => ({ entries, deptEvents, bookings, tails: fleet.map((a) => a.tailNumber) }),
    [entries, deptEvents, bookings, fleet],
  );
  const planEntries = useMemo(() => {
    const [a, b] = planningWindow();
    return expandSeries(entries, a, b);
  }, [entries]);

  const step = (dir: 1 | -1) => {
    setFocus((f) => {
      if (scale === "day") {
        // People work Monday–Friday: their day view steps over weekends.
        let d = addDays(f, dir);
        if (tab === "people") while (isWeekend(d)) d = addDays(d, dir);
        return d;
      }
      return scale === "week" ? addDays(f, 7 * dir) : addMonths(f, dir);
    });
  };
  const goToday = () => setFocus(startOfDay(new Date()));

  // Switching scale keeps your place: today if it's on screen, else the
  // first day shown.
  const switchScale = (next: Scale) => {
    if (next === scale) return;
    const today = startOfDay(new Date());
    const inView = allDays.some((d) => d.getTime() === today.getTime());
    let target = inView ? today : allDays[0];
    if (tab === "people" && next === "day") {
      while (isWeekend(target)) target = addDays(target, 1);
    }
    setFocus(target);
    if (tab === "aircraft") setAircraftScale(next);
    else if (tab === "people") setPeopleScale(next);
  };

  const openPeopleDay = (day: Date) => {
    setPeopleScale("day");
    setFocus(startOfDay(day));
  };

  const openAircraftDay = (day: Date) => {
    setAircraftScale("day");
    setFocus(startOfDay(day));
    setTab("aircraft");
  };

  // ── Flightlogger (ops) bookings — Aircraft tab only ──
  const [showFlightlogger, setShowFlightlogger] = useState(true);
  const [showDept, setShowDept] = useState(true);
  const [flightlogger, setFlightlogger] = useState<FlightloggerState>({
    status: "loading",
  });
  const flRequest = useRef(0);
  const loadFlightlogger = useCallback(
    (force: boolean) => {
      const from = startOfDay(allDays[0]);
      const to = addDays(startOfDay(allDays[allDays.length - 1]), 1);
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
    [allDays],
  );
  useEffect(() => {
    if (showFlightlogger && tab === "aircraft") loadFlightlogger(false);
  }, [showFlightlogger, tab, loadFlightlogger]);

  // Own fleet only, and Flightlogger's own maintenance blocks are left out:
  // our hangar booking is the record of the visit.
  const flightloggerBookings = useMemo(() => {
    if (!showFlightlogger || flightlogger.status !== "ok") return [];
    const ownTails = new Set(fleet.filter(isOwnFleet).map((a) => a.tailNumber));
    return flightlogger.result.bookings.filter(
      (b) => b.kind !== "maintenance" && ownTails.has(b.tailNumber),
    );
  }, [showFlightlogger, flightlogger, fleet]);

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const usedStaffIds = useMemo(() => {
    const ids = new Set<string>();
    for (const e of entries) ids.add(e.staffId);
    for (const e of deptEvents) e.attendeeIds.forEach((id) => ids.add(id));
    for (const b of bookings) b.crew.forEach((c) => ids.add(c.staffId));
    return ids;
  }, [entries, deptEvents, bookings]);

  // ── Booking dialogs ──
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [prefillTail, setPrefillTail] = useState<string>("");
  const [prefillFrom, setPrefillFrom] = useState<Date | null>(null);
  const [viewingBooking, setViewingBooking] = useState<Booking | null>(null);
  const [viewingFlightlogger, setViewingFlightlogger] =
    useState<FlightloggerBooking | null>(null);

  const openCreateBooking = (tail = "", from: Date | null = null) => {
    if (isViewer) return;
    setEditingBooking(null);
    setPrefillTail(tail);
    setPrefillFrom(from);
    setBookingDialogOpen(true);
  };
  const promoteViewToEdit = () => {
    if (!viewingBooking) return;
    const target = viewingBooking;
    setViewingBooking(null);
    setEditingBooking(target);
    setPrefillTail("");
    setPrefillFrom(null);
    setBookingDialogOpen(true);
  };
  // Stable object, so the dialog doesn't reset its form whenever this page
  // re-renders (a Flightlogger fetch landing, a booking snapshot…).
  const bookingPrefill = useMemo(
    () => ({ tailNumber: prefillTail, from: prefillFrom }),
    [prefillTail, prefillFrom],
  );
  const liveViewingBooking = useMemo(() => {
    if (!viewingBooking) return null;
    return bookings.find((b) => b.id === viewingBooking.id) ?? viewingBooking;
  }, [bookings, viewingBooking]);

  // ── Person entry dialog ──
  const [personDialog, setPersonDialog] = useState<{
    open: boolean;
    entry: StaffEntry | null;
    // Editing one date of a series: that date.
    occurrenceKey: string | null;
    prefill: PersonEntryPrefill | null;
  }>({ open: false, entry: null, occurrenceKey: null, prefill: null });
  // `from: null` = nothing assumed (the "+ New" path): the dialog asks for
  // the days first.
  const openPerson = (staffId: string | null, from: Date | null, to: Date | null = from) => {
    if (isViewer) return;
    setPersonDialog({ open: true, entry: null, occurrenceKey: null, prefill: { staffId, from, to } });
  };
  // `entry` may be an occurrence of a series: edit that one date, or (with
  // `whole`) the stored series.
  const editEntry = (entry: StaffEntry, whole = false) => {
    if (isViewer) return;
    if (entry.seriesId) {
      const series = entries.find((e) => e.id === entry.seriesId);
      if (!series) return;
      setPersonDialog({
        open: true,
        entry: series,
        occurrenceKey: whole ? null : entry.occurrenceKey ?? null,
        prefill: null,
      });
      return;
    }
    setPersonDialog({ open: true, entry, occurrenceKey: null, prefill: null });
  };

  // A click on an entry or a department event shows it first; Edit is in
  // that dialog (like a hangar booking).
  const [viewingEntry, setViewingEntry] = useState<StaffEntry | null>(null);
  const [viewingDept, setViewingDept] = useState<DeptEvent | null>(null);
  const liveViewingEntry = useMemo(
    () =>
      viewingEntry ? viewEntries.find((e) => e.id === viewingEntry.id) ?? viewingEntry : null,
    [viewEntries, viewingEntry],
  );
  const liveViewingDept = useMemo(
    () =>
      viewingDept ? viewDeptEvents.find((e) => e.id === viewingDept.id) ?? viewingDept : null,
    [viewDeptEvents, viewingDept],
  );
  const openEntry = setViewingEntry;
  const openDeptView = setViewingDept;

  // ── Department event dialog ──
  const [deptDialog, setDeptDialog] = useState<{
    open: boolean;
    event: DeptEvent | null;
    occurrenceKey: string | null;
    day: Date | null;
  }>({ open: false, event: null, occurrenceKey: null, day: null });
  // `event` may be an occurrence of a series: edit that one date, or (with
  // `whole`) the stored series.
  const openDept = (event: DeptEvent | null, day: Date | null = null, whole = false) => {
    if (isViewer) return;
    if (event?.seriesId) {
      const series = deptEvents.find((e) => e.id === event.seriesId);
      if (!series) return;
      setDeptDialog({
        open: true,
        event: series,
        occurrenceKey: whole ? null : event.occurrenceKey ?? null,
        day: null,
      });
      return;
    }
    setDeptDialog({ open: true, event, occurrenceKey: null, day });
  };

  const [chooserOpen, setChooserOpen] = useState(false);
  const [staffManagerOpen, setStaffManagerOpen] = useState(false);

  // "+ New" assumes no day: each dialog asks for it.
  const onChoose = (kind: NewEntryKind) => {
    setChooserOpen(false);
    if (kind === "booking") openCreateBooking();
    else if (kind === "person") openPerson(null, null);
    else openDept(null, null);
  };

  const scaleOptions: Scale[] = tab === "week" ? [] : ["day", "week", "month"];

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
            {tab === "people" && peopleScale === "day" ? PEOPLE_DAY_HINT : TAB_HINT[tab]}
          </p>
        </div>
        {!isViewer && (
          <div className="flex items-center gap-2">
            {(tab === "people" || (manpower.loaded && staff.length === 0)) && (
              <Button size="sm" variant="outline" onClick={() => setStaffManagerOpen(true)}>
                <UsersRound className="h-3.5 w-3.5" />
                Manage people
              </Button>
            )}
            <Button size="sm" onClick={() => setChooserOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              New
            </Button>
          </div>
        )}
      </div>

      {seesPeople && (
        <div className="flex items-stretch border-b border-foreground/20">
          {(["week", "aircraft", "people"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              aria-pressed={tab === t}
              className={cn(
                "-mb-px border-b-2 px-4 py-1.5 text-[11px] font-bold uppercase tracking-spec transition-colors",
                tab === t
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>
      )}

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
          {tab !== "week" && seesPeople && (
            <LayerToggle
              on={showDept}
              onClick={() => setShowDept((v) => !v)}
              label="Department"
              swatch="border-dept-edge bg-dept-bg"
              title={showDept ? "Hide department events" : "Show department events"}
            />
          )}
          {tab === "aircraft" && (
            <>
              <LayerToggle
                on={showFlightlogger}
                onClick={() => setShowFlightlogger((v) => !v)}
                label="Flightlogger"
                swatch="border-fl-edge bg-fl-bg"
                title={
                  showFlightlogger
                    ? "Hide Flightlogger (ops) bookings"
                    : "Show Flightlogger (ops) bookings"
                }
              />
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
            </>
          )}
        </div>
        <div className="flex items-stretch justify-self-center divide-x divide-foreground/15 border-l border-r border-foreground/15">
          <button
            type="button"
            onClick={() => step(-1)}
            title={scale === "day" ? "Previous day" : scale === "week" ? "Previous week" : "Previous month"}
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
            onClick={() => step(1)}
            title={scale === "day" ? "Next day" : scale === "week" ? "Next week" : "Next month"}
            className="inline-flex h-9 w-10 items-center justify-center text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="inline-flex justify-self-end items-stretch border-l border-foreground/15 divide-x divide-foreground/15">
          {scaleOptions.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => switchScale(m)}
              aria-pressed={scale === m}
              className={cn(
                "px-3 py-1.5 text-[11px] font-semibold uppercase tracking-spec transition-colors",
                scale === m
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground",
              )}
            >
              {m === "day" ? "Day" : m === "week" ? "Week" : "Month"}
            </button>
          ))}
        </div>
      </div>

      {tab === "week" && (
        <WeekBoard
          days={workDays}
          fleet={fleet}
          bookings={bookings}
          events={events}
          defects={defects}
          staff={staff}
          entries={viewEntries}
          deptEvents={viewDeptEvents}
          readOnly={isViewer}
          onSelectBooking={setViewingBooking}
          onSelectEntry={openEntry}
          onSelectDeptEvent={openDeptView}
          onCreateBooking={(tail, day) => openCreateBooking(tail, day)}
          onCreatePerson={(staffId, day) => openPerson(staffId, day)}
          onCreateDept={(day) => openDept(null, day)}
        />
      )}

      {tab === "aircraft" && (
        <CalendarGrid
          days={allDays}
          fleet={fleet}
          bookings={bookings}
          flightloggerBookings={flightloggerBookings}
          events={events}
          defects={defects}
          locations={locations}
          viewMode={aircraftScale}
          readOnly={isViewer}
          onSelectBooking={setViewingBooking}
          onSelectFlightlogger={setViewingFlightlogger}
          onCreateForCell={(tail, at) => openCreateBooking(tail, at)}
          onOpenDay={openAircraftDay}
          staffById={seesPeople ? staffById : undefined}
          deptEvents={seesPeople && showDept ? viewDeptEvents : undefined}
          onSelectDeptEvent={openDeptView}
          onCreateDept={(at) => openDept(null, at)}
        />
      )}

      {tab === "people" && peopleScale === "day" && (
        <PeopleDayGrid
          day={allDays[0]}
          staff={staff}
          entries={viewEntries}
          bookings={bookings}
          deptEvents={viewDeptEvents}
          showDept={showDept}
          readOnly={isViewer}
          onSelectEntry={openEntry}
          onSelectBooking={setViewingBooking}
          onSelectDeptEvent={openDeptView}
          onCreateDept={(at) => openDept(null, at)}
          onCreateForPerson={(staffId, day) => openPerson(staffId, day)}
        />
      )}

      {tab === "people" && peopleScale !== "day" && (
        <PeopleGrid
          days={workDays}
          compact={peopleScale === "month"}
          staff={staff}
          entries={viewEntries}
          bookings={bookings}
          deptEvents={viewDeptEvents}
          showDept={showDept}
          readOnly={isViewer}
          onSelectEntry={openEntry}
          onSelectBooking={setViewingBooking}
          onSelectDeptEvent={openDeptView}
          onCreateDept={(day) => openDept(null, day)}
          onCreateForPerson={(staffId, from, to) => openPerson(staffId, from, to)}
          onOpenDay={openPeopleDay}
        />
      )}

      <BookingDialog
        open={bookingDialogOpen}
        onOpenChange={(open) => {
          setBookingDialogOpen(open);
          if (!open) setEditingBooking(null);
        }}
        fleet={fleet}
        events={events}
        defects={defects}
        booking={editingBooking}
        prefill={bookingPrefill}
        staff={isViewer ? undefined : staff}
        staffEntries={planEntries}
        bookings={bookings}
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
        staff={seesPeople ? staff : undefined}
      />

      <PersonEntryViewDialog
        entry={liveViewingEntry}
        person={liveViewingEntry ? staffById.get(liveViewingEntry.staffId) ?? null : null}
        readOnly={isViewer}
        onClose={() => setViewingEntry(null)}
        onEdit={(whole) => {
          const target = liveViewingEntry;
          setViewingEntry(null);
          if (target) editEntry(target, whole);
        }}
      />
      <DeptEventViewDialog
        event={liveViewingDept}
        staff={staff}
        readOnly={isViewer}
        onClose={() => setViewingDept(null)}
        onEdit={(whole) => {
          const target = liveViewingDept;
          setViewingDept(null);
          if (target) openDept(target, null, whole);
        }}
      />

      {!isViewer && (
        <>
          <PersonEntryDialog
            open={personDialog.open}
            onOpenChange={(open) => setPersonDialog((s) => ({ ...s, open }))}
            staff={staff}
            bookings={bookings}
            events={events}
            defects={defects}
            entry={personDialog.entry}
            occurrenceKey={personDialog.occurrenceKey}
            prefill={personDialog.prefill}
          />
          <DeptEventDialog
            open={deptDialog.open}
            onOpenChange={(open) => setDeptDialog((s) => ({ ...s, open }))}
            staff={staff}
            event={deptDialog.event}
            occurrenceKey={deptDialog.occurrenceKey}
            prefillDay={deptDialog.day}
          />
          <NewEntryChooser
            open={chooserOpen}
            onOpenChange={setChooserOpen}
            onChoose={onChoose}
            peopleReady={staff.length > 0}
          />
          <StaffManagerDialog
            open={staffManagerOpen}
            onOpenChange={setStaffManagerOpen}
            staff={staff}
            usedIds={usedStaffIds}
            live={importLive}
          />
        </>
      )}
    </div>
  );
}

function LayerToggle({
  on,
  onClick,
  label,
  swatch,
  title,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  swatch: string;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      title={title}
      className={cn(
        "inline-flex items-center gap-1.5 border-r border-foreground/15 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-spec transition-colors hover:bg-foreground/[0.06]",
        on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <span aria-hidden className={cn("h-2.5 w-4 border", on ? swatch : "border-foreground/25")} />
      {label}
    </button>
  );
}
