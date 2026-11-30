import { StickyNote, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Note } from "@/types";

// Small "PM" marker — this note is to be raised at the Friday production
// meeting. Solid ink on the note colour so it reads as part of the note
// family, not as a severity.
export function PmChip({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 bg-note-fg px-1 py-px text-[8px] font-bold uppercase leading-none tracking-spec text-note-fill",
        className,
      )}
      title="Flagged for the production meeting"
    >
      <Users className="h-2.5 w-2.5" />
      PM
    </span>
  );
}

// The note slot in an event/defect row's action strip. Quiet grey "add" icon
// while the line has no notes (members only); once a note exists it turns into
// a solid highlighter badge with the count, shown to viewers too so nobody
// misses it. A dark corner tick marks a line with production-meeting notes.
// Hover shows the note text; click opens the line's notes.
export function LineNoteButton({
  notes,
  readOnly,
  onClick,
}: {
  // Open notes on this line, already sorted (PM first, newest first).
  notes: Note[];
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
  const pm = notes.some((n) => n.productionMeeting);
  const title = [
    ...notes.map(
      (n) => `${n.productionMeeting ? "[PM] " : ""}${n.text.replace(/\s+/g, " ")}`,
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
      {pm && (
        <span
          aria-label="Production meeting"
          className="absolute -right-px -top-px h-0 w-0 border-l-[7px] border-t-[7px] border-l-transparent border-t-note-fg"
        />
      )}
    </button>
  );
}
