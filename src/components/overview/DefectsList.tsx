import { AlertTriangle, Check, Clock, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { formatHoursLeft, formatMinutesAsDuration } from "@/lib/time";
import {
  DEFERRAL_REVIEW_DAYS,
  daysSinceDeferred,
  daysSinceReported,
  minutesSinceReported,
  getDefectPlanStatus,
  getDeferralStatus,
  type DeferralStatus,
  type BookingPhase,
} from "@/lib/eventStatus";
import WorkOrderCell from "@/components/overview/WorkOrderCell";
import PlanStatusPill from "@/components/overview/PlanStatusPill";
import { EVENTS_GRID_COLS } from "@/components/overview/EventRow";
import { updateDefect } from "@/services/defects";
import { isNewSince } from "@/lib/newSinceMeeting";
import type { Defect, Note } from "@/types";
import FullTextTitle from "./FullTextTitle";
import { LineNoteButton } from "./NoteMarkers";
import { NewTag } from "./NewTag";
import { CrewButton, CrewTag, type CrewChip } from "./CrewMarks";

// Share the events grid template so the Status column lines up vertically
// across event and defect rows on the same aircraft card.
const DEFECTS_GRID_COLS = EVENTS_GRID_COLS;

type Props = {
  defects: Defect[];
  // Aircraft's current TTAF — drives the "hours since reported" column.
  currentTtafMinutes: number | null;
  // defectId → where it stands against its linked hangar bookings.
  bookingPhases: ReadonlyMap<string, BookingPhase>;
  // defectId → open notes on that defect, newest first.
  notesByDefect: ReadonlyMap<string, Note[]>;
  // NEW cut-off (last production meeting); null = no NEW markers.
  newSinceMs: number | null;
  // defectId → people on the hangar visit(s) it's booked into.
  crewByDefect?: ReadonlyMap<string, CrewChip[]>;
  readOnly?: boolean;
  // Members with a people list: change the crew from here.
  onCrew?: (defect: Defect) => void;
  onOpenNotes: (defect: Defect) => void;
  onEdit: (defect: Defect) => void;
  onDelete: (defect: Defect) => void;
  onResolve: (defect: Defect) => void;
  onDefer: (defect: Defect) => void;
  onViewDeferralHistory: (defect: Defect) => void;
};

function DeferralPill({
  status,
  defect,
  onClick,
}: {
  status: DeferralStatus;
  defect: Defect;
  onClick: () => void;
}) {
  if (status === "none") return null;
  const elapsed = daysSinceDeferred(defect) ?? 0;
  const overdue = status === "overdue";
  const reasonHint = defect.deferralReason
    ? ` — ${defect.deferralReason}`
    : "";
  const title = overdue
    ? `Deferral OVERDUE: ${elapsed}d elapsed (limit ${DEFERRAL_REVIEW_DAYS}d). CAMO follow-up required.${reasonHint}`
    : `Deferred ${elapsed}d ago (review at ${DEFERRAL_REVIEW_DAYS}d).${reasonHint}`;
  const labelText = overdue
    ? `OVERDUE ${elapsed}d`
    : `Deferred ${elapsed}/${DEFERRAL_REVIEW_DAYS}d`;
  const className = cn(
    "shrink-0 inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-spec",
    overdue
      ? "border-sev-red-edge bg-sev-red-bg text-sev-red-fg animate-pulse"
      : "border-sev-yellow-edge/70 bg-sev-yellow-bg text-sev-yellow-fg",
  );

  return (
    <button
      type="button"
      onClick={onClick}
      title={`${title} · click to see deferral history`}
      className={cn(className, "transition-colors hover:brightness-95")}
    >
      {overdue ? (
        <AlertTriangle className="h-3 w-3" />
      ) : (
        <Clock className="h-3 w-3" />
      )}
      {labelText}
    </button>
  );
}

export default function DefectsList({
  defects,
  currentTtafMinutes,
  bookingPhases,
  notesByDefect,
  newSinceMs,
  crewByDefect,
  readOnly = false,
  onCrew,
  onOpenNotes,
  onEdit,
  onDelete,
  onResolve,
  onDefer,
  onViewDeferralHistory,
}: Props) {
  if (defects.length === 0) return null;

  return (
    <div className="bg-sev-yellow-bg/15">
      {/* Section break — small-caps zone marker between events and defects */}
      <div className="border-t border-foreground/20 bg-sev-yellow-bg/40 px-3 py-0.5">
        <span className="label-eyebrow-strong text-sev-yellow-fg">
          Defects · {defects.length} open
        </span>
      </div>
      {/* Column header — mirrors the events header: the Due-at / Time-left
          compartments become Reported / Since reported for defects, which
          have no limit to count down to, only an age to count up. */}
      <div className="border-b border-foreground/10">
        <div
          className={cn(
            "grid items-end px-3 pt-1 text-[9px] uppercase tracking-spec text-muted-foreground/70",
            DEFECTS_GRID_COLS,
          )}
        >
          <span />
          <span />
          <span />
          <span />
          <span className="border-l border-foreground/15 col-span-2 text-center py-0.5 font-semibold text-foreground/60">
            Reported
          </span>
          <span className="border-l border-foreground/15 col-span-2 text-center py-0.5 font-semibold text-foreground/60">
            Since reported
          </span>
          <span />
        </div>
        <div
          className={cn(
            "grid items-end px-3 pb-1 text-[9px] font-semibold uppercase tracking-spec text-muted-foreground",
            DEFECTS_GRID_COLS,
          )}
        >
          <span className="px-1">WOQ</span>
          <span className="px-1">WO</span>
          <span className="pl-3.5">Defect</span>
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
      {defects.map((d) => {
        const planStatus = getDefectPlanStatus(d, bookingPhases.get(d.id));
        const deferralStatus = getDeferralStatus(d);
        const ageDays = daysSinceReported(d);
        const flownMinutes = minutesSinceReported(d, currentTtafMinutes);
        return (
          <div
            key={d.id}
            className={cn(
              "grid items-center gap-0 px-3 py-1 border-t border-foreground/10 text-xs hover:bg-foreground/[0.025]",
              DEFECTS_GRID_COLS,
              deferralStatus === "overdue" &&
                "bg-sev-red-bg/30 hover:bg-sev-red-bg/40",
            )}
          >
            <div className="pr-2">
              <WorkOrderCell
                value={d.quoteNumber}
                readOnly={readOnly}
                onSave={(woq) =>
                  updateDefect(d.id, { quoteNumber: woq })
                }
                placeholder="WOQ number"
                editTitle="Click to edit work order quote number"
              />
            </div>
            <div className="pr-2">
              <WorkOrderCell
                value={d.workOrderNumber}
                readOnly={readOnly}
                onSave={(wo) => updateDefect(d.id, { workOrderNumber: wo })}
              />
            </div>
            <div className="flex items-center gap-2 min-w-0 pl-3.5 pr-2">
              {isNewSince(d.createdAt, newSinceMs) && (
                <NewTag title="Defect logged since the last production meeting" />
              )}
              <DeferralPill
                status={deferralStatus}
                defect={d}
                onClick={() => onViewDeferralHistory(d)}
              />
              <FullTextTitle text={d.title} />
              <CrewTag crew={crewByDefect?.get(d.id)} />
            </div>
            <div className="pr-2">
              <PlanStatusPill status={planStatus} />
            </div>
            <div className="border-l border-foreground/15 px-2 py-0.5 text-center font-mono text-[11px] tabular-nums">
              {formatDate(d.reportedDate)}
            </div>
            <div className="border-l border-foreground/15 px-2 py-0.5 text-center font-mono text-[11px] tabular-nums">
              {formatMinutesAsDuration(d.reportedTtafMinutes)}
            </div>
            {/* Since-reported cells — the defect's age, counting up. Kept
                neutral (no severity tint): age alone isn't a limit, the
                deferral pill carries the 30-day review clock. */}
            <div
              className="border-l border-foreground/15 px-1 py-0.5 text-center font-mono text-[11px] tabular-nums text-foreground/75"
              title={
                ageDays == null
                  ? "Days since reported — unavailable (reported date is in the future)"
                  : `${ageDays} day${ageDays === 1 ? "" : "s"} since reported (${formatDate(d.reportedDate)})`
              }
            >
              {ageDays == null ? "—" : ageDays}
            </div>
            <div
              className="border-l border-r border-foreground/15 px-1 py-0.5 text-center font-mono text-[11px] tabular-nums text-foreground/75"
              title={
                flownMinutes == null
                  ? currentTtafMinutes == null
                    ? "Hours flown since reported — aircraft TTAF unknown"
                    : "Hours flown since reported — current TTAF is below the reported TTAF"
                  : `${formatHoursLeft(flownMinutes)} flown since reported at TTAF ${formatMinutesAsDuration(d.reportedTtafMinutes)}`
              }
            >
              {formatHoursLeft(flownMinutes)}
            </div>
            <div className="flex items-center justify-end gap-px pl-2">
              <LineNoteButton
                notes={notesByDefect.get(d.id) ?? []}
                newSinceMs={newSinceMs}
                readOnly={readOnly}
                onClick={() => onOpenNotes(d)}
              />
              {!readOnly && (
                <>
                  {onCrew && (
                    <CrewButton crew={crewByDefect?.get(d.id)} onClick={() => onCrew(d)} />
                  )}
                  <button
                    type="button"
                    onClick={() => onDefer(d)}
                    title={
                      deferralStatus === "none"
                        ? "Defer defect (start 30-day review)"
                        : "Manage deferral"
                    }
                    className={cn(
                      "inline-flex h-6 w-6 items-center justify-center border border-transparent transition-colors hover:border-foreground/20 hover:bg-foreground/[0.06]",
                      deferralStatus !== "none" &&
                        "text-sev-yellow-fg hover:bg-sev-yellow-bg/60",
                    )}
                  >
                    <Clock className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolve(d)}
                    title="Resolve defect"
                    className="inline-flex h-6 w-6 items-center justify-center border border-transparent text-sev-green-fg transition-colors hover:border-sev-green-edge/40 hover:bg-sev-green-bg/60"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onEdit(d)}
                    title="Edit defect"
                    className="inline-flex h-6 w-6 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:border-foreground/20 hover:bg-foreground/[0.06] hover:text-foreground"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(d)}
                    title="Delete defect"
                    className="inline-flex h-6 w-6 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:border-sev-red-edge/40 hover:bg-sev-red-bg/60 hover:text-sev-red-fg"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
