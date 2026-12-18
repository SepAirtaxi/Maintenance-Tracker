import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Download, FileSpreadsheet, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { classifyEngineType } from "@/lib/tails";
import { downloadFleetSheet } from "@/adsb/fleetSheet";
import { componentDetail, componentTitle } from "@/adsb/matching";
import type { AdsbKind, FleetComponent } from "@/adsb/types";
import { useAdsbData, type LineView } from "@/components/adsb/useAdsbData";
import LibraryList from "@/components/adsb/LibraryList";
import AircraftPanel from "@/components/adsb/AircraftPanel";
import ReviewList, { reviewLines } from "@/components/adsb/ReviewList";
import AnswerDialog from "@/components/adsb/AnswerDialog";
import ItemFormDialog, { blankItem } from "@/components/adsb/ItemFormDialog";
import FleetSheetImportDialog from "@/components/adsb/FleetSheetImportDialog";
import RecordImportDialog from "@/components/adsb/RecordImportDialog";
import ComponentFormDialog from "@/components/adsb/ComponentFormDialog";
import AmmLibrary from "@/components/adsb/AmmLibrary";
import AmmImportDialog from "@/components/adsb/AmmImportDialog";
import AmpReviewPanel, { AmpPicker } from "@/components/adsb/AmpReviewPanel";
import { useAmmData } from "@/components/adsb/useAmmData";
import { manualsFor } from "@/adsb/amm";
import { ComponentKindIcon } from "@/components/adsb/icons";
import { ErrorNote } from "@/components/adsb/formKit";
import type { ItemInput } from "@/services/adsb";

// Compliance (08, was the AD/SB Manager — renamed 2026-12-17): the AD/SB
// library and dispositions, the AMM Chapter 4 & 5 limits per airframe, and
// the consolidated AMP review that weighs the AMP against both.
type View = "library" | "amm" | "aircraft" | "review" | "amp";
const VIEWS: View[] = ["library", "amm", "aircraft", "review", "amp"];
const NOT_INSTALLED = "__not-installed";

export default function AdsbPage() {
  const data = useAdsbData();
  const amm = useAmmData();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = (VIEWS.includes(params.get("view") as View) ? params.get("view") : "library") as View;

  const [answering, setAnswering] = useState<LineView[]>([]);
  const [newItem, setNewItem] = useState<ItemInput | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [recordImportOpen, setRecordImportOpen] = useState(false);
  const [ammImportOpen, setAmmImportOpen] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const setView = (v: View) => {
    const next = new URLSearchParams(params);
    next.set("view", v);
    setParams(next, { replace: true });
  };

  const trackedSet = useMemo(() => new Set(data.ctx.trackedTails), [data.ctx.trackedTails]);
  const tail =
    params.get("tail") ??
    data.ctx.trackedTails[0] ??
    data.ownFleet.find((a) => classifyEngineType(a.model) === "piston")?.tailNumber ??
    data.ownFleet[0]?.tailNumber ??
    "";
  const pickTail = (t: string, v: View = "aircraft") => {
    const next = new URLSearchParams(params);
    next.set("view", v);
    next.set("tail", t);
    setParams(next, { replace: true });
  };
  // The AMP review lists aircraft an AMM covers or that are AD/SB tracked.
  const ampTails = useMemo(
    () =>
      data.ownFleet
        .map((a) => data.registerFor(a.tailNumber))
        .filter((reg) => reg.adTracking || manualsFor(reg, amm.manuals).length > 0)
        .map((reg) => reg.tailNumber),
    [data, amm.manuals],
  );
  const ampTail = ampTails.includes(params.get("tail") ?? "") ? params.get("tail")! : (ampTails[0] ?? "");

  const summary = useMemo(() => {
    const inForce = data.items.filter((i) => i.status === "in-force");
    const lines = data.allLines.filter((l) => l.item.status === "in-force");
    const pistons = data.ownFleet.filter(
      (a) => classifyEngineType(data.registerFor(a.tailNumber).model || a.model) === "piston",
    ).length;
    return {
      ads: inForce.filter((i) => i.kind === "AD").length,
      sbs: inForce.filter((i) => i.kind === "SB").length,
      tracked: data.ctx.trackedTails.length,
      pistons,
      open: lines.filter((l) => l.state === "open").length,
    };
  }, [data]);

  const reviewCount = useMemo(() => reviewLines(data).length, [data]);
  const notInstalled = data.components.filter((c) => !c.aircraftId);

  const openNew = (kind: AdsbKind) => setNewItem(blankItem(kind));

  const onDownload = async () => {
    setExportError(null);
    setExporting(true);
    try {
      await downloadFleetSheet(data.ownFleet, data.register, data.components);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Couldn't build the fleet sheet.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[10px] uppercase tracking-spec text-muted-foreground">08 / Compliance</span>
          <span className="h-px w-12 flex-1 bg-foreground/15" />
        </div>
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-medium leading-none tracking-tight">Compliance</h1>
            <p className="text-sm text-muted-foreground">
              Every AD and SB against the fleet’s types and the AMM Chapter 4 & 5 limits of each airframe, with
              where each stands on every aircraft — what the yearly AMP review weighs the programme against. Due
              dates stay in AMS.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            {view === "amm" ? (
              <Button onClick={() => setAmmImportOpen(true)}>
                <Upload className="h-4 w-4" />
                Import AMM workbook
              </Button>
            ) : view === "amp" ? null : view === "aircraft" ? (
              <>
                <Button variant="outline" onClick={() => setImportOpen(true)}>
                  <FileSpreadsheet className="h-4 w-4" />
                  Load fleet sheet
                </Button>
                <Button onClick={onDownload} disabled={exporting || data.loading}>
                  <Download className="h-4 w-4" />
                  {exporting ? "Building…" : "Download fleet sheet"}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setRecordImportOpen(true)}>
                  <Upload className="h-4 w-4" />
                  Import records
                </Button>
                <Button variant="outline" onClick={() => openNew("SB")}>
                  <Plus className="h-4 w-4" />
                  New SB
                </Button>
                <Button onClick={() => openNew("AD")}>
                  <Plus className="h-4 w-4" />
                  New AD
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Tabs + one quiet line of fleet figures. What needs a person shows
          on the Review tab's count (yellow; red when a line is Open). */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <TabsList>
            <TabsTrigger value="library" className="gap-1.5">
              AD/SB library <TabCount n={data.items.length} />
            </TabsTrigger>
            <TabsTrigger value="amm" className="gap-1.5">
              AMM Ch. 4 & 5 <TabCount n={amm.manuals.length} />
            </TabsTrigger>
            <TabsTrigger value="aircraft" className="gap-1.5">
              Aircraft <TabCount n={data.ownFleet.length} />
            </TabsTrigger>
            <TabsTrigger value="review" className="gap-1.5">
              AD/SB review{" "}
              {reviewCount > 0 ? (
                <span
                  title={summary.open ? `${summary.open} open` : undefined}
                  className={cn(
                    "inline-flex h-4 min-w-[1.1rem] items-center justify-center border px-1 text-[9px] font-bold leading-none tabular-nums",
                    summary.open
                      ? "border-sev-red-edge bg-sev-red-bg text-sev-red-fg"
                      : "border-sev-yellow-edge bg-sev-yellow-bg text-sev-yellow-fg",
                  )}
                >
                  {reviewCount}
                </span>
              ) : (
                <TabCount n={0} />
              )}
            </TabsTrigger>
            <TabsTrigger value="amp" className="gap-1.5">
              AMP review <TabCount n={ampTails.length} />
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {!data.loading && (
          <p className="text-[12px] text-muted-foreground">
            <Fig n={summary.ads} /> ADs and <Fig n={summary.sbs} /> SBs in force ·{" "}
            <Fig n={summary.tracked} /> of {summary.pistons} piston aircraft tracked
            {!amm.loading && (
              <>
                {" "}
                · <Fig n={amm.manuals.length} /> AMM{amm.manuals.length === 1 ? "" : "s"} (
                <Fig n={amm.items.filter((i) => i.status === "in-force").length} /> rows)
              </>
            )}
          </p>
        )}
      </div>

      <ErrorNote>{data.error ?? exportError}</ErrorNote>
      {(view === "amm" || view === "amp") && <ErrorNote>{amm.error}</ErrorNote>}

      {data.loading || ((view === "amm" || view === "amp") && amm.loading) ? (
        <p className="text-sm text-muted-foreground">Loading compliance data…</p>
      ) : view === "amm" ? (
        <AmmLibrary amm={amm} data={data} onImport={() => setAmmImportOpen(true)} />
      ) : view === "amp" ? (
        <div className="grid grid-cols-[14rem_minmax(0,1fr)] items-start gap-5">
          <AmpPicker data={data} amm={amm} tail={ampTail} onPick={(t) => pickTail(t, "amp")} />
          {ampTail ? (
            <AmpReviewPanel key={ampTail} tail={ampTail} data={data} amm={amm} onAnswerAdsb={setAnswering} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Nothing to review yet — import an AMM on the AMM tab, or switch AD/SB tracking on for an aircraft.
            </p>
          )}
        </div>
      ) : view === "library" ? (
        <LibraryList data={data} onNew={openNew} onAnswer={setAnswering} />
      ) : view === "review" ? (
        <ReviewList data={data} onAnswer={setAnswering} />
      ) : (
        <div className="grid grid-cols-[14rem_minmax(0,1fr)] items-start gap-5">
          <AircraftPicker
            data={data}
            tail={tail}
            tracked={trackedSet}
            notInstalled={notInstalled.length}
            onPick={pickTail}
          />
          {tail === NOT_INSTALLED ? (
            <NotInstalledPanel components={notInstalled} data={data} />
          ) : tail ? (
            <AircraftPanel key={tail} tail={tail} data={data} onAnswer={setAnswering} />
          ) : (
            <p className="text-sm text-muted-foreground">No own-fleet aircraft.</p>
          )}
        </div>
      )}

      <AnswerDialog lines={answering} data={data} onClose={() => setAnswering([])} />
      <ItemFormDialog
        open={newItem !== null}
        onOpenChange={(o) => !o && setNewItem(null)}
        item={null}
        prefill={newItem}
        createLink={null}
        data={data}
        onSaved={(id) => id && navigate(`/compliance/item/${id}`)}
      />
      <FleetSheetImportDialog open={importOpen} onOpenChange={setImportOpen} data={data} />
      <RecordImportDialog open={recordImportOpen} onOpenChange={setRecordImportOpen} data={data} />
      <AmmImportDialog open={ammImportOpen} onOpenChange={setAmmImportOpen} amm={amm} />
    </div>
  );
}

function TabCount({ n }: { n: number }) {
  return <span className="text-[10px] tabular-nums opacity-70">{n}</span>;
}

function Fig({ n }: { n: number }) {
  return <span className="font-semibold tabular-nums text-foreground">{n}</span>;
}

function AircraftPicker({
  data,
  tail,
  tracked,
  notInstalled,
  onPick,
}: {
  data: ReturnType<typeof useAdsbData>;
  tail: string;
  tracked: Set<string>;
  notInstalled: number;
  onPick: (t: string) => void;
}) {
  const attention = (t: string) =>
    data.allLines.filter(
      (l) => l.tail === t && l.item.status === "in-force" && (l.state === "not-assessed" || l.state === "reassess" || l.state === "open"),
    ).length;
  const on = data.ownFleet.filter((a) => tracked.has(a.tailNumber));
  const off = data.ownFleet.filter((a) => !tracked.has(a.tailNumber));

  const row = (t: string, model: string, isTracked: boolean) => {
    const n = isTracked ? attention(t) : 0;
    const active = t === tail;
    return (
      <button
        key={t}
        type="button"
        onClick={() => onPick(t)}
        className={cn(
          "flex w-full items-center gap-2 border-b border-foreground/10 px-2.5 py-1.5 text-left last:border-b-0 transition-colors",
          active ? "bg-primary text-primary-foreground" : "hover:bg-foreground/[0.04]",
        )}
      >
        <span className="font-mono text-[12px] font-bold tracking-stamp">{t}</span>
        <span className={cn("min-w-0 flex-1 truncate text-[11px]", active ? "text-primary-foreground/75" : "text-muted-foreground")}>
          {model}
        </span>
        {n > 0 && (
          <span className="inline-flex h-4 min-w-[1.1rem] items-center justify-center border border-sev-yellow-edge bg-sev-yellow-bg px-1 font-mono text-[9px] font-bold text-sev-yellow-fg">
            {n}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="sticky top-[calc(var(--header-h,0px)+1rem)] space-y-3">
      <div className="border border-foreground/20 bg-card">
        <div className="border-b border-foreground/15 px-2.5 py-1.5 label-eyebrow-strong">Tracked · {on.length}</div>
        {on.length ? (
          on.map((a) => row(a.tailNumber, data.registerFor(a.tailNumber).model || a.model, true))
        ) : (
          <p className="px-2.5 py-2 text-[11px] text-muted-foreground">None yet — pick an aircraft and switch tracking on.</p>
        )}
      </div>
      <div className="border border-foreground/20 bg-card">
        <div className="border-b border-foreground/15 px-2.5 py-1.5 label-eyebrow-strong">Not tracked · {off.length}</div>
        {off.map((a) => row(a.tailNumber, data.registerFor(a.tailNumber).model || a.model, false))}
      </div>
      {notInstalled > 0 && (
        <button
          type="button"
          onClick={() => onPick(NOT_INSTALLED)}
          className={cn(
            "flex w-full items-center justify-between border border-foreground/20 px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-spec",
            tail === NOT_INSTALLED ? "bg-primary text-primary-foreground" : "bg-card hover:bg-foreground/[0.04]",
          )}
        >
          Not installed
          <span className="font-mono">{notInstalled}</span>
        </button>
      )}
    </div>
  );
}

// Components taken off an aircraft (sent for overhaul, in store). They keep
// their AD/SB answers; install one on a tail from its edit dialog.
function NotInstalledPanel({
  components,
  data,
}: {
  components: FleetComponent[];
  data: ReturnType<typeof useAdsbData>;
}) {
  const [editing, setEditing] = useState<FleetComponent | null>(null);
  return (
    <div className="space-y-3">
      <div className="border border-foreground/20 bg-card px-4 py-3">
        <div className="font-display text-xl font-medium leading-none tracking-tight">Not installed</div>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Components taken off an aircraft — they keep their AD/SB answers. Open one to install it on a tail.
        </p>
      </div>
      {components.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing here.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {components.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setEditing(c)}
              className="flex items-start gap-2 border border-foreground/20 bg-card px-3 py-2 text-left hover:border-foreground/60"
            >
              <ComponentKindIcon kind={c.kind} className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-[12px] font-semibold">{componentTitle(c)}</div>
                <div className="font-mono text-[11px] text-muted-foreground">{componentDetail(c)}</div>
              </div>
            </button>
          ))}
        </div>
      )}
      <ComponentFormDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        component={editing}
        preset={null}
        tails={data.ownFleet.map((a) => a.tailNumber)}
        registerFor={data.registerFor}
        answerCount={
          editing
            ? [...data.answers.values()].filter((a) => a.targetType === "component" && a.targetId === editing.id).length
            : 0
        }
      />
    </div>
  );
}
