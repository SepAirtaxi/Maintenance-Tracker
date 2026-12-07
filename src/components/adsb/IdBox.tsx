import { cn } from "@/lib/utils";
import { ACTION_TYPE_LABEL, CATEGORY_LABEL, itemNumber, itemSource } from "@/adsb/labels";
import type { AdsbItem, TargetCategory } from "@/adsb/types";
import { ActionTypeIcon, ComponentKindIcon } from "./icons";

// The AD/SB identity marks, used wherever a record is named:
//  · IdBox — the number as a stamp: solid AD/SB block, the number, and the
//    revision in its own cell. AD = emerald, SB = cobalt (ad-*/sb-* tokens).
//  · ActionTag — how the action runs (one-time, repetitive …) + its part.
//  · CategoryMark — what the record is written against.
//  · ItemRef — IdBox + ActionTag together, for lists and sentences.

type Size = "xs" | "sm" | "md" | "lg";

const BOX: Record<Size, { box: string; cell: string; kind: string }> = {
  xs: { box: "h-[18px] text-[10px]", cell: "px-1", kind: "px-1 text-[9px]" },
  sm: { box: "h-5 text-[11px]", cell: "px-1.5", kind: "px-1.5 text-[10px]" },
  md: { box: "h-6 text-[12.5px]", cell: "px-2", kind: "px-1.5 text-[11px]" },
  lg: { box: "h-10 text-[19px]", cell: "px-3", kind: "px-2.5 text-[15px]" },
};

export function IdBox({
  item,
  size = "sm",
  className,
}: {
  item: Pick<AdsbItem, "kind" | "number" | "revision"> & Partial<Pick<AdsbItem, "authority" | "issuer">>;
  size?: Size;
  className?: string;
}) {
  const ad = item.kind === "AD";
  const s = BOX[size];
  const rev = item.revision?.trim();
  const source = item.authority !== undefined || item.issuer !== undefined ? itemSource(item as AdsbItem) : "";
  return (
    <span
      title={[itemNumber(item), source].filter(Boolean).join(" · ")}
      className={cn(
        "inline-flex shrink-0 items-stretch whitespace-nowrap border align-middle font-mono font-bold leading-none",
        ad ? "border-ad-edge" : "border-sb-edge",
        s.box,
        className,
      )}
    >
      <span
        className={cn(
          "inline-flex items-center tracking-stamp",
          ad ? "bg-ad-fill text-ad-fill-foreground" : "bg-sb-fill text-sb-fill-foreground",
          s.kind,
        )}
      >
        {item.kind}
      </span>
      <span className={cn("inline-flex items-center", ad ? "bg-ad-bg text-ad-fg" : "bg-sb-bg text-sb-fg", s.cell)}>
        {item.number || "—"}
      </span>
      {rev && (
        <span
          className={cn(
            "inline-flex items-center border-l font-semibold",
            ad ? "border-ad-edge/60 bg-ad-bg text-ad-fg" : "border-sb-edge/60 bg-sb-bg text-sb-fg",
            s.cell,
          )}
        >
          {rev}
        </span>
      )}
    </span>
  );
}

export function ActionTag({
  item,
  showPart = true,
  className,
}: {
  item: Pick<AdsbItem, "actionType" | "part">;
  showPart?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] font-bold uppercase leading-none tracking-spec text-foreground/80",
        className,
      )}
    >
      <ActionTypeIcon type={item.actionType} className="h-3 w-3 shrink-0" />
      {ACTION_TYPE_LABEL[item.actionType]}
      {showPart && item.part && (
        <span className="font-mono font-semibold normal-case tracking-normal text-muted-foreground">{item.part}</span>
      )}
    </span>
  );
}

export function CategoryMark({ category, className }: { category: TargetCategory; className?: string }) {
  return (
    <span
      title={`Written against: ${CATEGORY_LABEL[category]}`}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[9px] font-bold uppercase leading-none tracking-spec text-muted-foreground",
        className,
      )}
    >
      <ComponentKindIcon kind={category} className="h-3.5 w-3.5 shrink-0 text-foreground/70" />
      {CATEGORY_LABEL[category]}
    </span>
  );
}

export function ItemRef({
  item,
  size = "sm",
  className,
}: {
  item: AdsbItem;
  size?: Size;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 align-middle", className)}>
      <IdBox item={item} size={size} />
      <ActionTag item={item} />
    </span>
  );
}
