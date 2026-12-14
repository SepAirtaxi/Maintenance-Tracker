import type { ReactNode } from "react";
import { format, isSameDay } from "date-fns";
import { Pencil, Repeat as RepeatIcon, StickyNote, Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ENTRY_TYPE_LABEL,
  compareStaff,
  deptEventClock,
  entryClock,
  isAwayAllDay,
} from "@/lib/manpower";
import { weekdaysBetween } from "@/lib/workdays";
import { describeRepeat } from "@/lib/repeat";
import { DanishFlag } from "@/components/calendar/manpowerUi";
import type { DeptEvent, Repeat, Staff, StaffEntry } from "@/types";

// Click on a person entry or a department event → this overview first, with
// an Edit button, like a click on a hangar booking. Editing is one more
// click away so a look never turns into an accidental change.

function describeRange(from: Date, to: Date): string {
  if (isSameDay(from, to)) return format(from, "EEEE d MMMM yyyy");
  const sameYear = from.getFullYear() === to.getFullYear();
  return `${format(from, sameYear ? "EEE d MMM" : "EEE d MMM yyyy")} – ${format(to, "EEE d MMM yyyy")}`;
}

function workdayCount(from: Date, to: Date): string | null {
  if (isSameDay(from, to)) return null;
  const n = weekdaysBetween(from, to).length;
  return `${n} working day${n === 1 ? "" : "s"}`;
}

function Box({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="border border-foreground/15 bg-card px-3 py-2">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="mt-0.5 text-sm">{children}</div>
    </div>
  );
}

function AddedBy({ initials, at }: { initials: string; at: { toDate: () => Date } | null }) {
  if (!initials && !at) return null;
  return (
    <p className="text-[11px] text-muted-foreground">
      Added{initials ? ` by ${initials}` : ""}
      {at ? ` · ${format(at.toDate(), "dd.MM.yyyy HH:mm")}` : ""}
    </p>
  );
}

// A date of a repeating series offers both: change just this date, or the
// whole series (like Outlook's "just this one / the entire series").
function Footer({
  readOnly,
  inSeries,
  onClose,
  onEdit,
}: {
  readOnly: boolean;
  inSeries: boolean;
  onClose: () => void;
  onEdit: (whole: boolean) => void;
}) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onClose}>
        Close
      </Button>
      {!readOnly &&
        (inSeries ? (
          <>
            <Button type="button" variant="outline" onClick={() => onEdit(true)}>
              <RepeatIcon className="h-4 w-4" />
              Edit the series
            </Button>
            <Button type="button" onClick={() => onEdit(false)}>
              <Pencil className="h-4 w-4" />
              Edit this one
            </Button>
          </>
        ) : (
          <Button type="button" onClick={() => onEdit(false)}>
            <Pencil className="h-4 w-4" />
            Edit
          </Button>
        ))}
    </DialogFooter>
  );
}

function RepeatBox({ item }: { item: { repeat: Repeat | null; from: { toDate: () => Date } } }) {
  if (!item.repeat) return null;
  return (
    <Box label="Repeats" icon={<RepeatIcon className="h-3 w-3" />}>
      {describeRepeat(item.repeat, item.from.toDate())}
    </Box>
  );
}

// ─── Person entry ──────────────────────────────────────────────────────────

export function PersonEntryViewDialog({
  entry,
  person,
  readOnly,
  onClose,
  onEdit,
}: {
  entry: StaffEntry | null;
  person: Staff | null;
  readOnly: boolean;
  onClose: () => void;
  onEdit: (whole: boolean) => void;
}) {
  if (!entry) return null;
  const from = entry.from.toDate();
  const to = entry.to.toDate();
  const birthday = entry.type === "birthday";
  const clock = entryClock(entry);
  const what = entry.type === "other" ? entry.text || "Note" : ENTRY_TYPE_LABEL[entry.type];
  const note = entry.type === "other" ? null : entry.text;
  const awayAllDay = isAwayAllDay(entry);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-baseline gap-2">
            {person ? (
              <>
                <span className="font-mono text-base font-bold tracking-stamp">{person.initials}</span>
                <span>{person.name}</span>
              </>
            ) : (
              <span>Someone no longer on the list</span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          <div
            className={cn(
              "flex items-center gap-2 border px-3 py-2 text-sm font-medium",
              entry.type === "holiday"
                ? "border-off-edge bg-off-bg text-off-fg"
                : awayAllDay
                  ? "border-away-edge bg-away-bg text-away-fg"
                  : "border-atwork-edge bg-atwork-bg text-atwork-fg",
            )}
          >
            {birthday && <DanishFlag className="h-[0.8em]" />}
            <span>{what}</span>
            {clock && (
              <span className="font-mono text-xs">
                {entry.type === "late" ? `in at ${clock}` : entry.type === "early" ? `leaves at ${clock}` : clock}
              </span>
            )}
            <span className="ml-auto text-[10px] font-bold uppercase tracking-spec opacity-80">
              {awayAllDay ? "Away" : "At work"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Box label="When">
              <span className="font-mono tabular-nums">
                {birthday ? format(from, "d MMMM") : describeRange(from, to)}
              </span>
            </Box>
            <Box label={birthday ? "Repeats" : "Length"}>
              {birthday
                ? "Every year"
                : workdayCount(from, to) ?? (clock ? "Part of the day" : "1 day")}
            </Box>
          </div>

          <RepeatBox item={entry} />

          {note && (
            <Box label="Note" icon={<StickyNote className="h-3 w-3" />}>
              <span className="whitespace-pre-wrap">{note}</span>
            </Box>
          )}

          <AddedBy initials={entry.createdBy} at={entry.createdAt} />
        </div>

        <Footer readOnly={readOnly} inSeries={!!entry.seriesId} onClose={onClose} onEdit={onEdit} />
      </DialogContent>
    </Dialog>
  );
}

// ─── Department event ──────────────────────────────────────────────────────

export function DeptEventViewDialog({
  event,
  staff,
  readOnly,
  onClose,
  onEdit,
}: {
  event: DeptEvent | null;
  staff: Staff[];
  readOnly: boolean;
  onClose: () => void;
  onEdit: (whole: boolean) => void;
}) {
  if (!event) return null;
  const from = event.from.toDate();
  const to = event.to.toDate();
  const clock = deptEventClock(event);
  const byId = new Map(staff.map((s) => [s.id, s]));
  const people = event.attendeeIds
    .map((id) => byId.get(id))
    .filter((s): s is Staff => !!s)
    .sort(compareStaff);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-baseline gap-2">
            <span>{event.title}</span>
            <span className="text-sm font-normal text-muted-foreground">· Department event</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          <div className="border border-dept-edge bg-dept-bg px-3 py-2 text-sm text-dept-fg">
            <div className="font-mono tabular-nums">{describeRange(from, to)}</div>
            <div className="text-xs opacity-80">
              {clock ? clock : "All day"}
              {workdayCount(from, to) ? ` · ${workdayCount(from, to)}` : ""}
            </div>
          </div>

          <Box label="Who's involved" icon={<Users className="h-3 w-3" />}>
            {people.length === 0 ? (
              <span className="italic text-muted-foreground">Not specified.</span>
            ) : (
              <span className="flex flex-wrap gap-x-4 gap-y-1">
                {people.map((s) => (
                  <span key={s.id} className="inline-flex items-baseline gap-1.5">
                    <span className="font-mono text-xs font-bold">{s.initials}</span>
                    <span>{s.name}</span>
                  </span>
                ))}
              </span>
            )}
          </Box>

          <RepeatBox item={event} />

          <AddedBy initials={event.createdBy} at={event.createdAt} />
        </div>

        <Footer readOnly={readOnly} inSeries={!!event.seriesId} onClose={onClose} onEdit={onEdit} />
      </DialogContent>
    </Dialog>
  );
}
