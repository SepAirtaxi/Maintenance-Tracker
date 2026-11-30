import { FormEvent, KeyboardEvent, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, Pencil, RotateCcw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PmChip } from "@/components/overview/NoteMarkers";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  NOTE_MAX_LENGTH,
  addNote,
  markNoteDone,
  reopenNote,
  setNoteProductionMeeting,
  sortOpenNotes,
  updateNoteText,
} from "@/services/notes";
import type { Defect, MaintenanceEvent, Note } from "@/types";

// What the dialog was opened on: the whole aircraft (every note on the tail,
// line notes included — the view used tail by tail at the production
// meeting), or a single event/defect line.
export type NoteFocus =
  | { type: "aircraft" }
  | { type: "event"; id: string }
  | { type: "defect"; id: string };

export type NotesTarget = { tailNumber: string; focus: NoteFocus };

type Props = {
  target: NotesTarget | null;
  // Fleet-wide notes (open and done); the dialog picks out its own.
  notes: Note[];
  // Fleet-wide events/defects, resolved ones included, so notes on closed
  // items in the history section still get a name.
  events: MaintenanceEvent[];
  defects: Defect[];
  readOnly: boolean;
  onClose: () => void;
};

type TargetInfo = {
  kind: "Aircraft" | "Event" | "Defect";
  // Event/defect title — null for aircraft-level notes or a vanished item.
  title: string | null;
  wo: string | null;
  // Still open, so new notes / reopening make sense.
  open: boolean;
};

const textareaClass =
  "flex w-full border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y";

export default function NotesDialog({
  target,
  notes,
  events,
  defects,
  readOnly,
  onClose,
}: Props) {
  const [draft, setDraft] = useState("");
  const [draftPm, setDraftPm] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tail = target?.tailNumber ?? null;
  const focus = target?.focus ?? null;
  const focusKey = focus
    ? focus.type === "aircraft"
      ? `${tail}:aircraft`
      : `${tail}:${focus.type}:${focus.id}`
    : null;

  // Fresh state every time the dialog opens on something new.
  useEffect(() => {
    setDraft("");
    setDraftPm(false);
    setAdding(false);
    setBusyId(null);
    setEditingId(null);
    setEditText("");
    setShowDone(false);
    setError(null);
  }, [focusKey]);

  const eventsById = useMemo(
    () => new Map(events.map((e) => [e.id, e])),
    [events],
  );
  const defectsById = useMemo(
    () => new Map(defects.map((d) => [d.id, d])),
    [defects],
  );

  const infoFor = (type: Note["targetType"], id: string | null): TargetInfo => {
    if (type === "event" && id) {
      const e = eventsById.get(id);
      return {
        kind: "Event",
        title: e?.warning ?? null,
        wo: e?.workOrderNumber ?? null,
        open: !!e && !e.resolvedAt,
      };
    }
    if (type === "defect" && id) {
      const d = defectsById.get(id);
      return {
        kind: "Defect",
        title: d?.title ?? null,
        wo: d?.workOrderNumber ?? null,
        open: !!d && !d.resolvedAt,
      };
    }
    return { kind: "Aircraft", title: null, wo: null, open: true };
  };

  const scoped = useMemo(() => {
    if (!tail || !focus) return [];
    return notes.filter((n) =>
      focus.type === "aircraft"
        ? n.tailNumber === tail
        : n.targetType === focus.type && n.targetId === focus.id,
    );
  }, [notes, tail, focus]);

  const { pmOpen, otherOpen, done } = useMemo(() => {
    const open = sortOpenNotes(scoped.filter((n) => !n.done));
    return {
      pmOpen: open.filter((n) => n.productionMeeting),
      otherOpen: open.filter((n) => !n.productionMeeting),
      done: scoped
        .filter((n) => n.done)
        .sort(
          (a, b) =>
            (b.doneAt?.toMillis() ?? 0) - (a.doneAt?.toMillis() ?? 0),
        ),
    };
  }, [scoped]);

  if (!target || !focus || !tail) return null;

  const focusInfo =
    focus.type === "aircraft"
      ? infoFor("aircraft", null)
      : infoFor(focus.type, focus.id);
  const canAdd = !readOnly && focusInfo.open;
  const showTargetLabels = focus.type === "aircraft";

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  };

  const onAdd = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || adding) return;
    setAdding(true);
    setError(null);
    try {
      await addNote({
        tailNumber: tail,
        targetType: focus.type,
        targetId: focus.type === "aircraft" ? null : focus.id,
        text: draft,
        productionMeeting: draftPm,
        targetLabel: focusInfo.title,
      });
      setDraft("");
      setDraftPm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add note.");
    } finally {
      setAdding(false);
    }
  };

  // Ctrl/Cmd+Enter submits from either text box.
  const submitOnModEnter =
    (submit: () => void) => (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        submit();
      }
    };

  const startEdit = (n: Note) => {
    setEditingId(n.id);
    setEditText(n.text);
    setError(null);
  };

  const saveEdit = (n: Note) =>
    run(n.id, async () => {
      await updateNoteText(n, editText, infoFor(n.targetType, n.targetId).title);
      setEditingId(null);
    });

  const renderOpen = (n: Note) => {
    const info = infoFor(n.targetType, n.targetId);
    const busy = busyId === n.id;
    const editing = editingId === n.id;
    return (
      <li
        key={n.id}
        className={cn(
          "border-l-[3px] px-3 py-2",
          n.productionMeeting
            ? "border-l-note-fill bg-note-bg/70"
            : "border-l-foreground/15",
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          {n.productionMeeting && <PmChip />}
          {showTargetLabels && <TargetLabel info={info} />}
          <NoteMeta note={n} />
        </div>
        {editing ? (
          <div className="mt-1.5 space-y-1.5">
            <textarea
              value={editText}
              onChange={(e) =>
                setEditText(e.target.value.slice(0, NOTE_MAX_LENGTH))
              }
              onKeyDown={submitOnModEnter(() => void saveEdit(n))}
              rows={3}
              autoFocus
              className={textareaClass}
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditingId(null)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void saveEdit(n)}
                disabled={busy || !editText.trim()}
              >
                {busy ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">
            {n.text}
          </p>
        )}
        {!readOnly && !editing && (
          <div className="mt-1.5 flex items-center gap-1">
            <label
              className={cn(
                "mr-auto inline-flex cursor-pointer select-none items-center gap-1.5 text-[10px] font-bold uppercase tracking-spec",
                n.productionMeeting ? "text-note-fg" : "text-muted-foreground",
              )}
            >
              <input
                type="checkbox"
                checked={n.productionMeeting}
                disabled={busy}
                onChange={(e) =>
                  void run(n.id, () =>
                    setNoteProductionMeeting(n, e.target.checked, info.title),
                  )
                }
                className="h-3.5 w-3.5"
              />
              Production meeting
            </label>
            <IconBtn
              title="Edit note"
              onClick={() => startEdit(n)}
              disabled={busy}
            >
              <Pencil className="h-3 w-3" />
            </IconBtn>
            <IconBtn
              title="Mark done — kept in the history below"
              onClick={() => void run(n.id, () => markNoteDone(n, info.title))}
              disabled={busy}
              tone="green"
            >
              <Check className="h-3.5 w-3.5" />
              <span className="text-[10px] font-bold uppercase tracking-spec">
                Done
              </span>
            </IconBtn>
          </div>
        )}
      </li>
    );
  };

  const renderDone = (n: Note) => {
    const info = infoFor(n.targetType, n.targetId);
    const busy = busyId === n.id;
    const how =
      n.doneReason === "item-closed"
        ? `Closed with ${info.kind.toLowerCase()}`
        : n.doneReason === "item-deleted"
          ? `${info.kind} deleted`
          : "Done";
    return (
      <li key={n.id} className="border-l-[3px] border-l-foreground/10 px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          {showTargetLabels && <TargetLabel info={info} />}
          <span className="ml-auto shrink-0 whitespace-nowrap font-mono text-[9px] uppercase tracking-spec text-muted-foreground tabular-nums">
            {how}
            {n.doneBy ? ` · ${n.doneBy}` : ""} · {formatDate(n.doneAt)}
          </span>
        </div>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-muted-foreground">
          {n.text}
        </p>
        {!readOnly && info.open && (
          <div className="mt-1 flex justify-end">
            <IconBtn
              title="Reopen note"
              onClick={() => void run(n.id, () => reopenNote(n, info.title))}
              disabled={busy}
            >
              <RotateCcw className="h-3 w-3" />
              <span className="text-[10px] font-bold uppercase tracking-spec">
                Reopen
              </span>
            </IconBtn>
          </div>
        )}
      </li>
    );
  };

  const openCount = pmOpen.length + otherOpen.length;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            Notes — <span className="font-mono">{tail}</span>
          </DialogTitle>
          <DialogDescription asChild>
            {focus.type === "aircraft" ? (
              <p>
                Every open note on this aircraft — its own and those on its
                events and defects. Production-meeting notes are listed first.
              </p>
            ) : (
              <div className="flex min-w-0 items-center gap-2">
                <TargetLabel info={focusInfo} />
                {!focusInfo.open && (
                  <span className="text-[10px] italic">
                    (closed — notes are read-only history)
                  </span>
                )}
              </div>
            )}
          </DialogDescription>
        </DialogHeader>

        {canAdd && (
          <form onSubmit={onAdd} className="space-y-1.5">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, NOTE_MAX_LENGTH))}
              onKeyDown={submitOnModEnter(() => void onAdd())}
              rows={2}
              autoFocus
              placeholder={
                focus.type === "aircraft"
                  ? "New note on the aircraft — e.g. Customer asked for interior clean at next visit"
                  : `New note on this ${focus.type}`
              }
              className={textareaClass}
            />
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer select-none items-center gap-1.5 text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
                <input
                  type="checkbox"
                  checked={draftPm}
                  onChange={(e) => setDraftPm(e.target.checked)}
                  className="h-3.5 w-3.5"
                />
                Production meeting
              </label>
              <span className="ml-auto font-mono text-[10px] tabular-nums text-muted-foreground">
                {NOTE_MAX_LENGTH - draft.length}
              </span>
              <Button type="submit" size="sm" disabled={adding || !draft.trim()}>
                {adding ? "Adding…" : "Add note"}
              </Button>
            </div>
          </form>
        )}

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        <div className="space-y-3">
          {openCount === 0 && (
            <p className="text-xs italic text-muted-foreground">
              No open notes.
            </p>
          )}
          {pmOpen.length > 0 && (
            <section>
              <SectionLabel>For production meeting · {pmOpen.length}</SectionLabel>
              <ul className="divide-y divide-foreground/10 border-y border-foreground/10">
                {pmOpen.map(renderOpen)}
              </ul>
            </section>
          )}
          {otherOpen.length > 0 && (
            <section>
              <SectionLabel>
                {pmOpen.length > 0 ? "Other notes" : "Notes"} · {otherOpen.length}
              </SectionLabel>
              <ul className="divide-y divide-foreground/10 border-y border-foreground/10">
                {otherOpen.map(renderOpen)}
              </ul>
            </section>
          )}
          {done.length > 0 && (
            <section>
              <button
                type="button"
                onClick={() => setShowDone((v) => !v)}
                className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
              >
                {showDone ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
                <span className="label-eyebrow">Done · {done.length}</span>
              </button>
              {showDone && (
                <ul className="mt-1 divide-y divide-foreground/10 border-y border-foreground/10">
                  {done.map(renderDone)}
                </ul>
              )}
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="label-eyebrow-strong mb-1">{children}</div>;
}

// "EVENT · 100 Hour Inspection · WO26-00412" — where a note sits.
function TargetLabel({ info }: { info: TargetInfo }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[10px]">
      <span className="shrink-0 font-bold uppercase tracking-spec text-foreground/70">
        {info.kind}
      </span>
      {info.kind !== "Aircraft" && (
        <>
          <span className="min-w-0 truncate text-foreground/85">
            {info.title ?? "(removed)"}
          </span>
          {info.wo && (
            <span className="shrink-0 font-mono text-foreground/60">
              WO {info.wo}
            </span>
          )}
        </>
      )}
    </span>
  );
}

// Author, time, and who last fixed the text.
function NoteMeta({ note }: { note: Note }) {
  return (
    <span className="ml-auto shrink-0 whitespace-nowrap font-mono text-[9px] tabular-nums text-muted-foreground">
      {note.createdBy ? `${note.createdBy} · ` : ""}
      {formatDateTime(note.createdAt)}
      {note.editedBy && note.editedAt && (
        <span title={`Last edited ${formatDateTime(note.editedAt)}`}>
          {" "}
          · edited {note.editedBy} {formatDate(note.editedAt)}
        </span>
      )}
    </span>
  );
}

function IconBtn({
  title,
  onClick,
  disabled,
  tone,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "green";
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-6 min-w-[24px] items-center justify-center gap-1 border border-transparent px-1.5 transition-colors disabled:opacity-50",
        tone === "green"
          ? "text-sev-green-fg hover:border-sev-green-edge/40 hover:bg-sev-green-bg/60"
          : "text-muted-foreground hover:border-foreground/20 hover:bg-foreground/[0.06] hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
