import {
  Timestamp,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { requireCurrentUserCtx } from "@/lib/currentUser";

// The Friday production meeting's "last held" mark. One shared doc for the
// whole team: every event, defect and note created after `lastAt` shows a
// NEW marker (own fleet only) until someone presses "Meeting done", which
// moves the mark to now. Nothing is written per item — NEW is worked out
// from each item's own created date.
//
// `undoTo` is the mark before the last press, so a mis-click can be taken
// back (one step only). `{ at: null }` means "back to the switch-over date";
// `undoTo: null` means there is nothing to undo.
export type ProductionMeeting = {
  lastAt: Timestamp | null;
  lastBy: string | null;
  undoTo: { at: Timestamp | null; by: string | null } | null;
};

const meetingRef = () => doc(db, "meta", "productionMeeting");

function toMeeting(data: Record<string, unknown> | undefined): ProductionMeeting {
  const undo = data?.undoTo as
    | { at?: Timestamp | null; by?: string | null }
    | null
    | undefined;
  return {
    lastAt: (data?.lastAt as Timestamp | null | undefined) ?? null,
    lastBy: (data?.lastBy as string | null | undefined) ?? null,
    undoTo: undo ? { at: undo.at ?? null, by: undo.by ?? null } : null,
  };
}

// Emits null until the doc exists (no meeting marked done yet). On error it
// also emits null, so the markers fall back to the switch-over date rather
// than vanishing.
export function subscribeProductionMeeting(
  callback: (meeting: ProductionMeeting | null) => void,
): () => void {
  return onSnapshot(
    meetingRef(),
    (snap) => {
      callback(
        snap.exists()
          ? toMeeting(snap.data({ serverTimestamps: "estimate" }))
          : null,
      );
    },
    (err) => {
      console.error("production meeting subscription failed", err);
      callback(null);
    },
  );
}

// "Meeting done": every NEW marker clears; anything created from now on is
// NEW until the next press.
export async function markMeetingDone(): Promise<void> {
  const user = requireCurrentUserCtx();
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(meetingRef());
    const cur = toMeeting(snap.data());
    tx.set(meetingRef(), {
      lastAt: serverTimestamp(),
      lastBy: user.initials,
      undoTo: { at: cur.lastAt, by: cur.lastBy },
      updatedAt: serverTimestamp(),
    });
  });
}

// Takes back the last "Meeting done" — the markers it cleared come back.
export async function undoMeetingDone(): Promise<void> {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(meetingRef());
    const cur = toMeeting(snap.data());
    if (!cur.undoTo) return;
    tx.set(meetingRef(), {
      lastAt: cur.undoTo.at,
      lastBy: cur.undoTo.by,
      undoTo: null,
      updatedAt: serverTimestamp(),
    });
  });
}
