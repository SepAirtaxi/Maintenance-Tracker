import {
  Timestamp,
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { normaliseTailNumber } from "@/lib/tails";
import { requireCurrentUserCtx } from "@/lib/currentUser";
import { logAudit } from "@/services/audit";
import type { Note, NoteDoneReason, NoteTargetType } from "@/types";

const notesCol = () => collection(db, "notes");
const noteDoc = (id: string) => doc(db, "notes", id);

export const NOTE_MAX_LENGTH = 500;

function docToNote(id: string, data: Record<string, unknown>): Note {
  const now = Timestamp.now();
  return {
    id,
    tailNumber: (data.tailNumber as string) ?? "",
    targetType: (data.targetType as NoteTargetType) ?? "aircraft",
    targetId: (data.targetId as string | null) ?? null,
    text: (data.text as string) ?? "",
    productionMeeting: (data.productionMeeting as boolean) ?? false,
    done: (data.done as boolean) ?? false,
    doneAt: (data.doneAt as Timestamp | null) ?? null,
    doneBy: (data.doneBy as string | null) ?? null,
    doneReason: (data.doneReason as NoteDoneReason | null) ?? null,
    createdAt: (data.createdAt as Timestamp) ?? now,
    createdByUid: (data.createdByUid as string) ?? "",
    createdBy: (data.createdBy as string) ?? "",
    updatedAt: (data.updatedAt as Timestamp) ?? now,
    editedBy: (data.editedBy as string | null) ?? null,
    editedAt: (data.editedAt as Timestamp | null) ?? null,
  };
}

// Every note in the fleet, open and done. The collection stays small (a few
// lines per aircraft), so the Overview keeps the whole thing live and filters
// client-side — done notes are needed for the history section of the dialog.
export function subscribeNotes(
  callback: (notes: Note[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    notesCol(),
    (snap) => {
      callback(
        snap.docs.map((d) =>
          docToNote(d.id, d.data({ serverTimestamps: "estimate" })),
        ),
      );
    },
    (err) => onError?.(err),
  );
}

const cleanText = (s: string) => s.trim().slice(0, NOTE_MAX_LENGTH);

// Short quote for audit lines so a long note doesn't swamp the log.
function quote(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return `"${flat.length > 120 ? `${flat.slice(0, 117)}…` : flat}"`;
}

// "aircraft" / `event "100 Hour Inspection"` — where the note sits, for
// audit lines. `targetLabel` is the event/defect title at the time of the
// change; ignored for aircraft-level notes.
function placeLabel(targetType: NoteTargetType, targetLabel: string | null): string {
  if (targetType === "aircraft") return "aircraft";
  return `${targetType}${targetLabel ? ` "${targetLabel}"` : ""}`;
}

export type NewNote = {
  tailNumber: string;
  targetType: NoteTargetType;
  targetId: string | null;
  text: string;
  productionMeeting: boolean;
  // Event/defect title, for the audit line.
  targetLabel: string | null;
};

export async function addNote(input: NewNote): Promise<void> {
  const user = requireCurrentUserCtx();
  const text = cleanText(input.text);
  if (!text) throw new Error("The note is empty.");
  if (input.targetType !== "aircraft" && !input.targetId) {
    throw new Error("Missing the event/defect this note belongs to.");
  }
  const tail = normaliseTailNumber(input.tailNumber);
  const ref = doc(notesCol());
  const batch = writeBatch(db);
  batch.set(ref, {
    tailNumber: tail,
    targetType: input.targetType,
    targetId: input.targetType === "aircraft" ? null : input.targetId,
    text,
    productionMeeting: input.productionMeeting,
    done: false,
    doneAt: null,
    doneBy: null,
    doneReason: null,
    createdAt: serverTimestamp(),
    createdByUid: user.uid,
    createdBy: user.initials,
    updatedAt: serverTimestamp(),
    editedBy: null,
    editedAt: null,
  });
  logAudit(
    tail,
    {
      action: "create",
      entity: "note",
      entityId: ref.id,
      summary: `Note added on ${placeLabel(input.targetType, input.targetLabel)}${
        input.productionMeeting ? " (production meeting)" : ""
      }: ${quote(text)}`,
    },
    batch,
  );
  await batch.commit();
}

export async function updateNoteText(
  note: Note,
  text: string,
  targetLabel: string | null,
): Promise<void> {
  const user = requireCurrentUserCtx();
  const next = cleanText(text);
  if (!next) throw new Error("The note is empty.");
  if (next === note.text) return;
  const batch = writeBatch(db);
  batch.update(noteDoc(note.id), {
    text: next,
    editedBy: user.initials,
    editedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  logAudit(
    note.tailNumber,
    {
      action: "update",
      entity: "note",
      entityId: note.id,
      summary: `Note edited on ${placeLabel(note.targetType, targetLabel)}: ${quote(
        note.text,
      )} → ${quote(next)}`,
    },
    batch,
  );
  await batch.commit();
}

export async function setNoteProductionMeeting(
  note: Note,
  flag: boolean,
  targetLabel: string | null,
): Promise<void> {
  if (note.productionMeeting === flag) return;
  const batch = writeBatch(db);
  batch.update(noteDoc(note.id), {
    productionMeeting: flag,
    updatedAt: serverTimestamp(),
  });
  logAudit(
    note.tailNumber,
    {
      action: "update",
      entity: "note",
      entityId: note.id,
      summary: `Note on ${placeLabel(note.targetType, targetLabel)} ${
        flag ? "flagged for" : "removed from"
      } production meeting: ${quote(note.text)}`,
    },
    batch,
  );
  await batch.commit();
}

export async function markNoteDone(
  note: Note,
  targetLabel: string | null,
): Promise<void> {
  const user = requireCurrentUserCtx();
  if (note.done) return;
  const batch = writeBatch(db);
  batch.update(noteDoc(note.id), {
    done: true,
    doneAt: serverTimestamp(),
    doneBy: user.initials,
    doneReason: "manual",
    updatedAt: serverTimestamp(),
  });
  logAudit(
    note.tailNumber,
    {
      action: "update",
      entity: "note",
      entityId: note.id,
      summary: `Note on ${placeLabel(note.targetType, targetLabel)} marked done: ${quote(
        note.text,
      )}`,
    },
    batch,
  );
  await batch.commit();
}

export async function reopenNote(
  note: Note,
  targetLabel: string | null,
): Promise<void> {
  if (!note.done) return;
  const batch = writeBatch(db);
  batch.update(noteDoc(note.id), {
    done: false,
    doneAt: null,
    doneBy: null,
    doneReason: null,
    updatedAt: serverTimestamp(),
  });
  logAudit(
    note.tailNumber,
    {
      action: "update",
      entity: "note",
      entityId: note.id,
      summary: `Note on ${placeLabel(note.targetType, targetLabel)} reopened: ${quote(
        note.text,
      )}`,
    },
    batch,
  );
  await batch.commit();
}

// Closes every open note sitting on an event/defect — called when the item is
// closed/resolved or deleted, so its notes don't linger with nothing to show
// them on. Never throws: a failure here must not undo or block the close of
// the item itself, it only leaves the notes open (still visible in the
// aircraft's notes list).
export async function closeNotesForItem(
  tailNumber: string,
  targetType: "event" | "defect",
  targetId: string,
  reason: Exclude<NoteDoneReason, "manual">,
  itemLabel: string,
): Promise<void> {
  try {
    const user = requireCurrentUserCtx();
    const snap = await getDocs(
      query(notesCol(), where("targetId", "==", targetId)),
    );
    const open = snap.docs.filter((d) => {
      const data = d.data();
      return data.targetType === targetType && data.done !== true;
    });
    if (open.length === 0) return;
    const batch = writeBatch(db);
    for (const d of open) {
      batch.update(d.ref, {
        done: true,
        doneAt: serverTimestamp(),
        doneBy: user.initials,
        doneReason: reason,
        updatedAt: serverTimestamp(),
      });
    }
    const n = open.length;
    logAudit(
      tailNumber,
      {
        action: "update",
        entity: "note",
        entityId: targetId,
        summary: `${n} note${n === 1 ? "" : "s"} closed with ${targetType} "${itemLabel}" (${
          reason === "item-deleted" ? "deleted" : "closed"
        })`,
      },
      batch,
    );
    await batch.commit();
  } catch (err) {
    console.error("closeNotesForItem failed", err);
  }
}

// One-time copy of the legacy single aircraft note (`aircraft.note`) into
// the notes collection. Copy only: the old field is left untouched, so the
// previously deployed app (which shares this database) keeps showing it while
// the new notes are being trialled — the new app ignores the old field. The
// deterministic doc id means it's copied at most once: once the copy exists
// (open or done) it is never re-created or reopened. The author of the old
// note was never recorded, so it carries no initials.
export async function migrateLegacyAircraftNote(tailNumber: string): Promise<void> {
  const user = requireCurrentUserCtx();
  const tail = normaliseTailNumber(tailNumber);
  const aircraftRef = doc(db, "aircraft", tail);
  const legacyRef = noteDoc(`legacy-${tail}`);
  await runTransaction(db, async (tx) => {
    const existing = await tx.get(legacyRef);
    if (existing.exists()) return;
    const snap = await tx.get(aircraftRef);
    const text = cleanText((snap.data()?.note as string | null | undefined) ?? "");
    if (!text) return;
    tx.set(legacyRef, {
      tailNumber: tail,
      targetType: "aircraft",
      targetId: null,
      text,
      productionMeeting: false,
      done: false,
      doneAt: null,
      doneBy: null,
      doneReason: null,
      createdAt: serverTimestamp(),
      createdByUid: user.uid,
      createdBy: "",
      updatedAt: serverTimestamp(),
      editedBy: null,
      editedAt: null,
    });
  });
}

// Open notes first by production-meeting flag, then newest first.
export function sortOpenNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => {
    if (a.productionMeeting !== b.productionMeeting) {
      return a.productionMeeting ? -1 : 1;
    }
    return b.createdAt.toMillis() - a.createdAt.toMillis();
  });
}
