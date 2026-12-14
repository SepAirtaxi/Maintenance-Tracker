import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { normaliseTailNumber } from "@/lib/tails";
import { logAudit } from "@/services/audit";
import { requireCurrentUserCtx } from "@/lib/currentUser";
import { formatBookingRange } from "@/lib/format";
import { bookingFirstDayMs, bookingSpanMs } from "@/lib/bookingTime";
import type { Booking, BookingItemResolution, CrewAssignment } from "@/types";

const bookingsCol = () => collection(db, "bookings");
const bookingDoc = (id: string) => doc(db, "bookings", id);
const eventDocRef = (id: string) => doc(db, "events", id);
const defectDocRef = (id: string) => doc(db, "defects", id);
const staffDocRef = (id: string) => doc(db, "staff", id);

export type BookingInput = {
  tailNumber: string;
  // All-day: `from`/`to` are local midnights of the first/last day. Timed:
  // exact start/end moments, and `to` is required.
  allDay: boolean;
  from: Date;
  to: Date | null;
  eventIds: string[];
  defectIds: string[];
  locationId: string | null;
  notes: string | null;
  // People on the visit. Omitted = leave the crew as it is (create: none).
  crew?: CrewAssignment[];
  // Option (may still change). Omitted = leave as it is (create: false).
  option?: boolean;
};

export type BookingPatch = Partial<BookingInput>;

const OPEN_ENDED = Number.POSITIVE_INFINITY;

// Spans are end-exclusive (see bookingSpanMs), so 08:00–12:00 and
// 12:00–16:00 on the same day don't clash, while two all-day bookings that
// share a date still do.
function rangesOverlap(
  aStartMs: number,
  aEndMs: number,
  bStartMs: number,
  bEndMs: number,
): boolean {
  return aStartMs < bEndMs && bStartMs < aEndMs;
}

// Shared checks for create + update. Throws with a user-facing message.
function validateTimes(allDay: boolean, from: Date, to: Date | null): void {
  if (!(from instanceof Date) || isNaN(from.valueOf())) {
    throw new Error("From date is required.");
  }
  if (to == null) {
    if (!allDay) throw new Error("A booking with times needs an end time.");
    return;
  }
  if (!(to instanceof Date) || isNaN(to.valueOf())) {
    throw new Error("To date is invalid.");
  }
  if (allDay ? to < from : to <= from) {
    throw new Error(
      allDay
        ? "'To' date must be on or after 'From' date."
        : "The end time must be after the start time.",
    );
  }
}

// Absent / malformed → no crew. Duplicate people collapse to the first.
export function normaliseCrew(raw: unknown): CrewAssignment[] {
  if (!Array.isArray(raw)) return [];
  const out: CrewAssignment[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const staffId = (item as { staffId?: unknown }).staffId;
    if (typeof staffId !== "string" || !staffId || seen.has(staffId)) continue;
    seen.add(staffId);
    const rawDays = (item as { days?: unknown }).days;
    const days = Array.isArray(rawDays)
      ? Array.from(
          new Set(rawDays.filter((d): d is string => typeof d === "string")),
        ).sort()
      : null;
    out.push({ staffId, days });
  }
  return out;
}

function docToBooking(id: string, data: Record<string, unknown>): Booking {
  const rawDefectIds = data.defectIds;
  const defectIds = Array.isArray(rawDefectIds)
    ? (rawDefectIds.filter((v) => typeof v === "string") as string[])
    : [];
  // Legacy: docs predating multi-event support stored a single `eventId`.
  // Normalize either field shape into `eventIds: string[]` on read; the next
  // write upgrades the doc.
  const rawEventIds = data.eventIds;
  let eventIds: string[];
  if (Array.isArray(rawEventIds)) {
    eventIds = rawEventIds.filter((v) => typeof v === "string") as string[];
  } else {
    const legacy = data.eventId;
    eventIds = typeof legacy === "string" && legacy ? [legacy] : [];
  }
  const rawResolutions = data.itemResolutions as
    | Record<string, BookingItemResolution>
    | undefined;
  return {
    id,
    tailNumber: data.tailNumber as string,
    from: data.from as Timestamp,
    to: (data.to as Timestamp | null) ?? null,
    allDay: data.allDay !== false,
    eventIds,
    defectIds,
    locationId: (data.locationId as string | null) ?? null,
    notes: (data.notes as string | null) ?? null,
    option: data.option === true,
    itemResolutions: rawResolutions ?? undefined,
    crew: normaliseCrew(data.crew),
    createdAt: data.createdAt as Timestamp,
    createdBy: (data.createdBy as string) ?? "",
    updatedAt: data.updatedAt as Timestamp,
  };
}

export function subscribeBookings(
  callback: (bookings: Booking[]) => void,
): () => void {
  const q = query(bookingsCol(), orderBy("from", "asc"));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => docToBooking(d.id, d.data())));
  });
}

async function fetchBookingsForTail(tail: string): Promise<Booking[]> {
  const q = query(bookingsCol(), where("tailNumber", "==", tail));
  const snap = await getDocs(q);
  return snap.docs.map((d) => docToBooking(d.id, d.data()));
}

function validateNoOverlap(
  tail: string,
  allDay: boolean,
  fromDate: Date,
  toDate: Date | null,
  existing: Booking[],
  ignoreId: string | null,
): void {
  const mine = bookingSpanMs({
    allDay,
    from: Timestamp.fromDate(fromDate),
    to: toDate ? Timestamp.fromDate(toDate) : null,
  });
  for (const b of existing) {
    if (b.id === ignoreId) continue;
    const theirs = bookingSpanMs(b);
    if (rangesOverlap(mine.startMs, mine.endMs, theirs.startMs, theirs.endMs)) {
      throw new Error(
        `Overlaps an existing booking on ${tail} (${formatBookingRange(b.from, b.to, b.allDay)}). Adjust the dates or edit the existing booking.`,
      );
    }
  }
}

const locationDocRef = (id: string) => doc(db, "locations", id);

async function describeForAudit(input: {
  tailNumber: string;
  allDay: boolean;
  from: Date;
  to: Date | null;
  eventIds: string[];
  defectIds: string[];
  locationId: string | null;
  notes: string | null;
  crew: CrewAssignment[];
  option?: boolean;
}): Promise<string> {
  const range = formatBookingRange(
    Timestamp.fromDate(input.from),
    input.to ? Timestamp.fromDate(input.to) : null,
    input.allDay,
  );
  const parts: string[] = [range];
  if (input.eventIds.length > 0) {
    const labels: string[] = [];
    for (const id of input.eventIds) {
      const snap = await getDoc(eventDocRef(id));
      if (snap.exists()) {
        const e = snap.data();
        const wo = (e.workOrderNumber as string | null) ?? null;
        const warning = (e.warning as string | undefined) ?? "";
        const evLabel = wo ? `WO ${wo} ${warning}` : warning;
        labels.push(evLabel.trim() || id);
      } else {
        labels.push(`${id} (missing)`);
      }
    }
    parts.push(
      `${labels.length === 1 ? "event" : "events"}: ${labels.join(", ")}`,
    );
  }
  if (input.defectIds.length > 0) {
    const labels: string[] = [];
    for (const id of input.defectIds) {
      const snap = await getDoc(defectDocRef(id));
      if (snap.exists()) {
        const d = snap.data();
        const wo = (d.workOrderNumber as string | null) ?? null;
        const title = (d.title as string | undefined) ?? "";
        labels.push(wo ? `WO ${wo} ${title}`.trim() : title || id);
      } else {
        labels.push(`${id} (missing)`);
      }
    }
    parts.push(
      `${labels.length === 1 ? "defect" : "defects"}: ${labels.join(", ")}`,
    );
  }
  if (input.locationId) {
    const snap = await getDoc(locationDocRef(input.locationId));
    if (snap.exists()) {
      parts.push(`location: ${(snap.data().name as string) ?? input.locationId}`);
    } else {
      parts.push(`location: ${input.locationId} (missing)`);
    }
  }
  if (input.notes) parts.push(`"${input.notes}"`);
  if (input.crew.length > 0) parts.push(`crew: ${await describeCrew(input.crew)}`);
  if (input.option) parts.push("option");
  return parts.join(" · ");
}

// "JPH, HUB (2 days)" — initials, with the day count for partial people.
async function describeCrew(crew: CrewAssignment[]): Promise<string> {
  const labels: string[] = [];
  for (const c of crew) {
    const snap = await getDoc(staffDocRef(c.staffId));
    const initials = snap.exists()
      ? ((snap.data().initials as string | undefined) ?? c.staffId)
      : `${c.staffId} (missing)`;
    labels.push(
      c.days
        ? `${initials} (${c.days.length} day${c.days.length === 1 ? "" : "s"})`
        : initials,
    );
  }
  return labels.join(", ");
}

async function validateEventsBelongToTail(
  eventIds: string[],
  tail: string,
): Promise<void> {
  for (const id of eventIds) {
    const snap = await getDoc(eventDocRef(id));
    if (!snap.exists()) {
      throw new Error("Selected event no longer exists.");
    }
    const data = snap.data();
    if ((data.tailNumber as string) !== tail) {
      throw new Error("Selected event belongs to a different tail.");
    }
  }
}

async function validateDefectsBelongToTail(
  defectIds: string[],
  tail: string,
): Promise<void> {
  for (const id of defectIds) {
    const snap = await getDoc(defectDocRef(id));
    if (!snap.exists()) {
      throw new Error(`Selected defect no longer exists.`);
    }
    const data = snap.data();
    if ((data.tailNumber as string) !== tail) {
      throw new Error(`Selected defect belongs to a different tail.`);
    }
  }
}

export async function createBooking(input: BookingInput): Promise<string> {
  const tail = normaliseTailNumber(input.tailNumber);
  if (!tail) throw new Error("Tail number is required.");
  validateTimes(input.allDay, input.from, input.to);
  const eventIds = Array.from(new Set(input.eventIds.filter((id) => !!id)));
  const defectIds = Array.from(new Set(input.defectIds));
  const locationId = input.locationId || null;
  const notes = input.notes?.trim() || null;
  const crew = normaliseCrew(input.crew ?? []);
  const option = input.option === true;

  if (eventIds.length > 0) await validateEventsBelongToTail(eventIds, tail);
  if (defectIds.length > 0) await validateDefectsBelongToTail(defectIds, tail);

  const existing = await fetchBookingsForTail(tail);
  validateNoOverlap(tail, input.allDay, input.from, input.to, existing, null);

  const user = requireCurrentUserCtx();
  const ref = await addDoc(bookingsCol(), {
    tailNumber: tail,
    allDay: input.allDay,
    from: Timestamp.fromDate(input.from),
    to: input.to ? Timestamp.fromDate(input.to) : null,
    eventIds,
    defectIds,
    locationId,
    notes,
    crew,
    option,
    createdAt: serverTimestamp(),
    createdBy: user.uid,
    updatedAt: serverTimestamp(),
  });

  const summary = await describeForAudit({
    tailNumber: tail,
    allDay: input.allDay,
    from: input.from,
    to: input.to,
    eventIds,
    defectIds,
    locationId,
    notes,
    crew,
    option,
  });
  logAudit(tail, {
    action: "create",
    entity: "booking",
    entityId: ref.id,
    summary: `Booking created: ${summary}`,
  });

  return ref.id;
}

export async function updateBooking(
  id: string,
  patch: BookingPatch,
): Promise<void> {
  const snap = await getDoc(bookingDoc(id));
  if (!snap.exists()) throw new Error("Booking not found.");
  const prev = docToBooking(id, snap.data());

  const tail = patch.tailNumber
    ? normaliseTailNumber(patch.tailNumber)
    : prev.tailNumber;
  const fromDate =
    patch.from !== undefined ? patch.from : prev.from.toDate();
  const toDate =
    patch.to !== undefined ? patch.to : (prev.to ? prev.to.toDate() : null);
  const allDay = patch.allDay !== undefined ? patch.allDay : prev.allDay;
  validateTimes(allDay, fromDate, toDate);
  const eventIds =
    patch.eventIds !== undefined
      ? Array.from(new Set(patch.eventIds.filter((id) => !!id)))
      : prev.eventIds;
  const defectIds =
    patch.defectIds !== undefined
      ? Array.from(new Set(patch.defectIds))
      : prev.defectIds;
  const locationId =
    patch.locationId !== undefined
      ? patch.locationId || null
      : prev.locationId;
  const notes =
    patch.notes !== undefined ? patch.notes?.trim() || null : prev.notes;
  const crew =
    patch.crew !== undefined ? normaliseCrew(patch.crew) : prev.crew;
  const option = patch.option !== undefined ? patch.option === true : prev.option;

  if (eventIds.length > 0) await validateEventsBelongToTail(eventIds, tail);
  if (defectIds.length > 0) await validateDefectsBelongToTail(defectIds, tail);

  const existing = await fetchBookingsForTail(tail);
  validateNoOverlap(tail, allDay, fromDate, toDate, existing, id);

  await updateDoc(bookingDoc(id), {
    updatedAt: serverTimestamp(),
    tailNumber: tail,
    allDay,
    from: Timestamp.fromDate(fromDate),
    to: toDate ? Timestamp.fromDate(toDate) : null,
    // Write the array form going forward; clear the legacy scalar so a doc
    // can't carry both shapes after an upgrade write.
    eventIds,
    eventId: null,
    defectIds,
    locationId,
    notes,
    crew,
    option,
  });

  const beforeStr = await describeForAudit({
    tailNumber: prev.tailNumber,
    allDay: prev.allDay,
    from: prev.from.toDate(),
    to: prev.to ? prev.to.toDate() : null,
    eventIds: prev.eventIds,
    defectIds: prev.defectIds,
    locationId: prev.locationId,
    notes: prev.notes,
    crew: prev.crew,
    option: prev.option,
  });
  const afterStr = await describeForAudit({
    tailNumber: tail,
    allDay,
    from: fromDate,
    to: toDate,
    eventIds,
    defectIds,
    locationId,
    notes,
    crew,
    option,
  });
  if (beforeStr !== afterStr) {
    logAudit(tail, {
      action: "update",
      entity: "booking",
      entityId: id,
      summary: `Booking updated: ${beforeStr} → ${afterStr}`,
    });
    if (tail !== prev.tailNumber) {
      logAudit(prev.tailNumber, {
        action: "update",
        entity: "booking",
        entityId: id,
        summary: `Booking moved to ${tail}: ${beforeStr} → ${afterStr}`,
      });
    }
  }
}

export async function deleteBooking(id: string): Promise<void> {
  const snap = await getDoc(bookingDoc(id));
  const prev = snap.exists() ? docToBooking(id, snap.data()) : null;
  await deleteDoc(bookingDoc(id));
  if (prev) {
    const summary = await describeForAudit({
      tailNumber: prev.tailNumber,
      allDay: prev.allDay,
      from: prev.from.toDate(),
      to: prev.to ? prev.to.toDate() : null,
      eventIds: prev.eventIds,
      defectIds: prev.defectIds,
      locationId: prev.locationId,
      notes: prev.notes,
      crew: prev.crew,
      option: prev.option,
    });
    logAudit(prev.tailNumber, {
      action: "delete",
      entity: "booking",
      entityId: id,
      summary: `Booking deleted: ${summary}`,
    });
  }
}

// Changes only who is on a visit — used by the People view's quick "put on
// aircraft". Skips the date/link validation a full edit does.
export async function setBookingCrew(
  id: string,
  crew: CrewAssignment[],
): Promise<void> {
  const snap = await getDoc(bookingDoc(id));
  if (!snap.exists()) throw new Error("Booking not found.");
  const prev = docToBooking(id, snap.data());
  const next = normaliseCrew(crew);
  await updateDoc(bookingDoc(id), { crew: next, updatedAt: serverTimestamp() });
  const before = prev.crew.length > 0 ? await describeCrew(prev.crew) : "none";
  const after = next.length > 0 ? await describeCrew(next) : "none";
  if (before !== after) {
    logAudit(prev.tailNumber, {
      action: "update",
      entity: "booking",
      entityId: id,
      summary: `Booking crew (${formatBookingRange(prev.from, prev.to, prev.allDay)}): ${before} → ${after}`,
    });
  }
}

// All active + future bookings for the tail, sorted: currently-active first,
// then upcoming by `from` ascending. Past bookings are excluded.
export function upcomingBookingsForTail(
  bookings: Booking[],
  tail: string,
  now: Date = new Date(),
): Booking[] {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const todayMs = startOfToday.getTime();

  const active: Booking[] = [];
  const upcoming: Booking[] = [];
  for (const b of bookings) {
    if (b.tailNumber !== tail) continue;
    const fromMs = bookingFirstDayMs(b);
    const toMs = b.to ? b.to.toMillis() : OPEN_ENDED;
    if (fromMs <= todayMs && todayMs <= toMs) active.push(b);
    else if (fromMs > todayMs) upcoming.push(b);
  }
  const byFrom = (a: Booking, b: Booking) =>
    a.from.toMillis() - b.from.toMillis();
  active.sort(byFrom);
  upcoming.sort(byFrom);
  return [...active, ...upcoming];
}

// Writes a resolution snapshot onto every booking for `tail` that has already
// started (booking.from <= now) and links the given item, unless one already
// exists. Future bookings are left live-linked so they keep reflecting the
// current state — which is what's wanted when an aircraft is later booked
// for rectification. No-op for items that don't appear on any started
// booking.
export async function snapshotItemResolution(
  tail: string,
  itemKind: "event" | "defect",
  itemId: string,
  resolution: BookingItemResolution,
): Promise<void> {
  const bookings = await fetchBookingsForTail(tail);
  const nowMs = Date.now();
  const targets = bookings.filter((b) => {
    if (b.from.toMillis() > nowMs) return false;
    if (b.itemResolutions?.[itemId]) return false;
    if (itemKind === "event") return b.eventIds.includes(itemId);
    return b.defectIds.includes(itemId);
  });
  if (targets.length === 0) return;
  await Promise.all(
    targets.map((b) =>
      updateDoc(bookingDoc(b.id), {
        [`itemResolutions.${itemId}`]: resolution,
        updatedAt: serverTimestamp(),
      }),
    ),
  );
}

export function isBookingActive(
  booking: Booking | null,
  now: Date = new Date(),
): boolean {
  if (!booking) return false;
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const todayMs = startOfToday.getTime();
  const fromMs = bookingFirstDayMs(booking);
  const toMs = booking.to ? booking.to.toMillis() : OPEN_ENDED;
  return fromMs <= todayMs && todayMs <= toMs;
}
