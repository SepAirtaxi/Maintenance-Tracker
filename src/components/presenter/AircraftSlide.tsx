import { useMemo } from "react";
import { format } from "date-fns";
import {
  AlertTriangle,
  Ban,
  Clock,
  FileClock,
  PlaneTakeoff,
  ShieldOff,
  StickyNote,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { formatHoursLeft, formatMinutesAsDuration } from "@/lib/time";
import { isBookingActive } from "@/services/bookings";
import { buildBookingGroups } from "@/lib/bookingDisplay";
import {
  DEFERRAL_REVIEW_DAYS,
  daysSinceDeferred,
  daysSinceReported,
  getDefectPlanStatus,
  getDeferralStatus,
  getEffectiveTimerExpiryMinutes,
  getEventDueView,
  getEventPlanStatus,
  minutesSinceReported,
  type BookingPhases,
  type Severity,
} from "@/lib/eventStatus";
import PlanStatusPill from "@/components/overview/PlanStatusPill";
import { NewTag } from "@/components/overview/NewTag";
import { isNewSince } from "@/lib/newSinceMeeting";
import type { BookingWithLinks } from "@/components/overview/AircraftCard";
import type {
  AircraftStatus,
  Defect,
  Location,
  MaintenanceEvent,
  Note,
} from "@/types";
import type { SlideAircraft } from "./usePresenterData";
import { FitBox, FlapText, useChangeFlash } from "./primitives";

// One aircraft on the TV. Deliberately lean: a single identity strip across
// the top, then the two things the meeting actually talks through — the open
// events/defects on the left and the notes on the right. Each side shrinks on
// its own if it runs long, so a note-heavy tail doesn't shrink the ledger.

type Props = {
  slide: SlideAircraft;
  position: number;
  total: number;
  bookingPhases: BookingPhases;
  locationsById: ReadonlyMap<string, Location>;
  eventsById: ReadonlyMap<string, MaintenanceEvent>;
  defectsById: ReadonlyMap<string, Defect>;
  // NEW cut-off (last production meeting); null = no NEW markers yet.
  newSinceMs: number | null;
  animate: boolean;
};

// The NEW tag at TV size.
const SLIDE_NEW_TAG = "px-1.5 py-1 text-[13px]";

// Same rule as the card's left stripe.
const STRIPE: Record<Severity, string> = {
  red: "border-l-sev-red-edge",
  yellow: "border-l-sev-yellow-edge",
  green: "border-l-sev-green-edge",
  unknown: "border-l-primary-foreground/25",
};

export default function AircraftSlide({
  slide,
  position,
  total,
  bookingPhases,
  locationsById,
  eventsById,
  defectsById,
  newSinceMs,
  animate,
}: Props) {
  const a = slide.aircraft;
  const tail = a.tailNumber;

  // Fingerprints of everything on the slide, so whatever is edited on the
  // laptop mid-meeting flashes where it lands on the TV.
  const fingerprints = useMemo(() => {
    const out: (readonly [string, string])[] = [
      ["ttaf", `${a.totalTimeMinutes}|${a.totalLandings}`],
      [
        "status",
        `${slide.status}|${a.groundingCauseType}|${a.groundingReason}|${a.outOfProductionReason}`,
      ],
      [
        "statement",
        `${a.latestStatement?.printedAt?.toMillis()}|${a.latestStatement?.workOrder}`,
      ],
    ];
    for (const e of slide.events) {
      out.push([
        e.id,
        [
          e.warning,
          e.workOrderNumber,
          e.quoteNumber,
          e.expiryDate?.toMillis(),
          e.timerExpiryTimeMinutes,
          e.extensionMinutes,
          bookingPhases.events.get(e.id),
        ].join("|"),
      ]);
    }
    for (const d of slide.defects) {
      out.push([
        d.id,
        [
          d.title,
          d.workOrderNumber,
          d.quoteNumber,
          d.deferredAt?.toMillis(),
          bookingPhases.defects.get(d.id),
        ].join("|"),
      ]);
    }
    for (const n of slide.notes) {
      out.push([n.id, n.text]);
    }
    out.push([
      "bookings",
      slide.bookings
        .map(({ booking: b }) =>
          [
            b.id,
            b.from.toMillis(),
            b.to?.toMillis(),
            b.locationId,
            b.eventIds.join(","),
            b.defectIds.join(","),
          ].join("|"),
        )
        .join("/"),
    ]);
    return out;
  }, [a, slide, bookingPhases]);
  const flash = useChangeFlash(fingerprints, tail);

  const noteTarget = (n: Note): string | null => {
    if (n.targetType === "event" && n.targetId) {
      return eventsById.get(n.targetId)?.warning ?? "a closed event";
    }
    if (n.targetType === "defect" && n.targetId) {
      const d = defectsById.get(n.targetId);
      return d ? d.title : "a closed defect";
    }
    return null;
  };
  const notesByLine = useMemo(() => {
    const m = new Map<string, Note[]>();
    for (const n of slide.notes) {
      if (n.targetType === "aircraft" || !n.targetId) continue;
      const arr = m.get(n.targetId) ?? [];
      arr.push(n);
      m.set(n.targetId, arr);
    }
    return m;
  }, [slide.notes]);

  return (
    <div className="flex h-full flex-col gap-5">
      <Masthead
        slide={slide}
        position={position}
        total={total}
        animate={animate}
        locationsById={locationsById}
        flash={flash}
      />

      <div className="flex min-h-0 flex-1 gap-6">
        {/* ─── Left: alerts + events/defects ─────────────────────────────── */}
        <FitBox className="h-full min-w-0 flex-1" min={0.6}>
          <div className="space-y-4 pb-1">
            <Alerts slide={slide} flash={flash.has("status")} />
            <Ledger
              slide={slide}
              bookingPhases={bookingPhases}
              notesByLine={notesByLine}
              newSinceMs={newSinceMs}
              flash={flash}
            />
          </div>
        </FitBox>

        {/* ─── Right: notes ──────────────────────────────────────────────── */}
        <FitBox className="h-full w-[32%] min-w-[460px] shrink-0" min={0.6}>
          <NotesPanel
            notes={slide.notes}
            target={noteTarget}
            newSinceMs={newSinceMs}
            flash={flash}
          />
        </FitBox>
      </div>
    </div>
  );
}

// ─── Masthead ────────────────────────────────────────────────────────────
// Tail stamp + one instrument strip: status, counters, hangar, statement.

function Masthead({
  slide,
  position,
  total,
  animate,
  locationsById,
  flash,
}: {
  slide: SlideAircraft;
  position: number;
  total: number;
  animate: boolean;
  locationsById: ReadonlyMap<string, Location>;
  flash: ReadonlySet<string>;
}) {
  const a = slide.aircraft;
  const stripe =
    slide.status === "airworthy"
      ? STRIPE[slide.worst]
      : slide.status === "out-of-production"
        ? "border-l-foreground/40"
        : "border-l-destructive";
  const st = a.latestStatement ?? null;

  return (
    <header className="flex shrink-0 items-stretch border border-foreground/15 bg-card">
      {/* Tail stamp */}
      <div
        className={cn(
          "tail-stamp flex w-[340px] shrink-0 flex-col justify-center gap-2 border-l-[8px] px-5 py-3",
          stripe,
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <FlapText
            text={a.tailNumber}
            animate={animate}
            className="text-[40px] font-bold leading-none"
          />
          <span className="font-mono text-[14px] tabular-nums text-primary-foreground/60">
            {String(position).padStart(2, "0")} / {String(total).padStart(2, "0")}
          </span>
        </div>
        <div className="truncate font-display text-[19px] font-medium leading-tight text-primary-foreground/90">
          {a.model}
        </div>
      </div>

      {/* Fixed widths, so every cell sits in the same place on every slide. */}
      <Cell
        label="Status"
        className={cn("w-[260px]", flash.has("status") && "presenter-flash")}
      >
        <StatusChip status={slide.status} />
      </Cell>

      <Cell
        label="TTAF"
        aside={a.totalTimeUpdatedAt ? `as of ${format(a.totalTimeUpdatedAt.toDate(), "dd.MM")}` : null}
        className={cn("w-[200px]", flash.has("ttaf") && "presenter-flash")}
      >
        <span className="readout text-[30px] font-bold leading-none">
          {formatMinutesAsDuration(a.totalTimeMinutes)}
        </span>
      </Cell>

      <Cell
        label="Landings"
        className={cn("w-[160px]", flash.has("ttaf") && "presenter-flash")}
      >
        <span className="readout text-[30px] font-bold leading-none">
          {a.totalLandings != null
            ? a.totalLandings.toLocaleString("en-US")
            : "—"}
        </span>
      </Cell>

      <Cell
        label="Hangar"
        className={cn("min-w-0 flex-1", flash.has("bookings") && "presenter-flash")}
      >
        <HangarBookings bookings={slide.bookings} locationsById={locationsById} />
      </Cell>

      <Cell
        label="Statement"
        className={cn("w-[220px]", flash.has("statement") && "presenter-flash")}
      >
        {st ? (
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[18px] font-bold tabular-nums">
                {formatDate(st.printedAt)}
              </span>
              <span
                className={cn(
                  "border px-1.5 text-[11px] font-bold uppercase tracking-spec",
                  st.variant === "temp"
                    ? "border-sev-yellow-edge bg-sev-yellow-bg text-sev-yellow-fg"
                    : "border-foreground/25 text-foreground/70",
                )}
              >
                {st.variant === "temp" ? "Temp" : "Actual"}
              </span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[13px] text-muted-foreground">
              WO {st.workOrder} · {st.issuedBy}
            </div>
          </div>
        ) : (
          <span className="text-[15px] italic text-muted-foreground">
            None linked
          </span>
        )}
      </Cell>
    </header>
  );
}

function Cell({
  label,
  aside,
  className,
  children,
}: {
  label: string;
  aside?: string | null;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-col justify-center gap-2 border-l border-foreground/10 px-5 py-3",
        className,
      )}
    >
      <div className="flex items-baseline justify-between gap-3 text-[12px] font-bold uppercase tracking-spec text-muted-foreground">
        {label}
        {aside && (
          <span className="font-mono text-[12px] font-medium normal-case tracking-normal text-muted-foreground/80">
            {aside}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function StatusChip({ status }: { status: AircraftStatus }) {
  const config = {
    airworthy: {
      className: "border-sev-green-edge/60 bg-sev-green-bg text-sev-green-fg",
      label: "Airworthy",
    },
    grounded: {
      className: "border-sev-red-edge bg-sev-red-bg text-sev-red-fg",
      label: "Grounded",
    },
    "out-of-production": {
      className: "border-foreground/25 bg-card text-muted-foreground",
      label: "Out of production",
    },
  }[status];
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 whitespace-nowrap border px-2.5 py-1 text-[14px] font-bold uppercase tracking-spec",
        config.className,
      )}
    >
      {status === "grounded" && <ShieldOff className="h-4 w-4" />}
      {status === "out-of-production" && <Ban className="h-4 w-4" />}
      {config.label}
    </span>
  );
}

// Same neutral chips as the card's Bookings strip: solid navy while the
// aircraft is in the hangar, grey wash for upcoming. Two at most — the
// Calendar is the place for the rest.
const BOOKINGS_SHOWN = 2;

function HangarBookings({
  bookings,
  locationsById,
}: {
  bookings: BookingWithLinks[];
  locationsById: ReadonlyMap<string, Location>;
}) {
  if (bookings.length === 0) {
    return (
      <span className="text-[15px] italic text-muted-foreground">
        Nothing booked
      </span>
    );
  }
  const extra = bookings.length - BOOKINGS_SHOWN;
  return (
    <div className="flex min-w-0 items-center gap-2 overflow-hidden">
      {bookings.slice(0, BOOKINGS_SHOWN).map((entry) => {
        const b = entry.booking;
        const active = isBookingActive(b);
        const wos = buildBookingGroups(entry.events, entry.defects, b)
          .map((g) => g.wo)
          .filter((w): w is string => !!w);
        const place = b.locationId
          ? locationsById.get(b.locationId)?.name ?? null
          : null;
        return (
          <span
            key={b.id}
            className={cn(
              "inline-flex min-w-0 shrink items-center gap-2 border px-2.5 py-1 text-[15px]",
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-foreground/20 bg-foreground/[0.04] text-foreground/85",
            )}
          >
            {active && (
              <span className="shrink-0 text-[12px] font-bold uppercase tracking-spec">
                In hangar
              </span>
            )}
            <span className="shrink-0 font-mono tabular-nums">
              {format(b.from.toDate(), "dd.MM")} →{" "}
              {b.to ? format(b.to.toDate(), "dd.MM") : "open"}
            </span>
            {place && <span className="truncate opacity-80">{place}</span>}
            {wos.length > 0 && (
              <span className="shrink-0 font-mono font-semibold">
                WO {wos[0]}
                {wos.length > 1 ? ` +${wos.length - 1}` : ""}
              </span>
            )}
          </span>
        );
      })}
      {extra > 0 && (
        <span className="shrink-0 font-mono text-[14px] text-muted-foreground">
          +{extra}
        </span>
      )}
    </div>
  );
}

// ─── Alerts ──────────────────────────────────────────────────────────────
// One slim row each, same shape as the card's banners: severity rail +
// small-caps kicker + the detail.

function AlertRow({
  icon: Icon,
  kicker,
  className,
  railClassName,
  flash,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  kicker: string;
  className: string;
  railClassName: string;
  flash?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-stretch border",
        className,
        flash && "presenter-flash",
      )}
    >
      <span className={cn("w-[6px] shrink-0", railClassName)} />
      <div className="flex w-[170px] shrink-0 items-center gap-2 px-4 text-[13px] font-bold uppercase tracking-spec">
        <Icon className="h-[18px] w-[18px] shrink-0" />
        {kicker}
      </div>
      <div className="min-w-0 flex-1 divide-y divide-foreground/10">
        {children}
      </div>
    </div>
  );
}

function AlertLine({
  children,
  aside,
}: {
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline gap-3 py-2 pr-4 text-[18px]">
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {aside && (
        <span className="shrink-0 font-mono text-[14px] tabular-nums opacity-75">
          {aside}
        </span>
      )}
    </div>
  );
}

function Alerts({ slide, flash }: { slide: SlideAircraft; flash: boolean }) {
  const a = slide.aircraft;
  const rows: React.ReactNode[] = [];

  if (slide.status === "grounded") {
    const cause =
      a.groundingCauseType === "defect"
        ? slide.defects.find((d) => d.id === a.groundingCauseId)
        : null;
    const event =
      a.groundingCauseType === "event"
        ? slide.events.find((e) => e.id === a.groundingCauseId)
        : null;
    const wo = cause?.workOrderNumber ?? event?.workOrderNumber ?? null;
    rows.push(
      <AlertRow
        key="grounded"
        icon={ShieldOff}
        kicker="Grounded"
        className="border-sev-red-edge/60 bg-sev-red-bg text-sev-red-fg"
        railClassName="bg-sev-red-edge"
        flash={flash}
      >
        <AlertLine aside={wo ? `WO ${wo}` : null}>
          <span className="font-medium">
            {cause
              ? `Defect: ${cause.title}`
              : event
                ? `Event: ${event.warning}`
                : a.groundingReason?.trim() || "No reason recorded"}
          </span>
        </AlertLine>
      </AlertRow>,
    );
  }

  if (slide.status === "out-of-production") {
    rows.push(
      <AlertRow
        key="oop"
        icon={Ban}
        kicker="Out of prod."
        className="border-foreground/20 bg-foreground/[0.04] text-foreground/85"
        railClassName="bg-foreground/40"
        flash={flash}
      >
        <AlertLine>
          {a.outOfProductionReason?.trim() || "No reason recorded"}
        </AlertLine>
      </AlertRow>,
    );
  }

  if (slide.closeouts.length > 0) {
    rows.push(
      <AlertRow
        key="closeout"
        icon={PlaneTakeoff}
        kicker="Close out"
        className="border-foreground/25 bg-card text-foreground"
        railClassName="bg-foreground"
      >
        {slide.closeouts.map((c) => (
          <AlertLine
            key={c.event.id}
            aside={`Visit ended ${format(c.bookingEndedAt, "dd.MM")}`}
          >
            {c.event.workOrderNumber && (
              <span className="mr-2 font-mono text-[16px] font-semibold">
                WO {c.event.workOrderNumber}
              </span>
            )}
            {c.event.warning}
          </AlertLine>
        ))}
      </AlertRow>,
    );
  }

  if (slide.woReminders.length > 0) {
    rows.push(
      <AlertRow
        key="wo"
        icon={FileClock}
        kicker="WO needed"
        className="border-sev-yellow-edge/50 bg-sev-yellow-bg text-sev-yellow-fg"
        railClassName="bg-sev-yellow-edge"
      >
        {slide.woReminders.map((c) => {
          const id = c.item.kind === "event" ? c.item.event.id : c.item.defect.id;
          const started = c.bookingFrom.getTime() <= Date.now();
          return (
            <AlertLine
              key={id}
              aside={`${started ? "Slot started" : "Slot"} ${format(c.bookingFrom, "dd.MM")}`}
            >
              {c.quoteNumber && (
                <span className="mr-2 font-mono text-[16px] font-semibold">
                  WOQ {c.quoteNumber} →
                </span>
              )}
              {c.title}
            </AlertLine>
          );
        })}
      </AlertRow>,
    );
  }

  if (rows.length === 0) return null;
  return <div className="space-y-2">{rows}</div>;
}

// ─── Ledger: events + defects in one block ───────────────────────────────

// Marker | Item | Status | WO | Date | TTAF | Days | Hours
const LEDGER_COLS =
  "grid-cols-[12px_minmax(0,1fr)_216px_100px_118px_112px_76px_100px] gap-x-3";

const SEV_SQUARE: Record<Severity, string> = {
  green: "bg-sev-green-edge",
  yellow: "bg-sev-yellow-edge",
  red: "bg-sev-red-edge",
  unknown: "bg-foreground/25",
};

// Time-left figures sit in a small tinted tile rather than a full-height
// coloured cell — easier on the eye than a column of blocks.
const SEV_TILE: Record<Severity, string> = {
  green: "bg-sev-green-bg text-sev-green-fg",
  yellow: "bg-sev-yellow-bg text-sev-yellow-fg",
  red: "bg-sev-red-bg text-sev-red-fg font-bold",
  unknown: "text-muted-foreground",
};
const IN_HANGAR_TILE = "bg-foreground/[0.08] text-foreground font-semibold";

function hangarTile(sev: Severity): string {
  if (sev === "red") return SEV_TILE.red;
  if (sev === "unknown") return SEV_TILE.unknown;
  return IN_HANGAR_TILE;
}

const STATUS_PILL = "px-2 py-0.5 text-[12px] font-bold";

function Ledger({
  slide,
  bookingPhases,
  notesByLine,
  newSinceMs,
  flash,
}: {
  slide: SlideAircraft;
  bookingPhases: BookingPhases;
  notesByLine: ReadonlyMap<string, Note[]>;
  newSinceMs: number | null;
  flash: ReadonlySet<string>;
}) {
  const ttaf = slide.aircraft.totalTimeMinutes;
  return (
    <section className="border border-foreground/15 bg-card">
      <ZoneLabel
        count={slide.events.length}
        fresh={slide.fresh.events}
        noun="event"
      />
      {slide.events.length > 0 && (
        <>
          <ColumnHeads
            item="Event"
            date="Due date"
            ttaf="Due TTAF"
            days="Days"
            hours="Hours"
          />
          {slide.events.map((e) => {
            const phase = bookingPhases.events.get(e.id);
            const due = getEventDueView(
              e,
              ttaf,
              phase,
              bookingPhases.eventHangarEntry.get(e.id),
            );
            const ext =
              e.extensionMinutes != null ? e.extensionMinutes / 60 : null;
            const square =
              due.mode === "closeout"
                ? SEV_SQUARE.unknown
                : due.mode === "in_hangar" && due.severity !== "red"
                  ? due.severity === "unknown"
                    ? SEV_SQUARE.unknown
                    : "bg-foreground"
                  : SEV_SQUARE[due.severity];
            const tile = (sev: Severity) =>
              due.mode === "in_hangar" ? hangarTile(sev) : SEV_TILE[sev];
            return (
              <Row key={e.id} flash={flash.has(e.id)}>
                <span className="flex items-center">
                  <span className={cn("h-[12px] w-[12px]", square)} />
                </span>
                <ItemCell
                  text={e.warning}
                  notes={notesByLine.get(e.id)}
                  newSinceMs={newSinceMs}
                  before={
                    isNewSince(e.createdAt, newSinceMs) ? (
                      <NewTag
                        className={SLIDE_NEW_TAG}
                        title="Event added since the last production meeting"
                      />
                    ) : null
                  }
                />
                <span className="flex items-center">
                  <PlanStatusPill
                    status={getEventPlanStatus(e, phase)}
                    className={STATUS_PILL}
                  />
                </span>
                <WoCell wo={e.workOrderNumber} woq={e.quoteNumber} />
                <Num>{formatDate(e.expiryDate)}</Num>
                <span className="flex flex-col items-center justify-center font-mono text-[17px] tabular-nums leading-tight">
                  <span className={cn(ext != null && "font-semibold text-sev-yellow-fg")}>
                    {formatMinutesAsDuration(getEffectiveTimerExpiryMinutes(e))}
                  </span>
                  {ext != null && (
                    <span className="font-sans text-[11px] font-bold uppercase tracking-spec text-sev-yellow-fg">
                      Ext +{ext}h
                    </span>
                  )}
                </span>
                {due.mode === "closeout" ? (
                  <span className="col-span-2 flex items-center justify-center">
                    <span className="border border-foreground/25 px-2 py-0.5 text-[12px] font-bold uppercase tracking-spec text-foreground/70">
                      Close out
                    </span>
                  </span>
                ) : (
                  <>
                    <Tile className={tile(due.daysSeverity)}>
                      {due.daysLeft == null ? "—" : due.daysLeft}
                    </Tile>
                    <Tile className={tile(due.hoursSeverity)}>
                      {formatHoursLeft(due.minutesLeft)}
                    </Tile>
                  </>
                )}
              </Row>
            );
          })}
        </>
      )}

      <ZoneLabel
        count={slide.defects.length}
        fresh={slide.fresh.defects}
        noun="defect"
        divided
      />
      {slide.defects.length > 0 && (
        <>
          <ColumnHeads
            item="Defect"
            date="Reported"
            ttaf="At TTAF"
            days="Days"
            hours="Flown"
          />
          {slide.defects.map((d) => {
            const deferral = getDeferralStatus(d);
            const status = getDefectPlanStatus(d, bookingPhases.defects.get(d.id));
            // A plain deferred defect shows its deferral clock as the status
            // (one tag instead of "Deferred" twice); if it's also in the
            // hangar etc., the clock moves next to the title.
            const tagAsStatus = status === "deferred" && deferral !== "none";
            const age = daysSinceReported(d);
            const flown = minutesSinceReported(d, ttaf);
            return (
              <Row
                key={d.id}
                flash={flash.has(d.id)}
                className={cn(deferral === "overdue" && "bg-sev-red-bg/30")}
              >
                <span />
                <ItemCell
                  text={d.title}
                  notes={notesByLine.get(d.id)}
                  newSinceMs={newSinceMs}
                  before={
                    <>
                      {isNewSince(d.createdAt, newSinceMs) && (
                        <NewTag
                          className={SLIDE_NEW_TAG}
                          title="Defect logged since the last production meeting"
                        />
                      )}
                      {deferral !== "none" && !tagAsStatus && (
                        <DeferralTag defect={d} />
                      )}
                    </>
                  }
                />
                <span className="flex items-center">
                  {tagAsStatus ? (
                    <DeferralTag defect={d} />
                  ) : (
                    <PlanStatusPill status={status} className={STATUS_PILL} />
                  )}
                </span>
                <WoCell wo={d.workOrderNumber} woq={d.quoteNumber} />
                <Num>{formatDate(d.reportedDate)}</Num>
                <Num>{formatMinutesAsDuration(d.reportedTtafMinutes)}</Num>
                <Num muted title="Days since reported">
                  {age == null ? "—" : age}
                </Num>
                <Num muted title="Hours flown since reported">
                  {formatHoursLeft(flown)}
                </Num>
              </Row>
            );
          })}
        </>
      )}
    </section>
  );
}

function ZoneLabel({
  count,
  fresh,
  noun,
  divided = false,
}: {
  count: number;
  // How many of them are NEW since the last production meeting.
  fresh: number;
  noun: string;
  divided?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline gap-2 bg-foreground/[0.04] px-4 py-2 text-[13px] font-bold uppercase tracking-spec text-foreground/80",
        divided && "border-t border-foreground/15",
      )}
    >
      {noun}s
      <span className="font-mono font-semibold normal-case tracking-normal text-muted-foreground">
        {count === 0 ? "· none open" : `· ${count} open`}
      </span>
      {fresh > 0 && (
        <span className="font-mono font-semibold normal-case tracking-normal text-new-fg">
          · {fresh} new
        </span>
      )}
    </div>
  );
}

function ColumnHeads({
  item,
  date,
  ttaf,
  days,
  hours,
}: {
  item: string;
  date: string;
  ttaf: string;
  days: string;
  hours: string;
}) {
  return (
    <div
      className={cn(
        "grid border-t border-foreground/10 px-4 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-spec text-muted-foreground",
        LEDGER_COLS,
      )}
    >
      <span />
      <span>{item}</span>
      <span>Status</span>
      <span>WO</span>
      <span className="text-center">{date}</span>
      <span className="text-center">{ttaf}</span>
      <span className="text-center">{days}</span>
      <span className="text-center">{hours}</span>
    </div>
  );
}

function Row({
  flash,
  className,
  children,
}: {
  flash: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid items-stretch border-t border-foreground/10 px-4",
        LEDGER_COLS,
        className,
        flash && "presenter-flash",
      )}
    >
      {children}
    </div>
  );
}

function ItemCell({
  text,
  notes,
  newSinceMs,
  before,
}: {
  text: string;
  notes: Note[] | undefined;
  newSinceMs: number | null;
  before?: React.ReactNode;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2.5 py-2">
      {before}
      <span className="line-clamp-2 min-w-0 text-[19px] font-medium leading-snug">
        {text}
      </span>
      <LineNotes notes={notes} newSinceMs={newSinceMs} />
    </span>
  );
}

function Num({
  children,
  muted = false,
  title,
}: {
  children: React.ReactNode;
  muted?: boolean;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "flex items-center justify-center font-mono text-[17px] tabular-nums",
        muted && "text-foreground/65",
      )}
    >
      {children}
    </span>
  );
}

function Tile({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  return (
    <span className="flex items-center justify-center">
      <span
        className={cn(
          "min-w-[64px] px-2 py-0.5 text-center font-mono text-[18px] tabular-nums",
          className,
        )}
      >
        {children}
      </span>
    </span>
  );
}

function WoCell({ wo, woq }: { wo: string | null; woq: string | null }) {
  const w = wo?.trim();
  const q = woq?.trim();
  if (w) {
    return (
      <span className="flex min-w-0 items-center truncate font-mono text-[17px] font-bold tabular-nums">
        {w}
      </span>
    );
  }
  if (q) {
    return (
      <span
        className="flex min-w-0 items-center gap-1 truncate font-mono text-[16px] tabular-nums text-muted-foreground"
        title="Work order quote — no WO yet"
      >
        <span className="font-sans text-[11px] font-bold uppercase tracking-spec">
          Q
        </span>
        {q}
      </span>
    );
  }
  return (
    <span className="flex items-center text-[17px] text-muted-foreground/50">—</span>
  );
}

// A count of the notes hanging off this line; the notes themselves are in
// the right-hand column. The raspberry corner marks a NEW note on the line.
function LineNotes({
  notes,
  newSinceMs,
}: {
  notes: Note[] | undefined;
  newSinceMs: number | null;
}) {
  if (!notes || notes.length === 0) return null;
  const anyNew = notes.some((n) => isNewSince(n.createdAt, newSinceMs));
  return (
    <span
      className="relative inline-flex shrink-0 items-center gap-1 border border-note-edge bg-note-fill px-1.5 font-mono text-[14px] font-bold tabular-nums text-note-fg"
      title={notes.map((n) => n.text).join("\n")}
    >
      <StickyNote className="h-3.5 w-3.5" />
      {notes.length}
      {anyNew && (
        <span className="absolute -right-px -top-px h-0 w-0 border-l-[12px] border-t-[12px] border-l-transparent border-t-new-fill" />
      )}
    </span>
  );
}

function DeferralTag({ defect }: { defect: Defect }) {
  const overdue = getDeferralStatus(defect) === "overdue";
  const elapsed = daysSinceDeferred(defect) ?? 0;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 border px-1.5 py-0.5 text-[12px] font-bold uppercase tracking-spec",
        overdue
          ? "border-sev-red-edge bg-sev-red-bg text-sev-red-fg"
          : "border-sev-yellow-edge/70 bg-sev-yellow-bg text-sev-yellow-fg",
      )}
      title={defect.deferralReason ?? undefined}
    >
      {overdue ? (
        <AlertTriangle className="h-3.5 w-3.5" />
      ) : (
        <Clock className="h-3.5 w-3.5" />
      )}
      {overdue
        ? `Overdue ${elapsed}d`
        : `Deferred ${elapsed}/${DEFERRAL_REVIEW_DAYS}d`}
    </span>
  );
}

// ─── Notes ───────────────────────────────────────────────────────────────
// Notes added since the last production meeting first, on the highlighter
// wash; the earlier ones below, quieter. Line notes say which event/defect
// they belong to.

// Ordinary notes shown before "+ N more".
const OTHER_NOTES_SHOWN = 6;

function NotesPanel({
  notes,
  target,
  newSinceMs,
  flash,
}: {
  notes: Note[];
  target: (n: Note) => string | null;
  newSinceMs: number | null;
  flash: ReadonlySet<string>;
}) {
  const fresh = notes.filter((n) => isNewSince(n.createdAt, newSinceMs));
  const other = notes.filter((n) => !isNewSince(n.createdAt, newSinceMs));
  return (
    <section className="border border-foreground/15 bg-card pb-1">
      <div className="flex items-baseline gap-2 bg-foreground/[0.04] px-4 py-2 text-[13px] font-bold uppercase tracking-spec text-foreground/80">
        Notes
        <span className="font-mono font-semibold normal-case tracking-normal text-muted-foreground">
          {notes.length === 0 ? "· none open" : `· ${notes.length} open`}
        </span>
      </div>

      {fresh.length > 0 && (
        <div className="mx-3 mt-3 border border-note-edge/60 bg-note-bg">
          <div className="flex items-center gap-2 border-b border-note-edge/40 bg-note-fill px-3 py-1 text-[12px] font-bold uppercase tracking-spec text-note-fg">
            <NewTag
              className={SLIDE_NEW_TAG}
              title="Notes added since the last production meeting"
            />
            Since the last meeting · {fresh.length}
          </div>
          <div className="divide-y divide-note-edge/30">
            {fresh.map((n) => (
              <NoteItem
                key={n.id}
                note={n}
                target={target(n)}
                flash={flash.has(n.id)}
                big
              />
            ))}
          </div>
        </div>
      )}

      {other.length > 0 && (
        <div className={cn("mx-3", fresh.length > 0 ? "mt-4" : "mt-3")}>
          {fresh.length > 0 && (
            <div className="px-1 pb-1 text-[12px] font-bold uppercase tracking-spec text-muted-foreground">
              Earlier notes · {other.length}
            </div>
          )}
          <div className="divide-y divide-foreground/10 border-y border-foreground/10">
            {other.slice(0, OTHER_NOTES_SHOWN).map((n) => (
              <NoteItem
                key={n.id}
                note={n}
                target={target(n)}
                flash={flash.has(n.id)}
              />
            ))}
          </div>
          {other.length > OTHER_NOTES_SHOWN && (
            <p className="px-1 pt-1.5 text-[12px] font-bold uppercase tracking-spec text-muted-foreground">
              + {other.length - OTHER_NOTES_SHOWN} more
            </p>
          )}
        </div>
      )}

      {notes.length === 0 && (
        <p className="px-4 py-3 text-[16px] italic text-muted-foreground">
          No open notes on this aircraft.
        </p>
      )}
    </section>
  );
}

function NoteItem({
  note,
  target,
  flash,
  big = false,
}: {
  note: Note;
  target: string | null;
  flash: boolean;
  big?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex gap-2.5",
        big ? "px-3 py-2.5 text-note-fg" : "px-1 py-2",
        flash && "presenter-flash",
      )}
    >
      {!big && (
        <span className="mt-[0.55em] h-[7px] w-[7px] shrink-0 bg-note-edge" />
      )}
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "whitespace-pre-wrap break-words leading-snug",
            big
              ? "line-clamp-5 text-[19px] font-medium"
              : "line-clamp-3 text-[16px] text-foreground/90",
          )}
        >
          {note.text}
        </p>
        <p
          className={cn(
            "mt-0.5 flex min-w-0 gap-2 font-mono text-[12px] tabular-nums",
            big ? "text-note-fg/65" : "text-muted-foreground",
          )}
        >
          {target && (
            <span className="min-w-0 truncate font-sans font-semibold">
              on {target}
            </span>
          )}
          <span className="shrink-0">
            {note.createdBy ? `${note.createdBy} · ` : ""}
            {formatDate(note.createdAt)}
          </span>
        </p>
      </div>
    </div>
  );
}
