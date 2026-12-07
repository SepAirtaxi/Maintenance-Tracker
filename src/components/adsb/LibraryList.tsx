import { useMemo, useState } from "react";
import { ChevronDown, Link2, Plus, Search, ShieldCheck, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ACTION_TYPE_LABEL, ACTION_TYPES, CATEGORIES, CATEGORY_LABEL, itemSource } from "@/adsb/labels";
import { isSettled, naturalCompare, needsAttention, normaliseDesignation, type LineState } from "@/adsb/matching";
import type { ActionType, AdsbItem, AdsbKind } from "@/adsb/types";
import type { AdsbData, LineView } from "./useAdsbData";
import { Tile } from "./RecordTile";
import LinkedGroups from "./LinkedGroups";
import RecordPeekDialog from "./RecordPeekDialog";
import { Popover } from "./Popover";
import { ZoneLabel } from "./formKit";
import { useStoredState } from "./useStoredState";

// The Library: one tile per record (one action of an AD/SB). One slim
// toolbar: a "Show" choice (which records, by how they stand — opens on
// Applicable), filters added one at a time as removable chips, and search.
// Click a tile for the quick look.

type Props = {
  data: AdsbData;
  onNew: (kind: AdsbKind) => void;
  onAnswer: (lines: LineView[]) => void;
};

// ── Show (which records, by how they stand) ─────────────────────────────

type Scope = "applicable" | "attention" | "settled" | "untracked" | "all" | "inactive";

const SCOPES: { value: Scope; label: string; hint: string }[] = [
  {
    value: "applicable",
    label: "Applicable",
    hint: "Applies and still in play — to answer, open or in the AMP",
  },
  { value: "attention", label: "Needs an answer", hint: "Not assessed, re-assess or open" },
  {
    value: "settled",
    label: "Done or not applicable",
    hint: "Complied, not applicable or not adopted — kept on record",
  },
  { value: "untracked", label: "Not on a tracked aircraft", hint: "In the library, but reaches no tracked aircraft" },
  { value: "all", label: "All in force", hint: "Every record in force, however it stands" },
  { value: "inactive", label: "Superseded / cancelled", hint: "Kept for the record" },
];

// Applicable / done / not on a tracked aircraft / superseded split the
// library with no overlap — used to say where else a search matches.
const PARTITION: Scope[] = ["applicable", "settled", "untracked", "inactive"];

function inScope(scope: Scope, item: AdsbItem, states: LineState[]): boolean {
  if (scope === "inactive") return item.status !== "in-force";
  if (item.status !== "in-force") return false;
  switch (scope) {
    case "applicable":
      return states.some((s) => !isSettled(item, s));
    case "attention":
      return states.some(needsAttention);
    case "settled":
      return states.length > 0 && states.every((s) => isSettled(item, s));
    case "untracked":
      return states.length === 0;
    case "all":
      return true;
  }
}

// ── Filters (added one at a time) ───────────────────────────────────────

type Field = "kind" | "category" | "action" | "source";
type Filters = Partial<Record<Field, string>>;

const FIELDS: Field[] = ["kind", "category", "action", "source"];

const FIELD_LABEL: Record<Field, string> = {
  kind: "AD / SB",
  category: "Against",
  action: "Action",
  source: "Authority / maker",
};

function valueOf(item: AdsbItem, f: Field): string {
  switch (f) {
    case "kind":
      return item.kind;
    case "category":
      return item.category;
    case "action":
      return item.actionType;
    case "source":
      return itemSource(item) || "—";
  }
}

function valueLabel(f: Field, v: string): string {
  if (f === "kind") return v === "AD" ? "ADs" : "SBs";
  if (f === "category") return CATEGORY_LABEL[v as keyof typeof CATEGORY_LABEL] ?? v;
  if (f === "action") return ACTION_TYPE_LABEL[v as ActionType] ?? v;
  return v;
}

const ACTION_ORDER: ActionType[] = ["initial", "one-time", "repetitive", "on-findings", "terminating", "other"];

const SECTION_LABEL: Record<AdsbKind, string> = {
  AD: "Airworthiness directives",
  SB: "Service bulletins",
};

const isScope = (v: unknown) => SCOPES.some((s) => s.value === v);
const isFilters = (v: unknown) =>
  typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).every((k) => (FIELDS as string[]).includes(k));

export default function LibraryList({ data, onNew, onAnswer }: Props) {
  const [scope, setScope] = useStoredState<Scope>("adsb.lib.scope", "applicable", "session", isScope);
  const [filters, setFilters] = useStoredState<Filters>("adsb.lib.filters", {}, "session", isFilters);
  const [q, setQ] = useStoredState("adsb.lib.q", "", "session");
  const [grouped, setGrouped] = useStoredState("adsb.lib.grouped", false, "session");
  const [peekId, setPeekId] = useState<string | null>(null);

  const linesOf = (i: AdsbItem) => data.linesByItem.get(i.id) ?? [];

  const view = useMemo(() => {
    const states = new Map(data.items.map((i) => [i.id, (data.linesByItem.get(i.id) ?? []).map((l) => l.state)]));
    const s = q.trim().toLowerCase();
    const sNorm = normaliseDesignation(q);
    const searched = data.items.filter(
      (i) =>
        !s ||
        [i.number, i.subject, i.summary, i.part, i.issuer, i.authority ?? "", i.ata].some((t) =>
          t.toLowerCase().includes(s),
        ) ||
        (sNorm && i.affectedTypes.some((t) => normaliseDesignation(t).includes(sNorm))),
    );
    const passes = (i: AdsbItem, except?: Field) =>
      FIELDS.every((f) => f === except || !filters[f] || valueOf(i, f) === filters[f]);
    const scoped = (i: AdsbItem, sc: Scope) => inScope(sc, i, states.get(i.id) ?? []);

    const visible = searched
      .filter((i) => passes(i) && scoped(i, scope))
      .sort(
        (a, b) =>
          naturalCompare(b.number, a.number) ||
          itemSource(a).localeCompare(itemSource(b)) ||
          ACTION_ORDER.indexOf(a.actionType) - ACTION_ORDER.indexOf(b.actionType) ||
          naturalCompare(a.part, b.part),
      );

    // Counts that match what a click would show: each Show choice under the
    // current filters; each filter value under the Show choice and the
    // *other* filters.
    const scopeCounts = new Map(
      SCOPES.map((sc) => [sc.value, searched.filter((i) => passes(i) && scoped(i, sc.value)).length]),
    );
    const facets = new Map<Field, { value: string; n: number }[]>();
    for (const f of FIELDS) {
      const counts = new Map<string, number>();
      for (const i of searched) {
        if (!passes(i, f) || !scoped(i, scope)) continue;
        const v = valueOf(i, f);
        counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      const order: string[] =
        f === "kind"
          ? ["AD", "SB"]
          : f === "category"
            ? CATEGORIES
            : f === "action"
              ? ACTION_TYPES
              : [...new Set(data.items.map((i) => valueOf(i, "source")))].sort(
                  (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b),
                );
      facets.set(
        f,
        order
          .map((value) => ({ value, n: counts.get(value) ?? 0 }))
          .filter((o) => o.n > 0 || filters[f] === o.value),
      );
    }

    const sections = (["AD", "SB"] as const)
      .map((k) => ({ kind: k, items: visible.filter((i) => i.kind === k) }))
      .filter((sec) => sec.items.length > 0);
    return { sections, visible, shown: visible.length, scopeCounts, facets };
  }, [data.items, data.linesByItem, scope, filters, q]);

  const setFilter = (f: Field, v: string | null) =>
    setFilters((cur) => {
      const next = { ...cur };
      if (v === null) delete next[f];
      else next[f] = v;
      return next;
    });
  const active = FIELDS.filter((f) => filters[f]);

  // A search also matching records outside this view (e.g. a complied AD
  // while showing Applicable) says so, with a click to go there.
  const elsewhere =
    q.trim() && (PARTITION.includes(scope) || scope === "all")
      ? SCOPES.filter(
          (sc) => PARTITION.includes(sc.value) && sc.value !== scope && (scope !== "all" || sc.value === "inactive"),
        )
          .map((sc) => ({ ...sc, n: view.scopeCounts.get(sc.value) ?? 0 }))
          .filter((sc) => sc.n > 0)
      : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ScopeMenu scope={scope} counts={view.scopeCounts} onChange={setScope} />
        <FilterBar
          filters={filters}
          active={active}
          facets={view.facets}
          onSet={setFilter}
          onClear={() => setFilters({})}
        />
        <button
          type="button"
          role="switch"
          aria-checked={grouped}
          onClick={() => setGrouped((g) => !g)}
          title="Show linked records together — the steps of one AD, the SBs it calls up, what it superseded"
          className={cn(
            TOOL,
            "ml-auto",
            grouped
              ? "border-foreground bg-foreground text-background"
              : "border-foreground/25 text-muted-foreground hover:border-foreground/60 hover:text-foreground",
          )}
        >
          <Link2 className="h-3 w-3" />
          Linked groups
        </button>
        <div className="relative w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Number, subject, type (O-320)…"
            className="h-8 pl-8 pr-8"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              title="Clear the search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {elsewhere.length > 0 && (
        <p className="-mt-1 flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted-foreground">
          Also matching in
          {elsewhere.map((sc, i) => (
            <span key={sc.value}>
              <button
                type="button"
                onClick={() => setScope(sc.value)}
                className="font-semibold text-foreground underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground"
              >
                {sc.label} <span className="tabular-nums">{sc.n}</span>
              </button>
              {i < elsewhere.length - 1 && " ·"}
            </span>
          ))}
        </p>
      )}

      {view.sections.length === 0 ? (
        <div className="flex flex-col items-center gap-3 border border-dashed border-foreground/25 bg-card/60 px-6 py-12 text-center">
          <ShieldCheck className="h-6 w-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {data.items.length === 0
              ? "The library is empty. Add the first AD — every tracked aircraft it reaches gets a line to answer."
              : active.length || q
                ? "No records match — try removing a filter or the search."
                : scope === "applicable" || scope === "attention"
                  ? "Nothing in play here — every record is done or doesn’t apply."
                  : "No records in this view."}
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
      ) : grouped ? (
        <LinkedGroups data={data} visible={view.visible} onOpen={setPeekId} />
      ) : (
        view.sections.map((sec) => (
          <section key={sec.kind} className="space-y-2">
            <ZoneLabel>
              {SECTION_LABEL[sec.kind]} · <span className="tabular-nums">{sec.items.length}</span>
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

// ── Toolbar pieces ──────────────────────────────────────────────────────

const TOOL =
  "inline-flex h-8 items-center gap-1.5 border bg-card px-2.5 text-[10px] font-semibold uppercase leading-none tracking-spec transition-colors";

function ScopeMenu({
  scope,
  counts,
  onChange,
}: {
  scope: Scope;
  counts: Map<Scope, number>;
  onChange: (s: Scope) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = SCOPES.find((s) => s.value === scope)!;
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      panelClassName="w-80"
      trigger={
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={cn(TOOL, "border-foreground/25 hover:border-foreground/60")}
        >
          <span className="text-muted-foreground">Show</span>
          <span className="font-bold text-foreground">{current.label}</span>
          <span className="tabular-nums text-muted-foreground">{counts.get(scope) ?? 0}</span>
          <ChevronDown className="h-3 w-3 text-muted-foreground" />
        </button>
      }
    >
      <div role="listbox" className="divide-y divide-foreground/10">
        {SCOPES.map((s) => {
          const on = s.value === scope;
          return (
            <button
              key={s.value}
              type="button"
              role="option"
              aria-selected={on}
              onClick={() => {
                onChange(s.value);
                setOpen(false);
              }}
              className={cn(
                "grid w-full grid-cols-[0.75rem_minmax(0,1fr)_auto] items-baseline gap-x-2 px-3 py-2 text-left transition-colors",
                on ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.04]",
              )}
            >
              <span className={cn("h-2 w-2 self-center", on ? "bg-foreground" : "border border-foreground/30")} />
              <span className="min-w-0">
                <span className="block text-[12px] font-semibold">{s.label}</span>
                <span className="block text-[11px] leading-snug text-muted-foreground">{s.hint}</span>
              </span>
              <span className="text-[11px] tabular-nums text-muted-foreground">{counts.get(s.value) ?? 0}</span>
            </button>
          );
        })}
      </div>
    </Popover>
  );
}

function FilterBar({
  filters,
  active,
  facets,
  onSet,
  onClear,
}: {
  filters: Filters;
  active: Field[];
  facets: Map<Field, { value: string; n: number }[]>;
  onSet: (f: Field, v: string | null) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      className="flex flex-wrap items-center gap-2"
      panelClassName="w-[30rem]"
      trigger={
        <>
          {active.map((f) => (
            <span key={f} className="inline-flex h-8 items-stretch border border-foreground/50 bg-card">
              <button
                type="button"
                onClick={() => setOpen(true)}
                title="Change this filter"
                className="inline-flex items-center gap-1.5 pl-2.5 pr-2 text-[10px] font-semibold uppercase leading-none tracking-spec"
              >
                <span className="text-muted-foreground">{FIELD_LABEL[f]}</span>
                <span className="font-bold">{valueLabel(f, filters[f]!)}</span>
              </button>
              <button
                type="button"
                onClick={() => onSet(f, null)}
                title="Remove this filter"
                className="inline-flex items-center border-l border-foreground/15 px-1.5 text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-haspopup="dialog"
            aria-expanded={open}
            className={cn(
              TOOL,
              "border-dashed border-foreground/30 text-muted-foreground hover:border-foreground/60 hover:text-foreground",
            )}
          >
            <Plus className="h-3 w-3" />
            Filter
          </button>
          {active.length > 1 && (
            <button
              type="button"
              onClick={onClear}
              className="px-1 text-[10px] font-semibold uppercase tracking-spec text-muted-foreground hover:text-foreground"
            >
              Clear
            </button>
          )}
        </>
      }
    >
      <div className="flex items-center justify-between border-b border-foreground/10 px-3 py-1.5">
        <span className="label-eyebrow">Filter by</span>
        <span className="text-[10px] text-muted-foreground">Click a value again to remove it</span>
      </div>
      <div className="divide-y divide-foreground/10">
        {FIELDS.map((f) => {
          const options = facets.get(f) ?? [];
          return (
            <div key={f} className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-2 px-3 py-2">
              <span className="label-eyebrow">{FIELD_LABEL[f]}</span>
              <div className="flex flex-wrap gap-1">
                {options.length === 0 ? (
                  <span className="text-[11px] italic text-muted-foreground">Nothing in this view</span>
                ) : (
                  options.map((o) => {
                    const on = filters[f] === o.value;
                    return (
                      <button
                        key={o.value}
                        type="button"
                        onClick={() => {
                          onSet(f, on ? null : o.value);
                          setOpen(false);
                        }}
                        className={cn(
                          "inline-flex h-6 items-center gap-1.5 px-2 text-[12px] leading-none transition-colors",
                          on ? "bg-foreground text-background" : "hover:bg-foreground/[0.07]",
                        )}
                      >
                        {valueLabel(f, o.value)}
                        <span className="text-[10px] tabular-nums opacity-60">{o.n}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Popover>
  );
}
