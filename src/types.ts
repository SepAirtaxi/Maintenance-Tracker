import { Bytes, Timestamp } from "firebase/firestore";

export type UserProfile = {
  uid: string;
  email: string;
  initials: string;
  displayName: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type GroundingCauseType = "defect" | "event" | "other";

// The three operational states an aircraft can be in. Derived from the stored
// fields (never stored directly) via `getAircraftStatus` in
// `lib/aircraftStatus.ts`:
//   • "airworthy"        — in service, flying (airworthy !== false).
//   • "grounded"         — AOG / unserviceable, urgent (airworthy === false,
//                          outOfProduction falsy). Carries a grounding cause.
//   • "out-of-production" — deliberately parked and outside the operational
//                          cycle for non-urgent reasons (not yet enrolled,
//                          pending legal work, long-term storage). Not alarming.
export type AircraftStatus = "airworthy" | "grounded" | "out-of-production";

export type Aircraft = {
  tailNumber: string;
  model: string;
  // Defaults to true. Existing docs predating the field are treated as
  // airworthy at read-time via `airworthy !== false`. Both a grounding and an
  // out-of-production status set this to `false`; `outOfProduction` is what
  // distinguishes the two. Prefer `getAircraftStatus` over reading this raw.
  airworthy?: boolean;
  // Out-of-production flag. When true the aircraft is parked outside the
  // operational cycle (see AircraftStatus) — `airworthy` is also false, but the
  // UI treats it as neutral rather than an urgent grounding. Absent/false =
  // not out of production. The three `outOfProduction*` fields are set together
  // and cleared together when the aircraft returns to service.
  outOfProduction?: boolean;
  outOfProductionReason?: string | null;
  outOfProductionAt?: Timestamp | null;
  outOfProductionBy?: string | null;
  totalTimeMinutes: number | null;
  // Snapshot of `totalTimeMinutes` from the previous write — used to render
  // the "Last flight: HH:MM" delta on the overview. Null until at least one
  // TTAF change has been recorded against an existing value.
  previousTotalTimeMinutes?: number | null;
  totalTimeUpdatedAt: Timestamp | null;
  totalTimeUpdatedBy: string | null;
  // `"flightlogger"` = auto-pulled from the Flightlogger API; `"manual"` =
  // edited via the TTAF dialog. The literal `"import"` still appears on legacy
  // docs that pre-date the Flightlogger sync (from the now-removed CSV path) —
  // tolerated on read but no longer written.
  totalTimeSource: "flightlogger" | "manual" | "import" | null;
  // Opt-out switch for the Flightlogger sync (both TTAF and landings).
  // Default behavior is to sync (treat absent/undefined as `true`). Aircraft
  // whose TTAF/landings are managed outside of Flightlogger — typically the
  // PC-12 / King Air turboprops — get this set to `false` from the settings
  // page so the sync ignores them. Name predates the landings field; kept as
  // `syncTtafFromFlightlogger` to avoid a migration.
  syncTtafFromFlightlogger?: boolean;
  // All-time accumulated landings, pulled from Flightlogger alongside TTAF.
  // Integer count. Same monotonic-increase rule as TTAF (never decreases on
  // sync). Null until the first successful sync. Aircraft excluded from the
  // sync get it entered by hand in the TTAF dialog instead. Audit history for
  // landings rides on the TTAF audit entry — a single "sync occurred" line
  // covers both deltas; manual edits log their own "Landings: a → b" line.
  totalLandings?: number | null;
  // LEGACY — the old single free-text aircraft note. Superseded by the `notes`
  // collection (see `Note`), which allows several notes per aircraft plus
  // notes on individual events/defects. A member's Overview load copies any
  // value into a `notes` doc (once); the new app neither shows nor writes this
  // field. Left in place so the previously deployed app still shows it.
  note?: string | null;
  // Grounding cause. Set when the aircraft is grounded, cleared when lifted.
  // - `defect`/`event`: `groundingCauseId` is the linked Defect/MaintenanceEvent id.
  //   Resolving that item auto-lifts the grounding.
  // - `other`: `groundingReason` carries free text; only manual ungrounding lifts it.
  groundingCauseType?: GroundingCauseType | null;
  groundingCauseId?: string | null;
  groundingReason?: string | null;
  groundedAt?: Timestamp | null;
  groundedBy?: string | null;
  // Pointer to the maintenance statement currently shown on this aircraft's
  // overview card. Metadata only — the PDF itself lives in the `statements`
  // subcollection so the fleet-wide subscription stays small. Absent/null =
  // no statement on file yet, which the card shows as a quiet marker.
  latestStatement?: LatestStatement | null;
  // ── External (customer) aircraft ──────────────────────────────────────
  // Aircraft we do Part-145 work on but that aren't ours — anything from a
  // quick oil change to a long-running job. Absent/false = own fleet, so every
  // aircraft that predates the field is own fleet with no migration. External
  // aircraft share every card/event/defect/booking/note mechanism with the own
  // fleet, but are kept apart everywhere a list of aircraft appears (Overview
  // tab, Calendar section, grouped pickers) and are left out of the
  // own-fleet-only machinery: Flightlogger sync, Missing, booking reminders,
  // deferral sweeps, Next Due, Settings. No grounding / out-of-production on
  // external cards — airworthiness is the customer's CAMO's business.
  external?: boolean;
  customer?: AircraftCustomer | null;
  // Released = the job is done and the aircraft has left the active External
  // tab. Nothing is deleted: history stays, and "Reactivate" brings it back
  // (with any items left open, e.g. a defect the customer declined) when the
  // customer returns. Only meaningful on external aircraft.
  released?: boolean;
  releasedAt?: Timestamp | null;
  releasedBy?: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

// Who owns / operates an external aircraft. Deliberately lean: one name
// (company or person) plus how to reach them.
export type AircraftCustomer = {
  name: string;
  phone: string | null;
  email: string | null;
};

// Which of the two statement forms the document was generated from. Both are
// equally valid releases — whichever was attached last is the current one.
export type StatementVariant = "actual" | "temp";

// Everything the overview card needs to render the statement pill without
// touching the PDF bytes.
export type LatestStatement = {
  variant: StatementVariant;
  workOrder: string;
  // The date printed on the document — always the day it was generated.
  printedAt: Timestamp;
  // Name + initials exactly as credited at the foot of the PDF.
  issuedBy: string;
  issuedByUid: string;
  fileName: string;
  sizeBytes: number;
};

// The stored PDF, at `aircraft/{tail}/statements/latest`. One per aircraft,
// overwritten each time a new statement is linked — no history is kept, by
// design: only the current valid statement matters here. Lives in its own
// document so opening a card never pulls the bytes down; they are fetched
// only when someone clicks through to the viewer.
export type StoredStatement = LatestStatement & {
  tailNumber: string;
  pdf: Bytes;
};

export type BookingItemResolutionKind = "resolved" | "deferred" | "nff";

// Frozen snapshot of how a linked event/defect was closed/deferred relative
// to a specific booking. Captured when the entity transitions while the
// booking has already started, so the historical booking dialog can show how
// it actually closed even if the entity is later re-resolved on a different
// WO. Absent for bookings that pre-date this feature or for items that
// haven't transitioned yet.
export type BookingItemResolution = {
  kind: BookingItemResolutionKind;
  // For resolved/nff: the WO the work was logged on. For deferred: null.
  workOrder: string | null;
  // resolvedDate for resolved/nff, deferredAt for deferred.
  date: Timestamp;
  // Defer reason for deferred items.
  reason: string | null;
  // Frozen entity label at the moment of transition — stable if the entity
  // is later renamed.
  label: string;
  itemKind: "event" | "defect";
};

export type Booking = {
  id: string;
  tailNumber: string;
  from: Timestamp;
  // `to: null` = open-ended booking (release date unknown).
  to: Timestamp | null;
  // All-day booking (the default, and every booking made before hours
  // existed — absent in Firestore reads as true): `from` is local midnight of
  // the first day, `to` local midnight of the LAST day (inclusive). A timed
  // booking (false) stores exact start/end moments, and always has a `to`.
  // Day-based logic elsewhere (in hangar, closeout, chips) treats a timed
  // booking as covering the days it touches — see lib/bookingTime.ts.
  allDay: boolean;
  // Optional links to maintenance events on the same tail. Multi-select so a
  // single hangar slot can cover several WOs (e.g. inspection WO + a separate
  // defects WO during the same visit). WO# and event names are derived from
  // the linked events at render time, not stored here. Legacy docs may have a
  // single `eventId: string` field instead — normalized to this array on read.
  eventIds: string[];
  // Optional links to defects on the same tail. Same render-time-derivation
  // pattern as `eventIds`.
  defectIds: string[];
  // Optional location/hangar assignment — managed via Settings → Locations.
  // Render time looks the doc up by id; the label can change over time.
  locationId: string | null;
  // Free-text notes for the booking — shown after the event name on the
  // calendar block, or on hover when space is tight.
  notes: string | null;
  // An "option": a visit agreed with OPS at the production meeting that may
  // still move (SEP, 2026-12-14). It counts as booked like any other — the
  // flag only says it can change, and shows as a tag. Absent reads as false.
  option: boolean;
  // Per-linked-item resolution snapshot, keyed by eventId or defectId. Future
  // bookings stay live-linked (no snapshot). Bookings that pre-date the
  // feature have this field absent and fall back to live entity state.
  itemResolutions?: Record<string, BookingItemResolution>;
  // The people put on this visit (Calendar → manpower planning). Absent in
  // Firestore reads as an empty list, so no migration. See `CrewAssignment`.
  crew: CrewAssignment[];
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp;
};

// One person on a hangar visit. `days: null` = the whole visit (every
// working day it touches, following the booking if its dates move). A list
// of "YYYY-MM-DD" keys = only those days — a partial allocation, e.g. moved
// to another aircraft halfway through a long check. Days outside the
// booking's span are ignored.
export type CrewAssignment = {
  staffId: string;
  days: string[] | null;
};

// ─── Manpower planning (02 Calendar → Week / People) ─────────────────────
// The maintenance department's people. Separate from app logins: most of
// them (mechanics, logistics) never sign in. Members only, read included.
export type Staff = {
  id: string;
  name: string;
  // House initials (e.g. "SEP"). Shown on calendar blocks, so unique among
  // the people on the list.
  initials: string;
  // Free text: "Part-145", "CAMO", "Logistics"… Rows are grouped by it.
  team: string;
  // May be put on an aircraft crew. Only these are offered in the crew
  // picker and counted as "free".
  aircraftTech: boolean;
  // Optional small tag: "Apprentice", "Contractor", "Erhvervspraktik"…
  label: string | null;
  // Only with us for a period (temps, contractors, students — or someone
  // leaving). Outside it the person drops off rows and pickers by itself;
  // their history stays. Both null = permanent. Local midnights.
  firstDay: Timestamp | null;
  lastDay: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

// The shortcuts in the "what's happening" dialog. `late` / `early` carry one
// clock time; `other` is free text with its own away / at-work choice.
export type StaffEntryType =
  | "holiday"
  | "sick"
  | "course"
  | "wfh" // working from home: at work, not in the building (office staff)
  | "birthday" // a note with a little Danish flag; shows every year
  | "aog" // AOG duty: Logistics' weekend phone duty, at work, usually repeating
  | "late"
  | "early"
  | "other";

// A repeating person entry or department event (2026-12-14). The stored doc
// is the series, and its from/to are the FIRST occurrence. Occurrences start
// every `everyWeeks` weeks on `weekdays` (JS getDay; a multi-day item only
// repeats on its first day's weekday), up to and including `until` (null =
// keeps going). `skip` lists the start days ("YYYY-MM-DD") of occurrences
// removed, or changed on their own (the changed one is then a separate
// one-off doc). Expanded for display by `expandSeries` in lib/repeat.ts.
export type Repeat = {
  everyWeeks: number;
  weekdays: number[];
  until: Timestamp | null;
  skip: string[];
};

// Something about one person on one or more days: away (holiday, sick…) or
// at work with a note. Always whole days (`from`/`to` = local midnights of
// the first/last day, inclusive), with optional clock times on a single day.
export type StaffEntry = {
  id: string;
  staffId: string;
  type: StaffEntryType;
  // Extra words typed by the user ("G1000 course"). Always null for sick:
  // a sick day never carries a reason (health data).
  text: string | null;
  // Away = not available. Fixed by the type, except for `other`.
  away: boolean;
  from: Timestamp;
  to: Timestamp;
  // "HH:MM", single-day entries only. Late start uses `endTime` (arrives),
  // leaves early uses `startTime` (leaves); others may use both.
  startTime: string | null;
  endTime: string | null;
  // Absent/null = a one-off.
  repeat: Repeat | null;
  // Display only, set on the occurrences built from a series (id is then
  // "<seriesId>@<YYYY-MM-DD>"). Never stored.
  seriesId?: string;
  occurrenceKey?: string;
  createdAt: Timestamp;
  createdBy: string; // initials
  updatedAt: Timestamp;
};

// Department events: audits, meetings, visits. Same day-based shape as
// person entries, plus optional people involved.
export type DeptEvent = {
  id: string;
  title: string;
  from: Timestamp;
  to: Timestamp;
  startTime: string | null;
  endTime: string | null;
  attendeeIds: string[];
  // Absent/null = a one-off. See `Repeat`.
  repeat: Repeat | null;
  // Display only — see StaffEntry.
  seriesId?: string;
  occurrenceKey?: string;
  createdAt: Timestamp;
  createdBy: string; // initials
  updatedAt: Timestamp;
};

export type LocationKind = "hangar" | "external";

export type Location = {
  id: string;
  name: string;
  // "hangar" = own hangar/maintenance bay, "external" = sub-contractor / out
  // of house. Only used for grouping/icon hints in the UI.
  kind: LocationKind;
  notes: string | null;
  // Inactive locations are hidden from new-booking selection but kept so old
  // bookings still resolve to their original label.
  active: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type EventStatus = "unplanned" | "planned";
export type EventSource = "import" | "manual";

export type MaintenanceEvent = {
  id: string;
  tailNumber: string;
  warning: string;
  expiryDate: Timestamp | null;
  timerExpiryTimeMinutes: number | null;
  workOrderNumber: string | null;
  // Work order quote (WOQ) number from the ERP. Purely informational — does not affect
  // status, calendar bookings, or any computed state.
  quoteNumber: string | null;
  status: EventStatus;
  source: EventSource;
  // CAMO-granted extension on top of `timerExpiryTimeMinutes`. Stored in
  // minutes so we can stay base-60 throughout. Capped at 5h (300 min) per
  // interval — see `services/events.ts#extendEvent`. Null = no extension.
  // The original due time is never mutated; render time adds these together.
  extensionMinutes: number | null;
  // Per-event override of the "needs booking" warning window, in minutes. An
  // ad-hoc setting the planner enters from the Missing dialog when they know a
  // particular airframe won't reach its limit on the fleet-default schedule
  // (e.g. a low-utilisation helicopter warned at 5h instead of the usual 20h).
  // Null = use the fleet default (NEEDS_BOOKING_MINUTES_THRESHOLD). Only applies
  // to hours-based events; date-only warnings are certain and aren't overridden.
  bookingWindowOverrideMinutes: number | null;
  // Link to the scheduled-event template this event was created from. Null
  // for free-text events and for events that pre-date templates. Stored as an
  // ID (not title text) so renaming a template doesn't silently break the
  // missing-events check. The title (`warning`) is editable independently
  // after creation — the link is what counts.
  templateId: string | null;
  // Resolution metadata. Resolved events stay in Firestore as legacy; the
  // overview filters them out. All four resolution fields are set together.
  resolvedDate: Timestamp | null;
  resolutionWorkOrder: string | null;
  // TTAF at which the event was actually carried out, captured from the
  // mechanic's work pack at close time. Manual entry — optional, not
  // back-fillable for events closed before this field shipped. Surfaced in
  // the Missing → Events "last completed" hint and the history dialog so
  // SEP can see when each templated inspection last happened in TTAF terms.
  resolutionTtafMinutes: number | null;
  // Free-text note captured at close time. Used for administrative closes that
  // need a stated reason — e.g. the bulk "Wiped due to stale data" cleanup.
  // Null for events closed through the normal WO flow. Surfaced in the history
  // dialog alongside the other resolution metadata.
  resolutionNote: string | null;
  resolvedAt: Timestamp | null;
  resolvedBy: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type Defect = {
  id: string;
  tailNumber: string;
  title: string;
  reportedDate: Timestamp;
  reportedTtafMinutes: number;
  workOrderNumber: string | null;
  // Work order quote (WOQ) number from the ERP. Purely informational — does not affect
  // status, calendar bookings, or any computed state.
  quoteNumber: string | null;
  // Resolution metadata. Resolved defects stay in Firestore as legacy; the
  // overview filters them out. All resolution fields are set together.
  // `resolutionKind` distinguishes a true fix from a "no fault found" closure;
  // null while the defect is open.
  resolvedDate: Timestamp | null;
  resolutionWorkOrder: string | null;
  resolvedAt: Timestamp | null;
  resolvedBy: string | null;
  resolutionKind: "fixed" | "nff" | null;
  // IDs of prior defects on the same tail that this defect is reported as a
  // recurrence of. Unidirectional (new → old). Empty array when none. Titles
  // are resolved at render time, dangling refs tolerated.
  relatedDefectIds: string[];
  // Deferral state. CAMO policy: a deferred defect must be reviewed within
  // 30 days of `deferredAt`; re-deferring overwrites these fields with the
  // new timestamp/reason (the audit log keeps the chain). Null when active.
  deferredAt: Timestamp | null;
  deferralReason: string | null;
  deferredBy: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

// Recurring scheduled-event template (e.g. "50 Hour Inspection",
// "100 Hour Inspection", PC-12 phase inspections). Events created from a
// template carry its `id` in `MaintenanceEvent.templateId`. The template's
// `tailNumbers` list is the CAMO's per-template applicability — used by the
// missing-events check to flag aircraft that should have an open event for
// this template but don't. Inactive templates stop appearing in pickers and
// stop flagging missing, but stay in Firestore so legacy events keep their
// link.
export type EventTemplate = {
  id: string;
  title: string;
  tailNumbers: string[];
  active: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type NotificationType =
  | "auto-grounded"
  | "deferral-overdue"
  | "booking-reminder"
  | "woq-reminder";

// Persistent banner notification. Global ack — once anyone dismisses it, the
// banner disappears for everyone. View-only users never see banners and never
// read or write this collection. Doc id is deterministic: `${type}__${tail}__
// ${causeId}` so re-raising for the same cause is a no-op (setDoc + merge).
export type Notification = {
  id: string;
  type: NotificationType;
  tailNumber: string;
  // For `auto-grounded` this is the eventId; for `deferral-overdue` it's the
  // defectId; both are null for `booking-reminder` / `woq-reminder` (the tail
  // is the cause).
  eventId: string | null;
  defectId: string | null;
  // Frozen message text captured when the notification was raised, so the
  // banner reads the same even if the linked entity is later renamed.
  message: string;
  createdAt: Timestamp;
  // Global ack — non-null = dismissed by `acknowledgedBy`.
  acknowledgedAt: Timestamp | null;
  acknowledgedBy: string | null;
};

// ─── Projects (06 Projects) ──────────────────────────────────────────────
// Commercial/engineering projects for external customers — typically avionics
// installs. Deliberately not tied to the fleet: the tail number is free text
// because the aircraft usually isn't ours. Stage definitions, order and
// deadline maths live in `lib/projectStages.ts`.
export type ProjectStage =
  | "rfq"
  | "quoted"
  | "accepted"
  | "wo"
  | "engineering"
  | "planning"
  | "installation"
  | "completed"
  // Off-pipeline terminal state: the customer declined the quote.
  | "rejected";

export type ProjectCurrency = "DKK" | "EUR" | "USD";

export type ProjectStageChange = {
  stage: ProjectStage;
  at: Timestamp;
  // Initials of whoever moved it.
  by: string;
};

export type Project = {
  id: string;
  title: string;
  tailNumber: string;
  customer: string | null;
  // Responsible / contact person — free text. Mandatory for new projects;
  // null only on projects created before the field existed.
  responsible: string | null;
  aircraftType: string | null;
  // Day the customer first got in touch with the RFQ.
  openedDate: Timestamp;
  quoteAmount: number | null;
  quoteCurrency: ProjectCurrency;
  quoteDate: Timestamp | null;
  // WOQ number from the ERP, once the quote exists there.
  quoteNumber: string | null;
  workOrderNumber: string | null;
  stage: ProjectStage;
  // When the project entered its current stage — drives "days in stage".
  stageEnteredAt: Timestamp;
  // Most recent date each stage was reached. Re-entering a stage overwrites
  // it; entries for stages after the current one are ignored on render.
  stageReachedAt: Partial<Record<ProjectStage, Timestamp>>;
  // Optional "finish this stage by" date per stage. The current stage's
  // target is what the card counts down to.
  stageTargets: Partial<Record<ProjectStage, Timestamp>>;
  // Append-only log of stage moves (forward and backward).
  stageHistory: ProjectStageChange[];
  notes: string | null;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp;
};

// ─── Notes ───────────────────────────────────────────────────────────────
// Free-text notes on an aircraft as a whole, or on one of its events/defects.
// Any member may add or edit any note (typo fixes included); every change is
// written to the aircraft's audit log. Notes are never deleted — "done" keeps
// them as history. Notes on an event/defect close automatically when that
// item is closed/resolved or deleted.
export type NoteTargetType = "aircraft" | "event" | "defect";

// Why a note is done: closed by hand, or closed because the event/defect it
// sat on was closed / deleted.
export type NoteDoneReason = "manual" | "item-closed" | "item-deleted";

export type Note = {
  id: string;
  tailNumber: string;
  targetType: NoteTargetType;
  // Event/defect id for line notes; null for aircraft-level notes.
  targetId: string | null;
  text: string;
  // (Old notes may still carry a `productionMeeting` tick from before NEW
  // markers replaced it — no longer read.)
  done: boolean;
  doneAt: Timestamp | null;
  // Initials of whoever closed it (or closed the item it sat on).
  doneBy: string | null;
  doneReason: NoteDoneReason | null;
  createdAt: Timestamp;
  createdByUid: string;
  // Initials. Empty for notes carried over from the legacy single aircraft
  // note, whose author was never recorded.
  createdBy: string;
  updatedAt: Timestamp;
  // Initials of the last person to change the text — null until edited.
  editedBy: string | null;
  editedAt: Timestamp | null;
};

// 07 Tasks — shared "post-it" board. Each member owns their own notes; the
// only ordering is the owner's priority (`rank`, lower = higher priority).
// Finished notes are kept (done: true) so they stay reviewable.
export type Task = {
  id: string;
  ownerUid: string;
  title: string;
  detail: string | null;
  rank: number;
  done: boolean;
  doneAt: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};
