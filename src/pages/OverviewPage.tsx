import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  CalendarClock,
  PlaneTakeoff,
  RefreshCw,
  ShieldOff,
} from "lucide-react";
import { Timestamp } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import AircraftCard, {
  type BookingWithLinks,
} from "@/components/overview/AircraftCard";
import EventFormDialog from "@/components/overview/EventFormDialog";
import DeleteEventDialog from "@/components/overview/DeleteEventDialog";
import TtafDialog from "@/components/overview/TtafDialog";
import BookingDialog from "@/components/calendar/BookingDialog";
import BookingViewDialog from "@/components/calendar/BookingViewDialog";
import NotesDialog, {
  type NotesTarget,
} from "@/components/overview/NotesDialog";
import GroundingDialog from "@/components/overview/GroundingDialog";
import DefectFormDialog from "@/components/overview/DefectFormDialog";
import DeleteDefectDialog from "@/components/overview/DeleteDefectDialog";
import ResolveDefectDialog from "@/components/overview/ResolveDefectDialog";
import DeferDefectDialog from "@/components/overview/DeferDefectDialog";
import DeferralHistoryDialog from "@/components/overview/DeferralHistoryDialog";
import ResolveEventDialog from "@/components/overview/ResolveEventDialog";
import ExtendEventDialog from "@/components/overview/ExtendEventDialog";
import UpcomingEventsDialog from "@/components/overview/UpcomingEventsDialog";
import MissingDialog from "@/components/overview/MissingDialog";
import CloseoutDialog from "@/components/overview/CloseoutDialog";
import HistoryDialog from "@/components/overview/HistoryDialog";
import StatementViewerDialog, {
  type StatementTarget,
} from "@/components/overview/StatementViewerDialog";
import { useAuth } from "@/context/AuthContext";
import { subscribeAircraft } from "@/services/aircraft";
import {
  clearEventBookingWindow,
  setEventBookingWindow,
  subscribeEvents,
} from "@/services/events";
import { subscribeDefects } from "@/services/defects";
import {
  clearBookingReminder,
  clearWoqReminder,
  raiseNotification,
  subscribeBookingReminders,
  subscribeWoqReminders,
} from "@/services/notifications";
import {
  isStaleForToday,
  runFlightloggerSync,
  subscribeSyncMeta,
  type FlightloggerSyncMeta,
} from "@/services/flightlogger";
import { getAircraftStatus } from "@/lib/aircraftStatus";
import {
  subscribeBookings,
  upcomingBookingsForTail,
} from "@/services/bookings";
import { subscribeLocations } from "@/services/locations";
import { subscribeUsers } from "@/services/users";
import { subscribeEventTemplates } from "@/services/eventTemplates";
import {
  migrateLegacyAircraftNote,
  sortOpenNotes,
  subscribeNotes,
} from "@/services/notes";
import {
  buildBookedIdSets,
  buildBookingPhases,
  daysSinceDeferred,
  getCloseoutCandidates,
  getDeferralStatus,
  getEventAttention,
  getEventDueView,
  getMissingEventMatches,
  getNeedsBookingMatches,
  getWoReminderCandidates,
  worstSeverity,
  type BookingPhases,
  type CloseoutCandidate,
  type WoReminderCandidate,
  type MissingEventMatch,
  type NeedsBookingMatch,
  type Severity,
} from "@/lib/eventStatus";
import type {
  Aircraft,
  AircraftStatus,
  Booking,
  Defect,
  EventTemplate,
  Location,
  MaintenanceEvent,
  Note,
  Notification,
  UserProfile,
} from "@/types";

// Shared empty list so cards without notes get a stable prop.
const NO_NOTES: Note[] = [];

// Renders a Firestore timestamp as `YYYY-MM-DD HH:mm` in Europe/Copenhagen —
// the form SEP reads as an instrument readout. Returns "" for null so callers
// can compose strings without an extra guard.
function formatSyncTimestamp(ts: Timestamp | null | undefined): string {
  if (!ts) return "";
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Copenhagen",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(ts.toDate());
}

function SyncIndicator({
  meta,
  loaded,
  syncing,
}: {
  meta: FlightloggerSyncMeta | null;
  loaded: boolean;
  syncing: boolean;
}) {
  if (syncing) {
    return (
      <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
        <RefreshCw className="h-3 w-3 animate-spin" />
        Syncing flight hours…
      </p>
    );
  }
  if (!loaded) return null;
  if (!meta) {
    return (
      <p className="text-xs text-muted-foreground">
        Flight hours have not been synced yet.
      </p>
    );
  }
  if (meta.lastStatus === "failed") {
    return (
      <p className="text-xs inline-flex items-center gap-1.5 text-sev-red-fg">
        <span
          aria-hidden="true"
          className="inline-block h-1.5 w-1.5 rounded-full bg-sev-red-fg"
        />
        <span>
          Sync failed{" "}
          <span className="font-mono">{formatSyncTimestamp(meta.lastRunAt)}</span>
          {meta.lastSuccessAt && (
            <>
              {" "}· last success{" "}
              <span className="font-mono">
                {formatSyncTimestamp(meta.lastSuccessAt)}
              </span>
            </>
          )}
          {meta.lastError && (
            <span className="text-muted-foreground"> — {meta.lastError}</span>
          )}
        </span>
      </p>
    );
  }
  return (
    <p className="text-xs text-muted-foreground">
      Flight hours synced{" "}
      <span className="font-mono text-foreground">
        {formatSyncTimestamp(meta.lastSuccessAt)}
      </span>
      {meta.lastSummary && <> · {meta.lastSummary}</>}
    </p>
  );
}

// Frozen-message snippet for the booking-reminder banner. Lists up to three
// event titles inline; collapses the rest into a count so very busy tails
// don't spam a paragraph-length banner.
function formatEventList(titles: string[]): string {
  if (titles.length === 0) return "event(s)";
  if (titles.length === 1) return `"${titles[0]}"`;
  if (titles.length === 2) return `"${titles[0]}" and "${titles[1]}"`;
  if (titles.length === 3)
    return `"${titles[0]}", "${titles[1]}" and "${titles[2]}"`;
  return `"${titles[0]}", "${titles[1]}", "${titles[2]}" and ${titles.length - 3} more`;
}

const EVENT_SEVERITY_ORDER: Record<Severity, number> = {
  red: 0,
  yellow: 1,
  green: 2,
  unknown: 3,
};

// Sorts events with WO-grouping: events sharing a workOrderNumber sit
// adjacent to each other. Events with no WO# are each their own group, so
// they slot in by severity/expiry as before. Groups sort by their worst
// event first; within a group, severity then expiry.
function sortEvents(
  events: MaintenanceEvent[],
  currentTtafMinutes: number | null,
  phases: BookingPhases,
): MaintenanceEvent[] {
  // Sort on what the row actually shows: an event in the hangar on time, or
  // rolled out awaiting closeout, no longer ranks as overdue.
  const severityOf = (e: MaintenanceEvent) =>
    getEventDueView(
      e,
      currentTtafMinutes,
      phases.events.get(e.id),
      phases.eventHangarEntry.get(e.id),
    ).severity;
  type GroupKey = string;
  type Group = {
    key: GroupKey;
    events: MaintenanceEvent[];
    worstRank: number;
    earliestExpiry: number;
  };

  const groups = new Map<GroupKey, Group>();
  let singletonCounter = 0;
  for (const e of events) {
    const wo = e.workOrderNumber?.trim();
    // Blank/null WO# → unique key per event so each becomes its own group.
    const key = wo ? `wo:${wo}` : `solo:${singletonCounter++}`;
    const rank = EVENT_SEVERITY_ORDER[severityOf(e)];
    const expiry = e.expiryDate?.toMillis() ?? Number.POSITIVE_INFINITY;
    const existing = groups.get(key);
    if (existing) {
      existing.events.push(e);
      if (rank < existing.worstRank) existing.worstRank = rank;
      if (expiry < existing.earliestExpiry) existing.earliestExpiry = expiry;
    } else {
      groups.set(key, {
        key,
        events: [e],
        worstRank: rank,
        earliestExpiry: expiry,
      });
    }
  }

  const sortedGroups = [...groups.values()].sort((a, b) => {
    if (a.worstRank !== b.worstRank) return a.worstRank - b.worstRank;
    return a.earliestExpiry - b.earliestExpiry;
  });

  const result: MaintenanceEvent[] = [];
  for (const g of sortedGroups) {
    g.events.sort((a, b) => {
      const sa = EVENT_SEVERITY_ORDER[severityOf(a)];
      const sb = EVENT_SEVERITY_ORDER[severityOf(b)];
      if (sa !== sb) return sa - sb;
      const da = a.expiryDate?.toMillis() ?? Number.POSITIVE_INFINITY;
      const db = b.expiryDate?.toMillis() ?? Number.POSITIVE_INFINITY;
      return da - db;
    });
    result.push(...g.events);
  }
  return result;
}

type SortKey = "severity" | "tail" | "model" | "ttaf" | "due";
type SortDir = "asc" | "desc";

const SORT_OPTIONS: { key: SortKey; label: string; defaultDir: SortDir }[] = [
  { key: "tail", label: "Tail", defaultDir: "asc" },
  { key: "due", label: "Next due", defaultDir: "asc" },
  { key: "severity", label: "Severity", defaultDir: "desc" },
  { key: "ttaf", label: "TTAF", defaultDir: "desc" },
  { key: "model", label: "Model", defaultDir: "asc" },
];

const FLEET_SEVERITY_RANK: Record<Severity, number> = {
  unknown: 0,
  green: 1,
  yellow: 2,
  red: 3,
};

const PILL_TINT: Record<Severity, string> = {
  red: "border-sev-red-edge/60 bg-sev-red-bg/70 text-sev-red-fg hover:bg-sev-red-bg",
  yellow:
    "border-sev-yellow-edge/60 bg-sev-yellow-bg/70 text-sev-yellow-fg hover:bg-sev-yellow-bg",
  green:
    "border-sev-green-edge/60 bg-sev-green-bg/70 text-sev-green-fg hover:bg-sev-green-bg",
  unknown:
    "border-foreground/25 bg-card text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground",
};

const PILL_TINT_ACTIVE: Record<Severity, string> = {
  red: "border-sev-red-fg bg-sev-red-fg text-card",
  yellow: "border-sev-yellow-fg bg-sev-yellow-fg text-card",
  green: "border-sev-green-fg bg-sev-green-fg text-card",
  unknown: "border-foreground bg-foreground text-background",
};

function TailPill({
  tail,
  severity,
  active,
  grounded = false,
  outOfProduction = false,
  onClick,
}: {
  tail: string;
  severity: Severity;
  active: boolean;
  grounded?: boolean;
  outOfProduction?: boolean;
  onClick: () => void;
}) {
  const title = grounded
    ? `${tail} (grounded)`
    : outOfProduction
      ? `${tail} (out of production)`
      : tail;
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 border px-1 py-0.5 font-mono text-[11px] font-semibold tracking-stamp transition-colors",
        active ? PILL_TINT_ACTIVE[severity] : PILL_TINT[severity],
        (grounded || outOfProduction) && "opacity-60",
      )}
    >
      {grounded && <ShieldOff className="h-3 w-3" />}
      {outOfProduction && <Ban className="h-3 w-3" />}
      {tail}
    </button>
  );
}

type AircraftSummary = {
  aircraft: Aircraft;
  events: MaintenanceEvent[];
  defects: Defect[];
  bookings: BookingWithLinks[];
  worst: Severity; // attention level — staged items count as green
  earliestDueMillis: number | null;
  status: AircraftStatus;
};

function compareNullable(
  a: number | null,
  b: number | null,
  dir: 1 | -1,
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1; // nulls always last
  if (b == null) return -1;
  return (a - b) * dir;
}

export default function OverviewPage() {
  const { isViewer, user } = useAuth();
  const [aircraft, setAircraft] = useState<Aircraft[] | null>(null);
  const [allEvents, setAllEvents] = useState<MaintenanceEvent[]>([]);
  const [allDefects, setAllDefects] = useState<Defect[]>([]);
  const [allBookings, setAllBookings] = useState<Booking[]>([]);
  const [allLocations, setAllLocations] = useState<Location[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allTemplates, setAllTemplates] = useState<EventTemplate[]>([]);
  const [allNotes, setAllNotes] = useState<Note[]>([]);

  const [sortKey, setSortKey] = useState<SortKey>("tail");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  // Tracks which aircraft card is currently in the viewport "reading zone"
  // (just below the sticky header + jump bar) so the matching pill can light
  // up. Updated by the IntersectionObserver below.
  const [activeTail, setActiveTail] = useState<string | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const visibleTails = useRef<Set<string>>(new Set());

  const deferralScanProcessing = useRef(false);
  const bookingReminderProcessing = useRef(false);
  const woReminderProcessing = useRef(false);

  const [bookingReminders, setBookingReminders] = useState<Notification[]>([]);
  const [woqReminders, setWoqReminders] = useState<Notification[]>([]);

  const [eventFormOpen, setEventFormOpen] = useState(false);
  const [eventFormTail, setEventFormTail] = useState<string>("");
  const [eventFormTarget, setEventFormTarget] =
    useState<MaintenanceEvent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MaintenanceEvent | null>(
    null,
  );
  const [resolveEventTarget, setResolveEventTarget] =
    useState<MaintenanceEvent | null>(null);
  const [extendEventTarget, setExtendEventTarget] =
    useState<MaintenanceEvent | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMeta, setSyncMeta] = useState<FlightloggerSyncMeta | null>(null);
  const [syncMetaLoaded, setSyncMetaLoaded] = useState(false);
  const autoSyncFiredRef = useRef(false);
  const [ttafTarget, setTtafTarget] = useState<Aircraft | null>(null);
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false);
  const [bookingPrefillTail, setBookingPrefillTail] = useState<string>("");
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [viewingBooking, setViewingBooking] = useState<Booking | null>(null);
  const [notesTarget, setNotesTarget] = useState<NotesTarget | null>(null);
  const [groundingTarget, setGroundingTarget] = useState<Aircraft | null>(null);

  const [defectFormOpen, setDefectFormOpen] = useState(false);
  const [defectFormTail, setDefectFormTail] = useState("");
  const [defectFormTarget, setDefectFormTarget] = useState<Defect | null>(null);
  const [defectDeleteTarget, setDefectDeleteTarget] = useState<Defect | null>(
    null,
  );
  const [defectResolveTarget, setDefectResolveTarget] = useState<Defect | null>(
    null,
  );
  const [defectDeferTarget, setDefectDeferTarget] = useState<Defect | null>(
    null,
  );
  const [deferralHistoryTarget, setDeferralHistoryTarget] =
    useState<Defect | null>(null);
  const [historyTail, setHistoryTail] = useState<string | null>(null);
  const [statementTarget, setStatementTarget] =
    useState<StatementTarget | null>(null);
  const [upcomingOpen, setUpcomingOpen] = useState(false);
  const [missingOpen, setMissingOpen] = useState(false);
  const [closeoutOpen, setCloseoutOpen] = useState(false);

  useEffect(() => subscribeAircraft(setAircraft), []);
  useEffect(() => subscribeEvents(setAllEvents), []);
  useEffect(() => subscribeDefects(setAllDefects), []);
  useEffect(() => subscribeBookings(setAllBookings), []);
  useEffect(() => subscribeLocations(setAllLocations), []);
  useEffect(() => subscribeUsers(setAllUsers), []);
  useEffect(() => subscribeEventTemplates(setAllTemplates), []);
  useEffect(
    () =>
      subscribeNotes(setAllNotes, (err) =>
        console.error("notes subscription failed", err),
      ),
    [],
  );

  // One-time carry-over of the old single aircraft note into the notes list.
  // Members only (viewers can't write); each tail is attempted once per page
  // load, and the copy is a no-op once it already exists.
  const legacyNotesTried = useRef(new Set<string>());
  useEffect(() => {
    if (isViewer || !user || !aircraft) return;
    for (const a of aircraft) {
      if (!a.note?.trim() || legacyNotesTried.current.has(a.tailNumber)) continue;
      legacyNotesTried.current.add(a.tailNumber);
      migrateLegacyAircraftNote(a.tailNumber).catch((err) =>
        console.error(`legacy note migration failed for ${a.tailNumber}`, err),
      );
    }
  }, [isViewer, user, aircraft]);

  // Open notes per tail, sorted production-meeting first, then newest.
  const openNotesByTail = useMemo(() => {
    const byTail = new Map<string, Note[]>();
    for (const n of allNotes) {
      if (n.done) continue;
      const arr = byTail.get(n.tailNumber) ?? [];
      arr.push(n);
      byTail.set(n.tailNumber, arr);
    }
    for (const [tail, arr] of byTail) byTail.set(tail, sortOpenNotes(arr));
    return byTail;
  }, [allNotes]);
  useEffect(() => {
    if (isViewer) return;
    return subscribeBookingReminders(setBookingReminders);
  }, [isViewer]);
  useEffect(() => {
    if (isViewer) return;
    return subscribeWoqReminders(setWoqReminders);
  }, [isViewer]);
  useEffect(
    () =>
      subscribeSyncMeta((m) => {
        setSyncMeta(m);
        setSyncMetaLoaded(true);
      }),
    [],
  );

  const handleSync = useCallback(async () => {
    if (syncing || !user) return;
    setSyncing(true);
    try {
      await runFlightloggerSync(user.uid);
    } catch (err) {
      // Service writes its own failure state to the meta doc, so the
      // indicator picks up the error via the snapshot listener — nothing
      // else to surface here.
      console.error("Flightlogger sync failed", err);
    } finally {
      setSyncing(false);
    }
  }, [syncing, user]);

  // Auto-sync on first load each Europe/Copenhagen calendar day. The ref
  // guards against the snapshot listener re-firing this effect once the meta
  // doc updates mid-sync. Viewers never sync (no write permission and no
  // meaningful UX benefit).
  useEffect(() => {
    if (isViewer || !user) return;
    if (!syncMetaLoaded) return;
    if (autoSyncFiredRef.current) return;
    if (!isStaleForToday(syncMeta)) return;
    autoSyncFiredRef.current = true;
    void handleSync();
  }, [isViewer, user, syncMetaLoaded, syncMeta, handleSync]);

  // Deferral-overdue sweep: any active defect past its 30-day review window
  // raises a gentle banner reminding CAMO to either extend (re-defer) or
  // resolve. Re-deferring or resolving clears the banner in the service so a
  // new one only re-raises after the next full window.
  useEffect(() => {
    if (isViewer || !user) return;
    if (deferralScanProcessing.current) return;
    const overdue = allDefects.filter(
      (d) => !d.resolvedAt && getDeferralStatus(d) === "overdue",
    );
    if (overdue.length === 0) return;
    let cancelled = false;
    deferralScanProcessing.current = true;
    (async () => {
      try {
        await Promise.all(
          overdue.map((d) => {
            const days = daysSinceDeferred(d) ?? 30;
            return raiseNotification({
              type: "deferral-overdue",
              tailNumber: d.tailNumber,
              defectId: d.id,
              message: `CAMO reminder: deferred defect "${d.title}" on ${d.tailNumber} is past 30 days (${days}d) — please review.`,
            });
          }),
        );
        if (cancelled) return;
      } catch (err) {
        console.error("deferral-overdue sweep failed", err);
      } finally {
        deferralScanProcessing.current = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isViewer, user, allDefects]);

  const usersByUid = useMemo(() => {
    const m = new Map<string, UserProfile>();
    for (const u of allUsers) m.set(u.uid, u);
    return m;
  }, [allUsers]);

  const historyDefects = useMemo(
    () =>
      historyTail
        ? allDefects.filter((d) => d.tailNumber === historyTail)
        : [],
    [historyTail, allDefects],
  );

  const historyEvents = useMemo(
    () =>
      historyTail
        ? allEvents.filter((e) => e.tailNumber === historyTail)
        : [],
    [historyTail, allEvents],
  );

  const defectFormTailDefects = useMemo(
    () =>
      defectFormTail
        ? allDefects.filter((d) => d.tailNumber === defectFormTail)
        : [],
    [defectFormTail, allDefects],
  );

  // Tail → currently stored TTAF minutes. Drives the "Use current TTAF"
  // button in the defect-create and event-close dialogs. Aircraft with no
  // TTAF on file map to null and the button is disabled.
  const ttafByTail = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const a of aircraft ?? []) m.set(a.tailNumber, a.totalTimeMinutes);
    return m;
  }, [aircraft]);

  const defectFormCurrentTtaf =
    ttafByTail.get(defectFormTail) ?? null;
  const resolveEventCurrentTtaf = resolveEventTarget
    ? ttafByTail.get(resolveEventTarget.tailNumber) ?? null
    : null;
  // Last day of the event's most recent hangar visit, when that visit is over
  // — anchors the suggested reading in the close dialog's TTAF history. Null
  // while any linked booking is still live (no rollout yet) or none exists.
  const resolveEventRolloutDate = useMemo(() => {
    if (!resolveEventTarget) return null;
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    ).getTime();
    let latest: number | null = null;
    for (const b of allBookings) {
      if (!(b.eventIds ?? []).includes(resolveEventTarget.id)) continue;
      if (b.to == null || b.to.toMillis() >= startOfToday) return null;
      const toMs = b.to.toMillis();
      if (latest == null || toMs > latest) latest = toMs;
    }
    return latest == null ? null : new Date(latest);
  }, [resolveEventTarget, allBookings]);

  const eventsById = useMemo(() => {
    const m = new Map<string, MaintenanceEvent>();
    for (const e of allEvents) m.set(e.id, e);
    return m;
  }, [allEvents]);

  const defectsById = useMemo(() => {
    const m = new Map<string, Defect>();
    for (const d of allDefects) m.set(d.id, d);
    return m;
  }, [allDefects]);

  const locationsById = useMemo(() => {
    const m = new Map<string, Location>();
    for (const l of allLocations) m.set(l.id, l);
    return m;
  }, [allLocations]);

  const bookedIds = useMemo(
    () => buildBookedIdSets(allBookings, eventsById, defectsById),
    [allBookings, eventsById, defectsById],
  );

  // Per-item In hangar / upcoming / Rolled out phase for the Status column.
  const bookingPhases = useMemo(
    () => buildBookingPhases(allBookings),
    [allBookings],
  );

  const airworthyTails = useMemo(() => {
    const set = new Set<string>();
    for (const a of aircraft ?? []) {
      if (a.airworthy !== false) set.add(a.tailNumber);
    }
    return set;
  }, [aircraft]);

  // Out-of-production aircraft are parked, not in the flying cycle — excluded
  // from the "missing scheduled inspection" check. (Grounded aircraft, which
  // also carry airworthy:false, are deliberately kept.)
  const outOfProductionTails = useMemo(() => {
    const set = new Set<string>();
    for (const a of aircraft ?? []) {
      if (a.outOfProduction) set.add(a.tailNumber);
    }
    return set;
  }, [aircraft]);

  // Full list, including "snoozed" rows (held back by a lower per-event window).
  // The dialog shows these so they stay adjustable; count + banners use only the
  // active subset below.
  const needsBookingMatches: NeedsBookingMatch[] = useMemo(() => {
    if (!aircraft) return [];
    const ttafByTail = new Map<string, number | null>();
    for (const a of aircraft) {
      ttafByTail.set(a.tailNumber, a.totalTimeMinutes);
    }
    return getNeedsBookingMatches(
      allEvents,
      ttafByTail,
      airworthyTails,
      bookedIds.eventIds,
    );
  }, [aircraft, allEvents, airworthyTails, bookedIds.eventIds]);

  const activeBookingMatches: NeedsBookingMatch[] = useMemo(
    () => needsBookingMatches.filter((m) => !m.snoozed),
    [needsBookingMatches],
  );

  const needsBookingByTail: Map<string, NeedsBookingMatch[]> = useMemo(() => {
    const m = new Map<string, NeedsBookingMatch[]>();
    for (const match of activeBookingMatches) {
      const arr = m.get(match.event.tailNumber) ?? [];
      arr.push(match);
      m.set(match.event.tailNumber, arr);
    }
    return m;
  }, [activeBookingMatches]);

  const handleSetBookingWindow = async (
    eventId: string,
    hours: number | null,
  ) => {
    if (hours == null) {
      await clearEventBookingWindow(eventId);
    } else {
      await setEventBookingWindow(eventId, hours);
    }
  };

  const missingEventMatches: MissingEventMatch[] = useMemo(
    () =>
      getMissingEventMatches(
        allTemplates,
        allEvents,
        airworthyTails,
        outOfProductionTails,
      ),
    [allTemplates, allEvents, airworthyTails, outOfProductionTails],
  );

  const missingTotal =
    activeBookingMatches.length + missingEventMatches.length;

  // Rolled-out events awaiting closeout: open + work-ordered + their hangar
  // booking already ended. Reuses bookedIds so an event still on a live slot
  // (or re-booked) never appears here. Grouped by tail for the card banners.
  const closeoutCandidates: CloseoutCandidate[] = useMemo(
    () => getCloseoutCandidates(allEvents, allBookings, bookedIds.eventIds),
    [allEvents, allBookings, bookedIds.eventIds],
  );

  const closeoutByTail: Map<string, CloseoutCandidate[]> = useMemo(() => {
    const m = new Map<string, CloseoutCandidate[]>();
    for (const c of closeoutCandidates) {
      const arr = m.get(c.event.tailNumber) ?? [];
      arr.push(c);
      m.set(c.event.tailNumber, arr);
    }
    return m;
  }, [closeoutCandidates]);

  // Open events / defects with no WO (WOQ or nothing) while their hangar slot
  // is ≤3 working days away (or already started). Grouped by tail for the
  // card strips; the header banner below is raised once per tail.
  const woCandidates: WoReminderCandidate[] = useMemo(
    () => getWoReminderCandidates(allEvents, allDefects, allBookings),
    [allEvents, allDefects, allBookings],
  );

  const woByTail: Map<string, WoReminderCandidate[]> = useMemo(() => {
    const m = new Map<string, WoReminderCandidate[]>();
    for (const c of woCandidates) {
      const arr = m.get(c.tailNumber) ?? [];
      arr.push(c);
      m.set(c.tailNumber, arr);
    }
    return m;
  }, [woCandidates]);

  // Reconciliation sweep for the create-WO header banner — same rules as the
  // booking reminder below: raise once per tail, never auto-clear an unacked
  // banner, and delete an acked one once the tail has no candidates left so a
  // future slot can raise a fresh one. The card strip is what persists.
  useEffect(() => {
    if (isViewer || !user) return;
    if (woReminderProcessing.current) return;

    const existingByTail = new Map<string, Notification>();
    for (const n of woqReminders) existingByTail.set(n.tailNumber, n);

    const toRaise: { tail: string; items: WoReminderCandidate[] }[] = [];
    const toClear: string[] = [];
    for (const [tail, items] of woByTail) {
      if (!existingByTail.has(tail)) toRaise.push({ tail, items });
    }
    for (const [tail, n] of existingByTail) {
      if (n.acknowledgedAt == null) continue;
      if (!woByTail.has(tail)) toClear.push(tail);
    }
    if (toRaise.length === 0 && toClear.length === 0) return;

    woReminderProcessing.current = true;
    (async () => {
      try {
        await Promise.all([
          ...toRaise.map(({ tail, items }) =>
            raiseNotification({
              type: "woq-reminder",
              tailNumber: tail,
              message: `${tail}: no WO yet for ${formatEventList(
                items.map((c) => c.title),
              )} — hangar slot ${
                items[0].bookingFrom.getTime() <= Date.now()
                  ? "has started"
                  : `starts ${format(items[0].bookingFrom, "dd.MM")}`
              }. Create the WO (or convert the WOQ).`,
            }),
          ),
          ...toClear.map((tail) => clearWoqReminder(tail)),
        ]);
      } catch (err) {
        console.error("woq-reminder sweep failed", err);
      } finally {
        woReminderProcessing.current = false;
      }
    })();
  }, [isViewer, user, woByTail, woqReminders]);

  // Reconciliation sweep: raises one booking-reminder banner per tail that has
  // qualifying events, and cleans up *acknowledged* banners for any tail that
  // no longer has any. Unacknowledged banners are deliberately left in place —
  // SEP wants every banner to require a human Acknowledge click, even if the
  // underlying cause resolves (e.g. consolidating the event onto an existing
  // booking) before the user sees it. Auto-clearing unacked banners also
  // caused them to blink on/off when needsBookingByTail recomputed across the
  // resolution boundary.
  useEffect(() => {
    if (isViewer || !user || !aircraft) return;
    if (bookingReminderProcessing.current) return;

    const existingByTail = new Map<string, Notification>();
    for (const n of bookingReminders) existingByTail.set(n.tailNumber, n);

    const matchedTails = new Set<string>(needsBookingByTail.keys());
    const airworthyTails = new Set<string>();
    for (const a of aircraft) {
      if (a.airworthy !== false) airworthyTails.add(a.tailNumber);
    }

    const toRaise: { tail: string; matches: NeedsBookingMatch[] }[] = [];
    const toClear: string[] = [];
    for (const tail of matchedTails) {
      if (!existingByTail.has(tail)) {
        toRaise.push({ tail, matches: needsBookingByTail.get(tail) ?? [] });
      }
    }
    for (const [tail, n] of existingByTail) {
      // Only sweep away banners the user has already acknowledged; unacked
      // banners stay visible until Acknowledge is clicked. Acked banners get
      // deleted once the cause is gone so a future occurrence can re-raise.
      if (n.acknowledgedAt == null) continue;
      if (!matchedTails.has(tail) || !airworthyTails.has(tail)) {
        toClear.push(tail);
      }
    }
    if (toRaise.length === 0 && toClear.length === 0) return;

    let cancelled = false;
    bookingReminderProcessing.current = true;
    (async () => {
      try {
        await Promise.all([
          ...toRaise.map(({ tail, matches }) =>
            raiseNotification({
              type: "booking-reminder",
              tailNumber: tail,
              message: `${tail}: ${formatEventList(
                matches.map((m) => m.event.warning),
              )} approaching expiry with no booking — book a hangar slot.`,
            }),
          ),
          ...toClear.map((tail) => clearBookingReminder(tail)),
        ]);
        if (cancelled) return;
      } catch (err) {
        console.error("booking-reminder sweep failed", err);
      } finally {
        bookingReminderProcessing.current = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isViewer, user, aircraft, needsBookingByTail, bookingReminders]);

  const summaries: AircraftSummary[] = useMemo(() => {
    if (!aircraft) return [];
    const eventsByTail = new Map<string, MaintenanceEvent[]>();
    for (const e of allEvents) {
      if (e.resolvedAt) continue; // closed events stay as legacy in Firestore
      const arr = eventsByTail.get(e.tailNumber) ?? [];
      arr.push(e);
      eventsByTail.set(e.tailNumber, arr);
    }
    const defectsByTail = new Map<string, Defect[]>();
    for (const d of allDefects) {
      if (d.resolvedAt) continue; // resolved defects stay as legacy in Firestore
      const arr = defectsByTail.get(d.tailNumber) ?? [];
      arr.push(d);
      defectsByTail.set(d.tailNumber, arr);
    }

    return aircraft.map((a) => {
      const events = eventsByTail.get(a.tailNumber) ?? [];
      let worst: Severity = "unknown";
      let earliestDueMillis: number | null = null;
      for (const e of events) {
        const s = getEventAttention(
          e,
          a.totalTimeMinutes,
          bookingPhases.events.get(e.id),
          bookingPhases.eventHangarEntry.get(e.id),
        );
        worst = worstSeverity(worst, s);
        const due = e.expiryDate?.toMillis() ?? null;
        if (
          due != null &&
          (earliestDueMillis == null || due < earliestDueMillis)
        ) {
          earliestDueMillis = due;
        }
      }
      const tailBookings = upcomingBookingsForTail(allBookings, a.tailNumber);
      const bookings: BookingWithLinks[] = tailBookings.map((b) => ({
        booking: b,
        events: b.eventIds
          .map((id) => eventsById.get(id))
          .filter((e): e is MaintenanceEvent => !!e),
        defects: b.defectIds
          .map((id) => defectsById.get(id))
          .filter((d): d is Defect => !!d),
      }));
      return {
        aircraft: a,
        events: sortEvents(events, a.totalTimeMinutes, bookingPhases),
        defects: defectsByTail.get(a.tailNumber) ?? [],
        bookings,
        worst,
        earliestDueMillis,
        status: getAircraftStatus(a),
      };
    });
  }, [
    aircraft,
    allEvents,
    allDefects,
    allBookings,
    eventsById,
    defectsById,
    bookingPhases,
  ]);

  const sortFn = useMemo(() => {
    const dir: 1 | -1 = sortDir === "asc" ? 1 : -1;
    const tieBreaker = (a: AircraftSummary, b: AircraftSummary) =>
      a.aircraft.tailNumber.localeCompare(b.aircraft.tailNumber);
    return (a: AircraftSummary, b: AircraftSummary) => {
      let cmp = 0;
      switch (sortKey) {
        case "severity":
          cmp =
            (FLEET_SEVERITY_RANK[a.worst] - FLEET_SEVERITY_RANK[b.worst]) * dir;
          break;
        case "tail":
          cmp =
            a.aircraft.tailNumber.localeCompare(b.aircraft.tailNumber) * dir;
          break;
        case "model":
          cmp = a.aircraft.model.localeCompare(b.aircraft.model) * dir;
          break;
        case "ttaf":
          cmp = compareNullable(
            a.aircraft.totalTimeMinutes,
            b.aircraft.totalTimeMinutes,
            dir,
          );
          break;
        case "due":
          cmp = compareNullable(a.earliestDueMillis, b.earliestDueMillis, dir);
          break;
      }
      return cmp !== 0 ? cmp : tieBreaker(a, b);
    };
  }, [sortKey, sortDir]);

  const { airworthyList, groundedList, outOfProductionList } = useMemo(() => {
    const aw: AircraftSummary[] = [];
    const gr: AircraftSummary[] = [];
    const oop: AircraftSummary[] = [];
    for (const s of summaries) {
      const bucket =
        s.status === "airworthy" ? aw : s.status === "grounded" ? gr : oop;
      bucket.push(s);
    }
    aw.sort(sortFn);
    gr.sort(sortFn);
    oop.sort(sortFn);
    return {
      airworthyList: aw,
      groundedList: gr,
      outOfProductionList: oop,
    };
  }, [summaries, sortFn]);

  // Pills are sorted alphabetically and stay in fixed positions regardless of
  // the card sort order — that keeps muscle memory intact when jumping.
  const { airworthyPills, groundedPills, outOfProductionPills } = useMemo(() => {
    const sorted = [...summaries].sort((a, b) =>
      a.aircraft.tailNumber.localeCompare(b.aircraft.tailNumber),
    );
    return {
      airworthyPills: sorted.filter((s) => s.status === "airworthy"),
      groundedPills: sorted.filter((s) => s.status === "grounded"),
      outOfProductionPills: sorted.filter(
        (s) => s.status === "out-of-production",
      ),
    };
  }, [summaries]);

  const jumpToTail = (tail: string) => {
    const el = cardRefs.current.get(tail);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveTail(tail);
  };

  // Scrollspy: highlight the pill whose card sits in the top ~35% band of the
  // viewport (just below the sticky header + jump bar). When several cards
  // intersect at once, the topmost one wins so the active pill tracks the
  // card you're currently reading.
  useEffect(() => {
    if (summaries.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const tail = (entry.target as HTMLElement).dataset.tail;
          if (!tail) continue;
          if (entry.isIntersecting) visibleTails.current.add(tail);
          else visibleTails.current.delete(tail);
        }
        let topTail: string | null = null;
        let topPos = Number.POSITIVE_INFINITY;
        for (const tail of visibleTails.current) {
          const el = cardRefs.current.get(tail);
          if (!el) continue;
          const top = el.getBoundingClientRect().top;
          if (top < topPos) {
            topPos = top;
            topTail = tail;
          }
        }
        if (topTail) setActiveTail(topTail);
      },
      { rootMargin: "-100px 0px -65% 0px" },
    );
    for (const el of cardRefs.current.values()) observer.observe(el);
    return () => {
      observer.disconnect();
      visibleTails.current.clear();
    };
  }, [summaries.length, airworthyList, groundedList, outOfProductionList]);

  const onSortClick = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      const opt = SORT_OPTIONS.find((o) => o.key === key);
      setSortDir(opt?.defaultDir ?? "asc");
    }
  };

  const openAddDefect = (tailNumber: string) => {
    setDefectFormTail(tailNumber);
    setDefectFormTarget(null);
    setDefectFormOpen(true);
  };

  const openEditDefect = (defect: Defect) => {
    setDefectFormTail(defect.tailNumber);
    setDefectFormTarget(defect);
    setDefectFormOpen(true);
  };

  const openAddEvent = (tailNumber: string) => {
    setEventFormTail(tailNumber);
    setEventFormTarget(null);
    setEventFormOpen(true);
  };

  const openEditEvent = (event: MaintenanceEvent) => {
    setEventFormTail(event.tailNumber);
    setEventFormTarget(event);
    setEventFormOpen(true);
  };

  const openAddBooking = (tailNumber: string) => {
    setEditingBooking(null);
    setBookingPrefillTail(tailNumber);
    setBookingDialogOpen(true);
  };

  // Keep the view dialog showing live data if the booking is updated upstream.
  const liveViewingBooking = useMemo(() => {
    if (!viewingBooking) return null;
    return allBookings.find((b) => b.id === viewingBooking.id) ?? viewingBooking;
  }, [allBookings, viewingBooking]);

  // Same pattern for the deferral history dialog: keep the current-state
  // banner in sync if the user re-defers / lifts while it's open.
  const liveDeferralHistoryTarget = useMemo(() => {
    if (!deferralHistoryTarget) return null;
    return (
      allDefects.find((d) => d.id === deferralHistoryTarget.id) ??
      deferralHistoryTarget
    );
  }, [allDefects, deferralHistoryTarget]);

  const promoteViewToEdit = () => {
    if (!viewingBooking) return;
    const target = viewingBooking;
    setViewingBooking(null);
    setEditingBooking(target);
    setBookingPrefillTail("");
    setBookingDialogOpen(true);
  };

  const setCardRef = (tail: string) => (el: HTMLDivElement | null) => {
    if (el) cardRefs.current.set(tail, el);
    else cardRefs.current.delete(tail);
  };

  const renderCard = (s: AircraftSummary) => (
    <div
      key={s.aircraft.tailNumber}
      ref={setCardRef(s.aircraft.tailNumber)}
      data-tail={s.aircraft.tailNumber}
      className="scroll-mt-[calc(var(--header-h,90px)+54px)]"
    >
    <AircraftCard
      aircraft={s.aircraft}
      events={s.events}
      defects={s.defects}
      bookings={s.bookings}
      worstSeverity={s.worst}
      status={s.status}
      bookingPhases={bookingPhases}
      closeouts={closeoutByTail.get(s.aircraft.tailNumber) ?? []}
      woReminders={woByTail.get(s.aircraft.tailNumber) ?? []}
      locationsById={locationsById}
      notes={openNotesByTail.get(s.aircraft.tailNumber) ?? NO_NOTES}
      readOnly={isViewer}
      onOpenEditLog={() => setHistoryTail(s.aircraft.tailNumber)}
      onUpdateTtaf={() => setTtafTarget(s.aircraft)}
      onAddBooking={() => openAddBooking(s.aircraft.tailNumber)}
      onViewBooking={setViewingBooking}
      onGround={() => setGroundingTarget(s.aircraft)}
      onAddEvent={() => openAddEvent(s.aircraft.tailNumber)}
      onEditEvent={openEditEvent}
      onDeleteEvent={setDeleteTarget}
      onResolveEvent={setResolveEventTarget}
      onExtendEvent={setExtendEventTarget}
      onAddDefect={() => openAddDefect(s.aircraft.tailNumber)}
      onEditDefect={openEditDefect}
      onDeleteDefect={setDefectDeleteTarget}
      onResolveDefect={setDefectResolveTarget}
      onDeferDefect={setDefectDeferTarget}
      onViewDeferralHistory={setDeferralHistoryTarget}
      onOpenNotes={(focus) =>
        setNotesTarget({ tailNumber: s.aircraft.tailNumber, focus })
      }
      onViewStatement={() => {
        const statement = s.aircraft.latestStatement;
        if (statement)
          setStatementTarget({
            tailNumber: s.aircraft.tailNumber,
            statement,
          });
      }}
      // Click-throughs from the grounding-cause banner. Defects open the
      // resolve dialog (the most common next action — resolving lifts the
      // grounding automatically); events use the edit dialog since closing
      // them has its own dedicated row action.
      onOpenLinkedDefect={(defect) => setDefectResolveTarget(defect)}
      onOpenLinkedEvent={(event) => openEditEvent(event)}
    />
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <span className="font-mono text-[10px] uppercase tracking-spec text-muted-foreground">
              01 / Overview
            </span>
            <span className="h-px flex-1 bg-foreground/15 w-12" />
          </div>
          <h1 className="font-display text-2xl font-medium tracking-tight leading-none">
            Maintenance Overview
          </h1>
          <p className="text-xs text-muted-foreground">
            Fleet status, grouped by tail number ·{" "}
            <span className="font-semibold text-foreground">
              {airworthyList.length}
            </span>{" "}
            airworthy
            {groundedList.length > 0 && (
              <>
                {" · "}
                <span className="font-semibold text-sev-red-fg">
                  {groundedList.length}
                </span>{" "}
                grounded
              </>
            )}
            {outOfProductionList.length > 0 && (
              <>
                {" · "}
                <span className="font-semibold text-foreground">
                  {outOfProductionList.length}
                </span>{" "}
                out of production
              </>
            )}
          </p>
          <SyncIndicator
            meta={syncMeta}
            loaded={syncMetaLoaded}
            syncing={syncing}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            onClick={() => setUpcomingOpen(true)}
            size="sm"
            variant="outline"
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Upcoming events
          </Button>
          <Button
            onClick={() => setMissingOpen(true)}
            size="sm"
            variant="outline"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Missing
            {missingTotal > 0 && (
              <span className="ml-1 inline-flex items-center justify-center bg-accent text-accent-foreground px-1.5 min-w-[1.25rem] h-5 text-[10px] font-bold tabular-nums">
                {missingTotal}
              </span>
            )}
          </Button>
          {closeoutCandidates.length > 0 && (
            <Button
              onClick={() => setCloseoutOpen(true)}
              size="sm"
              variant="outline"
              title="Aircraft that rolled out of the hangar with an open work order"
            >
              <PlaneTakeoff className="h-3.5 w-3.5" />
              Closeout
              <span className="ml-1 inline-flex items-center justify-center bg-accent text-accent-foreground px-1.5 min-w-[1.25rem] h-5 text-[10px] font-bold tabular-nums">
                {closeoutCandidates.length}
              </span>
            </Button>
          )}
          {!isViewer && (
            <Button
              onClick={() => void handleSync()}
              size="sm"
              disabled={syncing}
              title="Pull total airborne time from Flightlogger"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", syncing && "animate-spin")}
              />
              {syncing ? "Syncing…" : "Sync TTAF from Flightlogger"}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-stretch border border-foreground/20 bg-card divide-x divide-foreground/10">
        <span className="inline-flex items-center px-3 text-[10px] font-bold uppercase tracking-spec text-muted-foreground bg-foreground/[0.04]">
          Sort
        </span>
        {SORT_OPTIONS.map((opt) => {
          const active = opt.key === sortKey;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => onSortClick(opt.key)}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-spec transition-colors",
                active
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground",
              )}
            >
              {opt.label}
              {active &&
                (sortDir === "asc" ? (
                  <ArrowUp className="h-3 w-3" />
                ) : (
                  <ArrowDown className="h-3 w-3" />
                ))}
            </button>
          );
        })}
      </div>

      {summaries.length > 0 && (
        <div className="sticky top-[var(--header-h,90px)] z-30 flex items-stretch border border-foreground/20 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
          <span className="inline-flex shrink-0 items-center px-3 text-[10px] font-bold uppercase tracking-spec text-muted-foreground bg-foreground/[0.04] border-r border-foreground/10">
            Jump
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-2 py-1.5 [scrollbar-width:thin]">
            {airworthyPills.map((s) => (
              <TailPill
                key={s.aircraft.tailNumber}
                tail={s.aircraft.tailNumber}
                severity={s.worst}
                active={s.aircraft.tailNumber === activeTail}
                onClick={() => jumpToTail(s.aircraft.tailNumber)}
              />
            ))}
            {groundedPills.length > 0 && (
              <>
                <span
                  className="mx-1 h-5 w-px shrink-0 bg-foreground/20"
                  aria-hidden="true"
                />
                {groundedPills.map((s) => (
                  <TailPill
                    key={s.aircraft.tailNumber}
                    tail={s.aircraft.tailNumber}
                    severity={s.worst}
                    grounded
                    active={s.aircraft.tailNumber === activeTail}
                    onClick={() => jumpToTail(s.aircraft.tailNumber)}
                  />
                ))}
              </>
            )}
            {outOfProductionPills.length > 0 && (
              <>
                <span
                  className="mx-1 h-5 w-px shrink-0 bg-foreground/20"
                  aria-hidden="true"
                />
                {outOfProductionPills.map((s) => (
                  <TailPill
                    key={s.aircraft.tailNumber}
                    tail={s.aircraft.tailNumber}
                    severity={s.worst}
                    outOfProduction
                    active={s.aircraft.tailNumber === activeTail}
                    onClick={() => jumpToTail(s.aircraft.tailNumber)}
                  />
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {aircraft === null && (
        <p className="text-sm text-muted-foreground italic">Loading fleet…</p>
      )}
      {aircraft !== null && aircraft.length === 0 && (
        <div className="border border-dashed border-foreground/25 bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">
            No aircraft yet. Head over to the <b>Aircraft</b> tab and click{" "}
            <b>Seed fleet</b> to get started.
          </p>
        </div>
      )}
      {aircraft && aircraft.length > 0 && (
        <>
          <div className="space-y-4">{airworthyList.map(renderCard)}</div>

          {groundedList.length > 0 && (
            <div className="pt-5 space-y-4">
              <div className="flex items-center gap-3">
                <ShieldOff className="h-4 w-4 text-sev-red-fg" />
                <h2 className="font-display text-sm font-semibold uppercase tracking-spec text-sev-red-fg">
                  Grounded · {groundedList.length}
                </h2>
                <span className="h-px flex-1 bg-sev-red-edge/40" />
              </div>
              {groundedList.map(renderCard)}
            </div>
          )}

          {outOfProductionList.length > 0 && (
            <div className="pt-5 space-y-4">
              <div className="flex items-center gap-3">
                <Ban className="h-4 w-4 text-muted-foreground" />
                <h2 className="font-display text-sm font-semibold uppercase tracking-spec text-muted-foreground">
                  Out of production · {outOfProductionList.length}
                </h2>
                <span className="h-px flex-1 bg-foreground/20" />
              </div>
              {outOfProductionList.map(renderCard)}
            </div>
          )}
        </>
      )}

      <EventFormDialog
        open={eventFormOpen}
        onOpenChange={setEventFormOpen}
        tailNumber={eventFormTail}
        event={eventFormTarget}
      />
      <DeleteEventDialog
        event={deleteTarget}
        onClose={() => setDeleteTarget(null)}
      />
      <ResolveEventDialog
        event={resolveEventTarget}
        onClose={() => setResolveEventTarget(null)}
        currentTtafMinutes={resolveEventCurrentTtaf}
        rolloutDate={resolveEventRolloutDate}
      />
      <ExtendEventDialog
        event={extendEventTarget}
        onClose={() => setExtendEventTarget(null)}
      />
      <TtafDialog
        aircraft={ttafTarget}
        onClose={() => setTtafTarget(null)}
      />
      <BookingDialog
        open={bookingDialogOpen}
        onOpenChange={(open) => {
          setBookingDialogOpen(open);
          if (!open) setEditingBooking(null);
        }}
        fleet={aircraft ?? []}
        events={allEvents}
        defects={allDefects}
        booking={editingBooking}
        prefill={{ tailNumber: bookingPrefillTail }}
      />
      <BookingViewDialog
        booking={liveViewingBooking}
        events={allEvents}
        defects={allDefects}
        locations={allLocations}
        onClose={() => setViewingBooking(null)}
        onEdit={promoteViewToEdit}
        readOnly={isViewer}
      />
      <NotesDialog
        target={notesTarget}
        notes={allNotes}
        events={allEvents}
        defects={allDefects}
        readOnly={isViewer}
        onClose={() => setNotesTarget(null)}
      />
      <GroundingDialog
        aircraft={groundingTarget}
        openDefects={
          groundingTarget
            ? allDefects.filter(
                (d) =>
                  d.tailNumber === groundingTarget.tailNumber && !d.resolvedAt,
              )
            : []
        }
        openEvents={
          groundingTarget
            ? allEvents.filter(
                (e) =>
                  e.tailNumber === groundingTarget.tailNumber && !e.resolvedAt,
              )
            : []
        }
        onClose={() => setGroundingTarget(null)}
      />
      <DefectFormDialog
        open={defectFormOpen}
        onOpenChange={setDefectFormOpen}
        tailNumber={defectFormTail}
        defect={defectFormTarget}
        tailDefects={defectFormTailDefects}
        currentTtafMinutes={defectFormCurrentTtaf}
      />
      <DeleteDefectDialog
        defect={defectDeleteTarget}
        onClose={() => setDefectDeleteTarget(null)}
      />
      <ResolveDefectDialog
        defect={defectResolveTarget}
        onClose={() => setDefectResolveTarget(null)}
      />
      <DeferDefectDialog
        defect={defectDeferTarget}
        onClose={() => setDefectDeferTarget(null)}
      />
      <DeferralHistoryDialog
        defect={liveDeferralHistoryTarget}
        onClose={() => setDeferralHistoryTarget(null)}
      />
      <StatementViewerDialog
        target={statementTarget}
        onClose={() => setStatementTarget(null)}
      />
      <HistoryDialog
        tailNumber={historyTail}
        defects={historyDefects}
        events={historyEvents}
        usersByUid={usersByUid}
        onClose={() => setHistoryTail(null)}
      />
      <UpcomingEventsDialog
        open={upcomingOpen}
        onOpenChange={setUpcomingOpen}
        aircraft={aircraft ?? []}
        events={allEvents.filter((e) => !e.resolvedAt)}
      />
      <MissingDialog
        open={missingOpen}
        onOpenChange={setMissingOpen}
        bookingMatches={needsBookingMatches}
        eventMatches={missingEventMatches}
        readOnly={isViewer}
        onBook={openAddBooking}
        onAddEvent={openAddEvent}
        onSetThreshold={handleSetBookingWindow}
      />
      <CloseoutDialog
        open={closeoutOpen}
        onOpenChange={setCloseoutOpen}
        candidates={closeoutCandidates}
        readOnly={isViewer}
        onResolve={setResolveEventTarget}
        onJump={jumpToTail}
      />
    </div>
  );
}
