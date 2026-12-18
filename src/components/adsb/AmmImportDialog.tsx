import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  FIELD_LABEL,
  planAmmImport,
  planIsEmpty,
  readAmmWorkbook,
  type AmmImportPlan,
  type AmmWorkbook,
  type ChangedRow,
} from "@/adsb/ammSheet";
import type { AmmRowContent } from "@/adsb/amm";
import { applyAmmImport } from "@/services/amm";
import type { AmmData } from "./useAmmData";
import { ErrorNote, Segmented } from "./formKit";

// Imports one manual's AMM Chapter 4 & 5 workbook: a first seed, or the
// manual's next revision. Before anything is saved it shows what the sheet
// changes against the library — rows added, changed (their answers go to
// Re-assess on the AMP review), details updated, and removed (kept on
// record, marked removed). The revision record of the manual gets a line.

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  amm: AmmData;
  onImported?: (manualId: string) => void;
};

type View = "changed" | "added" | "updated" | "removed";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function AmmImportDialog({ open, onOpenChange, amm, onImported }: Props) {
  const [wb, setWb] = useState<AmmWorkbook | null>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [view, setView] = useState<View>("changed");

  useEffect(() => {
    if (open) return;
    setWb(null);
    setFileName("");
    setError(null);
    setDone(null);
  }, [open]);

  const plan = useMemo(
    () => (wb ? planAmmImport(wb, amm.manuals, amm.items, amm.answerCountByItem) : null),
    [wb, amm.manuals, amm.items, amm.answerCountByItem],
  );

  // Open on the first list that has something in it.
  useEffect(() => {
    if (!plan) return;
    const first = (["changed", "added", "updated", "removed"] as View[]).find((v) => listFor(plan, v).length > 0);
    setView(first ?? "changed");
  }, [plan]);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      setWb(await readAmmWorkbook(file));
      setFileName(file.name);
    } catch (err) {
      setWb(null);
      setError(err instanceof Error ? err.message : "Couldn't read the workbook.");
    } finally {
      setBusy(false);
    }
  };

  const onImport = async () => {
    if (!plan) return;
    setBusy(true);
    setError(null);
    try {
      const id = await applyAmmImport(plan, amm.items);
      setDone(
        plan.existing
          ? `${plan.manual.title} is now at ${plan.manual.revision}: ${summary(plan)}.`
          : `${plan.manual.title} added to the library with ${plural(plan.added.length, "row")}.`,
      );
      setWb(null);
      setFileName("");
      onImported?.(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  const empty = plan ? planIsEmpty(plan) : true;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[min(96vw,1180px)] w-[min(96vw,1180px)]">
        <DialogHeader>
          <DialogTitle>Import AMM workbook</DialogTitle>
          <DialogDescription>
            Reads one manual's Chapter 4 & 5 limits — a first seed, or its next revision. The manual is found by its
            part number. You see what changes before anything is saved: rows changed in substance send their answers to
            Re-assess on the AMP review; rows the revision drops are kept on record, marked removed.
          </DialogDescription>
        </DialogHeader>

        <label className="flex cursor-pointer items-center gap-3 border border-dashed border-foreground/30 px-4 py-3 text-sm transition-colors hover:border-foreground/60">
          <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
          <span>
            {fileName ? (
              <>
                <span className="font-mono">{fileName}</span> — choose another file
              </>
            ) : busy ? (
              "Reading…"
            ) : (
              "Choose the .xlsx AMM workbook"
            )}
          </span>
          <input type="file" accept=".xlsx" className="hidden" onChange={onFile} />
        </label>

        {done && (
          <p className="border border-sev-green-edge/60 bg-sev-green-bg px-3 py-2 text-sm text-sev-green-fg">{done}</p>
        )}

        {plan && (
          <div className="space-y-3">
            {/* Manual and revision */}
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-stretch border border-foreground/20 bg-card">
              <div className="px-3 py-2">
                <div className="text-sm font-semibold">{plan.manual.title}</div>
                <div className="font-mono text-[11px] text-muted-foreground">
                  {plan.manual.partNumber} · {plan.manual.models.join(", ")}
                </div>
              </div>
              <div className="border-l border-foreground/10 px-3 py-2">
                <div className="label-eyebrow">In the library</div>
                <div className="font-mono text-[12px]">{plan.existing ? plan.existing.revision : "— (new manual)"}</div>
              </div>
              <div className="border-l border-foreground/10 px-3 py-2">
                <div className="label-eyebrow">This workbook</div>
                <div className="font-mono text-[12px] font-semibold">{plan.manual.revision}</div>
              </div>
            </div>

            {plan.existing && plan.sameRevision && !empty && (
              <p className="border border-sev-yellow-edge bg-sev-yellow-bg px-3 py-2 text-[12px] text-sev-yellow-fg">
                Same revision as the library — these are corrections to the seed, not a new revision. Rows changed
                in substance still go to Re-assess.
              </p>
            )}
            {plan.answersToReassess > 0 && (
              <p className="border border-sev-yellow-edge bg-sev-yellow-bg px-3 py-2 text-[12px] text-sev-yellow-fg">
                {plural(plan.answersToReassess, "answer")} on the changed rows will show as Re-assess on the AMP review.
              </p>
            )}
            {plan.problems.length > 0 && (
              <div className="border border-sev-red-edge/50 bg-sev-red-bg px-3 py-2 text-[12px] text-sev-red-fg">
                {plan.problems.map((p) => (
                  <div key={p}>{p}</div>
                ))}
              </div>
            )}

            {empty ? (
              <p className="text-sm text-muted-foreground">The library already holds this workbook as it is — nothing to import.</p>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <Segmented
                    value={view}
                    onChange={setView}
                    options={[
                      { value: "changed", label: <>Changed {count(plan.changed.length + plan.reinstated.length)}</> },
                      { value: "added", label: <>Added {count(plan.added.length)}</> },
                      { value: "updated", label: <>Details updated {count(plan.updated.length)}</> },
                      { value: "removed", label: <>Removed {count(plan.removed.length)}</> },
                    ]}
                  />
                  <span className="text-[11px] text-muted-foreground">{plan.unchanged} unchanged</span>
                </div>
                <div className="max-h-[52vh] overflow-y-auto border border-foreground/20">
                  <PlanList plan={plan} view={view} />
                </div>
              </>
            )}
          </div>
        )}

        <ErrorNote>{error}</ErrorNote>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {done ? "Close" : "Cancel"}
          </Button>
          {!done && (
            <Button type="button" onClick={onImport} disabled={busy || !plan || empty}>
              {busy && plan
                ? "Importing…"
                : !plan || empty
                  ? "Nothing to import"
                  : plan.existing
                    ? `Import revision · ${summary(plan)}`
                    : `Import ${plural(plan.added.length, "row")}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const count = (n: number) => <span className="tabular-nums opacity-70">{n}</span>;

function summary(p: AmmImportPlan): string {
  return (
    [
      p.added.length && `${p.added.length} added`,
      p.changed.length + p.reinstated.length && `${p.changed.length + p.reinstated.length} changed`,
      p.updated.length && `${p.updated.length} details updated`,
      p.removed.length && `${p.removed.length} removed`,
    ]
      .filter(Boolean)
      .join(", ") || "revision recorded"
  );
}

function listFor(p: AmmImportPlan, v: View): unknown[] {
  return v === "changed" ? [...p.changed, ...p.reinstated] : v === "added" ? p.added : v === "updated" ? p.updated : p.removed;
}

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

function PlanList({ plan, view }: { plan: AmmImportPlan; view: View }) {
  const head = (
    <thead className="sticky top-0 bg-card">
      <tr className="border-b border-foreground/15 text-left label-eyebrow">
        <th className="w-[13rem] px-2 py-1 font-semibold">Key · reference</th>
        <th className="px-2 py-1 font-semibold">Item</th>
        <th className="w-[40%] px-2 py-1 font-semibold">{view === "added" || view === "removed" ? "Limit" : "What changes"}</th>
      </tr>
    </thead>
  );
  const keyCell = (key: string, ref: string) => (
    <td className="px-2 py-1.5 align-top">
      <div className="font-mono text-[11px] font-semibold">{key}</div>
      <div className="font-mono text-[10px] text-muted-foreground">{ref}</div>
    </td>
  );

  if (view === "added" || view === "removed") {
    const rows =
      view === "added"
        ? plan.added.map((r) => ({ key: r.content.key, ref: r.content.ref, item: r.content.item, limit: r.content.limit }))
        : plan.removed.map((i) => ({ key: i.key, ref: i.ref, item: i.item, limit: i.limit }));
    if (!rows.length) return <p className="px-3 py-4 text-sm text-muted-foreground">None.</p>;
    return (
      <table className="w-full border-collapse text-[12px]">
        {head}
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={cn("border-t border-foreground/10", view === "removed" && "text-muted-foreground")}>
              {keyCell(r.key, r.ref)}
              <td className="px-2 py-1.5 align-top">{r.item}</td>
              <td className="px-2 py-1.5 align-top">{r.limit || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  const rows: (ChangedRow & { back?: true })[] =
    view === "changed" ? [...plan.changed, ...plan.reinstated.map((c) => ({ ...c, back: true as const }))] : plan.updated;
  if (!rows.length) return <p className="px-3 py-4 text-sm text-muted-foreground">None.</p>;
  return (
    <table className="w-full border-collapse text-[12px]">
      {head}
      <tbody>
        {rows.map((c) => (
          <tr key={c.item.id} className="border-t border-foreground/10">
            {keyCell(c.row.content.key, c.row.content.ref)}
            <td className="px-2 py-1.5 align-top">{c.row.content.item}</td>
            <td className="space-y-1 px-2 py-1.5 align-top">
              {c.back && <div className="font-semibold">Back in the manual (was removed in {c.item.removedIn})</div>}
              {[...c.substance, ...c.details].map((f) => (
                <FieldChange
                  key={f}
                  field={f}
                  from={c.item[f]}
                  to={c.row.content[f]}
                  substance={(c.substance as string[]).includes(f)}
                />
              ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FieldChange({
  field,
  from,
  to,
  substance,
}: {
  field: keyof AmmRowContent;
  from: unknown;
  to: unknown;
  substance: boolean;
}) {
  return (
    <div className="text-[11px] leading-snug">
      <span className={cn("font-semibold", substance && "text-sev-yellow-fg")}>{FIELD_LABEL[field]}</span>
      {substance && <span className="text-muted-foreground"> · re-assess</span>}
      <div className="text-muted-foreground line-through decoration-foreground/30">{show(from)}</div>
      <div>{show(to)}</div>
    </div>
  );
}
