import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { logAudit } from "@/services/audit";
import { formatMinutesAsDuration } from "@/lib/time";
import { normaliseTailNumber } from "@/lib/tails";
import type {
  Aircraft,
  AircraftCustomer,
  GroundingCauseType,
} from "@/types";

const aircraftCol = () => collection(db, "aircraft");
const aircraftDoc = (tailNumber: string) => doc(db, "aircraft", tailNumber);

export function subscribeAircraft(
  callback: (aircraft: Aircraft[]) => void,
): () => void {
  const q = query(aircraftCol(), orderBy("tailNumber"));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => d.data() as Aircraft));
  });
}

export async function createAircraft(input: {
  tailNumber: string;
  model: string;
}): Promise<void> {
  const tail = normaliseTailNumber(input.tailNumber);
  const model = input.model.trim();
  if (!tail) throw new Error("Tail number is required.");
  if (!model) throw new Error("Model is required.");

  const ref = aircraftDoc(tail);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    throw new Error(describeExistingTail(existing.data() as Aircraft));
  }

  await setDoc(ref, {
    tailNumber: tail,
    model,
    airworthy: true,
    totalTimeMinutes: null,
    previousTotalTimeMinutes: null,
    totalTimeUpdatedAt: null,
    totalTimeUpdatedBy: null,
    totalTimeSource: null,
    totalLandings: null,
    groundingCauseType: null,
    groundingCauseId: null,
    groundingReason: null,
    groundedAt: null,
    groundedBy: null,
    outOfProduction: false,
    outOfProductionReason: null,
    outOfProductionAt: null,
    outOfProductionBy: null,
    latestStatement: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  logAudit(tail, {
    action: "create",
    entity: "aircraft",
    summary: `Aircraft ${tail} created (model: ${model})`,
  });
}

// A tail number can only exist once (it is the document id), so a clash tells
// the user where the existing record lives instead of a bare "exists".
function describeExistingTail(a: Aircraft): string {
  if (a.external !== true) {
    return `${a.tailNumber} already exists in the own fleet.`;
  }
  if (a.released === true) {
    return `${a.tailNumber} is already registered as a released external aircraft — reactivate it from the Released list on the External tab.`;
  }
  return `${a.tailNumber} is already on the External tab.`;
}

// ── External (customer) aircraft ──────────────────────────────────────────

export type CustomerInput = {
  name: string;
  phone: string;
  email: string;
};

function cleanCustomer(input: CustomerInput): AircraftCustomer {
  const name = input.name.trim();
  if (!name) throw new Error("Customer (company or person) is required.");
  return {
    name,
    phone: input.phone.trim() || null,
    email: input.email.trim() || null,
  };
}

export async function createExternalAircraft(input: {
  tailNumber: string;
  model: string;
  customer: CustomerInput;
}): Promise<void> {
  const tail = normaliseTailNumber(input.tailNumber);
  const model = input.model.trim();
  if (!tail) throw new Error("Tail number is required.");
  if (!model) throw new Error("Model is required.");
  const customer = cleanCustomer(input.customer);

  const ref = aircraftDoc(tail);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    throw new Error(describeExistingTail(existing.data() as Aircraft));
  }

  await setDoc(ref, {
    tailNumber: tail,
    model,
    external: true,
    customer,
    released: false,
    releasedAt: null,
    releasedBy: null,
    airworthy: true,
    totalTimeMinutes: null,
    previousTotalTimeMinutes: null,
    totalTimeUpdatedAt: null,
    totalTimeUpdatedBy: null,
    totalTimeSource: null,
    totalLandings: null,
    // Not ours, so never in Flightlogger. Stored explicitly as well as being
    // skipped by the sync, so the TTAF dialog offers hand-entered landings.
    syncTtafFromFlightlogger: false,
    groundingCauseType: null,
    groundingCauseId: null,
    groundingReason: null,
    groundedAt: null,
    groundedBy: null,
    outOfProduction: false,
    outOfProductionReason: null,
    outOfProductionAt: null,
    outOfProductionBy: null,
    latestStatement: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  logAudit(tail, {
    action: "create",
    entity: "aircraft",
    summary: `External aircraft ${tail} added (model: ${model}, customer: ${customer.name})`,
  });
}

export async function updateExternalAircraft(
  tailNumber: string,
  input: { model: string; customer: CustomerInput },
): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  const model = input.model.trim();
  if (!model) throw new Error("Model cannot be empty.");
  const customer = cleanCustomer(input.customer);

  const existing = await getDoc(aircraftDoc(tail));
  if (!existing.exists()) throw new Error(`Aircraft ${tail} not found.`);
  const prev = existing.data() as Aircraft;

  await updateDoc(aircraftDoc(tail), {
    model,
    customer,
    updatedAt: serverTimestamp(),
  });

  const changes: string[] = [];
  if (prev.model !== model) changes.push(`model ${prev.model} → ${model}`);
  const before = prev.customer;
  if (before?.name !== customer.name)
    changes.push(`customer ${before?.name ?? "—"} → ${customer.name}`);
  if ((before?.phone ?? null) !== customer.phone)
    changes.push(`phone ${before?.phone ?? "—"} → ${customer.phone ?? "—"}`);
  if ((before?.email ?? null) !== customer.email)
    changes.push(`email ${before?.email ?? "—"} → ${customer.email ?? "—"}`);
  if (changes.length > 0) {
    logAudit(tail, {
      action: "update",
      entity: "aircraft",
      summary: `External aircraft updated: ${changes.join(", ")}`,
    });
  }
}

// Job done: move the aircraft off the active External tab. Nothing else is
// touched — open items, bookings and notes stay exactly as they are, so a
// reactivation picks up where it left off.
export async function releaseAircraft(
  tailNumber: string,
  byUid: string,
): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  await updateDoc(aircraftDoc(tail), {
    released: true,
    releasedAt: serverTimestamp(),
    releasedBy: byUid,
    updatedAt: serverTimestamp(),
  });
  logAudit(tail, {
    action: "update",
    entity: "aircraft",
    summary: "Released — removed from the active External tab (history kept)",
  });
}

export async function reactivateAircraft(tailNumber: string): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  await updateDoc(aircraftDoc(tail), {
    released: false,
    releasedAt: null,
    releasedBy: null,
    updatedAt: serverTimestamp(),
  });
  logAudit(tail, {
    action: "update",
    entity: "aircraft",
    summary: "Reactivated — back on the active External tab",
  });
}

// The aircraft becomes ours (purchase, or we take over its CAMO). Same
// document, so all history comes along. The Flightlogger opt-out is cleared
// back to the default (sync on) — switch it off in Settings if this tail's
// hours are kept elsewhere. The customer details are dropped.
export async function moveToOwnFleet(tailNumber: string): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  const existing = await getDoc(aircraftDoc(tail));
  if (!existing.exists()) throw new Error(`Aircraft ${tail} not found.`);
  const prev = existing.data() as Aircraft;

  await updateDoc(aircraftDoc(tail), {
    external: false,
    customer: null,
    released: false,
    releasedAt: null,
    releasedBy: null,
    syncTtafFromFlightlogger: deleteField(),
    updatedAt: serverTimestamp(),
  });
  logAudit(tail, {
    action: "update",
    entity: "aircraft",
    summary: `Moved from External to own fleet${
      prev.customer?.name ? ` (was customer: ${prev.customer.name})` : ""
    } — Flightlogger sync now on by default`,
  });
}

export type GroundingCauseInput =
  | { type: "defect"; defectId: string; defectTitle: string }
  | {
      type: "event";
      eventId: string;
      eventTitle: string;
      workOrderNumber: string | null;
    }
  | { type: "other"; reason: string };

function describeCauseShort(input: GroundingCauseInput): string {
  switch (input.type) {
    case "defect":
      return `Defect "${input.defectTitle}"`;
    case "event":
      return input.workOrderNumber
        ? `WO ${input.workOrderNumber}: "${input.eventTitle}"`
        : `Event "${input.eventTitle}"`;
    case "other":
      return input.reason;
  }
}

// Ground an aircraft with a structured cause. The cause is stored on the
// aircraft doc so the grounded card can render it inline and so resolving a
// linked defect/event can auto-lift the grounding. Idempotent: a no-op when
// the aircraft is already grounded.
export async function groundAircraft(
  tailNumber: string,
  cause: GroundingCauseInput,
  byUid: string,
): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  const existing = await getDoc(aircraftDoc(tail));
  if (!existing.exists()) throw new Error(`Aircraft ${tail} not found.`);
  const prev = existing.data() as Aircraft;
  const wasAirworthy = prev.airworthy !== false;

  const causeType: GroundingCauseType = cause.type;
  const causeId =
    cause.type === "defect"
      ? cause.defectId
      : cause.type === "event"
        ? cause.eventId
        : null;
  const reason = cause.type === "other" ? cause.reason.trim() : null;

  if (cause.type === "other" && !reason) {
    throw new Error("A grounding reason is required.");
  }

  // Grounding and out-of-production are mutually exclusive statuses. If this
  // tail was previously out of production, clear those fields so the status
  // resolves cleanly to "grounded".
  const wasOutOfProduction = prev.outOfProduction === true;

  await updateDoc(aircraftDoc(tail), {
    airworthy: false,
    groundingCauseType: causeType,
    groundingCauseId: causeId,
    groundingReason: reason,
    groundedAt: serverTimestamp(),
    groundedBy: byUid,
    outOfProduction: false,
    outOfProductionReason: null,
    outOfProductionAt: null,
    outOfProductionBy: null,
    updatedAt: serverTimestamp(),
  });

  const causeDesc = describeCauseShort(cause);
  logAudit(tail, {
    action: "update",
    entity: "aircraft",
    summary: wasOutOfProduction
      ? `Grounded (was out of production) — cause: ${causeDesc}`
      : wasAirworthy
        ? `Grounded — cause: ${causeDesc}`
        : `Grounding cause updated: ${causeDesc}`,
  });
}

const MAX_OUT_OF_PRODUCTION_REASON = 300;

// Mark an aircraft out of production — a deliberate, non-urgent parking outside
// the operational cycle (not yet enrolled, pending legal work, long-term
// storage). Unlike a grounding this has no defect/event cause and never
// auto-lifts; it clears only when the aircraft is returned to service. Sets
// `airworthy: false` so the aircraft drops out of the operational sweeps
// (severity, missing-events, booking reminders) just like a grounding, but the
// `outOfProduction` flag keeps the UI neutral rather than alarming.
export async function setOutOfProduction(
  tailNumber: string,
  reason: string,
  byUid: string,
): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  const trimmed = reason.trim().slice(0, MAX_OUT_OF_PRODUCTION_REASON);
  if (!trimmed) {
    throw new Error("An out-of-production reason is required.");
  }

  const existing = await getDoc(aircraftDoc(tail));
  if (!existing.exists()) throw new Error(`Aircraft ${tail} not found.`);
  const prev = existing.data() as Aircraft;
  const wasOutOfProduction = prev.outOfProduction === true;

  await updateDoc(aircraftDoc(tail), {
    airworthy: false,
    // Out of production has no structured cause — clear any grounding link.
    groundingCauseType: null,
    groundingCauseId: null,
    groundingReason: null,
    groundedAt: null,
    groundedBy: null,
    outOfProduction: true,
    outOfProductionReason: trimmed,
    outOfProductionAt: serverTimestamp(),
    outOfProductionBy: byUid,
    updatedAt: serverTimestamp(),
  });

  logAudit(tail, {
    action: "update",
    entity: "aircraft",
    summary: wasOutOfProduction
      ? `Out-of-production reason updated: ${trimmed}`
      : `Marked out of production — ${trimmed}`,
  });
}

export type LiftGroundingReason =
  | { kind: "manual" }
  | { kind: "defect-resolved"; defectTitle: string; workOrder: string | null }
  | { kind: "event-closed"; eventTitle: string; workOrder: string | null };

// Return an aircraft to service, clearing both a grounding and an
// out-of-production status (they're mutually exclusive, so at most one is set).
// `reason` distinguishes a manual return from auto-lifts triggered when a
// linked defect/event is resolved, so the audit summary reads naturally on
// every path. Kept named `liftGrounding` since that's still the common case.
export async function liftGrounding(
  tailNumber: string,
  reason: LiftGroundingReason = { kind: "manual" },
): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  const existing = await getDoc(aircraftDoc(tail));
  if (!existing.exists()) return;
  const prev = existing.data() as Aircraft;
  const wasGrounded = prev.airworthy === false;
  const wasOutOfProduction = prev.outOfProduction === true;

  await updateDoc(aircraftDoc(tail), {
    airworthy: true,
    groundingCauseType: null,
    groundingCauseId: null,
    groundingReason: null,
    groundedAt: null,
    groundedBy: null,
    outOfProduction: false,
    outOfProductionReason: null,
    outOfProductionAt: null,
    outOfProductionBy: null,
    updatedAt: serverTimestamp(),
  });

  if (!wasGrounded) return;
  let summary = wasOutOfProduction
    ? "Returned to service (was out of production)"
    : "Ungrounded";
  if (reason.kind === "defect-resolved") {
    const woSuffix = reason.workOrder ? ` (WO ${reason.workOrder})` : "";
    summary = `Ungrounded — linked defect "${reason.defectTitle}" resolved${woSuffix}`;
  } else if (reason.kind === "event-closed") {
    const woSuffix = reason.workOrder ? ` (WO ${reason.workOrder})` : "";
    summary = `Ungrounded — linked event "${reason.eventTitle}" closed${woSuffix}`;
  }
  logAudit(tail, {
    action: "update",
    entity: "aircraft",
    summary,
  });
}

// Find aircraft grounded with a given cause id (defect or event). Used by
// resolveDefect / resolveEvent to auto-lift groundings tied to the item being
// closed. Returns tail numbers — callers feed them straight into liftGrounding.
export async function findAircraftGroundedByCause(
  causeType: GroundingCauseType,
  causeId: string,
): Promise<string[]> {
  const q = query(
    aircraftCol(),
    where("groundingCauseType", "==", causeType),
    where("groundingCauseId", "==", causeId),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => (d.data() as Aircraft).tailNumber);
}

export async function updateAircraftModel(
  tailNumber: string,
  model: string,
): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  const trimmed = model.trim();
  if (!trimmed) throw new Error("Model cannot be empty.");

  const existing = await getDoc(aircraftDoc(tail));
  const prev = existing.data() as Aircraft | undefined;

  await updateDoc(aircraftDoc(tail), {
    model: trimmed,
    updatedAt: serverTimestamp(),
  });

  if (prev && prev.model !== trimmed) {
    logAudit(tail, {
      action: "update",
      entity: "aircraft",
      summary: `Model changed: ${prev.model} → ${trimmed}`,
    });
  }
}

// Toggle whether the Flightlogger TTAF sync touches this aircraft. Stored
// as a literal boolean (not "default-on") so the Settings table can show an
// unambiguous checked/unchecked state and so writes are idempotent.
export async function updateSyncTtafFromFlightlogger(
  tailNumber: string,
  enabled: boolean,
): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  const existing = await getDoc(aircraftDoc(tail));
  if (!existing.exists()) throw new Error(`Aircraft ${tail} not found.`);
  const prev = existing.data() as Aircraft;
  // Treat absent as enabled (the default behaviour) when comparing — keeps
  // first-time toggles from logging a no-op audit entry.
  const before = prev.syncTtafFromFlightlogger !== false;
  if (before === enabled) return;

  await updateDoc(aircraftDoc(tail), {
    syncTtafFromFlightlogger: enabled,
    updatedAt: serverTimestamp(),
  });

  logAudit(tail, {
    action: "update",
    entity: "aircraft",
    summary: enabled
      ? "Flightlogger sync enabled (TTAF + landings)"
      : "Flightlogger sync disabled — TTAF + landings must be updated manually",
  });
}

export async function deleteAircraft(tailNumber: string): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  await deleteDoc(aircraftDoc(tail));
  logAudit(tail, {
    action: "delete",
    entity: "aircraft",
    summary: `Aircraft ${tail} deleted`,
  });
}

export async function updateTtafManual(
  tailNumber: string,
  totalTimeMinutes: number,
  byUid: string,
): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  if (!Number.isFinite(totalTimeMinutes) || totalTimeMinutes < 0) {
    throw new Error("TTAF must be a non-negative value.");
  }
  const existing = await getDoc(aircraftDoc(tail));
  const prev = existing.data() as Aircraft | undefined;
  const before = prev?.totalTimeMinutes ?? null;

  await updateDoc(aircraftDoc(tail), {
    totalTimeMinutes,
    // Snapshot the prior value so the overview can render the "Last flight"
    // delta. Only meaningful when there was already a stored TTAF.
    previousTotalTimeMinutes: before,
    totalTimeUpdatedAt: serverTimestamp(),
    totalTimeUpdatedBy: byUid,
    totalTimeSource: "manual",
    updatedAt: serverTimestamp(),
  });

  logAudit(tail, {
    action: "update",
    entity: "ttaf",
    summary: `TTAF: ${formatMinutesAsDuration(before)} → ${formatMinutesAsDuration(
      totalTimeMinutes,
    )} (source: manual${
      before != null && totalTimeMinutes < before ? ", decreased" : ""
    })`,
    ttafMinutes: totalTimeMinutes,
    ttafSource: "manual",
  });
}

// Manual landings entry for aircraft excluded from the Flightlogger sync
// (turboprops), which have no other way to get a count onto the card.
export async function updateLandingsManual(
  tailNumber: string,
  totalLandings: number,
): Promise<void> {
  const tail = normaliseTailNumber(tailNumber);
  if (!Number.isInteger(totalLandings) || totalLandings < 0) {
    throw new Error("Landings must be a whole number, 0 or more.");
  }
  const existing = await getDoc(aircraftDoc(tail));
  const prev = existing.data() as Aircraft | undefined;
  const before = prev?.totalLandings ?? null;

  await updateDoc(aircraftDoc(tail), {
    totalLandings,
    updatedAt: serverTimestamp(),
  });

  logAudit(tail, {
    action: "update",
    entity: "ttaf",
    summary: `Landings: ${before ?? "—"} → ${totalLandings} (source: manual${
      before != null && totalLandings < before ? ", decreased" : ""
    })`,
  });
}
