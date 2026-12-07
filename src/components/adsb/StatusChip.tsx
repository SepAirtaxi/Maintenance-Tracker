import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { LINE_STATE_LABEL } from "@/adsb/labels";
import type { LineState } from "@/adsb/matching";

// Colour per answer state. Severity tokens only where it is a call to act
// (not assessed / re-assess = yellow, open = red); "in AMP" reads as the
// navy ink of a controlled item; N/A and not adopted stay neutral.
export const STATE_TONE: Record<LineState, string> = {
  "not-assessed": "border-sev-yellow-edge bg-sev-yellow-bg text-sev-yellow-fg",
  reassess: "border-dashed border-sev-yellow-edge bg-sev-yellow-bg text-sev-yellow-fg",
  open: "border-sev-red-edge bg-sev-red-bg text-sev-red-fg",
  amp: "border-primary/50 bg-primary/[0.08] text-primary",
  complied: "border-sev-green-edge bg-sev-green-bg text-sev-green-fg",
  na: "border-foreground/15 bg-muted text-muted-foreground",
  "not-adopted": "border-dashed border-foreground/30 bg-card text-muted-foreground",
};

// Display order for counts and legends.
export const STATE_ORDER: LineState[] = [
  "not-assessed",
  "reassess",
  "open",
  "amp",
  "complied",
  "na",
  "not-adopted",
];

export function StatusChip({
  state,
  className,
}: {
  state: LineState;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap border px-1.5 text-[10px] font-bold uppercase tracking-spec",
        STATE_TONE[state],
        className,
      )}
    >
      {state === "reassess" && <RotateCcw className="h-2.5 w-2.5" />}
      {LINE_STATE_LABEL[state]}
    </span>
  );
}

// Compact "3 AMP · 1 N/A" style tally for tiles and aircraft rows.
const SHORT: Record<LineState, string> = {
  "not-assessed": "To assess",
  reassess: "Re-assess",
  open: "Open",
  amp: "AMP",
  complied: "Complied",
  na: "N/A",
  "not-adopted": "Not adopted",
};

export function StateTally({
  states,
  className,
}: {
  states: LineState[];
  className?: string;
}) {
  if (states.length === 0) return null;
  const counts = new Map<LineState, number>();
  for (const s of states) counts.set(s, (counts.get(s) ?? 0) + 1);
  return (
    <span className={cn("flex flex-wrap gap-1", className)}>
      {STATE_ORDER.filter((s) => counts.has(s)).map((s) => (
        <span
          key={s}
          title={LINE_STATE_LABEL[s]}
          className={cn(
            "inline-flex h-[18px] items-center gap-1 border px-1.5 text-[9px] font-semibold uppercase leading-none tracking-spec",
            STATE_TONE[s],
          )}
        >
          {/* Same font as the label (tabular digits) so the two share a
              baseline — a mono number beside small caps sat off-centre. */}
          <span className="font-bold tabular-nums">{counts.get(s)}</span>
          {SHORT[s]}
        </span>
      ))}
    </span>
  );
}
