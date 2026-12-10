import { useEffect, useMemo, useState } from "react";
import { subscribeAircraft } from "@/services/aircraft";
import { subscribeEvents } from "@/services/events";
import { subscribeDefects } from "@/services/defects";
import { subscribeBookings, upcomingBookingsForTail } from "@/services/bookings";
import { subscribeLocations } from "@/services/locations";
import { sortOpenNotes, subscribeNotes } from "@/services/notes";
import {
  subscribeSyncMeta,
  type FlightloggerSyncMeta,
} from "@/services/flightlogger";
import { getAircraftStatus } from "@/lib/aircraftStatus";
import {
  countNew,
  useMeetingMark,
  type MeetingMark,
  type NewCounts,
} from "@/lib/newSinceMeeting";
import { isOwnFleet } from "@/lib/fleet";
import { sortEvents } from "@/lib/fleetSummary";
import {
  buildBookedIdSets,
  buildBookingPhases,
  getCloseoutCandidates,
  getEventAttention,
  getWoReminderCandidates,
  worstSeverity,
  type BookingPhases,
  type CloseoutCandidate,
  type Severity,
  type WoReminderCandidate,
} from "@/lib/eventStatus";
import type { BookingWithLinks } from "@/components/overview/AircraftCard";
import type {
  Aircraft,
  AircraftStatus,
  Booking,
  Defect,
  Location,
  MaintenanceEvent,
  Note,
} from "@/types";

// Everything one aircraft slide shows. Own fleet only — external (customer)
// aircraft have no place in the production meeting.
export type SlideAircraft = {
  aircraft: Aircraft;
  status: AircraftStatus;
  // Attention level (staged items read green), same as the card stripe.
  worst: Severity;
  events: MaintenanceEvent[];
  defects: Defect[];
  // Active + upcoming hangar bookings, active first.
  bookings: BookingWithLinks[];
  // Open notes on the tail (aircraft-level and line notes), newest first.
  notes: Note[];
  // What on this tail was added since the last production meeting.
  fresh: NewCounts;
  closeouts: CloseoutCandidate[];
  woReminders: WoReminderCandidate[];
};

export type PresenterData = {
  ready: boolean;
  // Slide order: airworthy, grounded, out of production — each alphabetical,
  // exactly like the Overview.
  slides: SlideAircraft[];
  bookingPhases: BookingPhases;
  locationsById: ReadonlyMap<string, Location>;
  // Fleet-wide events/defects (resolved included) for naming line notes.
  eventsById: ReadonlyMap<string, MaintenanceEvent>;
  defectsById: ReadonlyMap<string, Defect>;
  syncMeta: FlightloggerSyncMeta | null;
  // Last production meeting; `meeting.sinceMs` is the NEW cut-off.
  meeting: MeetingMark;
};

const byTail = (a: SlideAircraft, b: SlideAircraft) =>
  a.aircraft.tailNumber.localeCompare(b.aircraft.tailNumber);

function localDayKey(d = new Date()): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// Re-renders when the calendar day changes, so the day-based maths (booking
// phases, days left) stays right on a screen left open overnight.
function useDayKey(): string {
  const [key, setKey] = useState(localDayKey);
  useEffect(() => {
    const id = window.setInterval(() => setKey(localDayKey()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return key;
}

export type PresenterRaw = {
  aircraft: Aircraft[];
  events: MaintenanceEvent[];
  defects: Defect[];
  bookings: Booking[];
  locations: Location[];
  notes: Note[];
  // NEW cut-off (last production meeting); null = no NEW markers yet.
  newSinceMs: number | null;
};

export type PresenterModel = Pick<
  PresenterData,
  "slides" | "bookingPhases" | "locationsById" | "eventsById" | "defectsById"
>;

// Turns the raw collections into the slides — the same rules the Overview
// cards use, own fleet only. Pure (apart from reading the clock), so it can
// be fed sample data.
export function buildPresenterModel(raw: PresenterRaw): PresenterModel {
  const { aircraft, events, defects, bookings, locations, notes, newSinceMs } =
    raw;

  const bookingPhases = buildBookingPhases(bookings);
  const eventsById = new Map<string, MaintenanceEvent>();
  for (const e of events) eventsById.set(e.id, e);
  const defectsById = new Map<string, Defect>();
  for (const d of defects) defectsById.set(d.id, d);
  const locationsById = new Map<string, Location>();
  for (const l of locations) locationsById.set(l.id, l);

  const own = aircraft.filter(isOwnFleet);
  const ownTails = new Set(own.map((a) => a.tailNumber));

  const bookedIds = buildBookedIdSets(bookings, eventsById, defectsById);
  const closeoutsByTail = groupBy(
    getCloseoutCandidates(events, bookings, bookedIds.eventIds),
    (c) => c.event.tailNumber,
  );
  const woByTail = groupBy(
    getWoReminderCandidates(events, defects, bookings),
    (c) => c.tailNumber,
  );

  const openEvents = new Map<string, MaintenanceEvent[]>();
  for (const e of events) {
    if (ownTails.has(e.tailNumber) && !e.resolvedAt) {
      push(openEvents, e.tailNumber, e);
    }
  }
  const openDefects = new Map<string, Defect[]>();
  for (const d of defects) {
    if (ownTails.has(d.tailNumber) && !d.resolvedAt) {
      push(openDefects, d.tailNumber, d);
    }
  }
  const openNotes = new Map<string, Note[]>();
  for (const n of notes) {
    if (ownTails.has(n.tailNumber) && !n.done) {
      push(openNotes, n.tailNumber, n);
    }
  }

  const slides: SlideAircraft[] = own.map((a) => {
    const tail = a.tailNumber;
    const tailEvents = openEvents.get(tail) ?? [];
    let worst: Severity = "unknown";
    for (const e of tailEvents) {
      worst = worstSeverity(
        worst,
        getEventAttention(
          e,
          a.totalTimeMinutes,
          bookingPhases.events.get(e.id),
          bookingPhases.eventHangarEntry.get(e.id),
        ),
      );
    }
    const tailBookings: BookingWithLinks[] = upcomingBookingsForTail(
      bookings,
      tail,
    ).map((b) => ({
      booking: b,
      events: b.eventIds
        .map((id) => eventsById.get(id))
        .filter((e): e is MaintenanceEvent => !!e),
      defects: b.defectIds
        .map((id) => defectsById.get(id))
        .filter((d): d is Defect => !!d),
    }));
    const tailDefects = openDefects.get(tail) ?? [];
    const tailNotes = sortOpenNotes(openNotes.get(tail) ?? []);
    return {
      aircraft: a,
      status: getAircraftStatus(a),
      worst,
      events: sortEvents(tailEvents, a.totalTimeMinutes, bookingPhases),
      defects: tailDefects,
      bookings: tailBookings,
      notes: tailNotes,
      fresh: countNew(
        { events: tailEvents, defects: tailDefects, notes: tailNotes },
        newSinceMs,
      ),
      closeouts: closeoutsByTail.get(tail) ?? [],
      woReminders: woByTail.get(tail) ?? [],
    };
  });

  const rank: Record<AircraftStatus, number> = {
    airworthy: 0,
    grounded: 1,
    "out-of-production": 2,
  };
  slides.sort((x, y) => rank[x.status] - rank[y.status] || byTail(x, y));

  return { slides, bookingPhases, locationsById, eventsById, defectsById };
}

const EMPTY_MODEL: PresenterModel = {
  slides: [],
  bookingPhases: buildBookingPhases([]),
  locationsById: new Map(),
  eventsById: new Map(),
  defectsById: new Map(),
};

export function usePresenterData(): PresenterData {
  const [aircraft, setAircraft] = useState<Aircraft[] | null>(null);
  const [events, setEvents] = useState<MaintenanceEvent[] | null>(null);
  const [defects, setDefects] = useState<Defect[] | null>(null);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [locations, setLocations] = useState<Location[] | null>(null);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [syncMeta, setSyncMeta] = useState<FlightloggerSyncMeta | null>(null);
  const meeting = useMeetingMark();
  const dayKey = useDayKey();

  useEffect(() => subscribeAircraft(setAircraft), []);
  useEffect(() => subscribeEvents(setEvents), []);
  useEffect(() => subscribeDefects(setDefects), []);
  useEffect(() => subscribeBookings(setBookings), []);
  useEffect(() => subscribeLocations(setLocations), []);
  useEffect(
    () =>
      subscribeNotes(setNotes, (err) => {
        console.error("notes subscription failed", err);
        setNotes([]);
      }),
    [],
  );
  useEffect(() => subscribeSyncMeta(setSyncMeta), []);

  const ready =
    aircraft != null &&
    events != null &&
    defects != null &&
    bookings != null &&
    locations != null &&
    notes != null;

  const model = useMemo(
    () =>
      ready
        ? buildPresenterModel({
            aircraft: aircraft ?? [],
            events: events ?? [],
            defects: defects ?? [],
            bookings: bookings ?? [],
            locations: locations ?? [],
            notes: notes ?? [],
            newSinceMs: meeting.sinceMs,
          })
        : EMPTY_MODEL,
    // dayKey: booking phases and reminders are relative to today.
    [
      ready,
      aircraft,
      events,
      defects,
      bookings,
      locations,
      notes,
      meeting.sinceMs,
      dayKey,
    ],
  );

  return { ready, ...model, syncMeta, meeting };
}

function push<T>(m: Map<string, T[]>, key: string, value: T) {
  const arr = m.get(key);
  if (arr) arr.push(value);
  else m.set(key, [value]);
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) push(m, key(it), it);
  return m;
}
