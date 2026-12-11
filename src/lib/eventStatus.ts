import { differenceInCalendarDays } from "date-fns";
import { bookingFirstDayMs } from "@/lib/bookingTime";
import type {
  Booking,
  Defect,
  EventTemplate,
  MaintenanceEvent,
} from "@/types";

// Severity thresholds. "Green until <X" semantics:
//   days >= 7  → green
//   0 <= days < 7 → yellow
//   days < 0   → red
//   minutes >= 600 → green
//   0 <= minutes < 600 → yellow
//   minutes < 0 → red
// Worst-of wins when both dimensions are present.
export const DAYS_YELLOW_THRESHOLD = 7;
export const HOURS_YELLOW_THRESHOLD_MINUTES = 10 * 60;

export type Severity = "green" | "yellow" | "red" | "unknown";

export function computeDaysLeft(event: MaintenanceEvent): number | null {
  if (!event.expiryDate) return null;
  return differenceInCalendarDays(event.expiryDate.toDate(), new Date());
}

// CAMO extensions push the effective TTAF expiry out by `extensionMinutes`.
// Returns null when the event has no TTAF expiry at all (calendar-only events).
// We never mutate the stored `timerExpiryTimeMinutes` — extensions live in
// their own field so the original is preserved for audit.
export function getEffectiveTimerExpiryMinutes(
  event: MaintenanceEvent,
): number | null {
  if (event.timerExpiryTimeMinutes == null) return null;
  return event.timerExpiryTimeMinutes + (event.extensionMinutes ?? 0);
}

export function computeMinutesLeft(
  event: MaintenanceEvent,
  currentTtafMinutes: number | null,
): number | null {
  const effective = getEffectiveTimerExpiryMinutes(event);
  if (effective == null || currentTtafMinutes == null) return null;
  return effective - currentTtafMinutes;
}

export function severityFromDays(daysLeft: number | null): Severity {
  if (daysLeft == null) return "unknown";
  if (daysLeft < 0) return "red";
  if (daysLeft < DAYS_YELLOW_THRESHOLD) return "yellow";
  return "green";
}

export function severityFromMinutes(minutesLeft: number | null): Severity {
  if (minutesLeft == null) return "unknown";
  if (minutesLeft < 0) return "red";
  if (minutesLeft < HOURS_YELLOW_THRESHOLD_MINUTES) return "yellow";
  return "green";
}

const ORDER: Record<Severity, number> = {
  unknown: -1,
  green: 0,
  yellow: 1,
  red: 2,
};

export function worstSeverity(a: Severity, b: Severity): Severity {
  if (a === "unknown") return b;
  if (b === "unknown") return a;
  return ORDER[a] >= ORDER[b] ? a : b;
}

export function getEventSeverity(
  event: MaintenanceEvent,
  currentTtafMinutes: number | null,
): Severity {
  const daysSeverity = severityFromDays(computeDaysLeft(event));
  const minutesSeverity = severityFromMinutes(
    computeMinutesLeft(event, currentTtafMinutes),
  );
  return worstSeverity(daysSeverity, minutesSeverity);
}

// Attention level for the aircraft card's side stripe (and the Jump pills /
// Severity sort). The stripe answers "does the staging need me?", not "is this
// aircraft airworthy?" — the planner owns that call. So an item that is fully
// staged (a WO plus a linked booking that is upcoming or running today) reads
// green however close — or past — its limit is. Unstaged items keep their
// due severity: yellow inside the warning window, red once overdue. Upcoming
// (booked, not yet in) rows still show the raw proximity in their cell tints;
// in-hangar and rolled-out rows follow getEventDueView.
export function isEventStaged(
  event: MaintenanceEvent,
  phase: BookingPhase | undefined,
): boolean {
  if (!event.workOrderNumber?.trim()) return false;
  return phase === "upcoming" || phase === "in_hangar";
}

export function getEventAttention(
  event: MaintenanceEvent,
  currentTtafMinutes: number | null,
  phase: BookingPhase | undefined,
  hangarEntryMs?: number,
): Severity {
  const { severity } = getEventDueView(
    event,
    currentTtafMinutes,
    phase,
    hangarEntryMs,
  );
  if (severity === "unknown") return severity;
  return isEventStaged(event, phase) ? "green" : severity;
}

// ─── Due view: how the Days / Hours cells should read ────────────────────
// A linked hangar booking is the guarantee the work gets done, so an event
// tied to a booking stops reading as "overdue" once the aircraft is in:
//   • live      → no running or ended booking; counts against today as usual.
//   • in_hangar → a linked booking is running. The countdown stops on the
//                 booking's first day (days are measured from the entry date,
//                 not today). Only a limit that had ALREADY passed before the
//                 aircraft went in still reads red — that's a real overrun.
//                 Hours stop by themselves (the aircraft isn't flying).
//   • closeout  → the linked booking has ended and the event is still open.
//                 The work is assumed done; the event only needs closing in
//                 the tracker, so no countdown and no severity at all.
// `severity` is the overall level for the card stripe / row sort: green when
// in the hangar on time or awaiting closeout, red for an overrun at entry.
export type DueMode = "live" | "in_hangar" | "closeout";

export type EventDueView = {
  mode: DueMode;
  daysLeft: number | null;
  minutesLeft: number | null;
  daysSeverity: Severity;
  hoursSeverity: Severity;
  severity: Severity;
  // First day of the running booking (in_hangar mode only).
  hangarEntry: Date | null;
};

export function getEventDueView(
  event: MaintenanceEvent,
  currentTtafMinutes: number | null,
  phase: BookingPhase | undefined,
  hangarEntryMs?: number,
): EventDueView {
  const minutesLeft = computeMinutesLeft(event, currentTtafMinutes);

  if (phase === "rolled_out") {
    const hasLimit = event.expiryDate != null || minutesLeft != null;
    return {
      mode: "closeout",
      daysLeft: null,
      minutesLeft: null,
      daysSeverity: "unknown",
      hoursSeverity: "unknown",
      severity: hasLimit ? "green" : "unknown",
      hangarEntry: null,
    };
  }

  if (phase === "in_hangar" && hangarEntryMs != null) {
    const entry = new Date(hangarEntryMs);
    const daysLeft = event.expiryDate
      ? differenceInCalendarDays(event.expiryDate.toDate(), entry)
      : null;
    // Overrun at entry is the only thing that still reads red; anything else
    // in the hangar is on track, regardless of how tight the margin was.
    const daysSeverity: Severity =
      daysLeft == null ? "unknown" : daysLeft < 0 ? "red" : "green";
    const hoursSeverity: Severity =
      minutesLeft == null ? "unknown" : minutesLeft < 0 ? "red" : "green";
    return {
      mode: "in_hangar",
      daysLeft,
      minutesLeft,
      daysSeverity,
      hoursSeverity,
      severity: worstSeverity(daysSeverity, hoursSeverity),
      hangarEntry: entry,
    };
  }

  const daysLeft = computeDaysLeft(event);
  const daysSeverity = severityFromDays(daysLeft);
  const hoursSeverity = severityFromMinutes(minutesLeft);
  return {
    mode: "live",
    daysLeft,
    minutesLeft,
    daysSeverity,
    hoursSeverity,
    severity: worstSeverity(daysSeverity, hoursSeverity),
    hangarEntry: null,
  };
}

// Status surfaced in the overview's Status column. First match wins:
//   • in_hangar     → a linked booking is running today
//   • booked        → WO + an upcoming booking
//   • quoted_booked → WOQ (no WO) + an upcoming booking
//   • booking_only  → an upcoming booking, but neither WO nor WOQ
//   • deferred      → defect is deferred (defects only)
//   • rolled_out    → a linked booking has ended, none is running or upcoming,
//                     and the item is still open
//   • planned       → WO, no booking
//   • quoted        → WOQ (no WO), no booking
//   • unplanned     → nothing yet ("no action taken")
// The WOQ is the editable staging phase before the final (locked) WO, so a
// WO always outranks a WOQ when both are filled in.
export type PlanStatus =
  | "in_hangar"
  | "rolled_out"
  | "deferred"
  | "booked"
  | "quoted_booked"
  | "booking_only"
  | "planned"
  | "quoted"
  | "unplanned";

// Where an item stands relative to the hangar bookings it's linked to.
// Running today beats upcoming, which beats ended — so an item that rolled
// out and was re-booked reads as booked again.
export type BookingPhase = "in_hangar" | "upcoming" | "rolled_out";

export type BookingPhases = {
  events: Map<string, BookingPhase>;
  defects: Map<string, BookingPhase>;
  // Event id → first day (millis) of the earliest linked booking that is
  // running today. Only set for events whose phase is "in_hangar"; it's the
  // day the event's countdown stops (see getEventDueView).
  eventHangarEntry: Map<string, number>;
};

const PHASE_RANK: Record<BookingPhase, number> = {
  in_hangar: 3,
  upcoming: 2,
  rolled_out: 1,
};

export function buildBookingPhases(
  bookings: ReadonlyArray<Booking>,
  now: Date = new Date(),
): BookingPhases {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const events = new Map<string, BookingPhase>();
  const defects = new Map<string, BookingPhase>();
  const eventHangarEntry = new Map<string, number>();
  const bump = (m: Map<string, BookingPhase>, id: string, p: BookingPhase) => {
    const prev = m.get(id);
    if (!prev || PHASE_RANK[p] > PHASE_RANK[prev]) m.set(id, p);
  };
  for (const b of bookings) {
    // By whole days: a timed booking is "in hangar" for the day(s) it touches.
    const fromMs = bookingFirstDayMs(b);
    const toMs = b.to ? b.to.toMillis() : Number.POSITIVE_INFINITY;
    const phase: BookingPhase =
      toMs < startOfToday
        ? "rolled_out"
        : fromMs <= startOfToday
          ? "in_hangar"
          : "upcoming";
    for (const id of b.eventIds ?? []) {
      bump(events, id, phase);
      if (phase === "in_hangar") {
        const prev = eventHangarEntry.get(id);
        if (prev == null || fromMs < prev) eventHangarEntry.set(id, fromMs);
      }
    }
    for (const id of b.defectIds ?? []) bump(defects, id, phase);
  }
  return { events, defects, eventHangarEntry };
}

function planStatusFor(
  wo: string | null,
  woq: string | null,
  phase: BookingPhase | undefined,
  deferred: boolean,
): PlanStatus {
  if (phase === "in_hangar") return "in_hangar";
  const hasWo = !!wo?.trim();
  const hasWoq = !!woq?.trim();
  if (phase === "upcoming") {
    return hasWo ? "booked" : hasWoq ? "quoted_booked" : "booking_only";
  }
  // Deferred outranks rolled out: a defect deferred during (or after) a visit
  // is still open by design, and once the booking has ended there's no way
  // to unlink it, so "Rolled out" would stick forever.
  if (deferred) return "deferred";
  if (phase === "rolled_out") return "rolled_out";
  return hasWo ? "planned" : hasWoq ? "quoted" : "unplanned";
}

export function getEventPlanStatus(
  event: MaintenanceEvent,
  phase: BookingPhase | undefined,
): PlanStatus {
  return planStatusFor(event.workOrderNumber, event.quoteNumber, phase, false);
}

export function getDefectPlanStatus(
  defect: Defect,
  phase: BookingPhase | undefined,
): PlanStatus {
  return planStatusFor(
    defect.workOrderNumber,
    defect.quoteNumber,
    phase,
    defect.deferredAt != null,
  );
}

// Deferral state for a defect. CAMO policy is a 30-day review cycle from the
// most recent `deferredAt`; once that elapses the defect needs CAMO follow-up.
//   • none     → not deferred
//   • within   → deferred, days elapsed < 30
//   • overdue  → deferred, days elapsed >= 30 (needs follow-up)
export type DeferralStatus = "none" | "within" | "overdue";

export const DEFERRAL_REVIEW_DAYS = 30;

export function daysSinceDeferred(defect: Defect): number | null {
  if (!defect.deferredAt) return null;
  // Calendar-day delta so a defect deferred yesterday reads "1d", matching how
  // the CAMO counts the review window in practice.
  return differenceInCalendarDays(new Date(), defect.deferredAt.toDate());
}

// Age of an open defect — how long it has been carried since it was reported.
// Calendar days, same counting as the deferral window. Null when the value
// would be negative (a reported date in the future is a data-entry slip, not
// an age worth showing).
export function daysSinceReported(defect: Defect): number | null {
  const days = differenceInCalendarDays(new Date(), defect.reportedDate.toDate());
  return days < 0 ? null : days;
}

// Flight time accumulated since the defect was reported, against the
// aircraft's current TTAF. Null when TTAF is unknown or sits below the
// reported TTAF (mistyped entry).
export function minutesSinceReported(
  defect: Defect,
  currentTtafMinutes: number | null,
): number | null {
  if (currentTtafMinutes == null) return null;
  const flown = currentTtafMinutes - defect.reportedTtafMinutes;
  return flown < 0 ? null : flown;
}

export function getDeferralStatus(defect: Defect): DeferralStatus {
  const elapsed = daysSinceDeferred(defect);
  if (elapsed == null) return "none";
  return elapsed >= DEFERRAL_REVIEW_DAYS ? "overdue" : "within";
}

// "Needs hangar booking" thresholds. Surfaces events that have entered the
// booking window so the planner can grab a slot before the plane flies through
// it or the hangar fills up. TTAF dominates when present (events almost always
// hit the hour timer before the calendar one and the calendar is too uncertain
// to plan against weeks in advance); date-only events fall back to days.
export const NEEDS_BOOKING_MINUTES_THRESHOLD = 20 * 60;
export const NEEDS_BOOKING_DAYS_THRESHOLD = 14;

export type NeedsBookingReason = "hours" | "days";

export type NeedsBookingMatch = {
  event: MaintenanceEvent;
  reason: NeedsBookingReason;
  // Minutes remaining when reason === "hours"; days remaining when "days".
  remaining: number;
  // Effective hours-window applied to this event, in minutes (the per-event
  // override if set, else the fleet default). Null for date-only ("days")
  // matches. Lets the dialog show "warns at 5h" and pre-fill the editor.
  thresholdMinutes: number | null;
  // True when the event sits inside the fleet-DEFAULT window but a lower
  // per-event override is holding the active warning back. Snoozed rows are
  // shown (muted) in the Missing dialog so the planner can still see and adjust
  // them, but they don't count toward the badge and don't raise banners.
  snoozed: boolean;
};

// Returns the events that should trigger the "needs booking" reminder. An
// event qualifies when it's unresolved, on an airworthy aircraft, still
// unplanned (no work order cut yet), not linked to a future/active booking,
// and within the threshold:
//   • Hours-based (event has a TTAF timer): 0 ≤ minutes left ≤ 20 hours.
//     If the aircraft has no current TTAF, the event is skipped (we can't tell
//     how close it is).
//   • Date-only (event has expiryDate but no TTAF timer): 0 ≤ days left ≤ 14.
// Events already expired (negative remaining) are intentionally excluded here —
// an overdue event is surfaced by its own red severity on the card, not by a
// booking reminder.
//
// Planned events (a WO already exists) are treated as accounted for and skipped
// even if no calendar slot is linked yet: once the planner has cut a work order
// the item is on their radar, and nagging to also book a slot is noise. Only
// truly unplanned events need the "did anyone act on this?" reminder.
export function getNeedsBookingMatches(
  events: ReadonlyArray<MaintenanceEvent>,
  ttafByTail: ReadonlyMap<string, number | null>,
  airworthyTails: ReadonlySet<string>,
  bookedEventIds: ReadonlySet<string>,
): NeedsBookingMatch[] {
  const out: NeedsBookingMatch[] = [];
  for (const e of events) {
    if (e.resolvedAt) continue;
    if (!airworthyTails.has(e.tailNumber)) continue;
    if (e.workOrderNumber?.trim()) continue;
    if (bookedEventIds.has(e.id)) continue;

    if (e.timerExpiryTimeMinutes != null) {
      const minutes = computeMinutesLeft(
        e,
        ttafByTail.get(e.tailNumber) ?? null,
      );
      if (minutes == null) continue;
      if (minutes < 0) continue;
      const effective =
        e.bookingWindowOverrideMinutes ?? NEEDS_BOOKING_MINUTES_THRESHOLD;
      if (minutes <= effective) {
        // Inside the effective window → an active warning.
        out.push({
          event: e,
          reason: "hours",
          remaining: minutes,
          thresholdMinutes: effective,
          snoozed: false,
        });
      } else if (
        e.bookingWindowOverrideMinutes != null &&
        minutes <= NEEDS_BOOKING_MINUTES_THRESHOLD
      ) {
        // A lower override is suppressing what would otherwise be an active
        // warning. Keep it visible-but-quiet so it stays adjustable.
        out.push({
          event: e,
          reason: "hours",
          remaining: minutes,
          thresholdMinutes: effective,
          snoozed: true,
        });
      }
      continue;
    }

    if (e.expiryDate != null) {
      const days = computeDaysLeft(e);
      if (days == null) continue;
      if (days < 0 || days > NEEDS_BOOKING_DAYS_THRESHOLD) continue;
      out.push({
        event: e,
        reason: "days",
        remaining: days,
        thresholdMinutes: null,
        snoozed: false,
      });
    }
  }
  return out;
}

// Templates whose absence triggers a Missing → Events flag. Match is by
// title, case-insensitive, trimmed. Deliberately narrow: most CAMO-recurring
// items (AMP Review, ARC Renewal, ARC Review, …) are calendar-driven and
// planned out of CAMO's own schedule, not from this dialog. Only the recurring
// flight-hour inspections need a "did anyone schedule the next one?" check.
// Extend this set when another recurring inspection should join the cycle.
export const MISSING_INSPECTION_TEMPLATE_TITLES: ReadonlySet<string> = new Set([
  "50 hour inspection",
  "100 hour inspection",
  "annual inspection",
]);

export function isMissingInspectionTemplate(tpl: EventTemplate): boolean {
  return MISSING_INSPECTION_TEMPLATE_TITLES.has(
    tpl.title.trim().toLowerCase(),
  );
}

// One row of the Missing → Events tab: an aircraft that's listed on at least
// one active inspection template (see MISSING_INSPECTION_TEMPLATE_TITLES) but
// has no open event linked to any of those templates. The check is
// aircraft-level on purpose — the inspection templates bounce off each other
// (an Annual rolls up the 50/100-hour work), so flagging when any one of them
// is in progress is noise. As long as any anchor inspection event is open,
// the aircraft is in the cycle.
//
// `applicableTemplates` carries every active inspection template that
// includes this tail, so the dialog can show "this aircraft cycles through
// 50h + 100h" as context. `lastCompleted` is the most recent resolved
// inspection event — the hint for what the planner just closed and therefore
// what they may want to schedule next. Null when no inspection event has
// ever been resolved on this aircraft.
export type MissingEventMatch = {
  tailNumber: string;
  applicableTemplates: EventTemplate[];
  airworthy: boolean;
  lastCompleted: {
    templateId: string;
    resolvedDate: MaintenanceEvent["resolvedDate"];
    resolutionWorkOrder: string | null;
    resolutionTtafMinutes: number | null;
  } | null;
};

export function getMissingEventMatches(
  templates: ReadonlyArray<EventTemplate>,
  events: ReadonlyArray<MaintenanceEvent>,
  airworthyTails: ReadonlySet<string>,
  outOfProductionTails: ReadonlySet<string> = new Set(),
): MissingEventMatch[] {
  // Index active inspection templates by tail. Inactive templates and any
  // template outside the inspection set don't gate the check — an aircraft
  // with only AMP/ARC templates assigned is skipped entirely. Out-of-production
  // aircraft are excluded outright: they're parked, not in the flying cycle, so
  // "no scheduled inspection" isn't a gap that needs planning. Grounded
  // aircraft (temporarily unserviceable) still surface — they're expected back.
  const tplsByTail = new Map<string, EventTemplate[]>();
  for (const tpl of templates) {
    if (!tpl.active) continue;
    if (!isMissingInspectionTemplate(tpl)) continue;
    for (const tail of tpl.tailNumbers) {
      if (outOfProductionTails.has(tail)) continue;
      const arr = tplsByTail.get(tail) ?? [];
      arr.push(tpl);
      tplsByTail.set(tail, arr);
    }
  }

  // Single pass over events to (a) find which tails currently hold any open
  // template-linked event whose template is still applicable, and (b) track
  // the most-recent resolved template-linked event per tail.
  const hasOpen = new Set<string>();
  const lastResolved = new Map<
    string,
    {
      templateId: string;
      resolvedDate: MaintenanceEvent["resolvedDate"];
      workOrder: string | null;
      ttafMinutes: number | null;
    }
  >();
  for (const e of events) {
    if (!e.templateId) continue;
    const applicable = tplsByTail.get(e.tailNumber);
    if (!applicable) continue;
    const stillApplicable = applicable.some((t) => t.id === e.templateId);
    if (!stillApplicable) continue;
    if (e.resolvedAt) {
      const prev = lastResolved.get(e.tailNumber);
      const ms = e.resolvedDate?.toMillis() ?? 0;
      const prevMs = prev?.resolvedDate?.toMillis() ?? -1;
      if (ms > prevMs) {
        lastResolved.set(e.tailNumber, {
          templateId: e.templateId,
          resolvedDate: e.resolvedDate,
          workOrder: e.resolutionWorkOrder ?? null,
          ttafMinutes: e.resolutionTtafMinutes ?? null,
        });
      }
    } else {
      hasOpen.add(e.tailNumber);
    }
  }

  const out: MissingEventMatch[] = [];
  for (const [tail, applicableTemplates] of tplsByTail) {
    if (hasOpen.has(tail)) continue;
    const last = lastResolved.get(tail);
    out.push({
      tailNumber: tail,
      applicableTemplates: [...applicableTemplates].sort((a, b) =>
        a.title.localeCompare(b.title),
      ),
      airworthy: airworthyTails.has(tail),
      lastCompleted: last
        ? {
            templateId: last.templateId,
            resolvedDate: last.resolvedDate,
            resolutionWorkOrder: last.workOrder,
            resolutionTtafMinutes: last.ttafMinutes,
          }
        : null,
    });
  }
  out.sort((a, b) => a.tailNumber.localeCompare(b.tailNumber));
  return out;
}

// Builds two id-sets describing which events / defects appear on a booking.
// Every linked entity counts, with or without a WO / WOQ — a booked slot with
// no paperwork yet is still booked ("Booking created"). Past bookings (entirely before today)
// are skipped: the work is assumed resolved or rescheduled, so they shouldn't
// keep the linked event/defect reading as "booked" once the calendar window
// has elapsed. They remain in Firestore so they're still editable from the
// timeline.
export function buildBookedIdSets(
  bookings: Booking[],
  events: ReadonlyMap<string, MaintenanceEvent>,
  defects: ReadonlyMap<string, Defect>,
  now: Date = new Date(),
): { eventIds: Set<string>; defectIds: Set<string> } {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const eventIds = new Set<string>();
  const defectIds = new Set<string>();
  for (const b of bookings) {
    const toMs = b.to ? b.to.toMillis() : Number.POSITIVE_INFINITY;
    if (toMs < startOfToday) continue;
    for (const eid of b.eventIds ?? []) {
      const e = events.get(eid);
      if (e) eventIds.add(e.id);
    }
    for (const did of b.defectIds ?? []) {
      const d = defects.get(did);
      if (d) defectIds.add(d.id);
    }
  }
  return { eventIds, defectIds };
}

// ─── Closeout candidates ─────────────────────────────────────────────────
// An open, work-ordered event whose linked hangar booking has already ended
// (the aircraft has "rolled out") but which hasn't been resolved in the
// tracker yet. Surfaces the housekeeping nudge: the visit is over on paper, so
// confirm the work order is closed and resolve the event. Purely derived from
// live state — it clears the instant the event is resolved, and it never
// persists or requires acknowledgement (unlike the ack-based notification
// banners). The app never auto-resolves; it only prompts.
//
// Qualifying conditions (all required):
//   • the event is open (not resolved)
//   • the event has a work-order number
//   • the event is NOT currently booked — reuse `bookedEventIds`, which only
//     holds events on an active/future booking, so a re-booked event drops out
//     automatically and an event still in the hangar today doesn't nudge
//   • the event is linked to at least one booking with a fixed end date (`to`)
//     that is before today. Open-ended bookings (`to == null`) never qualify —
//     there is no confirmed rollout. This fires the day after the booking's
//     last date, the same boundary at which `buildBookedIdSets` stops counting
//     the booking as live.
export type CloseoutCandidate = {
  event: MaintenanceEvent;
  // End date of the most recent ended booking linked to this event.
  bookingEndedAt: Date;
};

export function getCloseoutCandidates(
  events: ReadonlyArray<MaintenanceEvent>,
  bookings: ReadonlyArray<Booking>,
  bookedEventIds: ReadonlySet<string>,
  now: Date = new Date(),
): CloseoutCandidate[] {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();

  // eventId → most recent ended-booking end time (millis). Only ended,
  // fixed-end bookings count; open-ended and still-live ones are skipped.
  const endedByEvent = new Map<string, number>();
  for (const b of bookings) {
    if (b.to == null) continue; // open-ended → no confirmed rollout
    const toMs = b.to.toMillis();
    if (toMs >= startOfToday) continue; // still live (active or future)
    for (const eid of b.eventIds ?? []) {
      const prev = endedByEvent.get(eid);
      if (prev == null || toMs > prev) endedByEvent.set(eid, toMs);
    }
  }

  const out: CloseoutCandidate[] = [];
  for (const e of events) {
    if (e.resolvedAt) continue;
    if (!e.workOrderNumber?.trim()) continue;
    if (bookedEventIds.has(e.id)) continue; // still on an active/future slot
    const endedMs = endedByEvent.get(e.id);
    if (endedMs == null) continue;
    out.push({ event: e, bookingEndedAt: new Date(endedMs) });
  }
  return out;
}

// ─── Create-WO reminder ──────────────────────────────────────────────────
// The WO is created at the last moment because it can't be edited afterwards
// (the WOQ is the editable staging phase). This nudge catches the case where
// the aircraft is about to go into the hangar and the WO was never created —
// whether the item has a WOQ waiting to be converted or no paperwork at all.
// Purely derived from live state (like the closeout nudge): it clears the
// instant a WO number is entered or the item is resolved.
//
// Qualifying conditions (all required):
//   • the event / defect is open (not resolved)
//   • it has no WO number (WOQ or not)
//   • it is linked to a booking that starts within WO_REMINDER_WORKING_DAYS
//     working days (Mon–Fri) from today — or has already started.
// How long it lasts differs:
//   • WOQ items stay flagged until the WO is entered, even after the slot has
//     ended (a WOQ that was never converted is a real miss).
//   • Items with no paperwork at all drop off once the slot has ended — they
//     read "Rolled out" instead. Bookings that pre-date the WOQ workflow often
//     link items that never got a WO here, and those would otherwise flag
//     forever.
export const WO_REMINDER_WORKING_DAYS = 3;

export type WoReminderCandidate = {
  tailNumber: string;
  item:
    | { kind: "event"; event: MaintenanceEvent }
    | { kind: "defect"; defect: Defect };
  title: string;
  // Null when the item has no WOQ either — the WO has to be created from
  // scratch rather than converted.
  quoteNumber: string | null;
  // Start of the earliest qualifying booking linked to this item.
  bookingFrom: Date;
};

// Adds `n` working days (Mon–Fri) to the start of `date`'s day. Danish public
// holidays aren't accounted for.
function addWorkingDays(date: Date, n: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  let added = 0;
  while (added < n) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return d;
}

export function getWoReminderCandidates(
  events: ReadonlyArray<MaintenanceEvent>,
  defects: ReadonlyArray<Defect>,
  bookings: ReadonlyArray<Booking>,
  now: Date = new Date(),
): WoReminderCandidate[] {
  // A booking qualifies when its first day is on or before the cutoff day.
  const cutoff = addWorkingDays(now, WO_REMINDER_WORKING_DAYS);
  const cutoffEndMs = new Date(
    cutoff.getFullYear(),
    cutoff.getMonth(),
    cutoff.getDate() + 1,
  ).getTime();

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();

  // Earliest qualifying booking start (millis), per item id — across all
  // qualifying bookings, and across only the ones that haven't ended yet.
  const eventFromAny = new Map<string, number>();
  const defectFromAny = new Map<string, number>();
  const eventFromLive = new Map<string, number>();
  const defectFromLive = new Map<string, number>();
  const keepEarliest = (m: Map<string, number>, id: string, ms: number) => {
    const prev = m.get(id);
    if (prev == null || ms < prev) m.set(id, ms);
  };
  for (const b of bookings) {
    const fromMs = bookingFirstDayMs(b);
    if (fromMs >= cutoffEndMs) continue;
    const live = b.to == null || b.to.toMillis() >= startOfToday;
    for (const id of b.eventIds ?? []) {
      keepEarliest(eventFromAny, id, fromMs);
      if (live) keepEarliest(eventFromLive, id, fromMs);
    }
    for (const id of b.defectIds ?? []) {
      keepEarliest(defectFromAny, id, fromMs);
      if (live) keepEarliest(defectFromLive, id, fromMs);
    }
  }

  const out: WoReminderCandidate[] = [];
  for (const e of events) {
    if (e.resolvedAt || e.workOrderNumber?.trim()) continue;
    const fromMs = (e.quoteNumber?.trim() ? eventFromAny : eventFromLive).get(
      e.id,
    );
    if (fromMs == null) continue;
    out.push({
      tailNumber: e.tailNumber,
      item: { kind: "event", event: e },
      title: e.warning,
      quoteNumber: e.quoteNumber?.trim() || null,
      bookingFrom: new Date(fromMs),
    });
  }
  for (const d of defects) {
    if (d.resolvedAt || d.workOrderNumber?.trim()) continue;
    const fromMs = (
      d.quoteNumber?.trim() ? defectFromAny : defectFromLive
    ).get(d.id);
    if (fromMs == null) continue;
    out.push({
      tailNumber: d.tailNumber,
      item: { kind: "defect", defect: d },
      title: d.title,
      quoteNumber: d.quoteNumber?.trim() || null,
      bookingFrom: new Date(fromMs),
    });
  }
  out.sort((a, b) => a.bookingFrom.getTime() - b.bookingFrom.getTime());
  return out;
}
