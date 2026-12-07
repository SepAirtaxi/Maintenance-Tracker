import { useMemo, useState } from "react";
import { Check, Search, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  ACTION_TYPE_LABEL,
  ACTION_TYPES,
  CATEGORIES,
  CATEGORY_LABEL,
  ITEM_STATUS_LABEL,
  LINE_STATE_LABEL,
  itemSource,
} from "@/adsb/labels";
import { isCompliedOnce, naturalCompare, normaliseDesignation } from "@/adsb/matching";
import type { ActionType, AdsbItem, AdsbKind, TargetCategory } from "@/adsb/types";
import type { AdsbData, LineView } from "./useAdsbData";
import { STATE_TONE, StateTally } from "./StatusChip";
import { ActionTag, CategoryMark, IdBox } from "./IdBox";
import RecordPeekDialog from "./RecordPeekDialog";
import { Segmented, ZoneLabel } from "./formKit";
import { useHideCompliedOnce, useStoredState } from "./useStoredState";

// The Library: one tile per record (one action of an AD/SB) — the ID box,
// what it is written against, its subject, how the action runs and a chip
// per line coloured by its answer. Click a tile for the quick look.
// Parts of the same AD/SB sit side by side (same number, action order).

type Props = {
  data: AdsbData;
  onNew: (kind: AdsbKind) => void;
  onAnswer: (lines: LineView[]) => void;
};

const ACTION_ORDER: ActionType[] = ["initial", "one-time", "repetitive", "on-findings", "terminating", "other"];

const SECTION_LABEL: Record<AdsbKind, string> = {
  AD: "Airworthiness directives",
  SB: "Service bulletins",
};

const oneOf =
  <T extends string>(values: readonly T[]) =>
  (v: unknown) =>
    typeof v === "string" && (values as readonly string[]).includes(v);

export default function LibraryList({ data, onNew, onAnswer }: Props) {
  const [kind, setKind] = useStoredState<"all" | AdsbKind>("adsb.lib.kind", "all", "session", oneOf(["all", "AD", "SB"]));
  const [category, setCategory] = useStoredState<"all" | TargetCategory>(
    "adsb.lib.category",
    "all",
    "session",
    oneOf(["all", ...CATEGORIES]),
  );
  const [action, setAction] = useStoredState<"all" | ActionType>(
    "adsb.lib.action",
    "all",
    "session",
    oneOf(["all", ...ACTION_TYPES]),
  );
  const [inForceOnly, setInForceOnly] = useStoredState("adsb.lib.inForce", true, "session");
  const [q, setQ] = useStoredState("adsb.lib.q", "", "session");
  const [hideDone, setHideDone] = useHideCompliedOnce();
  const [peekId, setPeekId] = useState<string | null>(null);

  const linesOf = (i: AdsbItem) => data.linesByItem.get(i.id) ?? [];

  const view = useMemo(() => {
    const s = q.trim().toLowerCase();
    const sNorm = normaliseDesignation(q);
    const matching = data.items.filter(
      (i) =>
        (kind === "all" || i.kind === kind) &&
        (category === "all" || i.category === category) &&
        (action === "all" || i.actionType === action) &&
        (!inForceOnly || i.status === "in-force") &&
        (!s ||
          [i.number, i.subject, i.summary, i.part, i.issuer, i.authority ?? "", i.ata].some((t) =>
            t.toLowerCase().includes(s),
          ) ||
          (sNorm && i.affectedTypes.some((t) => normaliseDesignation(t).includes(sNorm)))),
    );
    const done = new Set(
      matching.filter((i) => isCompliedOnce(i, (data.linesByItem.get(i.id) ?? []).map((l) => l.state))).map((i) => i.id),
    );
    const visible = (hideDone ? matching.filter((i) => !done.has(i.id)) : matching).sort(
      (a, b) =>
        naturalCompare(b.number, a.number) ||
        itemSource(a).localeCompare(itemSource(b)) ||
        ACTION_ORDER.indexOf(a.actionType) - ACTION_ORDER.indexOf(b.actionType) ||
        naturalCompare(a.part, b.part),
    );
    const sections = (["AD", "SB"] as const)
      .map((k) => ({ kind: k, items: visible.filter((i) => i.kind === k) }))
      .filter((sec) => sec.items.length > 0);
    return { sections, shown: visible.length, doneCount: done.size, visible };
  }, [data.items, data.linesByItem, kind, category, action, inForceOnly, q, hideDone]);

  const counts = useMemo(() => {
    const n = (f: (i: AdsbItem) => boolean) => data.items.filter(f).length;
    return {
      all: data.items.length,
      AD: n((i) => i.kind === "AD"),
      SB: n((i) => i.kind === "SB"),
      action: new Map(ACTION_TYPES.map((t) => [t, n((i) => i.actionType === t)])),
    };
  }, [data.items]);

  // Only the action types the library actually holds (plus the one picked).
  const actionOptions = ACTION_TYPES.filter((t) => (counts.action.get(t) ?? 0) > 0 || t === action);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: "all", label: <>All <Count n={counts.all} /></> },
              { value: "AD", label: <>ADs <Count n={counts.AD} /></> },
              { value: "SB", label: <>SBs <Count n={counts.SB} /></> },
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
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={action}
            onChange={setAction}
            options={[
              { value: "all" as const, label: "Any action" },
              ...actionOptions.map((t) => ({
                value: t,
                label: (
                  <>
                    {ACTION_TYPE_LABEL[t]} <Count n={counts.action.get(t) ?? 0} />
                  </>
                ),
              })),
            ]}
          />
          <CheckChip
            on={hideDone}
            onClick={() => setHideDone((v) => !v)}
            title="Fold away one-time ADs/SBs that are complied wherever they apply — they stay on record and in the printed list"
          >
            Hide complied one-time <Count n={view.doneCount} />
          </CheckChip>
          <CheckChip
            on={inForceOnly}
            onClick={() => setInForceOnly((v) => !v)}
            title="Leave out superseded and cancelled records"
          >
            In force only
          </CheckChip>
          <span className="ml-auto flex items-center gap-3">
            <StateTally states={view.visible.flatMap((i) => linesOf(i).map((l) => l.state))} />
            <span className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
              {view.shown} shown
            </span>
          </span>
        </div>
      </div>

      {view.sections.length === 0 ? (
        <div className="flex flex-col items-center gap-3 border border-dashed border-foreground/25 bg-card/60 px-6 py-12 text-center">
          <ShieldCheck className="h-6 w-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {data.items.length === 0
              ? "The library is empty. Add the first AD — every tracked aircraft it reaches gets a line to answer."
              : hideDone && view.doneCount > 0
                ? `No records match this view — ${view.doneCount} complied one-time record${view.doneCount === 1 ? " is" : "s are"} hidden.`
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
        view.sections.map((sec) => (
          <section key={sec.kind} className="space-y-2">
            <ZoneLabel>
              {SECTION_LABEL[sec.kind]} · <span className="font-mono">{sec.items.length}</span>
            </ZoneLabel>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-2">
              {sec.items.map((i) => (
                <Tile key={i.id} item={i} lines={linesOf(i)} onOpen={() => setPeekId(i.id)} />
              ))}
            </div>
          </section>
        ))
      )}

      <RecordPeekDialog
        itemId={peekId}
        data={data}
        onPick={setPeekId}
        onClose={() => setPeekId(null)}
        onAnswer={onAnswer}
      />
    </div>
  );
}

function Tile({ item, lines, onOpen }: { item: AdsbItem; lines: LineView[]; onOpen: () => void }) {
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

function Count({ n }: { n: number }) {
  return <span className="font-mono text-[9px] opacity-70">{n}</span>;
}

function CheckChip({
  on,
  onClick,
  title,
  children,
}: {
  on: boolean;
  onClick: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      title={title}
      className={cn(
        "inline-flex items-center gap-1.5 border border-foreground/25 bg-card px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-spec transition-colors",
        on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <span
        className={cn(
          "flex h-3 w-3 shrink-0 items-center justify-center border",
          on ? "border-foreground bg-foreground text-background" : "border-foreground/40",
        )}
      >
        {on && <Check className="h-2.5 w-2.5" />}
      </span>
      {children}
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
