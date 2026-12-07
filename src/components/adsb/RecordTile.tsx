import { cn } from "@/lib/utils";
import { ITEM_STATUS_LABEL, LINE_STATE_LABEL, itemSource } from "@/adsb/labels";
import type { AdsbItem } from "@/adsb/types";
import type { LineView } from "./useAdsbData";
import { STATE_TONE } from "./StatusChip";
import { ActionTag, CategoryMark, IdBox } from "./IdBox";

// One record as a Library tile: the ID box, issuer, what it is written
// against, its subject, how the action runs and a chip per line coloured by
// its answer. Used by the plain grid and the linked-groups view.

export function Tile({ item, lines, onOpen }: { item: AdsbItem; lines: LineView[]; onOpen: () => void }) {
  const inactive = item.status !== "in-force";
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex min-w-0 flex-col gap-1.5 border border-foreground/20 bg-card px-2.5 py-2 text-left transition-colors",
        "hover:border-foreground/60 focus-visible:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
        inactive && "opacity-60",
      )}
    >
      <span className="flex w-full items-center gap-2">
        <IdBox item={item} size="md" />
        <span className="min-w-0 flex-1 truncate text-[10px] font-semibold text-muted-foreground">
          {itemSource(item)}
        </span>
        <CategoryMark category={item.category} />
      </span>
      <span className="line-clamp-2 h-8 w-full text-[12px] leading-4">
        {item.subject || <span className="italic text-muted-foreground">No subject</span>}
      </span>
      <span className="flex w-full items-center gap-2">
        <ActionTag item={item} />
        {inactive && (
          <span className="shrink-0 border border-foreground/25 px-1 py-0.5 text-[9px] font-bold uppercase leading-none tracking-spec text-muted-foreground">
            {ITEM_STATUS_LABEL[item.status]}
          </span>
        )}
        <span className="flex-1" />
        <FleetStrip lines={lines} max={5} />
      </span>
    </button>
  );
}

// One chip per line — the tail (and engine/prop position on twins),
// coloured by its answer. `max` folds the rest into a "+N" chip.
export function FleetStrip({ lines, max }: { lines: LineView[]; max?: number }) {
  if (lines.length === 0) {
    return <span className="whitespace-nowrap text-[10px] italic text-muted-foreground">No tracked aircraft</span>;
  }
  const cut = max && lines.length > max ? max - 1 : lines.length;
  const rest = lines.slice(cut);
  return (
    <span className="flex flex-wrap justify-end gap-1">
      {lines.slice(0, cut).map((l) => {
        const pos = l.position === "lh" ? "·1" : l.position === "rh" ? "·2" : l.position === "main" ? "·M" : l.position === "tail" ? "·T" : "";
        return (
          <span
            key={l.key}
            title={`${l.tail} · ${l.title} · ${LINE_STATE_LABEL[l.state]}`}
            className={cn("inline-flex h-5 items-center border px-1 font-mono text-[10px] font-semibold", STATE_TONE[l.state])}
          >
            {l.tail.replace(/^OY-/, "")}
            {pos}
          </span>
        );
      })}
      {rest.length > 0 && (
        <span
          title={rest.map((l) => `${l.tail} · ${l.title} · ${LINE_STATE_LABEL[l.state]}`).join("\n")}
          className="inline-flex h-5 items-center border border-foreground/20 px-1 font-mono text-[10px] font-semibold text-muted-foreground"
        >
          +{rest.length}
        </span>
      )}
    </span>
  );
}
