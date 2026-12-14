import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  arrayUnion,
  writeBatch,
} from "firebase/firestore";
import { startOfDay } from "date-fns";
import { db } from "@/lib/firebase";
import { requireCurrentUserCtx } from "@/lib/currentUser";
import { cleanRepeat, parseRepeat, type RepeatInput } from "@/lib/repeat";
import type { DeptEvent } from "@/types";

// Department events (audits, meetings, visits). Members only.

const eventsCol = () => collection(db, "deptEvents");
const eventDoc = (id: string) => doc(db, "deptEvents", id);

export type DeptEventInput = {
  title: string;
  from: Date;
  to: Date;
  startTime: string | null;
  endTime: string | null;
  attendeeIds: string[];
  // Null = a one-off. A series keeps its `skip` list across edits.
  repeat: RepeatInput | null;
};

function docToDeptEvent(id: string, data: Record<string, unknown>): DeptEvent {
  const raw = data.attendeeIds;
  return {
    id,
    title: (data.title as string) ?? "",
    from: data.from as Timestamp,
    to: (data.to as Timestamp) ?? (data.from as Timestamp),
    startTime: (data.startTime as string | null) ?? null,
    endTime: (data.endTime as string | null) ?? null,
    attendeeIds: Array.isArray(raw)
      ? (raw.filter((v) => typeof v === "string") as string[])
      : [],
    repeat: parseRepeat(data.repeat),
    createdAt: data.createdAt as Timestamp,
    createdBy: (data.createdBy as string) ?? "",
    updatedAt: data.updatedAt as Timestamp,
  };
}

export function subscribeDeptEvents(
  callback: (events: DeptEvent[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    query(eventsCol()),
    (snap) => {
      callback(
        snap.docs.map((d) => docToDeptEvent(d.id, d.data())).filter((e) => !!e.from),
      );
    },
    (err) => onError?.(err),
  );
}

function clean(input: DeptEventInput) {
  const title = input.title.trim();
  if (!title) throw new Error("Write what the event is.");
  const from = startOfDay(input.from);
  const to = startOfDay(input.to);
  if (to < from) throw new Error("The last day can't be before the first day.");
  const singleDay = from.getTime() === to.getTime();
  const startTime = singleDay ? input.startTime || null : null;
  const endTime = singleDay ? input.endTime || null : null;
  if (startTime && endTime && endTime <= startTime) {
    throw new Error("The end time must be after the start time.");
  }
  return {
    title,
    from: Timestamp.fromDate(from),
    to: Timestamp.fromDate(to),
    startTime,
    endTime,
    attendeeIds: Array.from(new Set(input.attendeeIds)),
    repeat: cleanRepeat(input.repeat, from, to),
  };
}

export async function createDeptEvent(input: DeptEventInput): Promise<string> {
  const user = requireCurrentUserCtx();
  const ref = await addDoc(eventsCol(), {
    ...clean(input),
    createdAt: serverTimestamp(),
    createdBy: user.initials,
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateDeptEvent(
  id: string,
  input: DeptEventInput,
): Promise<void> {
  await updateDoc(eventDoc(id), { ...clean(input), updatedAt: serverTimestamp() });
}

export async function deleteDeptEvent(id: string): Promise<void> {
  await deleteDoc(eventDoc(id));
}

// Take one date out of a series ("delete just this one").
export async function skipDeptEventOccurrence(seriesId: string, key: string): Promise<void> {
  await updateDoc(eventDoc(seriesId), {
    "repeat.skip": arrayUnion(key),
    updatedAt: serverTimestamp(),
  });
}

// "Change just this one": the date leaves the series and the changed copy
// is saved as its own one-off, in one go.
export async function detachDeptEventOccurrence(
  seriesId: string,
  key: string,
  input: DeptEventInput,
): Promise<void> {
  const user = requireCurrentUserCtx();
  const batch = writeBatch(db);
  batch.set(doc(eventsCol()), {
    ...clean({ ...input, repeat: null }),
    createdAt: serverTimestamp(),
    createdBy: user.initials,
    updatedAt: serverTimestamp(),
  });
  batch.update(eventDoc(seriesId), {
    "repeat.skip": arrayUnion(key),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}
