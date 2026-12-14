import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import { TimeInput } from "@/components/ui/time-input";
import { dayKey, followFirstDay, keyToDate } from "@/lib/workdays";
import { groupByTeam, onListBetween } from "@/lib/manpower";
import {
  createDeptEvent,
  deleteDeptEvent,
  detachDeptEventOccurrence,
  skipDeptEventOccurrence,
  updateDeptEvent,
} from "@/services/deptEvents";
import { occurrenceRange, type RepeatInput } from "@/lib/repeat";
import RepeatField from "@/components/calendar/RepeatField";
import { ChoiceChip } from "@/components/calendar/manpowerUi";
import type { DeptEvent, Staff } from "@/types";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: Staff[];
  // Edit mode: the event (for a repeating one, the stored series).
  event: DeptEvent | null;
  // Editing one date of a series ("just this one"): that date's key.
  occurrenceKey?: string | null;
  // Create mode: the clicked day (a time if clicked in the Day view), or
  // null from "+ New" — then the day starts empty.
  prefillDay: Date | null;
};

const QUICK_TITLES = ["Meeting", "Audit", "Visit"];

function hm(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export default function DeptEventDialog({
  open,
  onOpenChange,
  staff,
  event,
  occurrenceKey = null,
  prefillDay,
}: Props) {
  const isEdit = event !== null;
  // A repeating event is edited either as a whole series or one date of it.
  const oneOfSeries = !!event?.repeat && !!occurrenceKey;
  const wholeSeries = !!event?.repeat && !occurrenceKey;
  const [repeat, setRepeat] = useState<RepeatInput | null>(null);
  const [title, setTitle] = useState("");
  const [fromKey, setFromKey] = useState("");
  const [toKey, setToKey] = useState("");
  const [showTimes, setShowTimes] = useState(false);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [showPeople, setShowPeople] = useState(false);
  const [attendeeIds, setAttendeeIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastFrom = useRef("");

  const changeFrom = (next: string) => {
    setFromKey(next);
    if (!next) return;
    const prev = lastFrom.current;
    lastFrom.current = next;
    setToKey((to) => followFirstDay(prev, next, to));
  };

  useEffect(() => {
    if (!open) return;
    if (event) {
      setTitle(event.title);
      const range =
        event.repeat && occurrenceKey
          ? occurrenceRange(event, occurrenceKey)
          : { from: event.from.toDate(), to: event.to.toDate() };
      setFromKey(dayKey(range.from));
      setToKey(dayKey(range.to));
      setRepeat(
        event.repeat && !occurrenceKey
          ? {
              everyWeeks: event.repeat.everyWeeks,
              weekdays: event.repeat.weekdays,
              until: event.repeat.until ? event.repeat.until.toDate() : null,
              skip: event.repeat.skip,
            }
          : null,
      );
      setStartTime(event.startTime ?? "");
      setEndTime(event.endTime ?? "");
      setShowTimes(!!(event.startTime || event.endTime));
      setAttendeeIds(event.attendeeIds);
      setShowPeople(event.attendeeIds.length > 0);
      lastFrom.current = dayKey(range.from);
    } else {
      const d = prefillDay;
      setTitle("");
      setFromKey(d ? dayKey(d) : "");
      setToKey(d ? dayKey(d) : "");
      lastFrom.current = d ? dayKey(d) : "";
      const timed = !!d && (d.getHours() !== 0 || d.getMinutes() !== 0);
      setShowTimes(timed);
      setStartTime(d && timed ? hm(d) : "");
      setEndTime(d && timed ? hm(new Date(d.getTime() + 3_600_000)) : "");
      setAttendeeIds([]);
      setShowPeople(false);
      setRepeat(null);
    }
    setSaving(false);
    setConfirmDelete(false);
    setError(null);
  }, [open, event, occurrenceKey, prefillDay]);

  const singleDay = !!fromKey && (!toKey || fromKey === toKey);

  const groups = useMemo(() => {
    const first = fromKey || dayKey(new Date());
    const f = keyToDate(first).getTime();
    const t = keyToDate(toKey || first).getTime() + 86_400_000;
    return groupByTeam(staff.filter((s) => attendeeIds.includes(s.id) || onListBetween(s, f, t)));
  }, [staff, fromKey, toKey, attendeeIds]);

  const toggle = (id: string) =>
    setAttendeeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!fromKey) {
      setError("Pick the day.");
      return;
    }
    setSaving(true);
    const input = {
      title,
      from: keyToDate(fromKey),
      to: keyToDate(toKey || fromKey),
      startTime: showTimes && singleDay ? startTime || null : null,
      endTime: showTimes && singleDay ? endTime || null : null,
      attendeeIds: showPeople ? attendeeIds : [],
      repeat: oneOfSeries ? null : repeat,
    };
    try {
      if (oneOfSeries && event && occurrenceKey) {
        await detachDeptEventOccurrence(event.id, occurrenceKey, input);
      } else if (isEdit && event) await updateDeptEvent(event.id, input);
      else await createDeptEvent(input);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!event) return;
    setSaving(true);
    try {
      if (oneOfSeries && occurrenceKey) await skipDeptEventOccurrence(event.id, occurrenceKey);
      else await deleteDeptEvent(event.id);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete.");
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} className="min-w-0">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Department event" : "New department event"}</DialogTitle>
            <DialogDescription>
              {oneOfSeries
                ? "Just this one — the rest of the series stays as it is."
                : wholeSeries
                  ? "The whole series — the day is its first time."
                  : "Audits, meetings, visits — anything the department should see."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="deptTitle">What</Label>
              <Input
                id="deptTitle"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. CAA audit"
                autoFocus={!isEdit}
                required
              />
              {!isEdit && (
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TITLES.map((t) => (
                    <ChoiceChip key={t} selected={title === t} onClick={() => setTitle(t)}>
                      {t}
                    </ChoiceChip>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="deptFrom">Day</Label>
                <DateInput id="deptFrom" value={fromKey} onChange={changeFrom} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="deptTo">Last day</Label>
                <DateInput id="deptTo" value={toKey} min={fromKey || undefined} onChange={setToKey} />
              </div>
            </div>

            {showTimes ? (
              singleDay ? (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>From</Label>
                    <TimeInput value={startTime} onChange={setStartTime} aria-label="From" />
                  </div>
                  <div className="space-y-2">
                    <Label>To (optional)</Label>
                    <TimeInput value={endTime} onChange={setEndTime} aria-label="To" />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Times only fit a single day — this covers several, so it's whole days.
                </p>
              )
            ) : (
              <button
                type="button"
                onClick={() => setShowTimes(true)}
                className="block text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                + Add times
              </button>
            )}

            {!oneOfSeries && (
              <RepeatField
                value={repeat}
                onChange={setRepeat}
                firstDay={fromKey ? keyToDate(fromKey) : null}
                singleDay={singleDay}
              />
            )}

            {showPeople ? (
              <div className="space-y-2">
                <Label>Who's involved (optional)</Label>
                <div className="space-y-2">
                  {groups.map((g) => (
                    <div key={g.team} className="flex flex-wrap items-center gap-1.5">
                      <span className="w-24 shrink-0 truncate text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
                        {g.team}
                      </span>
                      {g.people.map((p) => (
                        <ChoiceChip
                          key={p.id}
                          selected={attendeeIds.includes(p.id)}
                          onClick={() => toggle(p.id)}
                          title={p.name}
                        >
                          <span className="font-mono font-bold">{p.initials}</span>
                        </ChoiceChip>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              staff.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPeople(true)}
                  className="block text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                  + Who's involved
                </button>
              )
            )}

            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
          </div>

          <DialogFooter className="flex sm:items-center sm:justify-between">
            <div>
              {isEdit &&
                (confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-destructive">
                      {oneOfSeries ? "Delete just this one?" : wholeSeries ? "Delete the whole series?" : "Delete?"}
                    </span>
                    <Button type="button" variant="destructive" size="sm" onClick={onDelete} disabled={saving}>
                      Yes, delete
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmDelete(true)}
                    className="text-destructive hover:text-destructive"
                  >
                    Delete
                  </Button>
                ))}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
