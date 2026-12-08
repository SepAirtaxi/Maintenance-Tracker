import {
  Timestamp,
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { requireCurrentUserCtx } from "@/lib/currentUser";
import { linkStorage, type LinkChoice } from "@/adsb/links";
import { assessmentId } from "@/adsb/matching";
import { fromLegacyRef } from "@/adsb/compliance";
import type {
  ActionType,
  AdAuthority,
  AdsbItem,
  AdsbKind,
  AnswerStatus,
  AnswerVersion,
  Assessment,
  ComplianceDetails,
  ItemLink,
  ItemStatus,
  LinkRel,
  NaReason,
  TargetCategory,
  TargetRef,
} from "@/adsb/types";

// AD/SB library records (`adsbItems`) and the answers given on each
// aircraft / component line (`adsbAssessments`). Members only.

const itemsCol = () => collection(db, "adsbItems");
const itemDoc = (id: string) => doc(db, "adsbItems", id);
const answerDoc = (id: string) => doc(db, "adsbAssessments", id);

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];

function docToItem(id: string, d: Record<string, unknown>): AdsbItem {
  return {
    id,
    kind: (d.kind as AdsbKind) ?? "AD",
    number: str(d.number),
    revision: str(d.revision),
    part: str(d.part),
    actionType: (d.actionType as ActionType) ?? "one-time",
    timing: str(d.timing),
    summary: str(d.summary),
    authority: (d.authority as AdAuthority | null) ?? null,
    issuer: str(d.issuer),
    subject: str(d.subject),
    ata: str(d.ata),
    issueDate: str(d.issueDate),
    effectiveDate: str(d.effectiveDate),
    status: (d.status as ItemStatus) ?? "in-force",
    category: (d.category as TargetCategory) ?? "airframe",
    affectedTypes: strArr(d.affectedTypes),
    serialRanges: str(d.serialRanges),
    conditions: strArr(d.conditions),
    applicabilityText: str(d.applicabilityText),
    url: str(d.url),
    remarks: str(d.remarks),
    links: Array.isArray(d.links) ? (d.links as ItemLink[]) : [],
    createdAt: (d.createdAt as Timestamp | null) ?? null,
    createdBy: str(d.createdBy),
    updatedAt: (d.updatedAt as Timestamp | null) ?? null,
    updatedBy: str(d.updatedBy),
  };
}

function docToAnswer(id: string, d: Record<string, unknown>): Assessment {
  const status = (d.status as AnswerStatus) ?? "open";
  const ref = str(d.ref);
  const wo = str(d.wo);
  const doneDate = str(d.doneDate);
  const doneTtaf = typeof d.doneTtaf === "number" ? d.doneTtaf : null;
  // Seeding-era answers hold AMS's date/TTAF as reference text — read them
  // as details (see adsb/compliance.ts).
  const legacy =
    status === "complied" && !wo && !doneDate && doneTtaf == null ? fromLegacyRef(ref) : null;
  return {
    id,
    itemId: str(d.itemId),
    targetType: (d.targetType as Assessment["targetType"]) ?? "aircraft",
    targetId: str(d.targetId),
    tail: str(d.tail),
    status,
    reason: (d.reason as NaReason | null) ?? null,
    note: str(d.note),
    ref: legacy?.ref ?? ref,
    wo,
    doneDate: legacy?.doneDate ?? doneDate,
    doneTtaf: legacy ? legacy.doneTtaf : doneTtaf,
    revision: str(d.revision),
    by: str(d.by),
    at: (d.at as Timestamp | null) ?? null,
    history: Array.isArray(d.history) ? (d.history as AnswerVersion[]) : [],
  };
}

export function subscribeAdsbItems(
  cb: (items: AdsbItem[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    itemsCol(),
    (snap) =>
      cb(snap.docs.map((d) => docToItem(d.id, d.data({ serverTimestamps: "estimate" })))),
    (err) => onError?.(err),
  );
}

export function subscribeAssessments(
  cb: (answers: Assessment[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    collection(db, "adsbAssessments"),
    (snap) =>
      cb(snap.docs.map((d) => docToAnswer(d.id, d.data({ serverTimestamps: "estimate" })))),
    (err) => onError?.(err),
  );
}

// ── Library records ──────────────────────────────────────────────────────

export type ItemInput = Omit<
  AdsbItem,
  "id" | "links" | "createdAt" | "createdBy" | "updatedAt" | "updatedBy"
>;

// Fields every part of one AD/SB shares — copied to the linked parts when
// asked, so the applicability is typed once.
export const SHARED_FIELDS = [
  "kind",
  "number",
  "revision",
  "authority",
  "issuer",
  "subject",
  "ata",
  "issueDate",
  "effectiveDate",
  "status",
  "category",
  "affectedTypes",
  "serialRanges",
  "conditions",
  "applicabilityText",
  "url",
] as const;

function normaliseItem(input: ItemInput): ItemInput {
  const number = input.number.trim();
  if (!number) throw new Error("Number is required.");
  if (!input.subject.trim()) throw new Error("Subject is required.");
  const uniq = (xs: string[]) =>
    [...new Set(xs.map((s) => s.trim()).filter(Boolean))];
  return {
    ...input,
    number,
    revision: input.revision.trim(),
    part: input.part.trim(),
    timing: input.timing.trim(),
    summary: input.summary.trim(),
    authority: input.kind === "AD" ? (input.authority ?? "EASA") : null,
    issuer: input.kind === "SB" ? input.issuer.trim() : "",
    subject: input.subject.trim(),
    ata: input.ata.trim(),
    affectedTypes: uniq(input.affectedTypes),
    serialRanges: input.serialRanges
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join("\n"),
    conditions: uniq(input.conditions),
    applicabilityText: input.applicabilityText.trim(),
    url: input.url.trim(),
    remarks: input.remarks.trim(),
  };
}

export async function createItem(
  input: ItemInput,
  link?: { choice: LinkChoice; otherId: string },
): Promise<string> {
  const user = requireCurrentUserCtx();
  const data = normaliseItem(input);
  const ref = await addDoc(itemsCol(), {
    ...data,
    links: [],
    createdAt: serverTimestamp(),
    createdBy: user.initials,
    updatedAt: serverTimestamp(),
    updatedBy: user.initials,
  });
  if (link) await addLink(link.choice, ref.id, link.otherId);
  return ref.id;
}

export async function updateItem(
  id: string,
  input: ItemInput,
  copySharedTo: string[] = [],
): Promise<void> {
  const user = requireCurrentUserCtx();
  const data = normaliseItem(input);
  const batch = writeBatch(db);
  const stamp = { updatedAt: serverTimestamp(), updatedBy: user.initials };
  batch.update(itemDoc(id), { ...data, ...stamp });
  if (copySharedTo.length) {
    const shared: Record<string, unknown> = {};
    for (const k of SHARED_FIELDS) shared[k] = data[k];
    for (const other of copySharedTo) batch.update(itemDoc(other), { ...shared, ...stamp });
  }
  await batch.commit();
}

// Only a record nobody has answered yet can be deleted (a typo, a wrong
// entry). Once answers exist, mark it cancelled or superseded instead.
export async function deleteItem(
  item: AdsbItem,
  allItems: AdsbItem[],
  answerCount: number,
): Promise<void> {
  if (answerCount > 0) {
    throw new Error(
      `${answerCount} answer${answerCount === 1 ? " is" : "s are"} recorded on this record — set it to cancelled or superseded instead of deleting it.`,
    );
  }
  const batch = writeBatch(db);
  for (const o of allItems) {
    const stale = o.links.filter((l) => l.to === item.id);
    if (stale.length) batch.update(itemDoc(o.id), { links: arrayRemove(...stale) });
  }
  batch.delete(itemDoc(item.id));
  await batch.commit();
}

// ── Links ────────────────────────────────────────────────────────────────

export async function addLink(
  choice: LinkChoice,
  thisId: string,
  otherId: string,
): Promise<void> {
  if (thisId === otherId) throw new Error("A record can't be linked to itself.");
  const user = requireCurrentUserCtx();
  const { from, to, rel } = linkStorage(choice, thisId, otherId);
  const batch = writeBatch(db);
  batch.update(itemDoc(from), {
    links: arrayUnion({ to, rel }),
    updatedAt: serverTimestamp(),
    updatedBy: user.initials,
  });
  // The older record of a supersession is no longer in force.
  if (rel === "supersedes") {
    batch.update(itemDoc(to), {
      status: "superseded",
      updatedAt: serverTimestamp(),
      updatedBy: user.initials,
    });
  }
  await batch.commit();
}

export async function removeLink(ownerId: string, link: ItemLink): Promise<void> {
  const user = requireCurrentUserCtx();
  await updateDoc(itemDoc(ownerId), {
    links: arrayRemove({ to: link.to, rel: link.rel }),
    updatedAt: serverTimestamp(),
    updatedBy: user.initials,
  });
}

// ── Import (seeding the library from a sheet) ────────────────────────────

export type ImportLink = { rel: LinkRel; to: { row: number } | { id: string } };
export type ImportNewRecord = { row: number; input: ItemInput; links: ImportLink[] };
// url: a document link for a record that has none, "" to remove its link,
// null to leave it.
export type ImportExistingUpdate = { itemId: string; links: ImportLink[]; affectedTypes: string[]; url: string | null };

// Creates the new records (with their links) and adds missing links,
// affected types and document links (only where there's none — or removes
// a dead one when the sheet says so) to records already in the library. Links to sheet rows that
// aren't being imported are dropped. A "supersedes" link marks the older
// record superseded, as linking by hand does. Answers are written separately
// (importAnswers), using the ids handed back here for the new records.
export async function importRecords(
  records: ImportNewRecord[],
  existing: ImportExistingUpdate[],
): Promise<{
  created: number;
  linksAdded: number;
  recordsWidened: number;
  urlsAdded: number;
  urlsRemoved: number;
  idByRow: Map<number, string>;
}> {
  const user = requireCurrentUserCtx();
  const idByRow = new Map<number, string>();
  for (const r of records) idByRow.set(r.row, doc(itemsCol()).id);
  const toId = (t: ImportLink["to"]) => ("id" in t ? t.id : (idByRow.get(t.row) ?? null));

  const resolved = (links: ImportLink[]) => {
    const out: ItemLink[] = [];
    for (const l of links) {
      const to = toId(l.to);
      if (to && !out.some((o) => o.to === to && o.rel === l.rel)) out.push({ to, rel: l.rel });
    }
    return out;
  };

  const supersededIds = new Set<string>();
  const newDocs = records.map((r) => {
    const links = resolved(r.links);
    for (const l of links) if (l.rel === "supersedes") supersededIds.add(l.to);
    return { id: idByRow.get(r.row)!, data: normaliseItem(r.input), links };
  });
  const existingUpdates = existing
    .map((e) => ({
      id: e.itemId,
      links: resolved(e.links),
      types: [...new Set(e.affectedTypes.map((t) => t.trim()).filter(Boolean))],
      url: e.url === null ? null : e.url.trim(),
    }))
    .filter((e) => e.links.length > 0 || e.types.length > 0 || e.url !== null);
  for (const e of existingUpdates) {
    for (const l of e.links) if (l.rel === "supersedes") supersededIds.add(l.to);
  }

  type Op = (b: ReturnType<typeof writeBatch>) => void;
  const ops: Op[] = [];
  const newIds = new Set(newDocs.map((d) => d.id));
  for (const d of newDocs) {
    ops.push((b) =>
      b.set(itemDoc(d.id), {
        ...d.data,
        status: supersededIds.has(d.id) ? "superseded" : d.data.status,
        links: d.links,
        createdAt: serverTimestamp(),
        createdBy: user.initials,
        updatedAt: serverTimestamp(),
        updatedBy: user.initials,
      }),
    );
  }
  const stamp = () => ({ updatedAt: serverTimestamp(), updatedBy: user.initials });
  for (const e of existingUpdates) {
    const change: Record<string, unknown> = { ...stamp() };
    if (e.links.length) change.links = arrayUnion(...e.links);
    if (e.types.length) change.affectedTypes = arrayUnion(...e.types);
    if (e.url !== null) change.url = e.url;
    ops.push((b) => b.update(itemDoc(e.id), change));
  }
  for (const id of supersededIds) {
    if (!newIds.has(id)) ops.push((b) => b.update(itemDoc(id), { status: "superseded", ...stamp() }));
  }

  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + 400)) op(batch);
    await batch.commit();
  }
  return {
    idByRow,
    created: newDocs.length,
    linksAdded: newDocs.reduce((n, d) => n + d.links.length, 0) + existingUpdates.reduce((n, e) => n + e.links.length, 0),
    recordsWidened: existingUpdates.filter((e) => e.types.length > 0).length,
    urlsAdded: existingUpdates.filter((e) => e.url).length,
    urlsRemoved: existingUpdates.filter((e) => e.url === "").length,
  };
}

// ── Answers ──────────────────────────────────────────────────────────────

export type AnswerInput = {
  status: AnswerStatus;
  reason: NaReason | null;
  note: string;
  ref: string;
  // Complied only — see ComplianceDetails. Optional so callers that don't
  // take them (bulk N/A, quick N/A) needn't pass them.
  wo?: string;
  doneDate?: string;
  doneTtaf?: number | null;
};

export type AnswerTarget = {
  item: AdsbItem;
  target: TargetRef;
  tail: string;
};

// An N/A or Not adopted answer needs a reason: a listed one, or a note.
export function answerReasonMissing(answer: AnswerInput): boolean {
  return (
    (answer.status === "na" || answer.status === "not-adopted") &&
    !answer.note.trim() &&
    (!answer.reason || answer.reason === "other")
  );
}

type AnswerWrite = {
  itemId: string;
  revision: string; // the record's revision the answer is given against
  target: TargetRef;
  tail: string;
  answer: AnswerInput;
};

// Writes answers in batches. A line that already has an answer keeps the old
// one in its history.
async function writeAnswers(writes: AnswerWrite[], existing: Map<string, Assessment>): Promise<void> {
  const user = requireCurrentUserCtx();
  const now = Timestamp.now();
  for (let i = 0; i < writes.length; i += 400) {
    const batch = writeBatch(db);
    for (const w of writes.slice(i, i + 400)) {
      const id = assessmentId(w.itemId, w.target);
      const prev = existing.get(id);
      const history: AnswerVersion[] = prev ? [...prev.history] : [];
      if (prev && prev.at) {
        history.push({
          status: prev.status,
          reason: prev.reason,
          note: prev.note,
          ref: prev.ref,
          wo: prev.wo,
          doneDate: prev.doneDate,
          doneTtaf: prev.doneTtaf,
          revision: prev.revision,
          by: prev.by,
          at: prev.at,
        });
      }
      const a = w.answer;
      const complied = a.status === "complied";
      batch.set(answerDoc(id), {
        itemId: w.itemId,
        targetType: w.target.type,
        targetId: w.target.id,
        tail: w.tail,
        status: a.status,
        reason: a.status === "na" ? (a.reason ?? "other") : null,
        note: a.note.trim(),
        ref: complied ? a.ref.trim() : "",
        wo: complied ? (a.wo ?? "").trim() : "",
        doneDate: complied ? (a.doneDate ?? "") : "",
        doneTtaf: complied ? (a.doneTtaf ?? null) : null,
        revision: w.revision,
        by: user.initials,
        at: now,
        history,
      });
    }
    await batch.commit();
  }
}

// Records one answer on one or more lines.
export async function saveAnswers(
  targets: AnswerTarget[],
  answer: AnswerInput,
  existing: Map<string, Assessment>,
): Promise<void> {
  if (answerReasonMissing(answer)) throw new Error("Give the reason it doesn't apply / isn't adopted.");
  await writeAnswers(
    targets.map((t) => ({ itemId: t.item.id, revision: t.item.revision, target: t.target, tail: t.tail, answer })),
    existing,
  );
}

// Adds the work order / date / TTAF an import sheet gives to Complied
// answers that lack them. Nothing an answer already says is changed: the
// details only fill empty fields, the answer stays on its revision (so a
// Re-assess stays Re-assess), and the version before goes into its history.
// Stamped with the importing person's initials, like any change.
export async function fillComplianceDetails(
  fills: { answer: Assessment; details: Partial<ComplianceDetails> }[],
  existing: Map<string, Assessment>,
): Promise<number> {
  const writes: AnswerWrite[] = fills.map(({ answer: a, details: d }) => ({
    itemId: a.itemId,
    revision: a.revision,
    target: { type: a.targetType, id: a.targetId },
    tail: a.tail,
    answer: {
      status: a.status,
      reason: a.reason,
      note: a.note,
      ref: a.ref,
      wo: a.wo || d.wo || "",
      doneDate: a.doneDate || d.doneDate || "",
      doneTtaf: a.doneTtaf ?? d.doneTtaf ?? null,
    },
  }));
  await writeAnswers(writes, existing);
  return writes.length;
}

export type ImportAnswer = {
  itemId: string;
  revision: string;
  target: TargetRef;
  tail: string;
  answer: AnswerInput;
};

// Answers read from an import sheet (e.g. an aircraft's AMS compliance
// history), one per line, stamped with the importing person's initials — by
// importing, they give them. Lines that already had an answer are left out by
// the import preview; any that slipped in keep the old answer in history.
export async function importAnswers(answers: ImportAnswer[], existing: Map<string, Assessment>): Promise<number> {
  const bad = answers.find((a) => answerReasonMissing(a.answer));
  if (bad) throw new Error("An N/A or Not adopted answer has no reason.");
  await writeAnswers(answers, existing);
  return answers.length;
}
