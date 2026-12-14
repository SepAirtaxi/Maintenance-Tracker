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
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { Staff } from "@/types";

// The maintenance department's people list (manpower planning). Members
// only — see firestore.rules.

const staffCol = () => collection(db, "staff");
const staffDoc = (id: string) => doc(db, "staff", id);

export type StaffInput = {
  name: string;
  initials: string;
  team: string;
  aircraftTech: boolean;
  label: string | null;
  firstDay: Date | null;
  lastDay: Date | null;
};

function docToStaff(id: string, data: Record<string, unknown>): Staff {
  return {
    id,
    name: (data.name as string) ?? "",
    initials: (data.initials as string) ?? "",
    team: (data.team as string) ?? "",
    aircraftTech: data.aircraftTech === true,
    label: (data.label as string | null) ?? null,
    firstDay: (data.firstDay as Timestamp | null) ?? null,
    lastDay: (data.lastDay as Timestamp | null) ?? null,
    createdAt: data.createdAt as Timestamp,
    updatedAt: data.updatedAt as Timestamp,
  };
}

export function subscribeStaff(
  callback: (staff: Staff[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    query(staffCol()),
    (snap) => {
      callback(snap.docs.map((d) => docToStaff(d.id, d.data())));
    },
    (err) => onError?.(err),
  );
}

export function normaliseInitials(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

function clean(input: StaffInput) {
  const name = input.name.trim().replace(/\s+/g, " ");
  const initials = normaliseInitials(input.initials);
  const team = input.team.trim();
  if (!name) throw new Error("Name is required.");
  if (!initials) throw new Error("Initials are required.");
  if (initials.length > 5) throw new Error("Initials can be at most 5 letters.");
  if (!team) throw new Error("Team is required.");
  if (input.firstDay && input.lastDay && input.lastDay < input.firstDay) {
    throw new Error("The last day can't be before the first day.");
  }
  return {
    name,
    initials,
    team,
    aircraftTech: input.aircraftTech,
    label: input.label?.trim() || null,
    firstDay: input.firstDay ? Timestamp.fromDate(input.firstDay) : null,
    lastDay: input.lastDay ? Timestamp.fromDate(input.lastDay) : null,
  };
}

// Initials must be unique among people who could be on the calendar at the
// same time. Former people keep theirs, so a returning person can reuse
// them only after their old record is deleted — simplest is to bring the
// old record back instead.
function assertUniqueInitials(
  initials: string,
  existing: Staff[],
  ignoreId: string | null,
): void {
  const clash = existing.find(
    (s) => s.id !== ignoreId && s.initials.toUpperCase() === initials,
  );
  if (clash) {
    throw new Error(
      `${initials} is already used by ${clash.name}. Initials must be unique.`,
    );
  }
}

export async function createStaff(
  input: StaffInput,
  existing: Staff[],
): Promise<string> {
  const data = clean(input);
  assertUniqueInitials(data.initials, existing, null);
  const ref = await addDoc(staffCol(), {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateStaff(
  id: string,
  input: StaffInput,
  existing: Staff[],
): Promise<void> {
  const data = clean(input);
  assertUniqueInitials(data.initials, existing, id);
  await updateDoc(staffDoc(id), { ...data, updatedAt: serverTimestamp() });
}

export async function deleteStaff(id: string): Promise<void> {
  await deleteDoc(staffDoc(id));
}

// Bulk add from the Excel list. Rows whose initials are already on the list
// are skipped by the caller (the import preview shows them).
export async function importStaff(rows: StaffInput[]): Promise<number> {
  if (rows.length === 0) return 0;
  const batch = writeBatch(db);
  for (const r of rows) {
    const ref = doc(staffCol());
    batch.set(ref, {
      ...clean(r),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  return rows.length;
}
