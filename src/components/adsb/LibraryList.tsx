import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Link2, Search, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  ACTION_TYPE_LABEL,
  CATEGORIES,
  CATEGORY_LABEL,
  ITEM_STATUS_LABEL,
  LINE_STATE_LABEL,
  itemNumber,
  itemSource,
} from "@/adsb/labels";
import { normaliseDesignation } from "@/adsb/matching";
import { resolveLinks } from "@/adsb/links";
import type { AdsbItem, AdsbKind, TargetCategory } from "@/adsb/types";
import type { AdsbData, LineView } from "./useAdsbData";
import { STATE_TONE, StateTally } from "./StatusChip";
import { ComponentKindIcon } from "./icons";
import { Segmented } from "./formKit";

type Props = {
  data: AdsbData;
  onNew: (kind: AdsbKind) => void;
};

type Group = { key: string; items: AdsbItem[] };

const ACTION_ORDER = ["initial", "one-time", "repetitive", "on-findings", "terminating", "other"];

export default function LibraryList({ data, onNew }: Props) {
  const [kind, setKind] = useState<"all" | AdsbKind>("all");
  const [category, setCategory] = useState<"all" | TargetCategory>("all");
  const [inForceOnly, setInForceOnly] = useState(true);
  const [q, setQ] = useState("");

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const sNorm = normaliseDesignation(q);
    const visible = data.items.filter(
      (i) =>
        (kind === "all" || i.kind === kind) &&
        (category === "all" || i.category === category) &&
        (!inForceOnly || i.status === "in-force") &&
        (!s ||
          [i.number, i.subject, i.summary, i.part, i.issuer, i.authority ?? "", i.ata].some((t) =>
            t.toLowerCase().includes(s),
          ) ||
          (sNorm && i.affectedTypes.some((t) => normaliseDesignation(t).includes(sNorm)))),
    );
    const map = new Map<string, Group>();
    for (const i of visible) {
      // Source is part of the key: two makers' SBs can share a number.
      const key = `${i.kind}|${itemSource(i).toLowerCase()}|${normaliseDesignation(i.number)}`;
      const g = map.get(key) ?? { key, items: [] };
      g.items.push(i);
      map.set(key, g);
    }
    for (const g of map.values()) {
      g.items.sort(
        (a, b) =>
          ACTION_ORDER.indexOf(a.actionType) - ACTION_ORDER.indexOf(b.actionType) ||
          a.part.localeCompare(b.part, undefined, { numeric: true }),
      );
    }
    return [...map.values()];
  }, [data.items, kind, category, inForceOnly, q]);

  const counts = useMemo(
    () => ({
      all: data.items.length,
      AD: data.items.filter((i) => i.kind === "AD").length,
      SB: data.items.filter((i) => i.kind === "SB").length,
    }),
    [data.items],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: "all", label: <>All <span className="font-mono text-[9px] opacity-70">{counts.all}</span></> },
            { value: "AD", label: <>ADs <span className="font-mono text-[9px] opacity-70">{counts.AD}</span></> },
            { value: "SB", label: <>SBs <span className="font-mono text-[9px] opacity-70">{counts.SB}</span></> },
          ]}
        />
        <Segmented
          value={category}
          onChange={setCategory}
          options={[
            { value: "all" as const, label: "Any target" },
            ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] })),
          ]}
        />
        <button
          type="button"
          onClick={() => setInForceOnly((v) => !v)}
          className={cn(
            "border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-spec transition-colors",
            inForceOnly
              ? "border-foreground/25 text-muted-foreground hover:text-foreground"
              : "border-foreground bg-foreground text-background",
          )}
        >
          {inForceOnly ? "In force only" : "Incl. superseded / cancelled"}
        </button>
        <div className="relative ml-auto w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Number, subject, type (O-320)…"
            className="pl-8"
          />
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-3 border border-dashed border-foreground/25 bg-card/60 px-6 py-12 text-center">
          <ShieldCheck className="h-6 w-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {data.items.length === 0
              ? "The library is empty. Add the first AD — every tracked aircraft it reaches gets a line to answer."
              : "No records match this view."}
          </p>
          {data.items.length === 0 && (
            <button
              type="button"
              onClick={() => onNew("AD")}
              className="border border-foreground/25 px-3 py-1.5 text-[10px] font-bold uppercase tracking-spec hover:border-foreground/60"
            >
              New AD
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {groups.map((g) => (
            <GroupBlock key={g.key} group={g} data={data} />
          ))}
        </div>
      )}
    </div>
  );
}

function GroupBlock({ group, data }: { group: Group; data: AdsbData }) {
  const head = group.items[0];
  const allLines = group.items.flatMap((i) => data.linesByItem.get(i.id) ?? []);
  return (
    <div className={cn("border border-foreground/20 bg-card", head.status !== "in-force" && "opacity-70")}>
      <div className="flex items-center gap-3 border-b border-foreground/10 bg-muted/40 px-3 py-1.5">
        <span
          className={cn(
            "inline-flex h-5 w-7 shrink-0 items-center justify-center font-mono text-[10px] font-bold",
            head.kind === "AD" ? "bg-primary text-primary-foreground" : "border border-primary/50 text-primary",
          )}
        >
          {head.kind}
        </span>
        <span className="shrink-0 font-mono text-[13px] font-bold">
          {itemNumber(head).replace(/^(AD|SB) /, "")}
        </span>
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {[itemSource(head), head.ata && `ATA ${head.ata}`].filter(Boolean).join(" · ")}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
          <ComponentKindIcon kind={head.category} className="h-3.5 w-3.5" />
          {CATEGORY_LABEL[head.category]}
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{head.subject}</span>
        {head.status !== "in-force" && (
          <span className="shrink-0 border border-foreground/25 px-1.5 text-[9px] font-bold uppercase tracking-spec text-muted-foreground">
            {ITEM_STATUS_LABEL[head.status]}
          </span>
        )}
        <StateTally states={allLines.map((l) => l.state)} className="shrink-0" />
      </div>
      {group.items.map((i) => (
        <ItemRow key={i.id} item={i} lines={data.linesByItem.get(i.id) ?? []} data={data} />
      ))}
    </div>
  );
}

function ItemRow({ item, lines, data }: { item: AdsbItem; lines: LineView[]; data: AdsbData }) {
  const linkCount = resolveLinks(item, data.itemsById, data.items).length;
  return (
    <Link
      to={`/adsb/item/${item.id}`}
      className="grid grid-cols-[7rem_minmax(0,1fr)_minmax(0,22rem)_2.5rem] items-start gap-3 border-b border-foreground/10 px-3 py-2 last:border-b-0 hover:bg-foreground/[0.03]"
    >
      <div className="space-y-0.5">
        <span className="inline-flex border border-foreground/25 px-1.5 text-[9px] font-bold uppercase tracking-spec">
          {ACTION_TYPE_LABEL[item.actionType]}
        </span>
        {item.part && <div className="font-mono text-[11px] text-muted-foreground">{item.part}</div>}
      </div>
      <div className="min-w-0 text-[12px] leading-snug">
        {item.timing && <div className="font-mono text-[11px] text-foreground/80">{item.timing}</div>}
        <div className="text-muted-foreground">{item.summary || <span className="italic">No corrective action summary</span>}</div>
      </div>
      <FleetStrip lines={lines} />
      <span
        className="inline-flex items-center justify-end gap-0.5 font-mono text-[11px] text-muted-foreground"
        title={linkCount ? `${linkCount} link${linkCount === 1 ? "" : "s"}` : "No links"}
      >
        {linkCount > 0 && (
          <>
            <Link2 className="h-3 w-3" />
            {linkCount}
          </>
        )}
      </span>
    </Link>
  );
}

// One chip per line — the tail (and engine/prop position on twins),
// coloured by its answer.
export function FleetStrip({ lines }: { lines: LineView[] }) {
  if (lines.length === 0) {
    return <span className="text-[11px] italic text-muted-foreground">Reaches no tracked aircraft</span>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {lines.map((l) => {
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
    </div>
  );
}
