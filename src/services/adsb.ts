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
import type {
  ActionType,
  AdAuthority,
  AdsbItem,
  AdsbKind,
  AnswerStatus,
  AnswerVersion,
  Assessment,
  ItemLink,
  ItemStatus,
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
  return {
    id,
    itemId: str(d.itemId),
    targetType: (d.targetType as Assessment["targetType"]) ?? "aircraft",
    targetId: str(d.targetId),
    tail: str(d.tail),
    status: (d.status as AnswerStatus) ?? "open",
    reason: (d.reason as NaReason | null) ?? null,
    note: str(d.note),
    ref: str(d.ref),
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

// ── Answers ──────────────────────────────────────────────────────────────

export type AnswerInput = {
  status: AnswerStatus;
  reason: NaReason | null;
  note: string;
  ref: string;
};

export type AnswerTarget = {
  item: AdsbItem;
  target: TargetRef;
  tail: string;
};

// Records one answer on one or more lines. A line that already has an answer
// keeps the old one in its history.
export async function saveAnswers(
  targets: AnswerTarget[],
  answer: AnswerInput,
  existing: Map<string, Assessment>,
): Promise<void> {
  const user = requireCurrentUserCtx();
  if ((answer.status === "na" || answer.status === "not-adopted") && !answer.note.trim() && (!answer.reason || answer.reason === "other")) {
    throw new Error("Give the reason it doesn't apply / isn't adopted.");
  }
  const now = Timestamp.now();
  for (let i = 0; i < targets.length; i += 400) {
    const batch = writeBatch(db);
    for (const t of targets.slice(i, i + 400)) {
      const id = assessmentId(t.item.id, t.target);
      const prev = existing.get(id);
      const history: AnswerVersion[] = prev ? [...prev.history] : [];
      if (prev && prev.at) {
        history.push({
          status: prev.status,
          reason: prev.reason,
          note: prev.note,
          ref: prev.ref,
          revision: prev.revision,
          by: prev.by,
          at: prev.at,
        });
      }
      batch.set(answerDoc(id), {
        itemId: t.item.id,
        targetType: t.target.type,
        targetId: t.target.id,
        tail: t.tail,
        status: answer.status,
        reason: answer.status === "na" ? (answer.reason ?? "other") : null,
        note: answer.note.trim(),
        ref: answer.status === "complied" ? answer.ref.trim() : "",
        revision: t.item.revision,
        by: user.initials,
        at: now,
        history,
      });
    }
    await batch.commit();
  }
}
