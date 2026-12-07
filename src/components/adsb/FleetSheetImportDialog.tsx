import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { Check, FileSpreadsheet } from "lucide-react";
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
import { planFleetImport, readFleetSheet, type ImportPreviewRow } from "@/adsb/fleetSheet";
import { componentTitle } from "@/adsb/matching";
import { applyFleetImport } from "@/services/fleetRegister";
import type { FleetComponent } from "@/adsb/types";
import type { AdsbData } from "./useAdsbData";
import { ErrorNote } from "./formKit";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  data: AdsbData;
};

// Loads the Excel fleet sheet into the register. Shows exactly what will be
// written per tail before anything is saved. Tails already in the register
// are left unticked — ticking one updates it in place (components matched
// on kind + position, so answers stay attached).
export default function FleetSheetImportDialog({ open, onOpenChange, data }: Props) {
  const [rows, setRows] = useState<ImportPreviewRow[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRows(null);
    setPicked(new Set());
    setFileName("");
    setBusy(false);
    setError(null);
  }, [open]);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const sheet = await readFleetSheet(file);
      const plan = planFleetImport(sheet, data.ownFleet, data.register, data.components);
      setRows(plan);
      setFileName(file.name);
      setPicked(new Set(plan.filter((r) => r.plan && !r.hasExisting).map((r) => r.sheet.registration)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the file.");
    } finally {
      setBusy(false);
    }
  };

  const chosen = useMemo(
    () => (rows ?? []).filter((r) => r.plan && picked.has(r.sheet.registration)),
    [rows, picked],
  );

  const onApply = async () => {
    setError(null);
    setBusy(true);
    try {
      await applyFleetImport(chosen.map((r) => r.plan!));
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = (tail: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(tail)) n.delete(tail);
      else n.add(tail);
      return n;
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[min(96vw,1000px)] w-[min(96vw,1000px)]">
        <DialogHeader>
          <DialogTitle>Load fleet sheet</DialogTitle>
          <DialogDescription>
            Reads the Excel fleet sheet (same columns as “Download fleet sheet”) into the
            component register. Nothing is saved until you press Load.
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
              "Choose the .xlsx file"
            )}
          </span>
          <input type="file" accept=".xlsx" className="hidden" onChange={onFile} />
        </label>

        {rows && (
          <div className="max-h-[55vh] overflow-y-auto border border-foreground/15">
            <table className="w-full border-collapse text-[12px]">
              <thead className="sticky top-0 bg-card">
                <tr className="border-b border-foreground/15 text-left">
                  <th className="w-8 px-2 py-1.5" />
                  <th className="px-2 py-1.5 label-eyebrow">Tail</th>
                  <th className="px-2 py-1.5 label-eyebrow">Airframe</th>
                  <th className="px-2 py-1.5 label-eyebrow">Components read</th>
                  <th className="px-2 py-1.5 label-eyebrow">Note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const tail = r.sheet.registration;
                  const on = picked.has(tail);
                  return (
                    <tr key={tail} className={cn("border-b border-foreground/10 align-top", !r.plan && "opacity-50")}>
                      <td className="px-2 py-1.5">
                        {r.plan && (
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            onClick={() => toggle(tail)}
                            className={cn(
                              "flex h-4 w-4 items-center justify-center border",
                              on ? "border-foreground bg-foreground text-background" : "border-foreground/35",
                            )}
                          >
                            {on && <Check className="h-3 w-3" />}
                          </button>
                        )}
                      </td>
                      <td className="px-2 py-1.5 font-mono font-bold">{tail}</td>
                      <td className="px-2 py-1.5">
                        {r.plan ? (
                          <>
                            <div className="font-mono">{r.plan.register.model}</div>
                            <div className="text-muted-foreground">
                              {r.plan.register.manufacturer} · MSN {r.plan.register.msn || "—"} · {r.plan.register.year || "—"}
                              {r.plan.register.engineCount === 2 ? " · twin" : ""}
                            </div>
                          </>
                        ) : (
                          r.sheet.model
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.plan?.components.map((c, i) => {
                          const asC = { ...c.input, id: "", createdAt: null, updatedAt: null, updatedBy: "" } as FleetComponent;
                          return (
                            <div key={i} className="font-mono text-[11px]">
                              <span className="font-sans font-semibold">{componentTitle(asC)}</span>{" "}
                              {[c.input.make, [c.input.model, c.input.bladeModel].filter(Boolean).join("/")].filter(Boolean).join(" ")}
                              {c.input.partNumber && ` · P/N ${c.input.partNumber}`}
                              {c.input.serialNumber && ` · S/N ${c.input.serialNumber}`}
                            </div>
                          );
                        })}
                      </td>
                      <td className="px-2 py-1.5 text-muted-foreground">
                        {!r.plan
                          ? "Not in the own fleet — skipped"
                          : r.hasExisting
                            ? "Already in the register — tick to update it"
                            : "New"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <ErrorNote>{error}</ErrorNote>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={onApply} disabled={busy || chosen.length === 0}>
            {busy && rows ? "Loading…" : `Load ${chosen.length} aircraft`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
