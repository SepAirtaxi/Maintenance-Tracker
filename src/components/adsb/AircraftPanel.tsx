import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { FileCheck2, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { classifyEngineType } from "@/lib/tails";
import { compareComponents, isSettled, naturalCompare, type LineState } from "@/adsb/matching";
import type { FleetComponent } from "@/adsb/types";
import { setAdTracking } from "@/services/fleetRegister";
import type { AdsbData, LineView } from "./useAdsbData";
import ConfigurationView from "./ConfigurationView";
import ComponentFormDialog, { type ComponentPreset } from "./ComponentFormDialog";
import AirframeFormDialog from "./AirframeFormDialog";
import LinesTable from "./LinesTable";
import AdsbPrint, { type SignOff } from "./AdsbPrint";
import StatusReportDialog from "./StatusReportDialog";
import { StateTally } from "./StatusChip";
import { ComponentKindIcon } from "./icons";
import { ErrorNote, ZoneLabel } from "./formKit";
import { useHideSettled } from "./useStoredState";

export type LineGroup = {
  key: string;
  title: string;
  detail: string;
  kind: LineView["kind"];
  lines: LineView[];
};

// Lines of one aircraft, grouped per target: airframe, then each component
// in board order, then the appliance records with no matching appliance
// registered (is one fitted?).
export function groupLinesForTail(tail: string, data: AdsbData, includeInactive: boolean): LineGroup[] {
  const lines = data.allLines.filter(
    (l) => l.tail === tail && (includeInactive || l.item.status === "in-force"),
  );
  const comps = (data.ctx.componentsByTail.get(tail) ?? []).slice().sort(compareComponents);
  const order = new Map<string, number>([[`aircraft_${tail}`, 0]]);
  comps.forEach((c, i) => order.set(`component_${c.id}`, i + 1));
  const groups = new Map<string, LineGroup>();
  for (const l of lines) {
    const key = l.kind === "fitted" ? "fitted" : `${l.target.type}_${l.target.id}`;
    let g = groups.get(key);
    if (!g) {
      g =
        l.kind === "fitted"
          ? { key, title: "Appliances", detail: "Appliance records with no matching appliance registered", kind: "fitted", lines: [] }
          : { key, title: l.title, detail: l.detail, kind: l.kind, lines: [] };
      groups.set(key, g);
    }
    g.lines.push(l);
  }
  for (const g of groups.values()) {
    g.lines.sort(
      (a, b) =>
        a.item.kind.localeCompare(b.item.kind) ||
        naturalCompare(a.item.number, b.item.number) ||
        naturalCompare(a.item.part, b.item.part),
    );
  }
  return [...groups.values()].sort(
    (a, b) => (order.get(a.key) ?? 999) - (order.get(b.key) ?? 999),
  );
}

type Props = {
  tail: string;
  data: AdsbData;
  onAnswer: (lines: LineView[]) => void;
};

export default function AircraftPanel({ tail, data, onAnswer }: Props) {
  const { profile } = useAuth();
  const aircraft = data.ownFleet.find((a) => a.tailNumber === tail);
  const reg = data.registerFor(tail);
  const stored = data.register.has(tail);
  const turboprop = classifyEngineType(reg.model || aircraft?.model || "") === "turboprop";
  const tracked = reg.adTracking && !!aircraft;

  const [airframeOpen, setAirframeOpen] = useState(false);
  const [componentDialog, setComponentDialog] = useState<{
    component: FleetComponent | null;
    preset: ComponentPreset | null;
  } | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [hideDone, setHideDone] = useHideSettled();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState(() => new Date());
  const [reportOpen, setReportOpen] = useState(false);
  // The review and approval page goes on one print only; Ctrl+P afterwards
  // gives the plain list again.
  const [signOff, setSignOff] = useState<SignOff | null>(null);

  useEffect(() => {
    setSelected(new Set());
    setError(null);
  }, [tail]);

  // The time on the paper is the time it was printed.
  useEffect(() => {
    const stamp = () => flushSync(() => setSnapshot(new Date()));
    const done = () => setSignOff(null);
    window.addEventListener("beforeprint", stamp);
    window.addEventListener("afterprint", done);
    return () => {
      window.removeEventListener("beforeprint", stamp);
      window.removeEventListener("afterprint", done);
    };
  }, []);

  const printReport = (next: SignOff | null) => {
    setSignOff(next);
    setReportOpen(false);
    // Let the dialog close (and hand the page its scrolling back) first.
    window.setTimeout(() => window.print(), 200);
  };

  const components = useMemo(
    () => data.components.filter((c) => c.aircraftId === tail).sort(compareComponents),
    [data.components, tail],
  );
  const rawGroups = useMemo(() => groupLinesForTail(tail, data, showInactive), [tail, data, showInactive]);
  // Lines that are done or don't apply (isSettled) fold away when the
  // switch is on; the printed list always carries them.
  const doneCount = useMemo(
    () => rawGroups.reduce((n, g) => n + g.lines.filter((l) => isSettled(l.item, l.state)).length, 0),
    [rawGroups],
  );
  const groups = useMemo(
    () =>
      rawGroups.map((g) => {
        const lines = hideDone ? g.lines.filter((l) => !isSettled(l.item, l.state)) : g.lines;
        return { ...g, lines, hidden: g.lines.length - lines.length };
      }),
    [rawGroups, hideDone],
  );
  const printGroups = useMemo(() => groupLinesForTail(tail, data, false), [tail, data]);
  const allLines = groups.flatMap((g) => g.lines);

  const statesByTarget = useMemo(() => {
    const m = new Map<string, LineState[]>();
    for (const g of printGroups) {
      for (const l of g.lines) {
        if (l.kind === "fitted") continue;
        const k = `${l.target.type}_${l.target.id}`;
        const list = m.get(k) ?? [];
        list.push(l.state);
        m.set(k, list);
      }
    }
    return m;
  }, [printGroups]);

  const answerCountFor = (c: FleetComponent | null) =>
    c ? [...data.answers.values()].filter((a) => a.targetType === "component" && a.targetId === c.id).length : 0;

  const toggleTracking = async () => {
    setBusy(true);
    setError(null);
    try {
      await setAdTracking(tail, !reg.adTracking);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't change tracking.");
    } finally {
      setBusy(false);
    }
  };

  const selectedLines = allLines.filter((l) => selected.has(l.key));

  return (
    <div className="space-y-4">
      {/* Masthead */}
      <div className="flex items-stretch border border-foreground/20 bg-card">
        <div className="tail-stamp flex w-40 shrink-0 items-center justify-center text-xl">{tail}</div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-4 py-2.5">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-xl font-medium leading-none tracking-tight">
              {reg.model || aircraft?.model || "—"}
            </span>
            {reg.status === "Inactive" && (
              <span className="border border-foreground/25 px-1.5 text-[9px] font-bold uppercase tracking-spec text-muted-foreground">
                Inactive
              </span>
            )}
          </div>
          <div className="truncate text-[12px] text-muted-foreground">
            {[
              reg.manufacturer,
              reg.msn && `MSN ${reg.msn}`,
              reg.year,
              reg.tcHolder && `TC holder ${reg.tcHolder}`,
            ]
              .filter(Boolean)
              .join(" · ") || "Airframe details not recorded yet"}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 border-l border-foreground/10 px-3">
          <button
            type="button"
            onClick={() => setAirframeOpen(true)}
            className="inline-flex items-center gap-1.5 border border-foreground/25 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-spec text-foreground/80 hover:border-foreground/60 hover:text-foreground"
          >
            <Pencil className="h-3 w-3" />
            Airframe
          </button>
          <button
            type="button"
            onClick={toggleTracking}
            disabled={busy || (turboprop && !reg.adTracking)}
            title={
              turboprop && !reg.adTracking
                ? "Turboprop — AD/SB tracking is kept in CAMP"
                : reg.adTracking
                  ? "Switch AD/SB tracking off (answers are kept)"
                  : "List every AD/SB in the library against this aircraft"
            }
            className="inline-flex items-center gap-2 border border-foreground/25 py-1 pl-2.5 pr-1 text-[10px] font-bold uppercase tracking-spec text-foreground/80 hover:border-foreground/60 disabled:opacity-40"
          >
            AD/SB tracking
            <span
              className={cn(
                "inline-flex h-5 w-9 items-center justify-center font-mono text-[9px]",
                reg.adTracking ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {reg.adTracking ? "ON" : "OFF"}
            </span>
          </button>
        </div>
        <div className="flex shrink-0 items-center border-l border-foreground/10 px-3">
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            disabled={!tracked}
            title="Print the AD/SB status report for this aircraft — as it stands, or with a review and approval page for an audit or AMP review"
            className="inline-flex items-center gap-2 border border-primary bg-primary px-3.5 py-2 text-[11px] font-bold uppercase tracking-spec text-primary-foreground transition-colors hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-40"
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            AD/SB status report
          </button>
        </div>
      </div>

      <ErrorNote>{error}</ErrorNote>

      {turboprop && !reg.adTracking && (
        <p className="border border-foreground/15 bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground">
          Turboprop — its ADs/SBs are managed in CAMP, so tracking stays off. The configuration is kept
          here for the fleet sheet.
        </p>
      )}

      <ConfigurationView
        reg={reg}
        components={components}
        tracked={tracked}
        statesByTarget={statesByTarget}
        onEditAirframe={() => setAirframeOpen(true)}
        onEditComponent={(c) => setComponentDialog({ component: c, preset: null })}
        onAddComponent={(preset) => setComponentDialog({ component: null, preset })}
      />

      {tracked ? (
        <section className="space-y-3">
          <ZoneLabel
            right={
              <div className="flex items-center gap-3">
                <StateTally states={printGroups.flatMap((g) => g.lines.map((l) => l.state))} />
                <button
                  type="button"
                  onClick={() => setHideDone((v) => !v)}
                  title="Lines answered Complied, Not applicable or Not adopted — kept on record and in the printed list"
                  className="text-[10px] font-semibold uppercase tracking-spec text-muted-foreground hover:text-foreground"
                >
                  {hideDone ? "Show" : "Hide"} done & N/A{" "}
                  <span className="tabular-nums opacity-70">{doneCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowInactive((v) => !v)}
                  className="text-[10px] font-semibold uppercase tracking-spec text-muted-foreground hover:text-foreground"
                >
                  {showInactive ? "Hide superseded" : "Show superseded"}
                </button>
              </div>
            }
          >
            AD/SB · {printGroups.reduce((n, g) => n + g.lines.length, 0)} lines
          </ZoneLabel>

          {selectedLines.length > 0 && (
            <BulkBar count={selectedLines.length} onAnswer={() => onAnswer(selectedLines)} onClear={() => setSelected(new Set())} />
          )}

          {groups.length === 0 ? (
            <div className="border border-dashed border-foreground/25 bg-card/60 px-4 py-6 text-center text-sm text-muted-foreground">
              No AD/SB record in the library reaches this aircraft yet.
            </div>
          ) : (
            groups.map((g) => (
              <div key={g.key} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <ComponentKindIcon kind={g.kind === "fitted" ? "appliance" : g.kind} className="h-4 w-4" />
                  <span className="text-[12px] font-bold uppercase tracking-spec">{g.title}</span>
                  <span className="truncate font-mono text-[11px] text-muted-foreground">{g.detail}</span>
                  {g.hidden > 0 && (
                    <span className="ml-auto shrink-0 whitespace-nowrap text-[10px] text-muted-foreground">
                      {g.hidden} done or N/A hidden
                    </span>
                  )}
                </div>
                <LinesTable
                  lines={g.lines}
                  data={data}
                  empty="Everything here is done or doesn’t apply — hidden."
                  showItem
                  selected={selected}
                  onSelectedChange={setSelected}
                  onAnswer={onAnswer}
                />
              </div>
            ))
          )}
        </section>
      ) : (
        !turboprop && (
          <p className="border border-dashed border-foreground/25 bg-card/60 px-4 py-4 text-center text-sm text-muted-foreground">
            AD/SB tracking is off for {tail}. Switch it on to list every AD/SB in the library against this
            aircraft and its components.
          </p>
        )
      )}

      {tracked && (
        <AdsbPrint
          reg={reg}
          groups={printGroups}
          snapshot={snapshot}
          preparedBy={profile?.displayName ?? ""}
          signOff={signOff}
        />
      )}
      <StatusReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        tail={tail}
        states={printGroups.flatMap((g) => g.lines.map((l) => l.state))}
        reviewer={profile?.displayName ?? ""}
        onPrint={printReport}
      />

      <AirframeFormDialog open={airframeOpen} onOpenChange={setAirframeOpen} entry={reg} stored={stored} />
      <ComponentFormDialog
        open={componentDialog !== null}
        onOpenChange={(o) => !o && setComponentDialog(null)}
        component={componentDialog?.component ?? null}
        preset={componentDialog?.preset ?? null}
        tails={data.ownFleet.map((a) => a.tailNumber)}
        registerFor={data.registerFor}
        answerCount={answerCountFor(componentDialog?.component ?? null)}
      />
    </div>
  );
}

export function BulkBar({
  count,
  onAnswer,
  onClear,
}: {
  count: number;
  onAnswer: () => void;
  onClear: () => void;
}) {
  return (
    <div className="sticky top-[calc(var(--header-h,0px)+0.5rem)] z-10 flex items-center gap-3 border border-foreground bg-foreground px-3 py-1.5 text-background">
      <span className="text-[11px] font-bold uppercase tracking-spec">{count} ticked</span>
      <span className="flex-1" />
      <button
        type="button"
        onClick={onAnswer}
        className="border border-background/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-spec hover:bg-background hover:text-foreground"
      >
        Answer ticked lines
      </button>
      <button
        type="button"
        onClick={onClear}
        className="px-1 text-[10px] font-semibold uppercase tracking-spec text-background/70 hover:text-background"
      >
        Clear
      </button>
    </div>
  );
}
