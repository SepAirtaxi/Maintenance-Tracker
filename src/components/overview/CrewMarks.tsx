import { Users } from "lucide-react";
import { cn } from "@/lib/utils";

// Crew on the ledger rows: who's on the hangar visit an event or defect is
// booked into. The crew belongs to the booking (planned in the Calendar);
// the ledger only shows it, plus a button to change it from here.

export type CrewChip = { initials: string; name: string; partial: boolean };

function crewTitle(crew: CrewChip[]): string {
  return `Crew: ${crew.map((c) => `${c.name}${c.partial ? " (some days)" : ""}`).join(", ")}`;
}

// Initials at the right end of the title cell. Neutral, like the card's
// booking chips; someone on only some days of the visit is drawn fainter.
export function CrewTag({ crew }: { crew: CrewChip[] | undefined }) {
  if (!crew || crew.length === 0) return null;
  return (
    <span
      title={crewTitle(crew)}
      className="ml-auto inline-flex shrink-0 items-center gap-1 border border-foreground/20 bg-foreground/[0.04] px-1 py-px font-mono text-[10px] font-bold leading-tight text-foreground/80"
    >
      <Users className="h-2.5 w-2.5 opacity-60" aria-label="Crew" />
      {crew.map((c) => (
        <span key={c.initials} className={cn(c.partial && "opacity-60")}>
          {c.initials}
        </span>
      ))}
    </span>
  );
}

// The action-strip button. Same 24px ghost square as its neighbours.
export function CrewButton({
  crew,
  onClick,
}: {
  crew: CrewChip[] | undefined;
  onClick: () => void;
}) {
  const staffed = !!crew && crew.length > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      title={staffed ? `${crewTitle(crew)} · click to change` : "Add crew"}
      aria-label={staffed ? "Change crew" : "Add crew"}
      className="inline-flex h-6 w-6 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:border-foreground/20 hover:bg-foreground/[0.06] hover:text-foreground"
    >
      <Users className="h-3.5 w-3.5" />
    </button>
  );
}
