import { format } from "date-fns";
import {
  Ban,
  Check,
  PlaneTakeoff,
  ShieldAlert,
  ShieldOff,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatHoursLeft } from "@/lib/time";
import { isBookingActive } from "@/services/bookings";
import {
  getEventDueView,
  type BookingPhases,
  type Severity,
} from "@/lib/eventStatus";
import type { MaintenanceEvent } from "@/types";
import type { SlideAircraft } from "./usePresenterData";
import { FitBox } from "./primitives";

// Opening (and closing) slide: one tile per aircraft, in meeting order. Each
// tile answers "anything to talk about here?" at a glance — status, the next
// limit, what's NEW since the last meeting, defects, the next hangar slot.

const STRIPE: Record<Severity, string> = {
  red: "border-l-sev-red-edge",
  yellow: "border-l-sev-yellow-edge",
  green: "border-l-sev-green-edge",
  unknown: "border-l-foreground/25",
};

const SEV_TEXT: Record<Severity, string> = {
  red: "text-sev-red-fg",
  yellow: "text-sev-yellow-fg",
  green: "text-sev-green-fg",
  unknown: "text-muted-foreground",
};

const BOARD_HEIGHT = 884;
const HEADER_H = 64;
const GAP = 20;

function columnsFor(n: number): number {
  if (n <= 4) return Math.max(1, n);
  if (n <= 8) return 4;
  if (n <= 15) return 5;
  if (n <= 24) return 6;
  return 7;
}

type NextDue = {
  event: MaintenanceEvent;
  label: string;
  severity: Severity;
};

// The first-coming limit: hours first (they almost always trip before the
// calendar), dates only when no hour-limited item is open.
function nextDue(slide: SlideAircraft, phases: BookingPhases): NextDue | null {
  let bestHours: (NextDue & { minutes: number }) | null = null;
  let bestDays: (NextDue & { days: number }) | null = null;
  for (const e of slide.events) {
    const due = getEventDueView(
      e,
      slide.aircraft.totalTimeMinutes,
      phases.events.get(e.id),
      phases.eventHangarEntry.get(e.id),
    );
    if (due.mode === "closeout") continue;
    if (
      due.minutesLeft != null &&
      (!bestHours || due.minutesLeft < bestHours.minutes)
    ) {
      bestHours = {
        event: e,
        minutes: due.minutesLeft,
        label: `${formatHoursLeft(due.minutesLeft)} h`,
        severity: due.mode === "in_hangar" ? "unknown" : due.hoursSeverity,
      };
    }
    if (due.daysLeft != null && (!bestDays || due.daysLeft < bestDays.days)) {
      bestDays = {
        event: e,
        days: due.daysLeft,
        label: `${due.daysLeft} d`,
        severity: due.mode === "in_hangar" ? "unknown" : due.daysSeverity,
      };
    }
  }
  return bestHours ?? bestDays ?? null;
}

export default function FleetBoard({
  slides,
  bookingPhases,
  visited,
  sinceLabel,
  onOpen,
}: {
  slides: SlideAircraft[];
  bookingPhases: BookingPhases;
  visited: ReadonlySet<string>;
  // "04.12.2026" — the last production meeting, for the header.
  sinceLabel: string;
  onOpen: (tail: string) => void;
}) {
  const n = slides.length;
  const cols = columnsFor(n);
  const rows = Math.max(1, Math.ceil(n / cols));
  const tileH = Math.min(
    330,
    Math.max(214, (BOARD_HEIGHT - HEADER_H - (rows - 1) * GAP) / rows),
  );

  const airworthy = slides.filter((s) => s.status === "airworthy").length;
  const grounded = slides.filter((s) => s.status === "grounded").length;
  const oop = slides.filter((s) => s.status === "out-of-production").length;
  const newTotal = slides.reduce((sum, s) => sum + s.fresh.total, 0);
  const newTails = slides.filter((s) => s.fresh.total > 0).length;

  return (
    <div className="flex h-full flex-col">
      <div
        className="flex shrink-0 items-end justify-between gap-6 border-b-2 border-foreground/80 pb-3"
        style={{ height: HEADER_H }}
      >
        <div className="flex items-baseline gap-4">
          <h2 className="font-display text-[40px] font-medium leading-none tracking-tight">
            Fleet board
          </h2>
          <p className="text-[22px] text-muted-foreground">
            <b className="text-foreground">{n}</b> aircraft ·{" "}
            <b className="text-sev-green-fg">{airworthy}</b> airworthy
            {grounded > 0 && (
              <>
                {" · "}
                <b className="text-sev-red-fg">{grounded}</b> grounded
              </>
            )}
            {oop > 0 && (
              <>
                {" · "}
                <b className="text-foreground">{oop}</b> out of production
              </>
            )}
          </p>
        </div>
        {newTotal > 0 ? (
          <span className="inline-flex items-center gap-2.5 bg-new-fill px-3 py-1.5 text-[19px] font-bold uppercase tracking-spec text-new-fill-foreground">
            {newTotal} new
            <span className="font-sans normal-case tracking-normal opacity-85">
              on {newTails} aircraft since the meeting {sinceLabel}
            </span>
          </span>
        ) : (
          <span className="text-[19px] text-muted-foreground">
            Nothing new since the meeting {sinceLabel}
          </span>
        )}
      </div>

      <FitBox className="mt-5 min-h-0 flex-1" min={0.6}>
        <div
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gap: GAP,
          }}
        >
          {slides.map((s) => (
            <Tile
              key={s.aircraft.tailNumber}
              slide={s}
              bookingPhases={bookingPhases}
              visited={visited.has(s.aircraft.tailNumber)}
              height={tileH}
              onOpen={() => onOpen(s.aircraft.tailNumber)}
            />
          ))}
        </div>
      </FitBox>
    </div>
  );
}

function Tile({
  slide,
  bookingPhases,
  visited,
  height,
  onOpen,
}: {
  slide: SlideAircraft;
  bookingPhases: BookingPhases;
  visited: boolean;
  height: number;
  onOpen: () => void;
}) {
  const a = slide.aircraft;
  const fresh = slide.fresh.total;
  const due = nextDue(slide, bookingPhases);
  const first = slide.bookings[0];
  const inHangar = first ? isBookingActive(first.booking) : false;
  const nextSlot = first && !inHangar ? first.booking.from.toDate() : null;
  const stripe =
    slide.status === "airworthy"
      ? STRIPE[slide.worst]
      : slide.status === "out-of-production"
        ? "border-l-foreground/40"
        : "border-l-destructive";

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex flex-col border border-foreground/20 border-l-[8px] bg-card text-left transition-colors hover:bg-foreground/[0.03]",
        stripe,
        slide.status === "out-of-production" && "bg-foreground/[0.03]",
      )}
      style={{ minHeight: height }}
    >
      <div className="flex items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <div className="font-mono text-[42px] font-bold leading-none tracking-stamp">
            {a.tailNumber}
          </div>
          <div className="mt-1.5 truncate font-display text-[21px] text-muted-foreground">
            {a.model}
          </div>
        </div>
        {visited && (
          <span
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center bg-foreground text-background"
            title="Covered in this meeting"
          >
            <Check className="h-6 w-6" />
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2 px-5 pt-3">
        {slide.status === "grounded" && (
          <Chip className="border-sev-red-edge bg-sev-red-bg text-sev-red-fg">
            <ShieldOff className="h-[18px] w-[18px]" />
            Grounded
          </Chip>
        )}
        {slide.status === "out-of-production" && (
          <Chip className="border-foreground/25 text-muted-foreground">
            <Ban className="h-[18px] w-[18px]" />
            Out of production
          </Chip>
        )}
        {inHangar && (
          <Chip className="border-accent bg-accent text-accent-foreground">
            <Wrench className="h-[18px] w-[18px]" />
            In hangar
          </Chip>
        )}
        {slide.closeouts.length > 0 && (
          <Chip className="border-foreground bg-foreground text-background">
            <PlaneTakeoff className="h-[18px] w-[18px]" />
            Close out
            {slide.closeouts.length > 1 ? ` · ${slide.closeouts.length}` : ""}
          </Chip>
        )}
      </div>

      <div className="mt-auto px-5 pt-3">
        {due ? (
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-[19px] text-foreground/80">
              <span className="mr-1.5 text-[16px] font-bold uppercase tracking-spec text-muted-foreground">
                Next
              </span>
              {due.event.warning}
            </span>
            <span
              className={cn(
                "shrink-0 font-mono text-[28px] font-bold tabular-nums",
                SEV_TEXT[due.severity],
              )}
            >
              {due.label}
            </span>
          </div>
        ) : (
          <span className="text-[19px] italic text-muted-foreground">
            No open limits
          </span>
        )}
      </div>

      <div className="mt-3 flex min-h-[52px] flex-wrap items-center gap-2 border-t border-foreground/10 px-5 py-2.5">
        {fresh > 0 && (
          <Chip className="border-new-fill bg-new-fill text-new-fill-foreground">
            New · {fresh}
          </Chip>
        )}
        {slide.defects.length > 0 && (
          <Chip className="border-sev-yellow-edge/60 bg-sev-yellow-bg text-sev-yellow-fg">
            <ShieldAlert className="h-[18px] w-[18px]" />
            {slide.defects.length} defect{slide.defects.length === 1 ? "" : "s"}
          </Chip>
        )}
        {nextSlot && (
          <Chip className="border-foreground/25 bg-foreground/[0.05] text-foreground/85">
            Booked {format(nextSlot, "dd.MM")}
          </Chip>
        )}
      </div>
    </button>
  );
}

function Chip({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 border px-2.5 py-1 text-[16px] font-bold uppercase tracking-spec",
        className,
      )}
    >
      {children}
    </span>
  );
}
