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
import type { StaffEntry, StaffEntryType } from "@/types";

// Person entries (away / at-work notes) for manpower planning. Members only.

const entriesCol = () => collection(db, "staffEntries");
const entryDoc = (id: string) => doc(db, "staffEntries", id);

export type StaffEntryInput = {
  staffId: string;
  type: StaffEntryType;
  text: string | null;
  away: boolean;
  from: Date;
  to: Date;
  startTime: string | null;
  endTime: string | null;
  // Null = a one-off. A series keeps its `skip` list across edits.
  repeat: RepeatInput | null;
};

const ENTRY_TYPES: StaffEntryType[] = [
  "holiday",
  "sick",
  "course",
  "wfh",
  "birthday",
  "aog",
  "late",
  "early",
  "other",
];

function docToEntry(id: string, data: Record<string, unknown>): StaffEntry {
  const type = ENTRY_TYPES.includes(data.type as StaffEntryType)
    ? (data.type as StaffEntryType)
    : "other";
  return {
    id,
    staffId: (data.staffId as string) ?? "",
    type,
    text: (data.text as string | null) ?? null,
    away: data.away !== false,
    from: data.from as Timestamp,
    to: (data.to as Timestamp) ?? (data.from as Timestamp),
    startTime: (data.startTime as string | null) ?? null,
    endTime: (data.endTime as string | null) ?? null,
    repeat: type === "birthday" ? null : parseRepeat(data.repeat),
    createdAt: data.createdAt as Timestamp,
    createdBy: (data.createdBy as string) ?? "",
    updatedAt: data.updatedAt as Timestamp,
  };
}

export function subscribeStaffEntries(
  callback: (entries: StaffEntry[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    query(entriesCol()),
    (snap) => {
      callback(
        snap.docs
          .map((d) => docToEntry(d.id, d.data()))
          .filter((e) => !!e.from && !!e.staffId),
      );
    },
    (err) => onError?.(err),
  );
}

function clean(input: StaffEntryInput) {
  if (!input.staffId) throw new Error("Pick a person.");
  const from = startOfDay(input.from);
  // A birthday is one day (and repeats every year on its own).
  const to = input.type === "birthday" ? from : startOfDay(input.to);
  if (to < from) throw new Error("The last day can't be before the first day.");
  const singleDay = from.getTime() === to.getTime() && input.type !== "birthday";
  // Sick days never carry a reason.
  const text = input.type === "sick" ? null : input.text?.trim() || null;
  if (input.type === "other" && !text) {
    throw new Error("Write what it is.");
  }
  const startTime = singleDay ? input.startTime || null : null;
  const endTime = singleDay ? input.endTime || null : null;
  if (input.type === "late" && !endTime) {
    throw new Error("Enter when they arrive.");
  }
  if (input.type === "early" && !startTime) {
    throw new Error("Enter when they leave.");
  }
  if (startTime && endTime && endTime <= startTime) {
    throw new Error("The end time must be after the start time.");
  }
  return {
    staffId: input.staffId,
    type: input.type,
    text,
    away: input.away,
    from: Timestamp.fromDate(from),
    to: Timestamp.fromDate(to),
    startTime,
    endTime,
    // Birthdays already come back every year on their own.
    repeat: input.type === "birthday" ? null : cleanRepeat(input.repeat, from, to),
  };
}

export async function createStaffEntry(input: StaffEntryInput): Promise<string> {
  const user = requireCurrentUserCtx();
  const ref = await addDoc(entriesCol(), {
    ...clean(input),
    createdAt: serverTimestamp(),
    createdBy: user.initials,
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateStaffEntry(
  id: string,
  input: StaffEntryInput,
): Promise<void> {
  await updateDoc(entryDoc(id), {
    ...clean(input),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteStaffEntry(id: string): Promise<void> {
  await deleteDoc(entryDoc(id));
}

// Take one date out of a series ("delete just this one").
export async function skipStaffEntryOccurrence(seriesId: string, key: string): Promise<void> {
  await updateDoc(entryDoc(seriesId), {
    "repeat.skip": arrayUnion(key),
    updatedAt: serverTimestamp(),
  });
}

// "Change just this one": the date leaves the series and the changed copy
// is saved as its own one-off, in one go.
export async function detachStaffEntryOccurrence(
  seriesId: string,
  key: string,
  input: StaffEntryInput,
): Promise<void> {
  const user = requireCurrentUserCtx();
  const batch = writeBatch(db);
  batch.set(doc(entriesCol()), {
    ...clean({ ...input, repeat: null }),
    createdAt: serverTimestamp(),
    createdBy: user.initials,
    updatedAt: serverTimestamp(),
  });
  batch.update(entryDoc(seriesId), {
    "repeat.skip": arrayUnion(key),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}
