import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Search, Trash2, Upload, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { manualsFor, resolveAmmLinks, serialRangesText, type AmmItem, type AmmManual } from "@/adsb/amm";
import type { AdsbItem } from "@/adsb/types";
import { deleteManual } from "@/services/amm";
import type { AdsbData } from "./useAdsbData";
import type { AmmData } from "./useAmmData";
import { IdBox } from "./IdBox";
import { ErrorNote, ZoneLabel } from "./formKit";
import { useStoredState } from "./useStoredState";

// AMM Chapter 4 & 5 library: one manual per airframe type, with its rows in
// the AMM's own wording and the record of every revision imported. Rows are
// only ever changed by importing the manual's next revision (Claude builds
// the workbook with tools/amm-seeding/), so the library stays the AMM as
// issued. Where each row stands on each aircraft is the AMP review's job.

type Props = {
  amm: AmmData;
  data: AdsbData;
  onImport: () => void;
};

export default function AmmLibrary({ amm, data, onImport }: Props) {
  const [picked, setPicked] = useStoredState("compliance.amm.manual", "", "session");
  const manual = amm.manuals.find((m) => m.id === picked) ?? amm.manuals[0] ?? null;

  if (amm.manuals.length === 0) {
    return (
      <div className="border border-dashed border-foreground/25 bg-card/60 px-6 py-8 text-center">
        <BookOpen className="mx-auto h-6 w-6 text-muted-foreground" />
        <p className="mt-2 text-sm font-semibold">No maintenance manual in the library yet</p>
        <p className="mx-auto mt-1 max-w-xl text-[12px] text-muted-foreground">
          Each airframe type gets its AMM Chapter 4 & 5 limits from one workbook, built from the manual by Claude.
          Importing the next revision later shows what changed, and the changed rows go to Re-assess on the AMP
          review.
        </p>
        <Button className="mt-4" onClick={onImport}>
          <Upload className="h-4 w-4" />
          Import AMM workbook
        </Button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[14rem_minmax(0,1fr)] items-start gap-5">
      <div className="sticky top-[calc(var(--header-h,0px)+1rem)] border border-foreground/20 bg-card">
        <div className="border-b border-foreground/15 px-2.5 py-1.5 label-eyebrow-strong">Manuals · {amm.manuals.length}</div>
        {amm.manuals.map((m) => {
          const active = m.id === manual?.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setPicked(m.id)}
              className={cn(
                "block w-full border-b border-foreground/10 px-2.5 py-1.5 text-left last:border-b-0 transition-colors",
                active ? "bg-primary text-primary-foreground" : "hover:bg-foreground/[0.04]",
              )}
            >
              <span className="block text-[12px] font-semibold">{m.models.join(", ")}</span>
              <span className={cn("block truncate font-mono text-[10px]", active ? "text-primary-foreground/75" : "text-muted-foreground")}>
                {m.partNumber}
              </span>
            </button>
          );
        })}
      </div>
      {manual && <ManualPanel key={manual.id} manual={manual} amm={amm} data={data} />}
    </div>
  );
}

function ManualPanel({ manual, amm, data }: { manual: AmmManual; amm: AmmData; data: AdsbData }) {
  const [query, setQuery] = useState("");
  const [showRemoved, setShowRemoved] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const all = amm.itemsByManual.get(manual.id) ?? [];
  const removedCount = all.filter((i) => i.status === "removed").length;
  const answerCount = amm.answerCountByManual.get(manual.id) ?? 0;
  const tails = data.ownFleet
    .map((a) => data.registerFor(a.tailNumber))
    .filter((reg) => manualsFor(reg, [manual]).length > 0)
    .map((reg) => reg.tailNumber);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = all.filter(
      (i) =>
        (showRemoved || i.status === "in-force") &&
        (!q ||
          [i.item, i.ref, i.ata, i.limit, i.applies, i.links, i.remarks, i.key].some((s) => s.toLowerCase().includes(q))),
    );
    const out: { title: string; rows: AmmItem[] }[] = [];
    for (const r of rows) {
      const g = out.find((x) => x.title === r.group);
      if (g) g.rows.push(r);
      else out.push({ title: r.group, rows: [r] });
    }
    return out;
  }, [all, query, showRemoved]);
  const inForce = all.length - removedCount;
  const shown = groups.reduce((n, g) => n + g.rows.length, 0);

  const onDelete = async () => {
    if (!window.confirm(`Delete ${manual.title} and its ${all.length} rows from the library?`)) return;
    setBusy(true);
    setError(null);
    try {
      await deleteManual(manual, all, answerCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete the manual.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Masthead */}
      <div className="border border-foreground/20 bg-card">
        <div className="flex items-stretch">
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-4 py-2.5">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-xl font-medium leading-none tracking-tight">{manual.title}</span>
              <span className="font-mono text-[12px] text-muted-foreground">{manual.partNumber}</span>
            </div>
            <div className="text-[12px] text-muted-foreground">
              Covers {manual.models.join(", ")} ·{" "}
              {tails.length ? (
                <>
                  own fleet <span className="font-mono text-foreground">{tails.join(" ")}</span>
                </>
              ) : (
                "no own-fleet aircraft of that type"
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-col justify-center border-l border-foreground/10 px-4 py-2">
            <span className="label-eyebrow">Revision</span>
            <span className="font-mono text-[12px] font-semibold">{manual.revision}</span>
          </div>
          {answerCount === 0 && (
            <div className="flex shrink-0 items-center border-l border-foreground/10 px-3">
              <button
                type="button"
                onClick={onDelete}
                disabled={busy}
                title="Nobody has answered against this manual yet, so it can still be deleted (a wrong file imported)"
                className="inline-flex items-center gap-1.5 border border-foreground/25 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-spec text-foreground/80 hover:border-sev-red-edge hover:text-sev-red-fg disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
            </div>
          )}
        </div>
        <div className="border-t border-foreground/10 px-4 py-2">
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            className="text-[10px] font-semibold uppercase tracking-spec text-muted-foreground hover:text-foreground"
          >
            {detailsOpen ? "Hide" : "Show"} manual details & revision record · {manual.history.length}
          </button>
          {detailsOpen && (
            <div className="mt-2 grid grid-cols-2 gap-6 pb-1">
              <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-0.5 text-[12px]">
                {manual.details.map((d) => (
                  <div key={d.label} className="contents">
                    <dt className="text-muted-foreground">{d.label}</dt>
                    <dd>{d.value}</dd>
                  </div>
                ))}
              </dl>
              <table className="h-fit w-full border-collapse text-[12px]">
                <thead>
                  <tr className="text-left label-eyebrow">
                    <th className="pb-1 pr-2 font-semibold">Imported</th>
                    <th className="pb-1 pr-2 font-semibold">Revision</th>
                    <th className="pb-1 font-semibold">Rows</th>
                  </tr>
                </thead>
                <tbody>
                  {[...manual.history].reverse().map((h, i) => (
                    <tr key={i} className="border-t border-foreground/10 align-top">
                      <td className="py-1 pr-2 font-mono whitespace-nowrap">
                        {formatDate(h.at)} {h.by}
                      </td>
                      <td className="py-1 pr-2 font-mono">{h.revision}</td>
                      <td className="py-1 text-muted-foreground">
                        {[
                          h.added && `${h.added} added`,
                          h.changed && `${h.changed} changed`,
                          h.updated && `${h.updated} details updated`,
                          h.removed && `${h.removed} removed`,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "no change"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ErrorNote>{error}</ErrorNote>

      <ZoneLabel
        right={
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search item, reference, P/N…"
                className="h-7 w-64 pl-7 pr-7 text-[12px]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {removedCount > 0 && (
              <button
                type="button"
                onClick={() => setShowRemoved((v) => !v)}
                className="text-[10px] font-semibold uppercase tracking-spec text-muted-foreground hover:text-foreground"
              >
                {showRemoved ? "Hide" : "Show"} removed <span className="tabular-nums opacity-70">{removedCount}</span>
              </button>
            )}
          </div>
        }
      >
        Chapter 4 & 5 · {query ? `${shown} of ${inForce}` : inForce} rows
      </ZoneLabel>

      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">No row matches.</p>
      ) : (
        groups.map((g) => (
          <div key={g.title} className="space-y-1.5">
            <div className="flex items-baseline gap-2">
              <span className="text-[12px] font-bold uppercase tracking-spec">{g.title}</span>
              <span className="text-[11px] text-muted-foreground">{g.rows.length}</span>
            </div>
            <AmmRowsTable rows={g.rows} adsbItems={data.items} />
          </div>
        ))
      )}
    </div>
  );
}

export const AMM_GRID = "grid-cols-[9.5rem_2.5rem_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)_7.5rem]";

function AmmRowsTable({ rows, adsbItems }: { rows: AmmItem[]; adsbItems: AdsbItem[] }) {
  return (
    <div className="border border-foreground/20 bg-card">
      <div className={cn("grid gap-3 border-b border-foreground/15 px-3 py-1 label-eyebrow", AMM_GRID)}>
        <span>AMM reference</span>
        <span>ATA</span>
        <span>Item</span>
        <span>Limit</span>
        <span>Applies when</span>
        <span>Since</span>
      </div>
      {rows.map((r) => (
        <div
          key={r.id}
          className={cn(
            "grid gap-3 border-b border-foreground/10 px-3 py-1.5 text-[12px] last:border-b-0",
            AMM_GRID,
            r.status === "removed" && "bg-muted/60 text-muted-foreground",
          )}
        >
          <span className="font-mono text-[11px] leading-snug">{r.ref || "—"}</span>
          <span className="font-mono text-[11px]">{r.ata || "—"}</span>
          <span className="min-w-0">
            <span className="block leading-snug">{r.item}</span>
            {r.remarks && (
              <span title={r.remarks} className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                {r.remarks}
              </span>
            )}
          </span>
          <span className="min-w-0 leading-snug">
            {r.limit}
            {r.tolerance && <span className="block text-[11px] text-muted-foreground">Tolerance {r.tolerance}</span>}
          </span>
          <span className="min-w-0 space-y-0.5 leading-snug">
            {r.applies && <span className="block">{r.applies}</span>}
            {r.serialRanges && (
              <span className="block font-mono text-[11px]">S/N {serialRangesText(r.serialRanges)}</span>
            )}
            <AmmLinks text={r.links} adsbItems={adsbItems} />
            {!r.applies && !r.serialRanges && !r.links && <span className="text-muted-foreground">—</span>}
          </span>
          <span className="font-mono text-[10px] leading-snug text-muted-foreground">
            {r.status === "removed" ? (
              <span className="font-sans text-[10px] font-bold uppercase tracking-spec">Removed {r.removedIn}</span>
            ) : (
              r.revision
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

// AD/SB records a row names, as ID boxes linking to the record when the
// AD/SB library has it.
export function AmmLinks({ text, adsbItems }: { text: string; adsbItems: AdsbItem[] }) {
  if (!text.trim()) return null;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {resolveAmmLinks(text, adsbItems).map((p) =>
        p.items.length ? (
          p.items.slice(0, 1).map((it) => (
            <Link key={it.id} to={`/compliance/item/${it.id}`} title={`${p.text} — open the record`}>
              <IdBox item={it} size="xs" />
            </Link>
          ))
        ) : (
          <span key={p.text} className="text-[11px] text-muted-foreground" title="Not in the AD/SB library">
            {p.text}
          </span>
        ),
      )}
    </span>
  );
}
