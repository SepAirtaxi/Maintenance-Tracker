import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Timestamp } from "firebase/firestore";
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
import { DateInput } from "@/components/ui/date-input";
import { TimeInput, parseHm } from "@/components/ui/time-input";
import { Label } from "@/components/ui/label";
import { createBooking, deleteBooking, updateBooking } from "@/services/bookings";
import { subscribeLocations } from "@/services/locations";
import { normaliseTailNumber } from "@/lib/tails";
import { cn } from "@/lib/utils";
import type {
  Aircraft,
  Booking,
  CrewAssignment,
  Defect,
  Location,
  MaintenanceEvent,
  Staff,
  StaffEntry,
} from "@/types";
import CrewPicker, { finaliseCrew } from "@/components/calendar/CrewPicker";
import { bookingWorkdayKeys } from "@/lib/manpower";
import { followFirstDay } from "@/lib/workdays";
import { groupFleetForPicker, isExternal, isReleased } from "@/lib/fleet";
import ExtMark from "@/components/aircraft/ExtMark";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fleet: Aircraft[];
  // All maintenance events. The dialog filters by the selected tail and
  // unresolved status, plus keeps the currently linked event in scope even
  // if it's been resolved or moved.
  events: MaintenanceEvent[];
  // All defects. Same filtering rules as events.
  defects: Defect[];
  // Edit mode: pass the booking to edit. Create mode: pass null.
  booking: Booking | null;
  // Create-mode prefill (tail & from date). A `from` with a clock time (a
  // click on an hour in the day view) also pre-fills the time fields, but the
  // booking still starts as All day — untick it to use them. Events/defects
  // to start ticked (booking straight from an item's crew button).
  prefill?: {
    tailNumber?: string;
    from?: Date | null;
    eventIds?: string[];
    defectIds?: string[];
  };
  // Manpower planning (members only). With a people list the dialog shows
  // the crew picker; `bookings` feeds its "on other aircraft" information.
  staff?: Staff[];
  staffEntries?: StaffEntry[];
  bookings?: Booking[];
};

function dateToInputTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function withTime(day: Date, hhmm: string): Date | null {
  const t = parseHm(hhmm);
  if (!t) return null;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), t.h, t.m);
}

function tsToInputDate(ts: Timestamp | null | undefined): string {
  if (!ts) return "";
  return dateToInputDate(ts.toDate());
}

function dateToInputDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function inputDateToDate(value: string): Date | null {
  if (!value) return null;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export default function BookingDialog({
  open,
  onOpenChange,
  fleet,
  events,
  defects,
  booking,
  prefill,
  staff,
  staffEntries,
  bookings,
}: Props) {
  const isEdit = booking !== null;
  const [tail, setTail] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [allDay, setAllDay] = useState(true);
  const [fromTime, setFromTime] = useState("");
  const [toTime, setToTime] = useState("");
  const [openEnded, setOpenEnded] = useState(false);
  const [eventIds, setEventIds] = useState<string[]>([]);
  const [defectIds, setDefectIds] = useState<string[]>([]);
  const [locationId, setLocationId] = useState<string>("");
  const [locations, setLocations] = useState<Location[]>([]);
  const [notes, setNotes] = useState("");
  const [option, setOption] = useState(false);
  const [crew, setCrew] = useState<CrewAssignment[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Last complete From date, so To can follow it (a single-day booking
  // moves along; To is never left before From).
  const lastFrom = useRef("");
  const changeFrom = (next: string) => {
    setFrom(next);
    if (!next) return;
    const prev = lastFrom.current;
    lastFrom.current = next;
    setTo((t) => (t ? followFirstDay(prev, next, t) : t));
  };

  useEffect(() => {
    if (!open) return undefined;
    return subscribeLocations(setLocations);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (booking) {
      setTail(booking.tailNumber);
      setFrom(tsToInputDate(booking.from));
      setTo(tsToInputDate(booking.to));
      lastFrom.current = tsToInputDate(booking.from);
      setAllDay(booking.allDay);
      setFromTime(booking.allDay ? "" : dateToInputTime(booking.from.toDate()));
      setToTime(
        booking.allDay || !booking.to ? "" : dateToInputTime(booking.to.toDate()),
      );
      setOpenEnded(booking.to == null);
      setEventIds(booking.eventIds ?? []);
      setDefectIds(booking.defectIds ?? []);
      setLocationId(booking.locationId ?? "");
      setNotes(booking.notes ?? "");
      setOption(booking.option);
      setCrew(booking.crew ?? []);
    } else {
      setTail(prefill?.tailNumber ?? "");
      setFrom(prefill?.from ? dateToInputDate(prefill.from) : "");
      setTo("");
      lastFrom.current = prefill?.from ? dateToInputDate(prefill.from) : "";
      setAllDay(true);
      const pf = prefill?.from ?? null;
      if (pf && (pf.getHours() !== 0 || pf.getMinutes() !== 0)) {
        setFromTime(dateToInputTime(pf));
        setToTime(dateToInputTime(new Date(pf.getTime() + 60 * 60 * 1000)));
      } else {
        setFromTime("");
        setToTime("");
      }
      setOpenEnded(false);
      setEventIds(prefill?.eventIds ?? []);
      setDefectIds(prefill?.defectIds ?? []);
      setLocationId("");
      setNotes("");
      setOption(false);
      setCrew([]);
    }
    setError(null);
    setSaving(false);
    setDeleting(false);
    setConfirmingDelete(false);
  }, [open, booking, prefill]);

  // Own fleet first, then active external (customer) aircraft — each
  // suggestion labelled so the two never blur. Released aircraft aren't
  // offered; reactivate them on the External tab first.
  const tailOptions = useMemo(() => {
    const { own, external } = groupFleetForPicker(fleet);
    return [
      ...own.map((a) => ({ tail: a.tailNumber, label: a.model })),
      ...external.map((a) => ({
        tail: a.tailNumber,
        label: `EXTERNAL · ${a.customer?.name ?? a.model}`,
      })),
    ];
  }, [fleet]);

  const normalisedTail = normaliseTailNumber(tail);
  const selectedAircraft =
    fleet.find((a) => a.tailNumber === normalisedTail) ?? null;

  const eventOptions = useMemo(() => {
    const list = events
      .filter((e) => e.tailNumber === normalisedTail && !e.resolvedAt)
      .sort((a, b) => a.warning.localeCompare(b.warning));
    // Keep currently-linked events visible even if they're resolved or have
    // moved tails — so the user can read what's there and untick if needed.
    const linkedIds = booking?.eventIds ?? [];
    for (const id of linkedIds) {
      if (!list.some((e) => e.id === id)) {
        const linked = events.find((e) => e.id === id);
        if (linked) list.unshift(linked);
      }
    }
    return list;
  }, [events, normalisedTail, booking?.eventIds]);

  const defectOptions = useMemo(() => {
    const list = defects
      .filter((d) => d.tailNumber === normalisedTail && !d.resolvedAt)
      .sort((a, b) => a.title.localeCompare(b.title));
    // Keep currently-linked defects visible even if they're resolved.
    const linkedIds = booking?.defectIds ?? [];
    for (const id of linkedIds) {
      if (!list.some((d) => d.id === id)) {
        const linked = defects.find((d) => d.id === id);
        if (linked) list.unshift(linked);
      }
    }
    return list;
  }, [defects, normalisedTail, booking?.defectIds]);

  // When the tail changes (in create mode), drop stale event/defect links.
  useEffect(() => {
    if (isEdit) return;
    setEventIds((prev) => {
      const next = prev.filter((id) => eventOptions.some((e) => e.id === id));
      return next.length === prev.length ? prev : next;
    });
    setDefectIds((prev) => {
      const next = prev.filter((id) =>
        defectOptions.some((d) => d.id === id),
      );
      return next.length === prev.length ? prev : next;
    });
  }, [normalisedTail, eventOptions, defectOptions, isEdit]);

  // Unticking All day: a timed booking is usually one day, so the To date
  // follows From, and empty times get a working-day default.
  const changeAllDay = (next: boolean) => {
    setAllDay(next);
    if (next) return;
    setOpenEnded(false);
    if (!to && from) setTo(from);
    if (!fromTime) setFromTime("08:00");
    if (!toTime) setToTime("16:00");
  };

  const toggleEvent = (id: string) => {
    setEventIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleDefect = (id: string) => {
    setDefectIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  // The visit as currently entered, for the crew picker's day buttons. Null
  // while the dates are incomplete.
  const visitSpan = useMemo((): Pick<Booking, "from" | "to" | "allDay"> | null => {
    const fromDay = inputDateToDate(from);
    if (!fromDay) return null;
    if (allDay) {
      if (openEnded) return { allDay: true, from: Timestamp.fromDate(fromDay), to: null };
      const toDay = inputDateToDate(to);
      if (!toDay || toDay < fromDay) return null;
      return { allDay: true, from: Timestamp.fromDate(fromDay), to: Timestamp.fromDate(toDay) };
    }
    const start = withTime(fromDay, fromTime);
    const end = withTime(inputDateToDate(to) ?? fromDay, toTime);
    if (!start || !end || end <= start) return null;
    return { allDay: false, from: Timestamp.fromDate(start), to: Timestamp.fromDate(end) };
  }, [from, to, allDay, openEnded, fromTime, toTime]);
  const visitDays = useMemo(
    () => (visitSpan ? bookingWorkdayKeys(visitSpan) : null),
    [visitSpan],
  );
  const showCrew = !!staff && staff.length > 0;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!normalisedTail) {
      setError("Tail number is required.");
      return;
    }
    if (!selectedAircraft) {
      setError(`Unknown tail number: ${normalisedTail}.`);
      return;
    }
    if (!isEdit && isReleased(selectedAircraft)) {
      setError(
        `${normalisedTail} is a released external aircraft — reactivate it on Overview → External aircraft before booking.`,
      );
      return;
    }
    const fromDay = inputDateToDate(from);
    if (!fromDay) {
      setError("From date is required.");
      return;
    }
    let fromDate: Date = fromDay;
    let toDate: Date | null = null;
    if (allDay) {
      if (!openEnded) {
        toDate = inputDateToDate(to);
        if (!toDate) {
          setError("To date is required (or check 'Unknown release date').");
          return;
        }
        if (toDate < fromDate) {
          setError("'To' date must be on or after 'From' date.");
          return;
        }
      }
    } else {
      const toDay = inputDateToDate(to) ?? fromDay;
      const start = withTime(fromDay, fromTime);
      const end = withTime(toDay, toTime);
      if (!start || !end) {
        setError("Enter a start and end time as HH:MM (or tick All day).");
        return;
      }
      if (end <= start) {
        setError("The end time must be after the start time.");
        return;
      }
      fromDate = start;
      toDate = end;
    }
    const finalCrew = showCrew
      ? finaliseCrew(crew, {
          allDay,
          from: Timestamp.fromDate(fromDate),
          to: toDate ? Timestamp.fromDate(toDate) : null,
        })
      : undefined;
    setSaving(true);
    try {
      if (isEdit && booking) {
        await updateBooking(booking.id, {
          tailNumber: normalisedTail,
          allDay,
          from: fromDate,
          to: toDate,
          eventIds,
          defectIds,
          locationId: locationId || null,
          notes,
          crew: finalCrew,
          option,
        });
      } else {
        await createBooking({
          tailNumber: normalisedTail,
          allDay,
          from: fromDate,
          to: toDate,
          eventIds,
          defectIds,
          locationId: locationId || null,
          notes: notes || null,
          crew: finalCrew,
          option,
        });
      }
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!booking) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteBooking(booking.id);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete.");
      setDeleting(false);
    }
  };

  const eventSelectDisabled = !normalisedTail || eventOptions.length === 0;
  const defectSelectDisabled = !normalisedTail || defectOptions.length === 0;
  const eventSelectEmptyHint = !normalisedTail
    ? "Pick a tail number to see its events."
    : "No open events on this tail. Add one from the overview if you want to link.";

  const locationOptions = useMemo(() => {
    const active = locations.filter((l) => l.active);
    // Keep an inactive but currently-selected location visible so the user can
    // still see/edit it.
    if (locationId && !active.some((l) => l.id === locationId)) {
      const linked = locations.find((l) => l.id === locationId);
      if (linked) return [linked, ...active];
    }
    return active;
  }, [locations, locationId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} className="min-w-0">
          <DialogHeader>
            <DialogTitle>
              {isEdit ? `Edit booking — ${booking?.tailNumber}` : "New booking"}
            </DialogTitle>
            <DialogDescription>
              Books an aircraft into the maintenance hangar — whole days, or
              untick All day to set times. Link an event from the overview to
              surface its WO# on the calendar block.
            </DialogDescription>
          </DialogHeader>

          <div className="py-4 space-y-4 min-w-0">
            <div className="space-y-2">
              <Label htmlFor="bookingTail" className="flex items-center gap-2">
                Tail number
                {selectedAircraft && isExternal(selectedAircraft) && (
                  <span className="inline-flex items-center gap-1.5 font-normal normal-case tracking-normal">
                    <ExtMark />
                    <span className="text-[11px] text-ext-fg">
                      {selectedAircraft.customer?.name ?? "External aircraft"}
                    </span>
                  </span>
                )}
              </Label>
              <Input
                id="bookingTail"
                value={tail}
                onChange={(e) => setTail(e.target.value.toUpperCase())}
                list="bookingTailList"
                placeholder="OY-..."
                disabled={isEdit}
                autoFocus={!isEdit}
                className="font-mono"
                required
              />
              <datalist id="bookingTailList">
                {tailOptions.map((t) => (
                  <option key={t.tail} value={t.tail} label={t.label} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 min-w-0">
                <Label htmlFor="bookingFrom">From</Label>
                <div
                  className={cn(
                    "grid gap-2",
                    !allDay && "grid-cols-[minmax(0,1fr)_76px]",
                  )}
                >
                  <DateInput
                    id="bookingFrom"
                    value={from}
                    onChange={changeFrom}
                    required
                  />
                  {!allDay && (
                    <TimeInput
                      value={fromTime}
                      onChange={setFromTime}
                      required
                      aria-label="Start time"
                    />
                  )}
                </div>
              </div>
              <div className="space-y-2 min-w-0">
                <Label
                  htmlFor="bookingTo"
                  className={openEnded ? "text-muted-foreground" : undefined}
                >
                  To
                </Label>
                <div
                  className={cn(
                    "grid gap-2",
                    !allDay && "grid-cols-[minmax(0,1fr)_76px]",
                  )}
                >
                  <DateInput
                    id="bookingTo"
                    value={openEnded ? "" : to}
                    min={from || undefined}
                    onChange={setTo}
                    disabled={openEnded}
                    placeholder={openEnded ? "open-ended" : undefined}
                  />
                  {!allDay && (
                    <TimeInput
                      value={toTime}
                      onChange={setToTime}
                      required
                      aria-label="End time"
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <label
                className={cn(
                  "flex items-center gap-2 text-sm select-none",
                  openEnded ? "text-muted-foreground" : "cursor-pointer",
                )}
                title={
                  openEnded
                    ? "An open-ended booking is always all day"
                    : undefined
                }
              >
                <input
                  type="checkbox"
                  checked={allDay}
                  disabled={openEnded}
                  onChange={(e) => changeAllDay(e.target.checked)}
                  className="h-4 w-4 rounded border-input"
                />
                <span>All day</span>
              </label>
              <label
                className={cn(
                  "flex items-center gap-2 text-sm select-none",
                  allDay ? "cursor-pointer" : "text-muted-foreground",
                )}
                title={
                  allDay ? undefined : "Only all-day bookings can be open-ended"
                }
              >
                <input
                  type="checkbox"
                  checked={openEnded}
                  disabled={!allDay}
                  onChange={(e) => setOpenEnded(e.target.checked)}
                  className="h-4 w-4 rounded border-input"
                />
                <span>
                  Unknown release date{" "}
                  <span className="text-muted-foreground">
                    (e.g. waiting on parts)
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
                <input
                  type="checkbox"
                  checked={option}
                  onChange={(e) => setOption(e.target.checked)}
                  className="h-4 w-4 rounded border-input"
                />
                <span>
                  Option{" "}
                  <span className="text-muted-foreground">
                    (agreed with OPS, may still change)
                  </span>
                </span>
              </label>
            </div>

            {showCrew && (
              <div className="space-y-2">
                <Label>Crew (optional)</Label>
                <CrewPicker
                  staff={staff ?? []}
                  entries={staffEntries ?? []}
                  bookings={bookings ?? []}
                  bookingId={booking?.id ?? null}
                  visitDays={visitDays}
                  value={crew}
                  onChange={setCrew}
                />
              </div>
            )}

            <div className="space-y-2">
              <Label>Linked events (optional)</Label>
              {eventSelectDisabled ? (
                <p className="text-xs text-muted-foreground">
                  {eventSelectEmptyHint}
                </p>
              ) : (
                <div className="rounded-md border bg-card max-h-40 overflow-y-auto overflow-x-hidden">
                  {eventOptions.map((e) => {
                    const checked = eventIds.includes(e.id);
                    const wo = e.workOrderNumber?.trim();
                    const woq = e.quoteNumber?.trim();
                    const resolved = !!e.resolvedAt;
                    return (
                      <label
                        key={e.id}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 px-2 py-1 text-xs hover:bg-secondary/60 border-b last:border-b-0 min-w-0",
                          resolved && "text-muted-foreground",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEvent(e.id)}
                          className="h-3.5 w-3.5 rounded border-input shrink-0"
                        />
                        {wo && (
                          <span className="shrink-0 rounded bg-muted px-1 py-0.5 font-mono text-[10px] font-semibold">
                            WO: {wo}
                          </span>
                        )}
                        {!wo && woq && (
                          <span
                            className="shrink-0 border border-dashed border-foreground/30 px-1 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground"
                            title="Work order quote only — create the WO before the slot starts"
                          >
                            WOQ: {woq}
                          </span>
                        )}
                        <span
                          className={cn(
                            "flex-1 min-w-0 truncate",
                            resolved && "line-through",
                          )}
                          title={e.warning}
                        >
                          {e.warning}
                        </span>
                        {resolved && (
                          <span className="shrink-0 text-[10px] italic">
                            resolved
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Tick every event covered by this hangar slot — events sharing
                a WO# group together on the calendar block.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Linked defects (optional)</Label>
              {defectSelectDisabled ? (
                <p className="text-xs text-muted-foreground">
                  {!normalisedTail
                    ? "Pick a tail number to see its defects."
                    : "No open defects on this tail."}
                </p>
              ) : (
                <div className="rounded-md border bg-card max-h-40 overflow-y-auto overflow-x-hidden">
                  {defectOptions.map((d) => {
                    const checked = defectIds.includes(d.id);
                    const wo = d.workOrderNumber?.trim();
                    const woq = d.quoteNumber?.trim();
                    const resolved = !!d.resolvedAt;
                    return (
                      <label
                        key={d.id}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 px-2 py-1 text-xs hover:bg-secondary/60 border-b last:border-b-0 min-w-0",
                          resolved && "text-muted-foreground",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDefect(d.id)}
                          className="h-3.5 w-3.5 rounded border-input shrink-0"
                        />
                        {wo && (
                          <span className="shrink-0 rounded bg-muted px-1 py-0.5 font-mono text-[10px] font-semibold">
                            WO: {wo}
                          </span>
                        )}
                        {!wo && woq && (
                          <span
                            className="shrink-0 border border-dashed border-foreground/30 px-1 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground"
                            title="Work order quote only — create the WO before the slot starts"
                          >
                            WOQ: {woq}
                          </span>
                        )}
                        <span
                          className={cn(
                            "flex-1 min-w-0 truncate",
                            resolved && "line-through",
                          )}
                          title={d.title}
                        >
                          {d.title}
                        </span>
                        {resolved && (
                          <span className="shrink-0 text-[10px] italic">
                            resolved
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Defects sharing a WO# with a linked event are grouped under
                that WO on the calendar block.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="bookingLocation">Location (optional)</Label>
              <select
                id="bookingLocation"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                disabled={locationOptions.length === 0}
                className="flex h-9 w-full min-w-0 rounded-md border border-input bg-card px-3 py-1 text-sm shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">— No location —</option>
                {locationOptions.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                    {l.active === false ? " (inactive)" : ""}
                    {l.kind === "external" ? " · external" : ""}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {locationOptions.length === 0
                  ? "Add hangars/locations under Settings → Locations to assign one."
                  : "Where the aircraft will be parked during this booking."}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="bookingNotes">Notes (optional)</Label>
              <Input
                id="bookingNotes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Wing inspection, awaiting parts"
              />
              <p className="text-xs text-muted-foreground">
                Free text. Visible on the block when there's room, otherwise
                shown on hover.
              </p>
            </div>

            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
          </div>

          <DialogFooter className="flex sm:justify-between sm:items-center">
            <div>
              {isEdit && (
                confirmingDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-destructive">Delete?</span>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={onDelete}
                      disabled={deleting}
                    >
                      {deleting ? "Deleting…" : "Yes, delete"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmingDelete(false)}
                      disabled={deleting}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmingDelete(true)}
                    disabled={saving || deleting}
                    className="text-destructive hover:text-destructive"
                  >
                    Delete
                  </Button>
                )
              )}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={saving || deleting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving || deleting}>
                {saving ? "Saving…" : isEdit ? "Save changes" : "Create booking"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
