import {
  Timestamp,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { requireCurrentUserCtx } from "@/lib/currentUser";
import type { NaReason } from "@/adsb/types";
import {
  ammAnswerId,
  type AmmAnswer,
  type AmmAnswerVersion,
  type AmmItem,
  type AmmItemStatus,
  type AmmManual,
  type AmmRowContent,
  type AmmStatus,
  type ManualRevision,
} from "@/adsb/amm";
import type { AmmImportPlan } from "@/adsb/ammSheet";

// AMM Chapter 4 & 5 limits (Compliance module): manuals (`ammManuals`), their
// rows (`ammItems`) and the AMP-review answers per aircraft (`ammAnswers`).
// Members only. Answers are never deleted — a changed answer keeps the old
// one in its history.

const manualDoc = (id: string) => doc(db, "ammManuals", id);
const itemDoc = (id: string) => doc(db, "ammItems", id);
const answerDoc = (id: string) => doc(db, "ammAnswers", id);

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function docToManual(id: string, d: Record<string, unknown>): AmmManual {
  return {
    id,
    title: str(d.title),
    partNumber: str(d.partNumber),
    models: Array.isArray(d.models) ? d.models.filter((m): m is string => typeof m === "string") : [],
    revision: str(d.revision),
    details: Array.isArray(d.details) ? (d.details as AmmManual["details"]) : [],
    history: Array.isArray(d.history) ? (d.history as ManualRevision[]) : [],
    createdAt: (d.createdAt as Timestamp | null) ?? null,
    createdBy: str(d.createdBy),
    updatedAt: (d.updatedAt as Timestamp | null) ?? null,
    updatedBy: str(d.updatedBy),
  };
}

function docToItem(id: string, d: Record<string, unknown>): AmmItem {
  return {
    id,
    manualId: str(d.manualId),
    key: str(d.key),
    group: str(d.group),
    ch: str(d.ch),
    ref: str(d.ref),
    ata: str(d.ata),
    item: str(d.item),
    limit: str(d.limit),
    hours: num(d.hours),
    months: num(d.months),
    other: str(d.other),
    tolerance: str(d.tolerance),
    applies: str(d.applies),
    serialRanges: str(d.serialRanges),
    kind: str(d.kind),
    pageDate: str(d.pageDate),
    links: str(d.links),
    remarks: str(d.remarks),
    order: num(d.order) ?? 0,
    status: (d.status as AmmItemStatus) ?? "in-force",
    version: num(d.version) ?? 1,
    revision: str(d.revision),
    removedIn: str(d.removedIn),
    updatedAt: (d.updatedAt as Timestamp | null) ?? null,
    updatedBy: str(d.updatedBy),
  };
}

function docToAnswer(id: string, d: Record<string, unknown>): AmmAnswer {
  return {
    id,
    itemId: str(d.itemId),
    manualId: str(d.manualId),
    tail: str(d.tail),
    status: (d.status as AmmStatus) ?? "open",
    reason: (d.reason as NaReason | null) ?? null,
    note: str(d.note),
    lastDate: str(d.lastDate),
    lastTtaf: num(d.lastTtaf),
    wo: str(d.wo),
    itemVersion: num(d.itemVersion) ?? 0,
    revision: str(d.revision),
    by: str(d.by),
    at: (d.at as Timestamp | null) ?? null,
    history: Array.isArray(d.history) ? (d.history as AmmAnswerVersion[]) : [],
  };
}

function subscribe<T>(
  name: string,
  map: (id: string, d: Record<string, unknown>) => T,
  cb: (rows: T[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    collection(db, name),
    (snap) => cb(snap.docs.map((d) => map(d.id, d.data({ serverTimestamps: "estimate" })))),
    (err) => onError?.(err),
  );
}

export const subscribeAmmManuals = (cb: (m: AmmManual[]) => void, onError?: (e: Error) => void) =>
  subscribe("ammManuals", docToManual, cb, onError);
export const subscribeAmmItems = (cb: (m: AmmItem[]) => void, onError?: (e: Error) => void) =>
  subscribe("ammItems", docToItem, cb, onError);
export const subscribeAmmAnswers = (cb: (m: AmmAnswer[]) => void, onError?: (e: Error) => void) =>
  subscribe("ammAnswers", docToAnswer, cb, onError);

// ── Import ───────────────────────────────────────────────────────────────

type Op = (b: ReturnType<typeof writeBatch>) => void;

async function commit(ops: Op[]): Promise<void> {
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + 400)) op(batch);
    await batch.commit();
  }
}

const contentOf = (c: AmmRowContent): AmmRowContent => ({
  key: c.key,
  group: c.group,
  ch: c.ch,
  ref: c.ref,
  ata: c.ata,
  item: c.item,
  limit: c.limit,
  hours: c.hours,
  months: c.months,
  other: c.other,
  tolerance: c.tolerance,
  applies: c.applies,
  serialRanges: c.serialRanges,
  kind: c.kind,
  pageDate: c.pageDate,
  links: c.links,
  remarks: c.remarks,
});

// Writes a planned import: the manual (new, or brought to the sheet's
// revision, with a line in its revision record) and its rows. Rows changed
// in substance get a new version — the answers given on the old one show as
// Re-assess. Rows the sheet no longer has are marked removed, not deleted.
export async function applyAmmImport(plan: AmmImportPlan, allItems: AmmItem[]): Promise<string> {
  const user = requireCurrentUserCtx();
  const now = Timestamp.now();
  const manualId = plan.existing?.id ?? doc(collection(db, "ammManuals")).id;
  const rev = plan.manual.revision.trim();
  const stamp = { updatedAt: serverTimestamp(), updatedBy: user.initials };
  const ops: Op[] = [];

  const line: ManualRevision = {
    revision: rev,
    at: now,
    by: user.initials,
    added: plan.added.length,
    changed: plan.changed.length + plan.reinstated.length,
    updated: plan.updated.length,
    removed: plan.removed.length,
  };
  const manualData = {
    title: plan.manual.title,
    partNumber: plan.manual.partNumber,
    models: plan.manual.models,
    revision: rev,
    details: plan.manual.details,
    history: [...(plan.existing?.history ?? []), line],
    ...stamp,
  };
  ops.push((b) =>
    plan.existing
      ? b.update(manualDoc(manualId), manualData)
      : b.set(manualDoc(manualId), { ...manualData, createdAt: serverTimestamp(), createdBy: user.initials }),
  );

  const order = (key: string) => plan.order.get(key) ?? 0;
  for (const r of plan.added) {
    const id = doc(collection(db, "ammItems")).id;
    ops.push((b) =>
      b.set(itemDoc(id), {
        ...contentOf(r.content),
        manualId,
        order: order(r.content.key),
        status: "in-force",
        version: 1,
        revision: rev,
        removedIn: "",
        ...stamp,
      }),
    );
  }
  for (const c of [...plan.changed, ...plan.reinstated]) {
    ops.push((b) =>
      b.update(itemDoc(c.item.id), {
        ...contentOf(c.row.content),
        order: order(c.row.content.key),
        status: "in-force",
        version: c.item.version + 1,
        revision: rev,
        removedIn: "",
        ...stamp,
      }),
    );
  }
  for (const c of plan.updated) {
    ops.push((b) => b.update(itemDoc(c.item.id), { ...contentOf(c.row.content), order: order(c.row.content.key), ...stamp }));
  }
  // Unchanged rows only follow the sheet's order.
  const touched = new Set([...plan.changed, ...plan.reinstated, ...plan.updated].map((c) => c.item.id));
  for (const item of allItems) {
    if (item.manualId !== manualId || item.status !== "in-force" || touched.has(item.id)) continue;
    const o = plan.order.get(item.key);
    if (o !== undefined && o !== item.order) ops.push((b) => b.update(itemDoc(item.id), { order: o }));
  }
  for (const item of plan.removed) {
    ops.push((b) => b.update(itemDoc(item.id), { status: "removed", removedIn: rev, ...stamp }));
  }

  await commit(ops);
  return manualId;
}

// A manual nobody has answered against can be deleted with its rows (a wrong
// file imported). Once answers exist, it stays.
export async function deleteManual(manual: AmmManual, items: AmmItem[], answerCount: number): Promise<void> {
  if (answerCount > 0) {
    throw new Error(
      `${answerCount} answer${answerCount === 1 ? " is" : "s are"} recorded against this manual — it can't be deleted.`,
    );
  }
  const ops: Op[] = items.filter((i) => i.manualId === manual.id).map((i) => (b) => b.delete(itemDoc(i.id)));
  ops.push((b) => b.delete(manualDoc(manual.id)));
  await commit(ops);
}

// ── Answers ──────────────────────────────────────────────────────────────

export type AmmAnswerInput = {
  status: AmmStatus;
  reason: NaReason | null;
  note: string;
  // In AMP only — the last time it was done, from the maintenance history.
  lastDate: string;
  lastTtaf: number | null;
  wo: string;
};

export function ammReasonMissing(a: AmmAnswerInput): boolean {
  return a.status === "na" && !a.note.trim() && (!a.reason || a.reason === "other");
}

// Records one answer on one or more rows of one aircraft. A row that already
// has an answer keeps the old one in its history. With `keepLastDone` (an
// answer given on several rows at once), a last-done field left empty keeps
// what each row had.
export async function saveAmmAnswers(
  targets: { item: AmmItem; tail: string }[],
  answer: AmmAnswerInput,
  existing: Map<string, AmmAnswer>,
  keepLastDone = false,
): Promise<void> {
  if (ammReasonMissing(answer)) throw new Error("Give the reason it doesn't apply.");
  const user = requireCurrentUserCtx();
  const now = Timestamp.now();
  const amp = answer.status === "amp";
  await commit(
    targets.map(({ item, tail }) => (b) => {
      const id = ammAnswerId(item.id, tail);
      const prev = existing.get(id);
      const keep = keepLastDone && prev?.status === "amp";
      const history: AmmAnswerVersion[] = prev ? [...prev.history] : [];
      if (prev?.at) {
        history.push({
          status: prev.status,
          reason: prev.reason,
          note: prev.note,
          lastDate: prev.lastDate,
          lastTtaf: prev.lastTtaf,
          wo: prev.wo,
          itemVersion: prev.itemVersion,
          revision: prev.revision,
          by: prev.by,
          at: prev.at,
        });
      }
      b.set(answerDoc(id), {
        itemId: item.id,
        manualId: item.manualId,
        tail,
        status: answer.status,
        reason: answer.status === "na" ? (answer.reason ?? "other") : null,
        note: answer.note.trim(),
        lastDate: amp ? answer.lastDate || (keep ? (prev?.lastDate ?? "") : "") : "",
        lastTtaf: amp ? (answer.lastTtaf ?? (keep ? (prev?.lastTtaf ?? null) : null)) : null,
        wo: amp ? answer.wo.trim() || (keep ? (prev?.wo ?? "") : "") : "",
        itemVersion: item.version,
        revision: item.revision,
        by: user.initials,
        at: now,
        history,
      });
    }),
  );
}
