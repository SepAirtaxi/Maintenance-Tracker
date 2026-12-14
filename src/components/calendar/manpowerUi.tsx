import type { ReactNode } from "react";
import { Repeat as RepeatIcon, Wrench } from "lucide-react";
import { startOfDay } from "date-fns";
import { cn } from "@/lib/utils";
import { isAwayAllDay } from "@/lib/manpower";
import type { Staff, StaffEntry } from "@/types";

// Small shared pieces for the manpower planning screens.

// A pressable choice (shortcut, person, day). Quiet outline when off, solid
// navy when picked.
export function ChoiceChip({
  selected,
  onClick,
  children,
  title,
  dim,
  disabled,
  className,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  title?: string;
  // Shown fainter (e.g. away on those days) but still pressable.
  dim?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs transition-colors disabled:opacity-40 disabled:pointer-events-none",
        selected
          ? "border-primary bg-primary text-primary-foreground hover:bg-primary/85"
          : "border-foreground/25 bg-card text-foreground hover:border-foreground/60 hover:bg-foreground/[0.04]",
        dim && !selected && "border-dashed text-muted-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}

// Colours for a person entry block (tokens in index.css): heather when away
// the whole day, sand when at work but worth knowing (home, late start,
// leaves early, birthday, notes). Past entries go fainter, like past
// bookings. Text always on the block — no severity colours.
export function entryBlockClass(
  e: Pick<StaffEntry, "away" | "startTime" | "endTime" | "to" | "type">,
): string {
  const past =
    e.type !== "birthday" && e.to.toMillis() < startOfDay(new Date()).getTime();
  // Off work is grey (darker while it matters, light once it's over — fading
  // the dark grey would leave its white text unreadable).
  if (e.type === "holiday") {
    return past
      ? "border-off-past-edge bg-off-past-bg text-off-past-fg hover:brightness-95"
      : "border-off-edge bg-off-bg text-off-fg hover:brightness-110";
  }
  return cn(
    isAwayAllDay(e)
      ? "border-away-edge bg-away-bg text-away-fg hover:brightness-95"
      : "border-atwork-edge bg-atwork-bg text-atwork-fg hover:brightness-95",
    past && "opacity-60",
  );
}

// Department events: light slate, apart from aircraft (green),
// Flightlogger (blue) and people (heather / sand).
export const DEPT_BLOCK_CLASS =
  "border-dept-edge bg-dept-bg text-dept-fg hover:brightness-95";

// A little Dannebrog for birthdays. Drawn, not an emoji: Windows shows the
// flag emoji as the letters "DK". The colours are the flag's own, not
// palette tokens.
export function DanishFlag({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 37 28"
      className={cn("inline-block h-[0.7em] w-auto shrink-0", className)}
      aria-label="Danish flag"
      role="img"
    >
      <rect width="37" height="28" fill="#C8102E" />
      <rect x="12" width="4" height="28" fill="#fff" />
      <rect y="12" width="37" height="4" fill="#fff" />
    </svg>
  );
}

// Entry text with the flag in front of birthdays and a small repeat mark
// on dates of a series (like Outlook's).
export function EntryText({
  entry,
  label,
}: {
  entry: Pick<StaffEntry, "type" | "seriesId">;
  label: string;
}) {
  return (
    <>
      {entry.type === "birthday" && <DanishFlag className="mr-1" />}
      {entry.seriesId && (
        <RepeatIcon className="mr-1 inline-block h-[0.85em] w-[0.85em] shrink-0 opacity-60" aria-label="Repeats" />
      )}
      {label}
    </>
  );
}

// A person's label cell on the People tab (week, month and day views):
// initials, name, tag, and a spanner for those who work on aircraft.
export function PersonLabel({ person: p }: { person: Staff }) {
  return (
    <div
      className="flex min-w-0 items-center gap-2 border-r border-foreground/15 px-2"
      title={[p.name, p.label, p.aircraftTech ? "works on aircraft" : null]
        .filter(Boolean)
        .join(" · ")}
    >
      <span className="w-9 shrink-0 font-mono text-xs font-bold tracking-stamp">{p.initials}</span>
      <span className="min-w-0 truncate text-xs">{p.name}</span>
      {p.label && (
        <span className="shrink-0 border border-foreground/20 px-1 text-[9px] text-muted-foreground">
          {p.label}
        </span>
      )}
      {p.aircraftTech && (
        <Wrench className="ml-auto h-3 w-3 shrink-0 text-muted-foreground/60" aria-label="Works on aircraft" />
      )}
    </div>
  );
}

// Small-caps section label used down the left of the boards.
export function ZoneLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "text-[10px] font-bold uppercase tracking-spec text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}
