import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { addDays, format, isSameDay, startOfDay } from "date-fns";
import { Plane } from "lucide-react";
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
import { cn } from "@/lib/utils";
import { dayKey, followFirstDay, keyToDate, weekdaysBetween } from "@/lib/workdays";
import {
  ENTRY_TYPE_AWAY,
  ENTRY_TYPE_LABEL,
  addCrewDays,
  bookingWorkdayKeys,
  groupByTeam,
  onListBetween,
} from "@/lib/manpower";
import { buildBookingGroups } from "@/lib/bookingDisplay";
import {
  createStaffEntry,
  deleteStaffEntry,
  detachStaffEntryOccurrence,
  skipStaffEntryOccurrence,
  updateStaffEntry,
} from "@/services/staffEntries";
import { occurrenceRange, type RepeatInput } from "@/lib/repeat";
import RepeatField from "@/components/calendar/RepeatField";
import { setBookingCrew } from "@/services/bookings";
import { ChoiceChip, DanishFlag } from "@/components/calendar/manpowerUi";
import type {
  Booking,
  Defect,
  MaintenanceEvent,
  Staff,
  StaffEntry,
  StaffEntryType,
} from "@/types";

// `from: null` (the "+ New" path) = nothing assumed: the dialog opens with
// the day fields first and empty.
export type PersonEntryPrefill = {
  staffId: string | null;
  from: Date | null;
  to: Date | null;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: Staff[];
  bookings: Booking[];
  events: MaintenanceEvent[];
  defects: Defect[];
  // Edit mode: the entry (for a repeating one, the stored series). Create
  // mode: null + prefill.
  entry: StaffEntry | null;
  // Editing one date of a series ("just this one"): that date's key.
  occurrenceKey?: string | null;
  prefill: PersonEntryPrefill | null;
};

const SHORTCUTS: StaffEntryType[] = [
  "holiday",
  "sick",
  "course",
  "wfh",
  "late",
  "early",
  "aog",
  "birthday",
  "other",
];

type Choice = { kind: "entry"; type: StaffEntryType } | { kind: "aircraft"; bookingId: string };

function describeDays(fromKey: string, toKey: string): string {
  if (!fromKey) return "";
  const f = keyToDate(fromKey);
  const t = toKey ? keyToDate(toKey) : f;
  if (isSameDay(f, t)) return format(f, "EEEE d MMMM yyyy");
  return `${format(f, "EEE d MMM")} – ${format(t, "EEE d MMM yyyy")}`;
}

export default function PersonEntryDialog({
  open,
  onOpenChange,
  staff,
  bookings,
  events,
  defects,
  entry,
  occurrenceKey = null,
  prefill,
}: Props) {
  const isEdit = entry !== null;
  // A repeating entry is edited either as a whole series or one date of it.
  const oneOfSeries = !!entry?.repeat && !!occurrenceKey;
  const wholeSeries = !!entry?.repeat && !occurrenceKey;
  const [repeat, setRepeat] = useState<RepeatInput | null>(null);
  const [staffId, setStaffId] = useState("");
  const [fromKey, setFromKey] = useState("");
  const [toKey, setToKey] = useState("");
  const [editDays, setEditDays] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [text, setText] = useState("");
  const [away, setAway] = useState(true);
  const [showTimes, setShowTimes] = useState(false);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The last complete first day, so the last day can follow it (the field
  // reports "" while a date is half typed).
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
    if (entry) {
      setStaffId(entry.staffId);
      const range =
        entry.repeat && occurrenceKey
          ? occurrenceRange(entry, occurrenceKey)
          : { from: entry.from.toDate(), to: entry.to.toDate() };
      setFromKey(dayKey(range.from));
      setToKey(dayKey(range.to));
      lastFrom.current = dayKey(range.from);
      setRepeat(
        entry.repeat && !occurrenceKey
          ? {
              everyWeeks: entry.repeat.everyWeeks,
              weekdays: entry.repeat.weekdays,
              until: entry.repeat.until ? entry.repeat.until.toDate() : null,
              skip: entry.repeat.skip,
            }
          : null,
      );
      setChoice({ kind: "entry", type: entry.type });
      setText(entry.text ?? "");
      setAway(entry.away);
      setStartTime(entry.startTime ?? "");
      setEndTime(entry.endTime ?? "");
      setShowTimes(
        (entry.type === "course" || entry.type === "other") &&
          !!(entry.startTime || entry.endTime),
      );
    } else {
      setStaffId(prefill?.staffId ?? "");
      const f = prefill?.from ?? null;
      setFromKey(f ? dayKey(f) : "");
      setToKey(f ? dayKey(prefill?.to ?? f) : "");
      lastFrom.current = f ? dayKey(f) : "";
      setChoice(null);
      setRepeat(null);
      setText("");
      setAway(true);
      setStartTime("");
      setEndTime("");
      setShowTimes(false);
    }
    // Nothing prefilled → ask for the days first.
    setEditDays(!entry && !prefill?.from);
    setSaving(false);
    setConfirmDelete(false);
    setError(null);
  }, [open, entry, occurrenceKey, prefill]);

  const person = staff.find((s) => s.id === staffId) ?? null;
  const fromDate = fromKey ? keyToDate(fromKey) : null;
  const toDate = toKey ? keyToDate(toKey) : fromDate;
  const singleDay = !!fromDate && !!toDate && isSameDay(fromDate, toDate);

  // People to pick from (create mode without a prefilled person): those on
  // the list on these days (today until days are picked), grouped by team.
  const pickerGroups = useMemo(() => {
    const startMs = (fromDate ?? startOfDay(new Date())).getTime();
    const endMs = (toDate ?? fromDate ?? startOfDay(new Date())).getTime() + 86_400_000;
    return groupByTeam(
      staff.filter((s) => s.id === staffId || onListBetween(s, startMs, endMs)),
    );
  }, [staff, staffId, fromKey, toKey]);

  // Hangar visits on these days the person could be put on (aircraft techs,
  // create mode only).
  const dayKeys = useMemo(
    () => (fromDate && toDate ? weekdaysBetween(fromDate, toDate).map(dayKey) : []),
    [fromKey, toKey],
  );
  const aircraftOptions = useMemo(() => {
    if (isEdit || !person?.aircraftTech || dayKeys.length === 0) return [];
    return bookings
      .filter((b) => {
        const keys = bookingWorkdayKeys(b);
        return dayKeys.some((k) => keys.includes(k));
      })
      .sort((a, b) => a.tailNumber.localeCompare(b.tailNumber));
  }, [isEdit, person, bookings, dayKeys]);

  const describeBooking = (b: Booking): string => {
    const linkedEvents = b.eventIds
      .map((id) => events.find((e) => e.id === id))
      .filter((e): e is MaintenanceEvent => !!e);
    const linkedDefects = b.defectIds
      .map((id) => defects.find((d) => d.id === id))
      .filter((d): d is Defect => !!d);
    const groups = buildBookingGroups(linkedEvents, linkedDefects, b);
    const wo = groups.map((g) => g.wo).find(Boolean);
    return wo ? `WO ${wo}` : b.notes?.trim() || "";
  };

  const pickEntry = (type: StaffEntryType) => {
    setChoice({ kind: "entry", type });
    setAway(ENTRY_TYPE_AWAY[type]);
    if (type !== "course" && type !== "other") setShowTimes(false);
    if (type === "late" && !endTime) setEndTime("10:00");
    if (type === "early" && !startTime) setStartTime("13:00");
    if (type === "birthday") setRepeat(null);
    // AOG duty is a weekend rota: Friday to Monday, every other week.
    if (type === "aog" && !isEdit) {
      if (!repeat) setRepeat({ everyWeeks: 2, weekdays: [], until: null, skip: [] });
      if (fromKey && (!toKey || toKey === fromKey) && keyToDate(fromKey).getDay() === 5) {
        setToKey(dayKey(addDays(keyToDate(fromKey), 3)));
      }
    }
  };

  const chosenType = choice?.kind === "entry" ? choice.type : null;
  const chosenBooking =
    choice?.kind === "aircraft" ? bookings.find((b) => b.id === choice.bookingId) ?? null : null;
  const alreadyWhole =
    !!chosenBooking && chosenBooking.crew.some((c) => c.staffId === staffId && c.days === null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!person) {
      setError("Pick a person.");
      return;
    }
    if (!fromDate || !toDate) {
      setError("Pick the days.");
      return;
    }
    if (toDate < fromDate) {
      setError("The last day can't be before the first day.");
      return;
    }
    if (!choice) {
      setError("Pick what's happening.");
      return;
    }
    setSaving(true);
    try {
      if (choice.kind === "aircraft") {
        if (!chosenBooking) throw new Error("That booking no longer exists.");
        if (!alreadyWhole) {
          await setBookingCrew(chosenBooking.id, addCrewDays(chosenBooking, person.id, dayKeys));
        }
      } else {
        const type = choice.type;
        const timesAllowed = singleDay && (type === "late" || type === "early" || showTimes);
        const input = {
          staffId: person.id,
          type,
          text: text || null,
          away,
          from: fromDate,
          to: toDate,
          startTime: timesAllowed && type !== "late" ? startTime || null : null,
          endTime: timesAllowed && type !== "early" ? endTime || null : null,
          repeat: type === "birthday" || oneOfSeries ? null : repeat,
        };
        if (oneOfSeries && entry && occurrenceKey) {
          await detachStaffEntryOccurrence(entry.id, occurrenceKey, input);
        } else if (isEdit && entry) await updateStaffEntry(entry.id, input);
        else await createStaffEntry(input);
      }
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!entry) return;
    setSaving(true);
    try {
      if (oneOfSeries && occurrenceKey) await skipStaffEntryOccurrence(entry.id, occurrenceKey);
      else await deleteStaffEntry(entry.id);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete.");
      setSaving(false);
    }
  };

  // Editing shows the picker too: a swap ("Andreas takes this weekend") is
  // just a different person on the same entry.
  const showPersonPicker = isEdit || !prefill?.staffId;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} className="min-w-0">
          <DialogHeader>
            <DialogTitle className="flex items-baseline gap-2">
              {person ? (
                <>
                  <span className="font-mono text-base font-bold tracking-stamp">
                    {person.initials}
                  </span>
                  <span>{person.name}</span>
                </>
              ) : (
                "Someone away or a note"
              )}
            </DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-x-2">
              <span className="font-mono tabular-nums text-foreground/80">
                {chosenType === "birthday"
                  ? describeDays(fromKey, fromKey)
                  : describeDays(fromKey, toKey) || "Pick the days first."}
              </span>
              {!editDays && (
                <button
                  type="button"
                  onClick={() => setEditDays(true)}
                  className="text-xs underline underline-offset-2 hover:text-foreground"
                >
                  Change days
                </button>
              )}
              {oneOfSeries && (
                <span className="basis-full text-xs">
                  Just this one — the rest of the series stays as it is.
                </span>
              )}
              {wholeSeries && (
                <span className="basis-full text-xs">
                  The whole series — the days are its first time.
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {editDays && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="entryFrom">{chosenType === "birthday" ? "Day" : "First day"}</Label>
                  <DateInput
                    id="entryFrom"
                    value={fromKey}
                    onChange={changeFrom}
                    autoFocus={!fromKey}
                    required
                  />
                </div>
                {chosenType !== "birthday" && (
                  <div className="space-y-2">
                    <Label htmlFor="entryTo">Last day</Label>
                    <DateInput
                      id="entryTo"
                      value={toKey}
                      min={fromKey || undefined}
                      onChange={setToKey}
                      required
                    />
                  </div>
                )}
              </div>
            )}

            {showPersonPicker && (
              <div className="space-y-2">
                <Label htmlFor="entryPerson">Who</Label>
                <select
                  id="entryPerson"
                  value={staffId}
                  onChange={(e) => {
                    setStaffId(e.target.value);
                    if (choice?.kind === "aircraft") setChoice(null);
                  }}
                  autoFocus={!editDays && !isEdit}
                  className="flex h-9 w-full border border-input bg-card px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="">— Pick a person —</option>
                  {pickerGroups.map((g) => (
                    <optgroup key={g.team} label={g.team}>
                      {g.people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.initials} · {p.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            )}

            {aircraftOptions.length > 0 && (
              <div className="space-y-2">
                <Label>On aircraft</Label>
                <div className="flex flex-wrap gap-1.5">
                  {aircraftOptions.map((b) => {
                    const desc = describeBooking(b);
                    return (
                      <ChoiceChip
                        key={b.id}
                        selected={choice?.kind === "aircraft" && choice.bookingId === b.id}
                        onClick={() => setChoice({ kind: "aircraft", bookingId: b.id })}
                        className={cn(
                          !(choice?.kind === "aircraft" && choice.bookingId === b.id) &&
                            "border-hangar-edge bg-hangar-bg/50 text-hangar-fg hover:bg-hangar-bg",
                        )}
                        title={desc ? `${b.tailNumber} · ${desc}` : b.tailNumber}
                      >
                        <Plane className="h-3 w-3" />
                        <span className="font-mono font-bold tracking-stamp">{b.tailNumber}</span>
                        {desc && <span className="max-w-[10rem] truncate opacity-80">{desc}</span>}
                      </ChoiceChip>
                    );
                  })}
                </div>
                {chosenBooking && (
                  <p className="text-xs text-muted-foreground">
                    {alreadyWhole
                      ? `${person?.initials} is already on ${chosenBooking.tailNumber} for the whole visit.`
                      : `Puts ${person?.initials} on ${chosenBooking.tailNumber} for ${
                          singleDay ? "this day" : "these days"
                        }. To change the days later, open the booking.`}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label>{aircraftOptions.length > 0 ? "Away or a note" : "What's happening"}</Label>
              <div className="flex flex-wrap gap-1.5">
                {SHORTCUTS.map((t) => (
                  <ChoiceChip key={t} selected={chosenType === t} onClick={() => pickEntry(t)}>
                    {t === "birthday" && <DanishFlag />}
                    {ENTRY_TYPE_LABEL[t]}
                  </ChoiceChip>
                ))}
              </div>
            </div>

            {chosenType === "sick" && (
              <p className="text-xs text-muted-foreground">
                A sick day only says "Sick" — never the reason.
              </p>
            )}

            {chosenType === "birthday" && (
              <p className="text-xs text-muted-foreground">
                Shows with a little Danish flag on this day — and again every year.
                {!singleDay && " It's one day: the first day is used."}
              </p>
            )}

            {chosenType === "late" && (
              <TimeRow
                label="Arrives at"
                value={endTime}
                onChange={setEndTime}
                singleDay={singleDay}
              />
            )}
            {chosenType === "early" && (
              <TimeRow
                label="Leaves at"
                value={startTime}
                onChange={setStartTime}
                singleDay={singleDay}
              />
            )}

            {chosenType === "other" && (
              <div className="space-y-2">
                <Label htmlFor="entryText">What is it?</Label>
                <Input
                  id="entryText"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="e.g. Stores count, dentist, day off"
                  autoFocus
                />
                <div className="flex gap-1.5">
                  <ChoiceChip selected={away} onClick={() => setAway(true)}>
                    Away
                  </ChoiceChip>
                  <ChoiceChip selected={!away} onClick={() => setAway(false)}>
                    At work — just a note
                  </ChoiceChip>
                </div>
              </div>
            )}

            {chosenType && chosenType !== "sick" && chosenType !== "other" && (
              <div className="space-y-2">
                <Label htmlFor="entryNote">
                  {chosenType === "course" ? "Which course (optional)" : "Note (optional)"}
                </Label>
                <Input
                  id="entryNote"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={
                    chosenType === "course"
                      ? "e.g. G1000 training"
                      : chosenType === "aog"
                        ? "e.g. with Rune (backup)"
                        : undefined
                  }
                />
              </div>
            )}

            {chosenType && chosenType !== "birthday" && !oneOfSeries && (
              <RepeatField
                value={repeat}
                onChange={setRepeat}
                firstDay={fromKey ? keyToDate(fromKey) : null}
                singleDay={singleDay}
              />
            )}

            {(chosenType === "course" || chosenType === "other") &&
              (showTimes ? (
                singleDay ? (
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>From</Label>
                      <TimeInput value={startTime} onChange={setStartTime} aria-label="From" />
                    </div>
                    <div className="space-y-2">
                      <Label>To</Label>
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
                  className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                  + Add times (only part of the day)
                </button>
              ))}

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
              <Button type="submit" disabled={saving || !choice || !person || alreadyWhole}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TimeRow({
  label,
  value,
  onChange,
  singleDay,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  singleDay: boolean;
}) {
  if (!singleDay) {
    return (
      <p className="text-xs text-muted-foreground">
        A late start or early leave is for one day — pick a single day.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <TimeInput value={value} onChange={onChange} aria-label={label} className="w-28" />
    </div>
  );
}
