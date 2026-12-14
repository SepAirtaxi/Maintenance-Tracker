import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import {
  AlertTriangle,
  Ban,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  History,
  MonitorPlay,
  Plane,
  PlaneTakeoff,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldOff,
  Trash2,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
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
import CrewDialog, { type CrewTarget } from "@/components/overview/CrewDialog";
import { expandSeries, planningWindow } from "@/lib/repeat";
import BookingViewDialog from "@/components/calendar/BookingViewDialog";
import { useManpower } from "@/components/calendar/useManpower";
import { compareStaff } from "@/lib/manpower";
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
import StatisticsDialog from "@/components/overview/StatisticsDialog";
import StatementViewerDialog, {
  type StatementTarget,
} from "@/components/overview/StatementViewerDialog";
import ExternalAircraftFormDialog from "@/components/aircraft/ExternalAircraftFormDialog";
import ReleaseAircraftDialog, {
  type ReleaseTarget,
} from "@/components/aircraft/ReleaseAircraftDialog";
import DeleteAircraftDialog from "@/components/aircraft/DeleteAircraftDialog";
import MeetingDoneDialog from "@/components/overview/MeetingDoneDialog";
import { NewTag } from "@/components/overview/NewTag";
import {
  canUndoMeeting,
  countNew,
  formatMeetingMark,
  useMeetingMark,
  type MeetingMark,
} from "@/lib/newSinceMeeting";
import { undoMeetingDone } from "@/services/productionMeeting";
import { formatDate } from "@/lib/format";
import { sortEvents } from "@/lib/fleetSummary";
import { isExternal, isOwnFleet, isReleased } from "@/lib/fleet";
import { useAuth } from "@/context/AuthContext";
import {
  openPresenterWindow,
  presenterRemote,
  usePresenterLink,
} from "@/lib/presenterLink";
import { reactivateAircraft, subscribeAircraft } from "@/services/aircraft";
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
  getMissingEventMatches,
  getNeedsBookingMatches,
  getWoReminderCandidates,
  worstSeverity,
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

// The two Overview tabs. Own fleet = our aircraft (the original overview);
// External = customer aircraft we do Part-145 work on. Kept in the URL
// (`?view=external`) so a refresh or a shared link lands on the same tab.
type FleetTab = "own" | "external";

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
  newCount = 0,
  onClick,
}: {
  tail: string;
  severity: Severity;
  active: boolean;
  grounded?: boolean;
  outOfProduction?: boolean;
  // Items added since the last production meeting — a raspberry corner.
  newCount?: number;
  onClick: () => void;
}) {
  const title =
    (grounded
      ? `${tail} (grounded)`
      : outOfProduction
        ? `${tail} (out of production)`
        : tail) +
    (newCount > 0
      ? ` — ${newCount} new since the last production meeting`
      : "");
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        "relative inline-flex shrink-0 items-center gap-1 border px-1 py-0.5 font-mono text-[11px] font-semibold tracking-stamp transition-colors",
        active ? PILL_TINT_ACTIVE[severity] : PILL_TINT[severity],
        (grounded || outOfProduction) && "opacity-60",
      )}
    >
      {grounded && <ShieldOff className="h-3 w-3" />}
      {outOfProduction && <Ban className="h-3 w-3" />}
      {tail}
      {newCount > 0 && (
        <span
          aria-label="New since the last production meeting"
          className="absolute -right-px -top-px h-0 w-0 border-l-[8px] border-t-[8px] border-l-transparent border-t-new-fill"
        />
      )}
    </button>
  );
}

// "NEW = added since the production meeting 04.12.2026 · SEP · 7 marked".
// Own-fleet tab only; members get an Undo on the day "Meeting done" was
// pressed.
function MeetingIndicator({
  mark,
  newTotal,
  canUndo,
  undoing,
  onUndo,
}: {
  mark: MeetingMark;
  newTotal: number;
  canUndo: boolean;
  undoing: boolean;
  onUndo: () => void;
}) {
  if (!mark.loaded) return null;
  const by = mark.meeting?.lastBy;
  return (
    <p className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
      <NewTag title="How new items are marked" />
      <span>
        = added since the production meeting{" "}
        <span className="font-mono text-foreground">
          {formatMeetingMark(mark)}
        </span>
        {by ? ` · ${by}` : ""} ·{" "}
        <span className="font-semibold text-foreground">{newTotal}</span>{" "}
        marked
      </span>
      {canUndo && (
        <button
          type="button"
          onClick={onUndo}
          disabled={undoing}
          title="Take back the last “Meeting done” — the markers it cleared come back"
          className="inline-flex items-center gap-1 font-semibold text-foreground/80 underline decoration-foreground/30 underline-offset-2 hover:text-foreground disabled:opacity-50"
        >
          <RotateCcw className="h-3 w-3" />
          {undoing ? "Undoing…" : "Undo meeting done"}
        </button>
      )}
    </p>
  );
}

type AircraftSummary = {
  aircraft: Aircraft;
  events: MaintenanceEvent[];
  defects: Defect[];
  bookings: BookingWithLinks[];
  worst: Severity; // attention level — staged items count as green
  status: AircraftStatus;
};

const byTail = (a: AircraftSummary, b: AircraftSummary) =>
  a.aircraft.tailNumber.localeCompare(b.aircraft.tailNumber);

export default function OverviewPage() {
  const { isViewer, seesPeople, user } = useAuth();
  // Manpower planning: the people list, for crew initials on the booking
  // chips and the crew picker. Members and the shared view-only login.
  const manpower = useManpower(seesPeople);
  // Repeating absences spelled out, for the crew pickers' "who's away".
  const planEntries = useMemo(() => {
    const [a, b] = planningWindow();
    return expandSeries(manpower.entries, a, b);
  }, [manpower.entries]);
  const staffById = useMemo(
    () => new Map(manpower.staff.map((s) => [s.id, s])),
    [manpower.staff],
  );
  // Production-meeting presenter window (on the TV), if one is open.
  const presenter = usePresenterLink();
  // Last production meeting — everything created since is marked NEW.
  const meetingMark = useMeetingMark();
  const [meetingDoneOpen, setMeetingDoneOpen] = useState(false);
  const [undoingMeeting, setUndoingMeeting] = useState(false);
  const [aircraft, setAircraft] = useState<Aircraft[] | null>(null);
  const [allEvents, setAllEvents] = useState<MaintenanceEvent[]>([]);
  const [allDefects, setAllDefects] = useState<Defect[]>([]);
  const [allBookings, setAllBookings] = useState<Booking[]>([]);
  const [allLocations, setAllLocations] = useState<Location[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allTemplates, setAllTemplates] = useState<EventTemplate[]>([]);
  const [allNotes, setAllNotes] = useState<Note[]>([]);

  const [searchParams, setSearchParams] = useSearchParams();
  const tab: FleetTab =
    searchParams.get("view") === "external" ? "external" : "own";
  const setTab = (next: FleetTab) => {
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === "external") p.set("view", "external");
        else p.delete("view");
        return p;
      },
      { replace: true },
    );
    window.scrollTo({ top: 0 });
  };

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
  // An event / defect to tick in a new booking (from the crew dialog).
  const [bookingPrefillItem, setBookingPrefillItem] = useState<CrewTarget | null>(null);
  // Stable object, so the booking dialog doesn't reset its form whenever this
  // page re-renders while it's open.
  const bookingPrefill = useMemo(
    () => ({
      tailNumber: bookingPrefillTail,
      eventIds: bookingPrefillItem?.kind === "event" ? [bookingPrefillItem.id] : [],
      defectIds: bookingPrefillItem?.kind === "defect" ? [bookingPrefillItem.id] : [],
    }),
    [bookingPrefillTail, bookingPrefillItem],
  );
  // Crew for one event / defect, straight from its ledger row.
  const [crewTarget, setCrewTarget] = useState<CrewTarget | null>(null);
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
  const [statsTail, setStatsTail] = useState<string | null>(null);
  const [statementTarget, setStatementTarget] =
    useState<StatementTarget | null>(null);
  const [upcomingOpen, setUpcomingOpen] = useState(false);
  const [missingOpen, setMissingOpen] = useState(false);
  const [closeoutOpen, setCloseoutOpen] = useState(false);
  const [externalFormOpen, setExternalFormOpen] = useState(false);
  const [externalFormTarget, setExternalFormTarget] = useState<Aircraft | null>(
    null,
  );
  const [releaseTarget, setReleaseTarget] = useState<ReleaseTarget | null>(
    null,
  );
  const [deleteAircraftTarget, setDeleteAircraftTarget] =
    useState<Aircraft | null>(null);
  const [releasedOpen, setReleasedOpen] = useState(false);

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

  // Open notes per tail, newest first.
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
  // Own fleet vs external. External tails are left out of the own-fleet
  // machinery (Missing, booking reminders, CAMO deferral sweep); released
  // external tails are out of sight entirely (no closeout / WO nudges) until
  // reactivated.
  const { externalTails, releasedTails } = useMemo(() => {
    const ext = new Set<string>();
    const rel = new Set<string>();
    for (const a of aircraft ?? []) {
      if (!isExternal(a)) continue;
      ext.add(a.tailNumber);
      if (isReleased(a)) rel.add(a.tailNumber);
    }
    return { externalTails: ext, releasedTails: rel };
  }, [aircraft]);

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
    // External aircraft's deferrals are their own CAMO's business, not ours.
    const overdue = allDefects.filter(
      (d) =>
        !d.resolvedAt &&
        !externalTails.has(d.tailNumber) &&
        getDeferralStatus(d) === "overdue",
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
  }, [isViewer, user, allDefects, externalTails]);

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

  // Statistics dialog — the live aircraft doc plus every booking and defect
  // (past and resolved included) on that tail.
  const statsAircraft = useMemo(
    () =>
      statsTail
        ? (aircraft?.find((a) => a.tailNumber === statsTail) ?? null)
        : null,
    [statsTail, aircraft],
  );
  const statsBookings = useMemo(
    () =>
      statsTail ? allBookings.filter((b) => b.tailNumber === statsTail) : [],
    [statsTail, allBookings],
  );
  const statsDefects = useMemo(
    () =>
      statsTail ? allDefects.filter((d) => d.tailNumber === statsTail) : [],
    [statsTail, allDefects],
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

  // Own-fleet only: drives Missing and the booking reminders, which plan our
  // own maintenance programme — never a customer's.
  const airworthyTails = useMemo(() => {
    const set = new Set<string>();
    for (const a of aircraft ?? []) {
      if (isOwnFleet(a) && a.airworthy !== false) set.add(a.tailNumber);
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
    () =>
      getCloseoutCandidates(allEvents, allBookings, bookedIds.eventIds).filter(
        (c) => !releasedTails.has(c.event.tailNumber),
      ),
    [allEvents, allBookings, bookedIds.eventIds, releasedTails],
  );

  // The header Closeout button lists the current tab's aircraft only.
  const tabCloseouts = useMemo(
    () =>
      closeoutCandidates.filter(
        (c) => externalTails.has(c.event.tailNumber) === (tab === "external"),
      ),
    [closeoutCandidates, externalTails, tab],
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
    () =>
      getWoReminderCandidates(allEvents, allDefects, allBookings).filter(
        (c) => !releasedTails.has(c.tailNumber),
      ),
    [allEvents, allDefects, allBookings, releasedTails],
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
      if (isOwnFleet(a) && a.airworthy !== false)
        airworthyTails.add(a.tailNumber);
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
      for (const e of events) {
        const s = getEventAttention(
          e,
          a.totalTimeMinutes,
          bookingPhases.events.get(e.id),
          bookingPhases.eventHangarEntry.get(e.id),
        );
        worst = worstSeverity(worst, s);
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
        crew: b.crew
          .map((c) => {
            const s = staffById.get(c.staffId);
            return s ? { staff: s, partial: c.days !== null } : null;
          })
          .filter((x): x is NonNullable<typeof x> => !!x)
          .sort((x, y) => compareStaff(x.staff, y.staff))
          .map(({ staff, partial }) => ({
            initials: staff.initials,
            name: staff.name,
            partial,
          })),
      }));
      return {
        aircraft: a,
        events: sortEvents(events, a.totalTimeMinutes, bookingPhases),
        defects: defectsByTail.get(a.tailNumber) ?? [],
        bookings,
        worst,
        // External aircraft carry no airworthiness status of ours.
        status: isExternal(a) ? "airworthy" : getAircraftStatus(a),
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
    staffById,
  ]);

  // Own fleet: the three status groups, alphabetical within each.
  const { airworthyList, groundedList, outOfProductionList } = useMemo(() => {
    const aw: AircraftSummary[] = [];
    const gr: AircraftSummary[] = [];
    const oop: AircraftSummary[] = [];
    for (const s of summaries) {
      if (!isOwnFleet(s.aircraft)) continue;
      const bucket =
        s.status === "airworthy" ? aw : s.status === "grounded" ? gr : oop;
      bucket.push(s);
    }
    return {
      airworthyList: aw.sort(byTail),
      groundedList: gr.sort(byTail),
      outOfProductionList: oop.sort(byTail),
    };
  }, [summaries]);

  // External: active customer aircraft get cards; released ones sit in the
  // folded list at the bottom of the tab.
  const { externalList, releasedList } = useMemo(() => {
    const active: AircraftSummary[] = [];
    const released: AircraftSummary[] = [];
    for (const s of summaries) {
      if (!isExternal(s.aircraft)) continue;
      (isReleased(s.aircraft) ? released : active).push(s);
    }
    released.sort(
      (a, b) =>
        (b.aircraft.releasedAt?.toMillis() ?? 0) -
        (a.aircraft.releasedAt?.toMillis() ?? 0),
    );
    return { externalList: active.sort(byTail), releasedList: released };
  }, [summaries]);

  // Jump bar groups for the current tab. The card lists are already
  // alphabetical, so the pills simply follow them.
  const pillGroups = useMemo(
    () =>
      tab === "own"
        ? [
            { kind: "airworthy" as const, items: airworthyList },
            { kind: "grounded" as const, items: groundedList },
            { kind: "out-of-production" as const, items: outOfProductionList },
          ]
        : [{ kind: "airworthy" as const, items: externalList }],
    [tab, airworthyList, groundedList, outOfProductionList, externalList],
  );
  const tabCardCount = pillGroups.reduce((n, g) => n + g.items.length, 0);

  // NEW since the last production meeting, own fleet only — per tail for
  // the jump bar, and the fleet total for the header.
  const { newByTail, newTotal } = useMemo(() => {
    const byTail = new Map<string, number>();
    let total = 0;
    for (const s of [...airworthyList, ...groundedList, ...outOfProductionList]) {
      const tail = s.aircraft.tailNumber;
      const n = countNew(
        {
          events: s.events,
          defects: s.defects,
          notes: openNotesByTail.get(tail) ?? NO_NOTES,
        },
        meetingMark.sinceMs,
      ).total;
      if (n > 0) byTail.set(tail, n);
      total += n;
    }
    return { newByTail: byTail, newTotal: total };
  }, [
    airworthyList,
    groundedList,
    outOfProductionList,
    openNotesByTail,
    meetingMark.sinceMs,
  ]);
  const meetingLabel = formatMeetingMark(meetingMark);

  const undoMeeting = async () => {
    setUndoingMeeting(true);
    try {
      await undoMeetingDone();
    } catch (err) {
      window.alert(
        err instanceof Error ? err.message : "Failed to undo the meeting.",
      );
    } finally {
      setUndoingMeeting(false);
    }
  };

  const scrollToCard = (tail: string) => {
    const el = cardRefs.current.get(tail);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveTail(tail);
  };

  // While the presenter is up, jumping to an own-fleet tail here moves the TV
  // along with it — one aircraft list drives both screens.
  const jumpToTail = (tail: string) => {
    scrollToCard(tail);
    if (presenter.connected && !externalTails.has(tail)) {
      presenterRemote.goTo(tail);
    }
  };

  // …and the other way round: when the TV moves on (its own keys, or the
  // remote's arrows), bring that aircraft's card up here, ready for edits.
  const followedTail = useRef<string | null>(null);
  useEffect(() => {
    if (!presenter.connected) {
      followedTail.current = null;
      return;
    }
    if (presenter.tail === followedTail.current) return;
    followedTail.current = presenter.tail;
    if (presenter.tail && tab === "own") scrollToCard(presenter.tail);
    // scrollToCard only reads refs and a state setter.
  }, [presenter.connected, presenter.tail, tab]);

  const openPresenter = () => {
    if (!openPresenterWindow()) {
      window.alert(
        "The browser blocked the presenter window. Allow pop-ups for this site and try again.",
      );
    }
  };

  // Scrollspy: highlight the pill whose card sits in the top ~35% band of the
  // viewport (just below the sticky header + jump bar). When several cards
  // intersect at once, the topmost one wins so the active pill tracks the
  // card you're currently reading.
  useEffect(() => {
    if (tabCardCount === 0) return;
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
  }, [tabCardCount, pillGroups]);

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

  const openAddBooking = (tailNumber: string, item: CrewTarget | null = null) => {
    setEditingBooking(null);
    setBookingPrefillTail(tailNumber);
    setBookingPrefillItem(item);
    setBookingDialogOpen(true);
  };
  // The crew button sits on rows for members once there's a people list.
  const crewEnabled = !isViewer && manpower.staff.length > 0;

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
    setBookingPrefillItem(null);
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
      newSinceMs={s.aircraft.external ? null : meetingMark.sinceMs}
      newSinceLabel={meetingLabel}
      readOnly={isViewer}
      onOpenEditLog={() => setHistoryTail(s.aircraft.tailNumber)}
      onUpdateTtaf={() => setTtafTarget(s.aircraft)}
      onOpenStats={
        s.aircraft.external
          ? undefined
          : () => setStatsTail(s.aircraft.tailNumber)
      }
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
      onCrewEvent={
        crewEnabled
          ? (e) =>
              setCrewTarget({ kind: "event", id: e.id, tailNumber: e.tailNumber, label: e.warning })
          : undefined
      }
      onCrewDefect={
        crewEnabled
          ? (d) =>
              setCrewTarget({ kind: "defect", id: d.id, tailNumber: d.tailNumber, label: d.title })
          : undefined
      }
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
      onEditExternal={() => {
        setExternalFormTarget(s.aircraft);
        setExternalFormOpen(true);
      }}
      onRelease={() =>
        setReleaseTarget({
          aircraft: s.aircraft,
          openEvents: s.events.length,
          openDefects: s.defects.length,
          liveBookings: s.bookings.length,
        })
      }
    />
    </div>
  );

  const openAddExternal = () => {
    setExternalFormTarget(null);
    setExternalFormOpen(true);
  };

  // Upcoming events follow the tab: own-fleet planning or customer work.
  const tabAircraft = useMemo(
    () =>
      (aircraft ?? []).filter((a) =>
        tab === "external" ? isExternal(a) && !isReleased(a) : isOwnFleet(a),
      ),
    [aircraft, tab],
  );
  const tabOpenEvents = useMemo(() => {
    const tails = new Set(tabAircraft.map((a) => a.tailNumber));
    return allEvents.filter((e) => !e.resolvedAt && tails.has(e.tailNumber));
  }, [allEvents, tabAircraft]);

  const ownCount =
    airworthyList.length + groundedList.length + outOfProductionList.length;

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
          {tab === "own" ? (
            <p className="text-xs text-muted-foreground">
              Own fleet, grouped by tail number ·{" "}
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
          ) : (
            <p className="text-xs text-muted-foreground">
              Customer aircraft in for Part-145 work ·{" "}
              <span className="font-semibold text-ext-fg">
                {externalList.length}
              </span>{" "}
              active
              {releasedList.length > 0 && (
                <>
                  {" · "}
                  <span className="font-semibold text-foreground">
                    {releasedList.length}
                  </span>{" "}
                  released
                </>
              )}
            </p>
          )}
          <SyncIndicator
            meta={syncMeta}
            loaded={syncMetaLoaded}
            syncing={syncing}
          />
          {tab === "own" && (
            <MeetingIndicator
              mark={meetingMark}
              newTotal={newTotal}
              canUndo={!isViewer && canUndoMeeting(meetingMark)}
              undoing={undoingMeeting}
              onUndo={() => void undoMeeting()}
            />
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {tab === "own" && (
            <Button
              onClick={openPresenter}
              size="sm"
              variant="outline"
              title={
                presenter.connected
                  ? "The presenter window is open — bring it to the front"
                  : "Open the production-meeting presenter in its own window, for the TV"
              }
            >
              <MonitorPlay className="h-3.5 w-3.5" />
              {presenter.connected ? "Presenting" : "Present"}
              {presenter.connected && (
                <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-accent" />
              )}
            </Button>
          )}
          {!isViewer && tab === "own" && (
            <Button
              onClick={() => setMeetingDoneOpen(true)}
              size="sm"
              variant="outline"
              disabled={!meetingMark.loaded}
              title="The production meeting is over — clear every NEW marker"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Meeting done
              {newTotal > 0 && (
                <span className="ml-1 inline-flex h-5 min-w-[1.25rem] items-center justify-center bg-new-fill px-1.5 text-[10px] font-bold tabular-nums text-new-fill-foreground">
                  {newTotal}
                </span>
              )}
            </Button>
          )}
          <Button
            onClick={() => setUpcomingOpen(true)}
            size="sm"
            variant="outline"
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Upcoming events
          </Button>
          {tab === "own" && (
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
          )}
          {tabCloseouts.length > 0 && (
            <Button
              onClick={() => setCloseoutOpen(true)}
              size="sm"
              variant="outline"
              title="Aircraft that rolled out of the hangar with an open work order"
            >
              <PlaneTakeoff className="h-3.5 w-3.5" />
              Closeout
              <span className="ml-1 inline-flex items-center justify-center bg-accent text-accent-foreground px-1.5 min-w-[1.25rem] h-5 text-[10px] font-bold tabular-nums">
                {tabCloseouts.length}
              </span>
            </Button>
          )}
          {!isViewer && tab === "own" && (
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
          {!isViewer && tab === "external" && (
            <Button
              onClick={openAddExternal}
              size="sm"
              className="bg-ext-fill text-ext-fill-foreground hover:bg-ext-fill/90"
            >
              <Plus className="h-3.5 w-3.5" />
              Add external aircraft
            </Button>
          )}
        </div>
      </div>

      {/* Fleet tabs — own fleet vs external (customer) aircraft */}
      <div
        role="tablist"
        aria-label="Aircraft group"
        className="flex items-stretch border-b-2 border-foreground/80"
      >
        <FleetTabButton
          active={tab === "own"}
          onClick={() => setTab("own")}
          icon={<Plane className="h-3.5 w-3.5" />}
          label="Own fleet"
          count={ownCount}
        />
        <FleetTabButton
          active={tab === "external"}
          onClick={() => setTab("external")}
          icon={<Building2 className="h-3.5 w-3.5" />}
          label="External aircraft"
          count={externalList.length}
          external
        />
      </div>

      {tabCardCount > 0 && (
        <div className="sticky top-[var(--header-h,90px)] z-30 flex items-stretch border border-foreground/20 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
          <span className="inline-flex shrink-0 items-center px-3 text-[10px] font-bold uppercase tracking-spec text-muted-foreground bg-foreground/[0.04] border-r border-foreground/10">
            Jump
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-2 py-1.5 [scrollbar-width:thin]">
            {pillGroups
              .filter((g) => g.items.length > 0)
              .map((g, gi) => (
                <span key={g.kind} className="contents">
                  {gi > 0 && (
                    <span
                      className="mx-1 h-5 w-px shrink-0 bg-foreground/20"
                      aria-hidden="true"
                    />
                  )}
                  {g.items.map((s) => (
                    <TailPill
                      key={s.aircraft.tailNumber}
                      tail={s.aircraft.tailNumber}
                      severity={s.worst}
                      grounded={g.kind === "grounded"}
                      outOfProduction={g.kind === "out-of-production"}
                      newCount={newByTail.get(s.aircraft.tailNumber) ?? 0}
                      active={s.aircraft.tailNumber === activeTail}
                      onClick={() => jumpToTail(s.aircraft.tailNumber)}
                    />
                  ))}
                </span>
              ))}
          </div>
        </div>
      )}

      {aircraft === null && (
        <p className="text-sm text-muted-foreground italic">Loading fleet…</p>
      )}

      {aircraft !== null && tab === "own" && ownCount === 0 && (
        <div className="border border-dashed border-foreground/25 bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">
            No aircraft yet. Head over to <b>Settings → Aircraft</b> to add the
            fleet.
          </p>
        </div>
      )}
      {aircraft !== null && tab === "own" && ownCount > 0 && (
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

      {aircraft !== null && tab === "external" && (
        <>
          {externalList.length === 0 ? (
            <div className="border border-dashed border-ext-edge/60 bg-card p-8 text-center space-y-3">
              <p className="text-sm text-muted-foreground">
                No customer aircraft in work right now.
                {releasedList.length > 0 &&
                  " Returning customers can be reactivated from the Released list below."}
              </p>
              {!isViewer && (
                <Button
                  size="sm"
                  onClick={openAddExternal}
                  className="bg-ext-fill text-ext-fill-foreground hover:bg-ext-fill/90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add external aircraft
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4">{externalList.map(renderCard)}</div>
          )}

          {releasedList.length > 0 && (
            <ReleasedSection
              open={releasedOpen}
              onToggle={() => setReleasedOpen((o) => !o)}
              items={releasedList}
              readOnly={isViewer}
              onHistory={(tail) => setHistoryTail(tail)}
              onReactivate={(tail) => {
                reactivateAircraft(tail).catch((err) =>
                  console.error(`reactivate ${tail} failed`, err),
                );
              }}
              onDelete={setDeleteAircraftTarget}
            />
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
        prefill={bookingPrefill}
        staff={manpower.staff}
        staffEntries={planEntries}
        bookings={allBookings}
      />
      {crewEnabled && (
        <CrewDialog
          target={crewTarget}
          bookings={allBookings}
          staff={manpower.staff}
          entries={planEntries}
          onClose={() => setCrewTarget(null)}
          onBook={(t) => {
            setCrewTarget(null);
            openAddBooking(t.tailNumber, t);
          }}
        />
      )}
      <BookingViewDialog
        booking={liveViewingBooking}
        events={allEvents}
        defects={allDefects}
        locations={allLocations}
        staff={manpower.staff}
        onClose={() => setViewingBooking(null)}
        onEdit={promoteViewToEdit}
        readOnly={isViewer}
      />
      <NotesDialog
        target={notesTarget}
        notes={allNotes}
        events={allEvents}
        defects={allDefects}
        newSinceMs={
          notesTarget && !externalTails.has(notesTarget.tailNumber)
            ? meetingMark.sinceMs
            : null
        }
        readOnly={isViewer}
        onClose={() => setNotesTarget(null)}
      />
      <MeetingDoneDialog
        open={meetingDoneOpen}
        mark={meetingMark}
        newTotal={newTotal}
        onClose={() => setMeetingDoneOpen(false)}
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
      <StatisticsDialog
        aircraft={statsAircraft}
        bookings={statsBookings}
        defects={statsDefects}
        onClose={() => setStatsTail(null)}
      />
      <UpcomingEventsDialog
        open={upcomingOpen}
        onOpenChange={setUpcomingOpen}
        aircraft={tabAircraft}
        events={tabOpenEvents}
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
        candidates={tabCloseouts}
        readOnly={isViewer}
        onResolve={setResolveEventTarget}
        onJump={jumpToTail}
      />
      <ExternalAircraftFormDialog
        open={externalFormOpen}
        onOpenChange={setExternalFormOpen}
        aircraft={externalFormTarget}
      />
      <ReleaseAircraftDialog
        target={releaseTarget}
        onClose={() => setReleaseTarget(null)}
      />
      <DeleteAircraftDialog
        aircraft={deleteAircraftTarget}
        onClose={() => setDeleteAircraftTarget(null)}
      />
    </div>
  );
}

// One of the two Overview tabs. A heavy rule under the row with the active
// tab sitting on it, so the tab reads as the "folder" the cards below are in.
// The External tab carries the violet identity colour when active.
function FleetTabButton({
  active,
  onClick,
  icon,
  label,
  count,
  external = false,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count: number;
  external?: boolean;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "-mb-[2px] inline-flex items-center gap-2 border-b-2 px-4 py-2 text-[11px] font-bold uppercase tracking-spec transition-colors",
        active
          ? external
            ? "border-ext-fill bg-ext-fill text-ext-fill-foreground"
            : "border-foreground bg-foreground text-background"
          : "border-transparent text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground",
      )}
    >
      {icon}
      {label}
      <span className="font-mono text-[10px] tabular-nums opacity-75">
        · {count}
      </span>
    </button>
  );
}

const RELEASED_COLS =
  "grid-cols-[120px_minmax(0,140px)_minmax(0,1fr)_110px_100px_auto]";

// Released external aircraft: folded by default, newest release first. A
// compact ledger rather than cards — these are history until the customer
// returns, at which point Reactivate brings the full card back.
function ReleasedSection({
  open,
  onToggle,
  items,
  readOnly,
  onHistory,
  onReactivate,
  onDelete,
}: {
  open: boolean;
  onToggle: () => void;
  items: AircraftSummary[];
  readOnly: boolean;
  onHistory: (tail: string) => void;
  onReactivate: (tail: string) => void;
  onDelete: (aircraft: Aircraft) => void;
}) {
  return (
    <div className="pt-5 space-y-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 text-left"
      >
        {open ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        )}
        <h2 className="font-display text-sm font-semibold uppercase tracking-spec text-muted-foreground">
          Released · {items.length}
        </h2>
        <span className="h-px flex-1 bg-foreground/20" />
      </button>

      {open && (
        <div className="border border-foreground/20 bg-card">
          <div
            className={cn(
              "grid items-center border-b border-foreground/15 bg-foreground/[0.04] text-[10px] font-bold uppercase tracking-spec text-muted-foreground",
              RELEASED_COLS,
            )}
          >
            <span className="px-3 py-1.5">Tail</span>
            <span className="px-3 py-1.5">Model</span>
            <span className="px-3 py-1.5">Customer</span>
            <span className="px-3 py-1.5">Released</span>
            <span className="px-3 py-1.5">Left open</span>
            <span className="px-3 py-1.5 text-right">Actions</span>
          </div>
          {items.map((s) => {
            const a = s.aircraft;
            const c = a.customer;
            const leftOpen = s.events.length + s.defects.length;
            return (
              <div
                key={a.tailNumber}
                className={cn(
                  "grid items-center border-b border-foreground/10 last:border-b-0 text-sm hover:bg-foreground/[0.025]",
                  RELEASED_COLS,
                )}
              >
                <span className="px-3 py-1.5 font-mono font-bold tracking-stamp text-ext-fg">
                  {a.tailNumber}
                </span>
                <span className="truncate px-3 py-1.5">{a.model}</span>
                <span className="flex min-w-0 items-baseline gap-2 px-3 py-1.5">
                  <span className="truncate font-semibold">{c?.name ?? "—"}</span>
                  {(c?.phone || c?.email) && (
                    <span className="truncate text-[11px] text-muted-foreground">
                      {[c?.phone, c?.email].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
                <span className="px-3 py-1.5 font-mono text-xs tabular-nums">
                  {a.releasedAt ? formatDate(a.releasedAt) : "—"}
                </span>
                <span
                  className={cn(
                    "px-3 py-1.5 text-xs",
                    leftOpen > 0
                      ? "font-semibold text-sev-yellow-fg"
                      : "text-muted-foreground",
                  )}
                  title={
                    leftOpen > 0
                      ? `${s.events.length} open event(s), ${s.defects.length} open defect(s) — shown again on reactivation`
                      : "Nothing left open"
                  }
                >
                  {leftOpen > 0
                    ? `${leftOpen} item${leftOpen === 1 ? "" : "s"}`
                    : "none"}
                </span>
                <span className="flex items-center justify-end gap-0.5 px-2 py-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-[10px] font-bold uppercase tracking-spec"
                    onClick={() => onHistory(a.tailNumber)}
                    title="Full history of this aircraft"
                  >
                    <History className="h-3.5 w-3.5" />
                    History
                  </Button>
                  {!readOnly && (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-[10px] font-bold uppercase tracking-spec text-ext-fg hover:text-ext-fg"
                        onClick={() => onReactivate(a.tailNumber)}
                        title="Customer is back — put the card on the External tab again"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reactivate
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 hover:text-sev-red-fg"
                        onClick={() => onDelete(a)}
                        title="Delete (only for an aircraft added by mistake)"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

