import { useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import {
  Ban,
  BarChart3,
  Building2,
  CalendarDays,
  ChevronRight,
  CloudOff,
  FileClock,
  Gauge,
  History,
  Mail,
  PackageCheck,
  Pencil,
  Phone,
  PlaneTakeoff,
  Printer,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  StickyNote,
  Wrench,
  MoveRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { OPTION_EDGE } from "@/components/calendar/OptionTag";
import { formatBookingRange, formatDate } from "@/lib/format";
import { formatMinutesAsDuration } from "@/lib/time";
import {
  type BookingPhases,
  type CloseoutCandidate,
  type Severity,
  type WoReminderCandidate,
} from "@/lib/eventStatus";
import ReturnToServiceDialog from "@/components/overview/ReturnToServiceDialog";
import { isBookingActive } from "@/services/bookings";
import {
  buildBookingGroups,
  describeBookingGroups,
} from "@/lib/bookingDisplay";
import EventRow, { EVENTS_GRID_COLS } from "@/components/overview/EventRow";
import DefectsList from "@/components/overview/DefectsList";
import type { CrewChip } from "@/components/overview/CrewMarks";
import { NewTag } from "@/components/overview/NewTag";
import {
  countNew,
  describeNewCounts,
  isNewSince,
} from "@/lib/newSinceMeeting";
import type { NoteFocus } from "@/components/overview/NotesDialog";
import type {
  Aircraft,
  AircraftStatus,
  Booking,
  Defect,
  LatestStatement,
  Location,
  MaintenanceEvent,
  Note,
} from "@/types";

// One booking + the events/defects it links to. Resolved in the parent
// (OverviewPage) so this card doesn't need the global event/defect lists.
export type BookingWithLinks = {
  booking: Booking;
  events: MaintenanceEvent[];
  defects: Defect[];
  // People on the visit (empty when the people list isn't loaded).
  // `partial` = only some days of it.
  crew?: CrewChip[];
};

type Props = {
  aircraft: Aircraft;
  events: MaintenanceEvent[];
  defects: Defect[];
  // All active + upcoming bookings for this tail, active-first then by `from`.
  bookings: BookingWithLinks[];
  worstSeverity: Severity;
  status: AircraftStatus;
  // Fleet-wide id → booking phase maps (events / defects kept separate).
  bookingPhases: BookingPhases;
  // Open, work-ordered events on this tail whose hangar booking has already
  // ended — the plane has rolled out but the WO hasn't been closed here yet.
  closeouts: CloseoutCandidate[];
  // Open events / defects on this tail with no WO while their hangar slot is
  // ≤3 working days away (or already started) — WOQ or no paperwork at all.
  woReminders: WoReminderCandidate[];
  locationsById: ReadonlyMap<string, Location>;
  // Open notes on this tail — aircraft-level and line notes together,
  // newest first.
  notes: Note[];
  // NEW cut-off: anything created after the last production meeting gets a
  // NEW marker. Null for external aircraft (not part of the meeting).
  newSinceMs: number | null;
  // Shown in the NEW chip's tooltip, e.g. "04.12.2026".
  newSinceLabel?: string;
  readOnly?: boolean;
  onOpenEditLog: () => void;
  onUpdateTtaf: () => void;
  // Flight statistics dialog. Own fleet only — not passed for external.
  onOpenStats?: () => void;
  onAddBooking: () => void;
  onViewBooking: (booking: Booking) => void;
  onGround: () => void;
  onAddEvent: () => void;
  onEditEvent: (event: MaintenanceEvent) => void;
  onDeleteEvent: (event: MaintenanceEvent) => void;
  onResolveEvent: (event: MaintenanceEvent) => void;
  onExtendEvent: (event: MaintenanceEvent) => void;
  onAddDefect: () => void;
  onEditDefect: (defect: Defect) => void;
  onDeleteDefect: (defect: Defect) => void;
  onResolveDefect: (defect: Defect) => void;
  onDeferDefect: (defect: Defect) => void;
  onViewDeferralHistory: (defect: Defect) => void;
  onOpenNotes: (focus: NoteFocus) => void;
  onViewStatement: () => void;
  onOpenLinkedDefect?: (defect: Defect) => void;
  onOpenLinkedEvent?: (event: MaintenanceEvent) => void;
  // Members with a people list: the crew button on event / defect rows.
  onCrewEvent?: (event: MaintenanceEvent) => void;
  onCrewDefect?: (defect: Defect) => void;
  // External (customer) aircraft only — aircraft-level edit and release,
  // shown on the tail stamp.
  onEditExternal?: () => void;
  onRelease?: () => void;
};

// Left stripe color — the aircraft's worst *attention* level (see
// getEventAttention): staged items read green however close their limit is.
// Severity wash on the whole card is intentionally dropped so the surface
// stays paper-white — severity is data (stripe + dot + cell tint), not
// atmosphere.
const stripe: Record<Severity, string> = {
  red: "border-l-sev-red-edge",
  yellow: "border-l-sev-yellow-edge",
  green: "border-l-sev-green-edge",
  unknown: "border-l-foreground/25",
};

export default function AircraftCard({
  aircraft,
  events,
  defects,
  bookings,
  worstSeverity,
  status,
  bookingPhases,
  closeouts,
  woReminders,
  locationsById,
  notes,
  newSinceMs,
  newSinceLabel,
  readOnly = false,
  onOpenEditLog,
  onUpdateTtaf,
  onOpenStats,
  onAddBooking,
  onViewBooking,
  onGround,
  onAddEvent,
  onEditEvent,
  onDeleteEvent,
  onResolveEvent,
  onExtendEvent,
  onAddDefect,
  onEditDefect,
  onDeleteDefect,
  onResolveDefect,
  onDeferDefect,
  onViewDeferralHistory,
  onOpenNotes,
  onViewStatement,
  onOpenLinkedDefect,
  onOpenLinkedEvent,
  onCrewEvent,
  onCrewDefect,
  onEditExternal,
  onRelease,
}: Props) {
  const [confirmReturn, setConfirmReturn] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);

  // External (customer) aircraft carry no airworthiness status of ours — no
  // grounding, no out of production — so they always read as "in service"
  // and the stripe shows only the work's attention level.
  const external = aircraft.external === true;
  const airworthy = external || status === "airworthy";
  const outOfProduction = !external && status === "out-of-production";

  const onPrint = () => {
    const card = cardRef.current;
    if (!card) return;
    card.classList.add("print-target");
    document.body.classList.add("printing-card");
    const cleanup = () => {
      card.classList.remove("print-target");
      document.body.classList.remove("printing-card");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
  };

  const activeBooking = bookings[0]?.booking ?? null;
  const inHangar = isBookingActive(activeBooking);
  const activeWo = inHangar
    ? buildBookingGroups(
        bookings[0]?.events ?? [],
        bookings[0]?.defects ?? [],
        bookings[0]?.booking ?? null,
      )[0]?.wo ?? null
    : null;

  const onToggleAirworthy = () => {
    if (airworthy) {
      onGround();
      return;
    }
    setConfirmReturn(true);
  };

  const linkedDefect =
    aircraft.groundingCauseType === "defect" && aircraft.groundingCauseId
      ? defects.find((d) => d.id === aircraft.groundingCauseId) ?? null
      : null;
  const linkedEvent =
    aircraft.groundingCauseType === "event" && aircraft.groundingCauseId
      ? events.find((e) => e.id === aircraft.groundingCauseId) ?? null
      : null;

  // Split the tail's open notes by where they sit. Each list keeps the
  // incoming order (newest first).
  const { aircraftNotes, notesByEvent, notesByDefect } = useMemo(() => {
    const aircraftNotes: Note[] = [];
    const notesByEvent = new Map<string, Note[]>();
    const notesByDefect = new Map<string, Note[]>();
    for (const n of notes) {
      if (n.targetType === "aircraft" || !n.targetId) {
        aircraftNotes.push(n);
        continue;
      }
      const map = n.targetType === "event" ? notesByEvent : notesByDefect;
      const arr = map.get(n.targetId) ?? [];
      arr.push(n);
      map.set(n.targetId, arr);
    }
    return { aircraftNotes, notesByEvent, notesByDefect };
  }, [notes]);

  // Crew per event / defect: everyone on the current or upcoming visits the
  // item is booked into (ids are unique across events and defects).
  const crewByItem = useMemo(() => {
    const m = new Map<string, CrewChip[]>();
    const add = (id: string, chips: CrewChip[]) => {
      const cur = m.get(id) ?? [];
      for (const c of chips) if (!cur.some((x) => x.initials === c.initials)) cur.push(c);
      m.set(id, cur);
    };
    for (const bw of bookings) {
      const chips = bw.crew ?? [];
      if (chips.length === 0) continue;
      bw.events.forEach((e) => add(e.id, chips));
      bw.defects.forEach((d) => add(d.id, chips));
    }
    return m;
  }, [bookings]);

  // What's been added since the last production meeting, for the NEW chip.
  const newCounts = useMemo(
    () => countNew({ events, defects, notes }, newSinceMs),
    [events, defects, notes, newSinceMs],
  );

  const stripeClass = airworthy
    ? stripe[worstSeverity]
    : outOfProduction
      ? "border-l-foreground/40"
      : "border-l-destructive";

  return (
    <section
      ref={cardRef}
      className={cn(
        "border border-foreground/20 border-l-4 bg-card overflow-hidden",
        stripeClass,
      )}
    >
      {/* ─── MASTHEAD ────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-[160px_minmax(0,1fr)]">
        {/* Tail-stamp left rail — full masthead height, anchors the card */}
        <div
          className={cn(
            "tail-stamp relative flex flex-col",
            external && "tail-stamp-external",
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b border-background/15 px-3 pt-2 pb-1">
            <span className="text-[8px] font-semibold uppercase tracking-spec text-background/70">
              Registration
            </span>
            {external && (
              <span
                className="bg-ext-fill-foreground px-1 py-px font-sans text-[8px] font-bold uppercase leading-none tracking-spec text-ext-fg"
                title="External aircraft — not part of the own fleet"
              >
                External
              </span>
            )}
          </div>
          <div className="flex-1 flex items-center justify-center px-3 py-2">
            <span className="font-mono text-[26px] font-bold tracking-stamp leading-none">
              {aircraft.tailNumber}
            </span>
          </div>
          {defects.length > 0 && (
            <div className="border-t border-background/15 px-3 py-1 text-[9px] font-semibold uppercase tracking-spec text-background/85 flex items-center gap-1.5">
              <ShieldAlert className="h-3 w-3" />
              {defects.length} defect{defects.length === 1 ? "" : "s"}
            </div>
          )}
          {external && !readOnly && (onEditExternal || onRelease) && (
            <div className="grid grid-cols-2 divide-x divide-background/15 border-t border-background/15 text-[9px] font-bold uppercase tracking-spec text-background/85">
              <button
                type="button"
                onClick={onEditExternal}
                title="Edit model and customer details"
                className="inline-flex items-center justify-center gap-1 px-2 py-1 transition-colors hover:bg-background/15 hover:text-background"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </button>
              <button
                type="button"
                onClick={onRelease}
                title="Job done — move to the Released list (history is kept)"
                className="inline-flex items-center justify-center gap-1 px-2 py-1 transition-colors hover:bg-background/15 hover:text-background"
              >
                <PackageCheck className="h-3 w-3" />
                Release
              </button>
            </div>
          )}
        </div>

        {/* Right region — one grid so every divider lines up. Column 1 holds
            identity / TTAF / bookings; columns 2-4 hold the toolbar on top and
            the maintenance-statement block underneath, spanning the TTAF and
            bookings rows so its inner rule continues theirs. The statement
            columns are fixed widths (sized to the toolbar) so the block sits
            in the same place on every card down the fleet. */}
        <div className="grid grid-cols-[minmax(0,1fr)_136px_284px_76px]">
          {/* Identity row — one line: model, status, then last-updated */}
          <div className="col-start-1 row-start-1 flex items-center gap-1.5 min-w-0 px-4 py-2 border-b border-foreground/10">
            <h3 className="mr-1.5 min-w-0 truncate font-display text-lg font-medium leading-tight tracking-tight text-foreground">
              {aircraft.model}
            </h3>
            {external ? (
              <CustomerChip aircraft={aircraft} />
            ) : readOnly ? (
              <StatusChip status={status} />
            ) : (
              <button
                type="button"
                onClick={onToggleAirworthy}
                title={
                  airworthy
                    ? "Click to ground or mark out of production"
                    : "Click to return to service"
                }
              >
                <StatusChip status={status} />
              </button>
            )}
            {inHangar && (
              <span
                className="inline-flex shrink-0 items-center gap-1 bg-accent text-accent-foreground px-2 py-1 text-[10px] font-bold uppercase tracking-spec"
                title="Aircraft is currently in the maintenance hangar"
              >
                <Wrench className="h-3 w-3" />
                In maintenance
                {activeWo && (
                  <span className="ml-0.5 bg-foreground/15 px-1 py-0.5 font-mono text-[9px] normal-case tracking-stamp">
                    WO {activeWo}
                  </span>
                )}
              </span>
            )}
            {newCounts.total > 0 && (
              <span
                title={`New since the production meeting${
                  newSinceLabel ? ` ${newSinceLabel}` : ""
                }: ${describeNewCounts(newCounts)} — marked NEW below`}
                className="inline-flex shrink-0 items-center gap-1 bg-new-fill px-2 py-1 text-[10px] font-bold uppercase tracking-spec text-new-fill-foreground"
              >
                New
                <span className="font-mono tabular-nums">· {newCounts.total}</span>
              </span>
            )}
            {aircraft.updatedAt && (
              <span
                className="ml-auto pl-3 font-mono text-[9px] uppercase tracking-spec text-muted-foreground tabular-nums whitespace-nowrap"
                title="Last update to any data on this aircraft"
              >
                Last upd · {formatDate(aircraft.updatedAt)}
              </span>
            )}
          </div>

          {/* Toolbar — sits directly above the statement block */}
          <div className="col-start-2 col-span-3 row-start-1 flex items-center justify-center border-b border-l border-foreground/10 px-3 py-2">
            <ActionToolbar
              readOnly={readOnly}
              onAddEvent={onAddEvent}
              onAddDefect={onAddDefect}
              onAddBooking={onAddBooking}
              onOpenNotes={() => onOpenNotes({ type: "aircraft" })}
              onOpenEditLog={onOpenEditLog}
              onPrint={onPrint}
            />
          </div>

          {/* TTAF + Landings instrument strip */}
          <div className="col-start-1 row-start-2 flex items-stretch border-b border-foreground/10">
            <StripLabel icon={Gauge}>Counters</StripLabel>
            <div className="flex flex-1 items-baseline gap-3 px-3 py-1.5 min-w-0">
              <span className="flex items-baseline gap-1.5 leading-none">
                <span className="readout text-xl font-bold leading-none text-foreground">
                  {formatMinutesAsDuration(aircraft.totalTimeMinutes)}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
                  TTAF
                </span>
              </span>
              {(aircraft.totalLandings != null ||
                aircraft.syncTtafFromFlightlogger === false) && (
                <span
                  className="flex items-baseline gap-1.5 border-l border-foreground/15 pl-3 leading-none"
                  title={
                    aircraft.syncTtafFromFlightlogger === false || external
                      ? "All-time landings (entered manually)"
                      : "All-time landings (Flightlogger)"
                  }
                >
                  <span className="readout text-lg font-bold leading-none text-foreground">
                    {aircraft.totalLandings != null
                      ? aircraft.totalLandings.toLocaleString("en-US")
                      : "—"}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
                    Ldg
                  </span>
                </span>
              )}
              {aircraft.syncTtafFromFlightlogger === false && !external && (
                <span
                  className="inline-flex items-center gap-1 self-center border border-sev-yellow-edge/60 bg-sev-yellow-bg px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-spec text-sev-yellow-fg whitespace-nowrap"
                  title="Flightlogger sync is switched off for this aircraft. TTAF and landings are only changed when entered manually. Re-enable in Settings → Flightlogger sync."
                >
                  <CloudOff className="h-3 w-3" />
                  Sync off
                </span>
              )}
              {aircraft.totalTimeUpdatedAt && (
                <span
                  className="ml-auto flex items-baseline gap-1.5 text-[10px] uppercase tracking-spec text-muted-foreground whitespace-nowrap"
                  title="Last TTAF update"
                >
                  <span>Updated</span>
                  <span className="font-mono normal-case tabular-nums text-foreground/80">
                    {formatDate(aircraft.totalTimeUpdatedAt)}
                  </span>
                </span>
              )}
            </div>
            {onOpenStats && !external && (
              <button
                type="button"
                onClick={onOpenStats}
                title="Flight statistics — hours per month, landings, hangar days, defects"
                className="inline-flex items-center gap-1.5 border-l border-foreground/15 px-3 text-[10px] font-bold uppercase tracking-spec text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground transition-colors"
              >
                <BarChart3 className="h-3 w-3" />
                Stats
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={onUpdateTtaf}
                title={
                  aircraft.syncTtafFromFlightlogger === false
                    ? "Update TTAF / landings"
                    : "Update TTAF"
                }
                className="inline-flex items-center gap-1.5 border-l border-foreground/15 px-3 text-[10px] font-bold uppercase tracking-spec text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground transition-colors"
              >
                <Pencil className="h-3 w-3" />
                Update
              </button>
            )}
          </div>

          {/* Bookings instrument strip */}
          <div className="col-start-1 row-start-3 flex items-stretch">
            <StripLabel icon={CalendarDays}>Bookings</StripLabel>
            <div className="flex flex-1 items-center gap-1.5 px-3 py-1.5 min-w-0 overflow-x-auto">
              {bookings.length === 0 ? (
                <span className="text-[11px] italic text-muted-foreground shrink-0">
                  none scheduled
                </span>
              ) : (
                bookings.map((entry) => (
                  <BookingChip
                    key={entry.booking.id}
                    entry={entry}
                    locationsById={locationsById}
                    onClick={() => onViewBooking(entry.booking)}
                  />
                ))
              )}
            </div>
          </div>

          {/* Maintenance statement block — columns 2-4, rows 2-3 */}
          <StatementBlock
            statement={aircraft.latestStatement ?? null}
            onClick={onViewStatement}
          />
        </div>
      </div>

      {/* ─── ALERTS (conditional) ────────────────────────────────────────── */}
      {!external && status === "grounded" && aircraft.groundingCauseType && (
        <GroundingBanner
          causeType={aircraft.groundingCauseType}
          reason={aircraft.groundingReason ?? null}
          linkedDefect={linkedDefect}
          linkedEvent={linkedEvent}
          onOpenLinkedDefect={onOpenLinkedDefect}
          onOpenLinkedEvent={onOpenLinkedEvent}
        />
      )}
      {outOfProduction && (
        <OutOfProductionBanner
          reason={aircraft.outOfProductionReason ?? null}
        />
      )}
      {aircraftNotes.length > 0 && (
        <NotesBlock
          notes={aircraftNotes}
          newSinceMs={newSinceMs}
          onOpen={() => onOpenNotes({ type: "aircraft" })}
        />
      )}
      {closeouts.length > 0 && (
        <CloseoutBanner
          candidates={closeouts}
          readOnly={readOnly}
          onResolve={onResolveEvent}
        />
      )}
      {woReminders.length > 0 && (
        <WoReminderBanner
          candidates={woReminders}
          readOnly={readOnly}
          onEditEvent={onEditEvent}
          onEditDefect={onEditDefect}
        />
      )}

      {/* ─── LEDGER ──────────────────────────────────────────────────────── */}
      <div className="border-t border-foreground/15 bg-card">
        {/* Events section */}
        <SectionBreak label={`Events · ${events.length} ${events.length === 1 ? "active" : "active"}`} />
        {events.length === 0 ? (
          <p className="px-3 py-2 text-xs italic text-muted-foreground">
            No events. Import flight data or add one manually.
          </p>
        ) : (
          <>
            <EventsColumnHeader readOnly={readOnly} />
            {events.map((event) => (
              <EventRow
                key={event.id}
                event={event}
                currentTtafMinutes={aircraft.totalTimeMinutes}
                bookingPhase={bookingPhases.events.get(event.id)}
                hangarEntryMs={bookingPhases.eventHangarEntry.get(event.id)}
                notes={notesByEvent.get(event.id) ?? []}
                newSinceMs={newSinceMs}
                crew={crewByItem.get(event.id)}
                readOnly={readOnly}
                onCrew={onCrewEvent ? () => onCrewEvent(event) : undefined}
                onOpenNotes={() => onOpenNotes({ type: "event", id: event.id })}
                onEdit={() => onEditEvent(event)}
                onDelete={() => onDeleteEvent(event)}
                onResolve={() => onResolveEvent(event)}
                onExtend={() => onExtendEvent(event)}
              />
            ))}
          </>
        )}

        {/* Defects section — DefectsList renders its own section break */}
        <DefectsList
          defects={defects}
          currentTtafMinutes={aircraft.totalTimeMinutes}
          bookingPhases={bookingPhases.defects}
          notesByDefect={notesByDefect}
          newSinceMs={newSinceMs}
          crewByDefect={crewByItem}
          readOnly={readOnly}
          onCrew={onCrewDefect}
          onOpenNotes={(d) => onOpenNotes({ type: "defect", id: d.id })}
          onEdit={onEditDefect}
          onDelete={onDeleteDefect}
          onResolve={onResolveDefect}
          onDefer={onDeferDefect}
          onViewDeferralHistory={onViewDeferralHistory}
        />
      </div>

      <ReturnToServiceDialog
        aircraft={confirmReturn && !airworthy && !external ? aircraft : null}
        linkedDefect={linkedDefect}
        linkedEvent={linkedEvent}
        onResolveLinkedDefect={onResolveDefect}
        onResolveLinkedEvent={onResolveEvent}
        onClose={() => setConfirmReturn(false)}
      />
    </section>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────

// External aircraft: who it belongs to, in the slot the status chip takes on
// own-fleet cards. Phone and email are live links so the customer is one
// click away; long values truncate rather than push the row.
function CustomerChip({ aircraft }: { aircraft: Aircraft }) {
  const c = aircraft.customer;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        className="inline-flex min-w-0 shrink items-center gap-1.5 border border-ext-edge/70 bg-ext-bg px-2 py-1 text-[10px] font-bold uppercase tracking-spec text-ext-fg"
        title={`Customer: ${c?.name ?? "not set"}`}
      >
        <Building2 className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{c?.name ?? "No customer"}</span>
      </span>
      {c?.phone && (
        <a
          href={`tel:${c.phone.replace(/\s+/g, "")}`}
          className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-foreground/80 hover:text-foreground hover:underline"
          title={`Call ${c.name}`}
        >
          <Phone className="h-3 w-3 text-muted-foreground" />
          {c.phone}
        </a>
      )}
      {c?.email && (
        <a
          href={`mailto:${c.email}`}
          className="inline-flex min-w-0 items-center gap-1 text-[11px] text-foreground/80 hover:text-foreground hover:underline"
          title={`Email ${c.email}`}
        >
          <Mail className="h-3 w-3 shrink-0 text-muted-foreground" />
          <span className="truncate">{c.email}</span>
        </a>
      )}
    </span>
  );
}

function StatusChip({ status }: { status: AircraftStatus }) {
  const config = {
    airworthy: {
      className:
        "border-sev-green-edge/60 bg-sev-green-bg text-sev-green-fg hover:bg-sev-green-bg/80",
      icon: ShieldCheck,
      label: "Airworthy",
      title: "Aircraft is airworthy",
    },
    grounded: {
      className:
        "border-sev-red-edge/60 bg-sev-red-bg text-sev-red-fg hover:bg-sev-red-bg/80",
      icon: ShieldOff,
      label: "Grounded",
      title: "Aircraft is grounded",
    },
    "out-of-production": {
      className:
        "border-foreground/25 bg-foreground/[0.06] text-muted-foreground hover:bg-foreground/[0.1]",
      icon: Ban,
      label: "Out of production",
      title: "Aircraft is out of production",
    },
  }[status];
  const Icon = config.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 border px-2 py-1 text-[10px] font-bold uppercase tracking-spec transition-colors",
        config.className,
      )}
      title={config.title}
    >
      <Icon className="h-3.5 w-3.5" />
      {config.label}
    </span>
  );
}

// The maintenance statement currently on file, as its own labelled block in
// the masthead: a label cell styled like the COUNTERS / BOOKINGS labels, the
// WO under the label, issue date beside COUNTERS, issuer beside BOOKINGS, and a
// full-height Open cell — the same shape as the TTAF strip's Update button.
// The whole block is one click target. When nothing has been linked yet the
// block stays in place, quiet and dashed, so scanning the fleet still shows
// which tails are missing one.
function StatementBlock({
  statement,
  onClick,
}: {
  statement: LatestStatement | null;
  onClick: () => void;
}) {
  // Subgrid: the block occupies the card's statement columns over the TTAF
  // and bookings rows, and borrows those exact tracks — so its inner rule and
  // row heights are the TTAF / bookings ones, not a lookalike.
  const block =
    "col-start-2 col-span-3 row-start-2 row-span-2 grid grid-cols-subgrid grid-rows-subgrid";
  const label = (
    <div
      className={cn(
        "col-start-1 row-start-1 row-span-2 flex items-center justify-center border-l border-r border-foreground/15 bg-foreground/[0.05] px-3 py-1.5 text-[10px] font-bold uppercase leading-tight tracking-spec",
        statement ? "text-foreground/85" : "text-muted-foreground",
      )}
    >
      <span className="flex flex-col items-center gap-0.5 text-center">
        <span>Maintenance statement</span>
        {statement && (
          <span className="font-mono text-[9px] font-semibold normal-case tracking-stamp text-muted-foreground">
            WO {statement.workOrder}
          </span>
        )}
      </span>
    </div>
  );

  if (!statement) {
    return (
      <div
        className={block}
        title="No maintenance statement is linked to this aircraft yet. Issue one from the Statement page with 'Link to overview' ticked."
      >
        {label}
        <div className="col-start-2 row-start-1 row-span-2 col-span-2 flex items-center border-l border-dashed border-foreground/20 px-3 py-1.5">
          <span className="text-[11px] italic text-muted-foreground">
            none linked
          </span>
        </div>
      </div>
    );
  }

  const temp = statement.variant === "temp";
  const cell = "transition-colors group-hover:bg-foreground/[0.04]";
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${
        temp ? "Temporary maintenance statement" : "Maintenance statement"
      } issued ${formatDate(statement.printedAt)} on WO ${
        statement.workOrder
      } by ${statement.issuedBy}. Click to view, download or print.`}
      className={cn(block, "group text-left")}
    >
      {label}
      <span
        className={cn(
          "col-start-2 row-start-1 flex items-baseline gap-2 border-b border-foreground/10 px-3 py-1.5 min-w-0",
          cell,
        )}
      >
        <span className="text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
          Issued on:
        </span>
        <span className="font-mono text-[13px] font-bold tabular-nums text-foreground">
          {formatDate(statement.printedAt)}
        </span>
        <span
          className={cn(
            "border px-1 py-0.5 text-[9px] font-bold uppercase leading-none tracking-spec",
            temp
              ? "border-sev-yellow-edge bg-sev-yellow-bg text-sev-yellow-fg"
              : "border-foreground/25 text-foreground/70",
          )}
        >
          {temp ? "Temp" : "Actual"}
        </span>
      </span>
      <span
        className={cn(
          "col-start-2 row-start-2 flex items-center gap-2 px-3 py-1.5 min-w-0 text-[11px] text-muted-foreground",
          cell,
        )}
      >
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-spec">
          Issued by:
        </span>
        <span className="truncate font-semibold text-foreground/85">
          {statement.issuedBy}
        </span>
      </span>
      <span
        className={cn(
          "col-start-3 row-start-1 row-span-2 inline-flex items-center justify-center gap-1 border-l border-foreground/15 text-[10px] font-bold uppercase tracking-spec text-primary",
          "transition-colors group-hover:bg-accent group-hover:text-accent-foreground",
        )}
      >
        Open
        <ChevronRight className="h-3 w-3" />
      </span>
    </button>
  );
}

function StripLabel({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div className="inline-flex w-[108px] items-center gap-1.5 border-r border-foreground/15 bg-foreground/[0.05] px-3 py-1.5 text-[10px] font-bold uppercase tracking-spec text-foreground/85 shrink-0 whitespace-nowrap">
      <Icon className="h-3 w-3 shrink-0" />
      <span className="truncate">{children}</span>
    </div>
  );
}

function ActionToolbar({
  readOnly,
  onAddEvent,
  onAddDefect,
  onAddBooking,
  onOpenNotes,
  onOpenEditLog,
  onPrint,
}: {
  readOnly: boolean;
  onAddEvent: () => void;
  onAddDefect: () => void;
  onAddBooking: () => void;
  onOpenNotes: () => void;
  onOpenEditLog: () => void;
  onPrint: () => void;
}) {
  // Two groups: "create something" (tinted, headed by a CREATE: label so the
  // buttons need no plus icons) and "look at / output" (quiet outline). Note
  // is always shown — it edits the existing note if there is one — so the
  // toolbar keeps the same width on every card.
  return (
    <div className="inline-flex items-stretch gap-1.5">
      {!readOnly && (
        <div className="inline-flex items-stretch border border-primary/30 divide-x divide-primary/20 bg-primary/10">
          <span className="inline-flex items-center bg-primary/80 px-1.5 text-[9px] font-bold uppercase tracking-spec text-primary-foreground">
            Create:
          </span>
          <ActionBtn label="Event" title="New event" onClick={onAddEvent} />
          <ActionBtn label="Defect" title="New defect" onClick={onAddDefect} />
          <ActionBtn
            label="Booking"
            title="New booking for this tail"
            onClick={onAddBooking}
          />
          <ActionBtn
            label="Note"
            title="New note — also lists every open note on this aircraft"
            onClick={onOpenNotes}
          />
        </div>
      )}
      <div className="inline-flex items-stretch border border-foreground/20 divide-x divide-foreground/15 bg-card">
        <ActionBtn
          icon={History}
          label="History"
          quiet
          onClick={onOpenEditLog}
        />
        <ActionBtn icon={Printer} label="Print" quiet onClick={onPrint} />
      </div>
    </div>
  );
}

function ActionBtn({
  icon: Icon,
  label,
  title,
  quiet = false,
  onClick,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  label: string;
  title?: string;
  quiet?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      className={cn(
        "inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold uppercase tracking-spec transition-colors hover:bg-accent hover:text-accent-foreground",
        quiet ? "text-foreground/70" : "text-primary",
      )}
    >
      {Icon && <Icon className="h-3 w-3" />}
      {label}
    </button>
  );
}

function BookingChip({
  entry,
  locationsById,
  onClick,
}: {
  entry: BookingWithLinks;
  locationsById: ReadonlyMap<string, Location>;
  onClick: () => void;
}) {
  const b = entry.booking;
  const active = isBookingActive(b);
  const groups = buildBookingGroups(entry.events, entry.defects, b);
  const wos = groups.map((g) => g.wo).filter((w): w is string => !!w);
  const primaryWo = wos[0] ?? null;
  const extraWoCount = Math.max(0, wos.length - 1);
  const hasEvent = entry.events.length > 0;
  const hasDefect = entry.defects.length > 0;
  const typeLabel =
    hasEvent && hasDefect
      ? "Event+Defect"
      : hasEvent
        ? "Event"
        : hasDefect
          ? "Defect"
          : null;

  const range = formatBookingRange(b.from, b.to, b.allDay);
  const notes = b.notes?.trim() || null;
  const description = describeBookingGroups(groups);
  const location = b.locationId ? locationsById.get(b.locationId) ?? null : null;
  const crew = entry.crew ?? [];
  const titleAttr = [
    active ? `In hangar ${range}` : `Booked ${range}`,
    b.option ? "Option (may still change)" : null,
    location ? `at ${location.name}` : null,
    description,
    notes,
    crew.length > 0
      ? `Crew: ${crew.map((c) => `${c.name}${c.partial ? " (some days)" : ""}`).join(", ")}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      type="button"
      onClick={onClick}
      title={titleAttr || "View booking"}
      className={cn(
        // Neutral so it doesn't fight the status chip: a light grey wash for
        // upcoming, solid navy while the aircraft is in the hangar.
        "shrink-0 inline-flex items-stretch border text-[10px] transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground hover:bg-primary/85"
          : "border-foreground/25 bg-foreground/[0.04] text-foreground/85 hover:bg-foreground/[0.09]",
        b.option && OPTION_EDGE,
      )}
    >
      {/* Short "Sep 25 → Sep 29" like the statements; the year lives in the
          hover title. Open-ended bookings read "Sep 25 → open". */}
      <span className="flex items-center gap-1 px-1.5 py-0.5 font-mono tabular-nums">
        {b.from ? format(b.from.toDate(), "MMM d") : "—"}
        <MoveRight className="h-3 w-3 opacity-60" aria-label="to" />
        {b.to ? (
          format(b.to.toDate(), "MMM d")
        ) : (
          <span className="italic opacity-70">open</span>
        )}
      </span>
      {b.option && (
        <span
          className={cn(
            "border-l border-dashed px-1 py-0.5 text-[9px] font-bold uppercase tracking-spec flex items-center",
            active ? "border-card/30" : "border-foreground/25",
          )}
        >
          Option
        </span>
      )}
      {typeLabel && (
        <span
          className={cn(
            "border-l px-1 py-0.5 text-[9px] font-bold uppercase tracking-spec flex items-center",
            active
              ? "border-card/30 bg-card/15"
              : "border-foreground/15 bg-foreground/[0.05]",
          )}
        >
          {typeLabel}
        </span>
      )}
      {primaryWo && (
        <span
          className={cn(
            "border-l px-1 py-0.5 font-mono font-bold flex items-center",
            active
              ? "border-card/30 bg-card/15"
              : "border-foreground/15 bg-foreground/[0.05]",
          )}
        >
          WO {primaryWo}
          {extraWoCount > 0 ? ` +${extraWoCount}` : ""}
        </span>
      )}
      {crew.length > 0 && (
        <span
          className={cn(
            "border-l px-1 py-0.5 font-mono font-bold flex items-center gap-1",
            active
              ? "border-card/30 bg-card/15"
              : "border-foreground/15 bg-foreground/[0.05]",
          )}
        >
          {crew.map((c) => (
            <span key={c.initials} className={cn(c.partial && "opacity-60")}>
              {c.initials}
            </span>
          ))}
        </span>
      )}
    </button>
  );
}

function SectionBreak({ label }: { label: string }) {
  return (
    <div className="border-b border-foreground/10 bg-foreground/[0.08] px-3 py-0.5">
      <span className="label-eyebrow-strong">{label}</span>
    </div>
  );
}

function EventsColumnHeader({ readOnly }: { readOnly: boolean }) {
  return (
    <div className="border-b border-foreground/10 bg-foreground/[0.03]">
      {/* Top row: column-group labels spanning the compartment columns */}
      <div
        className={cn(
          "grid items-end px-3 pt-1 text-[9px] uppercase tracking-spec text-muted-foreground/70",
          EVENTS_GRID_COLS,
        )}
      >
        <span />
        <span />
        <span />
        <span />
        <span className="border-l border-foreground/15 col-span-2 text-center py-0.5 font-semibold text-foreground/60">
          Due at
        </span>
        <span className="border-l border-foreground/15 col-span-2 text-center py-0.5 font-semibold text-foreground/60">
          Time left
        </span>
        <span />
      </div>
      {/* Bottom row: per-column subtitle */}
      <div
        className={cn(
          "grid items-end px-3 pb-1 text-[9px] font-semibold uppercase tracking-spec text-muted-foreground",
          EVENTS_GRID_COLS,
        )}
      >
        <span className="px-1">WOQ</span>
        <span className="px-1">WO</span>
        <span className="pl-3.5">Event</span>
        <span>Status</span>
        <span className="border-l border-foreground/15 px-2 text-center">
          Date
        </span>
        <span className="border-l border-foreground/15 px-2 text-center">
          TTAF
        </span>
        <span className="border-l border-foreground/15 px-1 text-center">
          Days
        </span>
        <span className="border-l border-r border-foreground/15 px-1 text-center">
          Hours
        </span>
        <span className="text-center pl-2">{readOnly ? "Notes" : "Actions"}</span>
      </div>
    </div>
  );
}

function GroundingBanner({
  causeType,
  reason,
  linkedDefect,
  linkedEvent,
  onOpenLinkedDefect,
  onOpenLinkedEvent,
}: {
  causeType: "defect" | "event" | "other";
  reason: string | null;
  linkedDefect: Defect | null;
  linkedEvent: MaintenanceEvent | null;
  onOpenLinkedDefect?: (d: Defect) => void;
  onOpenLinkedEvent?: (e: MaintenanceEvent) => void;
}) {
  let body: React.ReactNode = null;
  let onClick: (() => void) | undefined;
  let title = "Grounding cause";
  let interactive = false;

  if (causeType === "defect") {
    if (linkedDefect) {
      body = (
        <>
          <span className="font-medium">"{linkedDefect.title}"</span>
          {linkedDefect.workOrderNumber && (
            <span className="ml-1.5 font-mono text-[11px] opacity-80">
              WO {linkedDefect.workOrderNumber}
            </span>
          )}
        </>
      );
      if (onOpenLinkedDefect) {
        onClick = () => onOpenLinkedDefect(linkedDefect);
        title = "Open linked defect";
        interactive = true;
      }
    } else {
      body = (
        <span className="italic">
          Linked defect no longer exists — manually lift to clear.
        </span>
      );
    }
  } else if (causeType === "event") {
    if (linkedEvent) {
      const wo = linkedEvent.workOrderNumber?.trim();
      body = (
        <>
          {wo && (
            <span className="font-mono text-[11px] opacity-80 mr-1.5">
              WO {wo}
            </span>
          )}
          <span className="font-medium">"{linkedEvent.warning}"</span>
        </>
      );
      if (onOpenLinkedEvent) {
        onClick = () => onOpenLinkedEvent(linkedEvent);
        title = "Open linked event";
        interactive = true;
      }
    } else {
      body = (
        <span className="italic">
          Linked event no longer exists — manually lift to clear.
        </span>
      );
    }
  } else {
    body = (
      <span className="whitespace-pre-wrap break-words">
        {reason ?? "(no reason recorded)"}
      </span>
    );
  }

  const kicker =
    causeType === "defect"
      ? "Defect"
      : causeType === "event"
        ? "Event"
        : "Reason";

  const Wrap: keyof React.JSX.IntrinsicElements = interactive ? "button" : "div";
  return (
    <Wrap
      {...(interactive ? { type: "button", onClick, title } : {})}
      className={cn(
        "w-full flex items-stretch border-t border-foreground/10 bg-sev-red-bg text-sev-red-fg text-left",
        interactive && "transition-colors hover:bg-sev-red-bg/75 cursor-pointer",
      )}
    >
      <div className="flex flex-col items-center justify-center border-r border-sev-red-edge/30 px-2.5 py-1.5">
        <ShieldOff className="h-3.5 w-3.5 mb-0.5" />
        <span className="text-[8px] font-bold uppercase tracking-spec">
          Ground
        </span>
      </div>
      <div className="flex flex-1 items-center gap-2 px-3 py-1.5 min-w-0">
        <span className="text-[10px] font-bold uppercase tracking-spec shrink-0">
          {kicker}:
        </span>
        <span className="text-xs min-w-0 truncate">{body}</span>
      </div>
      {interactive && (
        <div className="flex items-center px-2 text-sev-red-fg/60">
          <ChevronRight className="h-3.5 w-3.5" />
        </div>
      )}
    </Wrap>
  );
}

// Neutral counterpart to the (red) GroundingBanner. Out-of-production is a
// deliberate, non-urgent status, so this reads as an informational strip — no
// severity color, no click-through — carrying the reason the aircraft is parked.
function OutOfProductionBanner({ reason }: { reason: string | null }) {
  return (
    <div className="flex items-stretch border-t border-foreground/10 bg-foreground/[0.05] text-foreground/80">
      <div className="flex flex-col items-center justify-center border-r border-foreground/15 px-2.5 py-1.5">
        <Ban className="h-3.5 w-3.5 mb-0.5" />
        <span className="text-[8px] font-bold uppercase tracking-spec">
          Out
        </span>
      </div>
      <div className="flex flex-1 items-center gap-2 px-3 py-1.5 min-w-0">
        <span className="text-[10px] font-bold uppercase tracking-spec shrink-0">
          Out of production:
        </span>
        <span className="text-xs min-w-0 whitespace-pre-wrap break-words">
          {reason ?? "(no reason recorded)"}
        </span>
      </div>
    </div>
  );
}

// Aircraft-level notes, one line each. Capped at three lines so a busy tail
// doesn't push its ledger down the page; the rest sit behind "+N more", and
// every line opens the full notes list (where notes are read, edited and
// closed). Highlighter-yellow kicker, deliberately off the severity palette.
const NOTES_VISIBLE = 3;

function NotesBlock({
  notes,
  newSinceMs,
  onOpen,
}: {
  notes: Note[];
  newSinceMs: number | null;
  onOpen: () => void;
}) {
  const visible = notes.slice(0, NOTES_VISIBLE);
  const hidden = notes.length - visible.length;
  return (
    <div className="flex items-stretch border-t border-foreground/10 bg-note-bg text-note-fg">
      <div className="flex w-[108px] shrink-0 items-center gap-1.5 border-r border-note-edge/50 bg-note-fill px-2.5 py-1">
        <StickyNote className="h-3 w-3" />
        <span className="text-[9px] font-bold uppercase tracking-spec">
          Notes
        </span>
        <span className="ml-auto font-mono text-[10px] font-bold tabular-nums">
          {notes.length}
        </span>
      </div>
      <div className="min-w-0 flex-1 divide-y divide-note-edge/25">
        {visible.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={onOpen}
            title={n.text}
            className="flex w-full min-w-0 items-center gap-2 px-3 py-1 text-left text-xs transition-colors hover:bg-note-fill/40"
          >
            {isNewSince(n.createdAt, newSinceMs) && (
              <NewTag title="Note added since the last production meeting" />
            )}
            <span className="min-w-0 flex-1 truncate">{n.text}</span>
            <span className="shrink-0 whitespace-nowrap font-mono text-[9px] tabular-nums text-note-fg/65">
              {n.createdBy ? `${n.createdBy} · ` : ""}
              {formatDate(n.createdAt)}
            </span>
          </button>
        ))}
        {hidden > 0 && (
          <button
            type="button"
            onClick={onOpen}
            className="flex w-full items-center gap-1 px-3 py-0.5 text-left text-[10px] font-bold uppercase tracking-spec text-note-fg/80 transition-colors hover:bg-note-fill/40"
          >
            + {hidden} more
            <ChevronRight className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}

// "Rolled out — awaiting closeout" strip. Deliberately NOT a severity color:
// nothing is wrong, this is housekeeping. A solid dark instrument-style left
// rail makes it read as a deliberate to-do that stands out against the paper
// card without borrowing red/yellow/green. Each candidate is its own
// click-through that opens the resolve dialog for that event; the strip
// vanishes the moment the event is resolved (it's derived, never dismissed).
function CloseoutBanner({
  candidates,
  readOnly,
  onResolve,
}: {
  candidates: CloseoutCandidate[];
  readOnly: boolean;
  onResolve: (event: MaintenanceEvent) => void;
}) {
  return (
    <div className="flex items-stretch border-t border-foreground/10 bg-foreground/[0.04] text-foreground/85">
      <div className="flex flex-col items-center justify-center border-r border-foreground/15 bg-foreground px-2.5 py-1.5 text-background">
        <PlaneTakeoff className="h-3.5 w-3.5 mb-0.5" />
        <span className="text-[8px] font-bold uppercase tracking-spec">
          Rolled out
        </span>
      </div>
      <div className="flex flex-1 flex-col min-w-0 divide-y divide-foreground/10">
        {candidates.map((c) => {
          const wo = c.event.workOrderNumber?.trim();
          const body = (
            <>
              <span className="text-[10px] font-bold uppercase tracking-spec shrink-0">
                Awaiting closeout:
              </span>
              {wo && (
                <span className="font-mono text-[11px] opacity-80 shrink-0">
                  WO {wo}
                </span>
              )}
              <span
                className="text-xs font-medium min-w-0 truncate"
                title={c.event.warning}
              >
                {c.event.warning}
              </span>
              <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground whitespace-nowrap">
                Visit ended {format(c.bookingEndedAt, "dd.MM")}
              </span>
            </>
          );
          if (readOnly) {
            return (
              <div
                key={c.event.id}
                className="flex flex-1 items-center gap-2 px-3 py-1.5 min-w-0"
              >
                {body}
              </div>
            );
          }
          return (
            <button
              key={c.event.id}
              type="button"
              onClick={() => onResolve(c.event)}
              title="Confirm the work order is closed and resolve this event"
              className="flex flex-1 items-center gap-2 px-3 py-1.5 min-w-0 text-left transition-colors hover:bg-foreground/[0.07]"
            >
              {body}
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-foreground/50" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

// "No WO yet" strip. Raised 3 working days before a linked hangar slot starts
// and kept until a WO number is entered — derived, never
// dismissed. Yellow like the header reminder: a to-do, not an airworthiness
// problem. Each row opens the edit dialog for that event / defect so the WO
// can be filled in straight away.
function WoReminderBanner({
  candidates,
  readOnly,
  onEditEvent,
  onEditDefect,
}: {
  candidates: WoReminderCandidate[];
  readOnly: boolean;
  onEditEvent: (event: MaintenanceEvent) => void;
  onEditDefect: (defect: Defect) => void;
}) {
  return (
    <div className="flex items-stretch border-t border-foreground/10 bg-sev-yellow-bg text-sev-yellow-fg">
      <div className="flex flex-col items-center justify-center border-r border-sev-yellow-edge/30 px-2.5 py-1.5">
        <FileClock className="h-3.5 w-3.5 mb-0.5" />
        <span className="text-[8px] font-bold uppercase tracking-spec">
          No WO
        </span>
      </div>
      <div className="flex flex-1 flex-col min-w-0 divide-y divide-sev-yellow-edge/20">
        {candidates.map((c) => {
          const id =
            c.item.kind === "event" ? c.item.event.id : c.item.defect.id;
          const started = c.bookingFrom.getTime() <= Date.now();
          const body = (
            <>
              <span className="text-[10px] font-bold uppercase tracking-spec shrink-0">
                {c.quoteNumber ? "Convert WOQ to WO:" : "Create WO:"}
              </span>
              {c.quoteNumber && (
                <span className="font-mono text-[11px] opacity-80 shrink-0">
                  WOQ {c.quoteNumber}
                </span>
              )}
              <span className="text-xs font-medium min-w-0 truncate" title={c.title}>
                {c.title}
              </span>
              <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums opacity-80 whitespace-nowrap">
                {started ? "Slot started" : "Slot starts"}{" "}
                {format(c.bookingFrom, "dd.MM")}
              </span>
            </>
          );
          if (readOnly) {
            return (
              <div
                key={id}
                className="flex flex-1 items-center gap-2 px-3 py-1.5 min-w-0"
              >
                {body}
              </div>
            );
          }
          const item = c.item;
          return (
            <button
              key={id}
              type="button"
              onClick={() =>
                item.kind === "event"
                  ? onEditEvent(item.event)
                  : onEditDefect(item.defect)
              }
              title="Open to enter the work order number"
              className="flex flex-1 items-center gap-2 px-3 py-1.5 min-w-0 text-left transition-colors hover:bg-sev-yellow-edge/10"
            >
              {body}
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
