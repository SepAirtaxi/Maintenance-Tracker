import { StickyNote } from "lucide-react";
import { isNewSince } from "@/lib/newSinceMeeting";
import type { Note } from "@/types";

// The note slot in an event/defect row's action strip. Quiet grey "add" icon
// while the line has no notes (members only); once a note exists it turns into
// a solid highlighter badge with the count, shown to viewers too so nobody
// misses it. A raspberry corner marks a line with a note added since the last
// production meeting. Hover shows the note text; click opens the line's notes.
export function LineNoteButton({
  notes,
  newSinceMs,
  readOnly,
  onClick,
}: {
  // Open notes on this line, newest first.
  notes: Note[];
  // NEW cut-off (last production meeting); null = no NEW markers.
  newSinceMs: number | null;
  readOnly: boolean;
  onClick: () => void;
}) {
  const count = notes.length;
  if (count === 0) {
    if (readOnly) return null;
    return (
      <button
        type="button"
        onClick={onClick}
        title="Add a note to this line"
        className="inline-flex h-6 w-6 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:border-note-edge/60 hover:bg-note-bg hover:text-note-fg"
      >
        <StickyNote className="h-3.5 w-3.5" />
      </button>
    );
  }
  const isNew = (n: Note) => isNewSince(n.createdAt, newSinceMs);
  const anyNew = notes.some(isNew);
  const title = [
    ...notes.map(
      (n) => `${isNew(n) ? "[NEW] " : ""}${n.text.replace(/\s+/g, " ")}`,
    ),
    "",
    "Click to open",
  ].join("\n");
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="relative inline-flex h-6 min-w-[30px] items-center justify-center gap-0.5 border border-note-edge bg-note-fill px-1 font-mono text-[10px] font-bold tabular-nums text-note-fg transition-colors hover:brightness-95"
    >
      <StickyNote className="h-3 w-3" />
      {count}
      {anyNew && (
        <span
          aria-label="New note since the last production meeting"
          className="absolute -right-px -top-px h-0 w-0 border-l-[9px] border-t-[9px] border-l-transparent border-t-new-fill"
        />
      )}
    </button>
  );
}
