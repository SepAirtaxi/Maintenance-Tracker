import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { Check, FileCheck2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { useAuth } from "@/context/AuthContext";
import { NA_REASON_LABEL } from "@/adsb/labels";
import { formatDoneDate, formatDoneTtaf } from "@/adsb/compliance";
import { needsAttention } from "@/adsb/matching";
import {
  ammLinesForTail,
  groupAmmLines,
  manualsFor,
  needsStance,
  serialRangesText,
  type AmmLine,
} from "@/adsb/amm";
import { saveAmmAnswers } from "@/services/amm";
import { saveAnswers } from "@/services/adsb";
import type { AdsbData, LineView } from "./useAdsbData";
import type { AmmData } from "./useAmmData";
import { BulkBar, groupLinesForTail } from "./AircraftPanel";
import LinesTable from "./LinesTable";
import AmmAnswerDialog from "./AmmAnswerDialog";
import AmpReviewDialog from "./AmpReviewDialog";
import AmpReviewPrint, { type AmpSignOff } from "./AmpReviewPrint";
import { StateTally, StatusChip } from "./StatusChip";
import { AmmLinks } from "./AmmLibrary";
import { ComponentKindIcon } from "./icons";
import { ErrorNote, ZoneLabel } from "./formKit";
import { useStoredState } from "./useStoredState";

// The consolidated AMP review of one aircraft (SEP, 2026-12-17): everything
// the AMP is weighed against, in one place — Part A, the AMM Chapter 4 & 5
// rows of the airframe's manual; Part B, the AD/SB lines of the airframe and
// its installed components. Each line gets a stance; AMM rows in the AMP
// carry the last time they were done, entered here while doing the review —
// never a due date, never overdue. A line that can't apply (the MSN is
// outside the S/N range it gives) is pre-filled N/A for a person to confirm.
// The printed form is the same content with boxes to tick for lines still
// without a stance, and the review and approval page.

type Props = {
  tail: string;
  data: AdsbData;
  amm: AmmData;
  onAnswerAdsb: (lines: LineView[]) => void;
};

export default function AmpReviewPanel({ tail, data, amm, onAnswerAdsb }: Props) {
  const { profile } = useAuth();
  const reg = data.registerFor(tail);
  const manuals = useMemo(() => manualsFor(reg, amm.manuals), [reg, amm.manuals]);
  const ammLines = useMemo(
    () => ammLinesForTail(reg, amm.manuals, amm.itemsByManual, amm.answers),
    [reg, amm.manuals, amm.itemsByManual, amm.answers],
  );
  const ammGroups = useMemo(() => groupAmmLines(ammLines), [ammLines]);
  const adsbTracked = reg.adTracking;
  const adsbGroups = useMemo(() => (adsbTracked ? groupLinesForTail(tail, data, false) : []), [adsbTracked, tail, data]);
  const adsbLines = adsbGroups.flatMap((g) => g.lines);

  const [onlyOpen, setOnlyOpen] = useStoredState("amp.onlyWithoutStance", false, "session");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adsbSelected, setAdsbSelected] = useState<Set<string>>(new Set());
  const [answering, setAnswering] = useState<AmmLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState(() => new Date());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [signOff, setSignOff] = useState<AmpSignOff | null>(null);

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

  const printForm = (next: AmpSignOff | null) => {
    setSignOff(next);
    setDialogOpen(false);
    window.setTimeout(() => window.print(), 200);
  };

  const certainAmm = ammLines.filter((l) => l.certainNa);
  const certainAdsb = adsbLines.filter((l) => l.state === "not-assessed" && l.serialCheck === "out");
  const certainCount = certainAmm.length + certainAdsb.length;
  const withoutStance =
    ammLines.filter((l) => needsStance(l.state) && !l.certainNa).length +
    adsbLines.filter((l) => needsAttention(l.state) && l.state !== "open" && !(l.state === "not-assessed" && l.serialCheck === "out")).length;

  const confirmCertain = async () => {
    setBusy(true);
    setError(null);
    try {
      for (const l of certainAmm) {
        await saveAmmAnswers(
          [{ item: l.item, tail }],
          {
            status: "na",
            reason: "sn-range",
            note: `MSN ${l.serial} outside S/N ${serialRangesText(l.item.serialRanges)}`,
            lastDate: "",
            lastTtaf: null,
            wo: "",
          },
          amm.answers,
        );
      }
      for (const l of certainAdsb) {
        await saveAnswers(
          [{ item: l.item, target: l.target, tail: l.tail }],
          { status: "na", reason: "sn-range", note: l.serial ? `S/N ${l.serial} outside the affected range` : "", ref: "" },
          data.answers,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  const onQuickNa = async (l: LineView) => {
    setError(null);
    try {
      await saveAnswers(
        [{ item: l.item, target: l.target, tail: l.tail }],
        { status: "na", reason: "sn-range", note: l.serial ? `S/N ${l.serial} outside the affected range` : "", ref: "" },
        data.answers,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    }
  };

  const shownGroups = ammGroups
    .map((g) => ({ ...g, lines: onlyOpen ? g.lines.filter((l) => needsStance(l.state) || l.state === "open") : g.lines }))
    .filter((g) => g.lines.length > 0);
  const selectedLines = ammLines.filter((l) => selected.has(l.key));
  const adsbSelectedLines = adsbLines.filter((l) => adsbSelected.has(l.key));
  const answeredCount = ammLines.filter((l) => !needsStance(l.state) && l.state !== "open").length;

  return (
    <div className="space-y-4">
      {/* Masthead */}
      <div className="flex items-stretch border border-foreground/20 bg-card">
        <div className="tail-stamp flex w-40 shrink-0 items-center justify-center text-xl">{tail}</div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-4 py-2.5">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-xl font-medium leading-none tracking-tight">{reg.model || "—"}</span>
            {reg.msn ? (
              <span className="font-mono text-[12px] text-muted-foreground">MSN {reg.msn}</span>
            ) : (
              <span className="text-[12px] text-sev-yellow-fg">MSN not recorded — S/N ranges can't be checked</span>
            )}
          </div>
          <div className="truncate text-[12px] text-muted-foreground">
            {manuals.length
              ? manuals.map((m) => `${m.title} · ${m.partNumber} · ${m.revision}`).join(" / ")
              : `No AMM in the library covers ${reg.model || "this model"} yet`}
          </div>
        </div>
        <div className="flex shrink-0 items-center border-l border-foreground/10 px-3">
          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            disabled={ammLines.length === 0 && adsbLines.length === 0}
            title="Print the AMP review form — Part A AMM Chapter 4 & 5, Part B ADs and SBs — with the review and approval page"
            className="inline-flex items-center gap-2 border border-primary bg-primary px-3.5 py-2 text-[11px] font-bold uppercase tracking-spec text-primary-foreground transition-colors hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-40"
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            Print AMP review form
          </button>
        </div>
      </div>

      <ErrorNote>{error}</ErrorNote>

      {certainCount > 0 && (
        <div className="flex items-center gap-3 border border-foreground/20 bg-muted/50 px-3 py-2">
          <p className="flex-1 text-[12px]">
            <span className="font-semibold">
              {certainCount} line{certainCount === 1 ? "" : "s"} can't apply
            </span>{" "}
            — the S/N is outside the range {certainCount === 1 ? "it gives" : "they give"}
            {certainAmm.length > 0 && certainAdsb.length > 0
              ? ` (${certainAmm.length} AMM, ${certainAdsb.length} AD/SB)`
              : ""}
            . {certainCount === 1 ? "It prints" : "They print"} N/A pre-filled; confirm to record the answer with your
            initials.
          </p>
          <button
            type="button"
            onClick={confirmCertain}
            disabled={busy}
            className="inline-flex shrink-0 items-center gap-1.5 border border-foreground/30 bg-card px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-spec hover:border-foreground disabled:opacity-40"
          >
            <Check className="h-3 w-3" />
            {busy ? "Saving…" : `Confirm N/A on ${certainCount}`}
          </button>
        </div>
      )}

      {/* Part A — AMM */}
      <section className="space-y-3">
        <ZoneLabel
          right={
            <div className="flex items-center gap-3">
              <StateTally states={ammLines.map((l) => l.state)} />
              {ammLines.length > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyOpen((v) => !v)}
                  title="Rows already in the AMP or not applicable — kept on record and on the printed form"
                  className="text-[10px] font-semibold uppercase tracking-spec text-muted-foreground hover:text-foreground"
                >
                  {onlyOpen ? "Show" : "Hide"} answered <span className="tabular-nums opacity-70">{answeredCount}</span>
                </button>
              )}
            </div>
          }
        >
          Part A · AMM Chapter 4 & 5 · {ammLines.length} rows
        </ZoneLabel>

        {selectedLines.length > 0 && (
          <BulkBar count={selectedLines.length} onAnswer={() => setAnswering(selectedLines)} onClear={() => setSelected(new Set())} />
        )}

        {ammLines.length === 0 ? (
          <p className="border border-dashed border-foreground/25 bg-card/60 px-4 py-4 text-center text-sm text-muted-foreground">
            No AMM limits for {reg.model || "this model"} in the library yet — import the manual's workbook on the AMM tab.
          </p>
        ) : shownGroups.length === 0 ? (
          <p className="text-sm text-muted-foreground">Every row has a stance — hidden.</p>
        ) : (
          shownGroups.map((g) => (
            <div key={g.key} className="space-y-1.5">
              <div className="flex items-baseline gap-2">
                <span className="text-[12px] font-bold uppercase tracking-spec">{g.title}</span>
                <span className="text-[11px] text-muted-foreground">{g.lines.length}</span>
              </div>
              <AmmLinesTable
                lines={g.lines}
                data={data}
                selected={selected}
                onSelectedChange={setSelected}
                onAnswer={(l) => setAnswering([l])}
              />
            </div>
          ))
        )}
      </section>

      {/* Part B — AD/SB */}
      <section className="space-y-3">
        <ZoneLabel right={<StateTally states={adsbLines.map((l) => l.state)} />}>
          Part B · ADs and SBs · {adsbLines.length} lines
        </ZoneLabel>
        {!adsbTracked ? (
          <p className="border border-dashed border-foreground/25 bg-card/60 px-4 py-4 text-center text-sm text-muted-foreground">
            AD/SB tracking is off for {tail} — switch it on in the Aircraft tab to bring its ADs and SBs into the review.
          </p>
        ) : (
          <>
            {adsbSelectedLines.length > 0 && (
              <BulkBar
                count={adsbSelectedLines.length}
                onAnswer={() => onAnswerAdsb(adsbSelectedLines)}
                onClear={() => setAdsbSelected(new Set())}
              />
            )}
            {adsbGroups.map((g) => (
              <div key={g.key} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <ComponentKindIcon kind={g.kind === "fitted" ? "appliance" : g.kind} className="h-4 w-4" />
                  <span className="text-[12px] font-bold uppercase tracking-spec">{g.title}</span>
                  <span className="truncate font-mono text-[11px] text-muted-foreground">{g.detail}</span>
                </div>
                <LinesTable
                  lines={g.lines}
                  data={data}
                  showItem
                  showSerialCheck
                  selected={adsbSelected}
                  onSelectedChange={setAdsbSelected}
                  onAnswer={onAnswerAdsb}
                  onQuickNa={onQuickNa}
                />
              </div>
            ))}
          </>
        )}
      </section>

      <AmmAnswerDialog
        lines={answering}
        amm={amm}
        onClose={() => {
          setAnswering([]);
          setSelected(new Set());
        }}
      />
      <AmpReviewDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        tail={tail}
        ammCount={ammLines.length}
        adsbCount={adsbLines.length}
        withoutStance={withoutStance}
        prefilled={certainCount}
        reviewer={profile?.displayName ?? ""}
        onPrint={printForm}
      />
      <AmpReviewPrint
        reg={reg}
        ammGroups={ammGroups}
        manuals={manuals}
        adsbGroups={adsbGroups}
        adsbTracked={adsbTracked}
        snapshot={snapshot}
        preparedBy={profile?.displayName ?? ""}
        signOff={signOff}
      />
    </div>
  );
}

const GRID = "grid-cols-[1.25rem_8.5rem_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)_9.5rem_9rem]";

function AmmLinesTable({
  lines,
  data,
  selected,
  onSelectedChange,
  onAnswer,
}: {
  lines: AmmLine[];
  data: AdsbData;
  selected: Set<string>;
  onSelectedChange: (s: Set<string>) => void;
  onAnswer: (l: AmmLine) => void;
}) {
  const allOn = lines.length > 0 && lines.every((l) => selected.has(l.key));
  const toggle = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectedChange(next);
  };
  const toggleAll = () => {
    const next = new Set(selected);
    for (const l of lines) {
      if (allOn) next.delete(l.key);
      else next.add(l.key);
    }
    onSelectedChange(next);
  };

  return (
    <div className="border border-foreground/20 bg-card">
      <div className={cn("grid items-center gap-3 border-b border-foreground/15 px-3 py-1 label-eyebrow", GRID)}>
        <TickBox on={allOn} onClick={toggleAll} label="Tick all rows in this group" />
        <span>AMM reference</span>
        <span>Item</span>
        <span>Limit</span>
        <span>Applies when</span>
        <span>Stance</span>
        <span>Last done</span>
      </div>
      {lines.map((l) => {
        const a = l.answer;
        const settled = !needsStance(l.state);
        return (
          <div
            key={l.key}
            role="button"
            tabIndex={0}
            onClick={() => onAnswer(l)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onAnswer(l))}
            className={cn(
              "grid cursor-pointer gap-3 border-b border-foreground/10 px-3 py-1.5 text-[12px] transition-colors last:border-b-0 hover:bg-foreground/[0.03]",
              GRID,
              selected.has(l.key) && "bg-primary/[0.05]",
            )}
          >
            <TickBox on={selected.has(l.key)} onClick={() => toggle(l.key)} label="Tick this row" />
            <span className="font-mono text-[11px] leading-snug">
              {l.item.ref || "—"}
              {l.item.ata && <span className="block text-muted-foreground">ATA {l.item.ata}</span>}
            </span>
            <span className="min-w-0 leading-snug">{l.item.item}</span>
            <span className="min-w-0 leading-snug">
              {l.item.limit}
              {l.item.tolerance && <span className="block text-[11px] text-muted-foreground">Tolerance {l.item.tolerance}</span>}
            </span>
            <span className="min-w-0 space-y-0.5 leading-snug">
              {l.item.applies && <span className="block">{l.item.applies}</span>}
              {l.item.serialRanges && (
                <span className={cn("block font-mono text-[11px]", l.serialCheck === "out" && "font-semibold")}>
                  S/N {serialRangesText(l.item.serialRanges)}
                  {l.serialCheck === "out" && <span className="font-sans"> — MSN outside</span>}
                  {l.serialCheck === "unknown" && <span className="font-sans text-muted-foreground"> — MSN unknown</span>}
                </span>
              )}
              <span onClick={(e) => e.stopPropagation()} className="block">
                <AmmLinks text={l.item.links} adsbItems={data.items} />
              </span>
              {!l.item.applies && !l.item.serialRanges && !l.item.links && <span className="text-muted-foreground">—</span>}
            </span>
            <span className="space-y-0.5">
              {l.certainNa ? (
                <span
                  title="Pre-filled: the MSN is outside the S/N range — confirm it"
                  className="inline-flex h-5 items-center border border-dashed border-foreground/30 bg-muted px-1.5 text-[10px] font-bold uppercase tracking-spec text-muted-foreground"
                >
                  N/A · to confirm
                </span>
              ) : (
                <StatusChip state={l.state} />
              )}
              {settled && a?.status === "na" && a.reason && a.reason !== "other" && (
                <span className="block text-[11px] text-muted-foreground">{NA_REASON_LABEL[a.reason]}</span>
              )}
              {a?.note && settled && <span className="block truncate text-[11px] text-muted-foreground" title={a.note}>{a.note}</span>}
              {a && (
                <span className="block font-mono text-[10px] text-muted-foreground">
                  {a.by} {formatDate(a.at)}
                </span>
              )}
            </span>
            <span className="font-mono text-[11px] leading-snug">
              {settled && a?.status === "amp" && (a.lastDate || a.lastTtaf != null || a.wo) ? (
                <>
                  {a.lastDate && <span className="block">{formatDoneDate(a.lastDate)}</span>}
                  {a.lastTtaf != null && <span className="block text-muted-foreground">TTAF {formatDoneTtaf(a.lastTtaf)}</span>}
                  {a.wo && <span className="block text-muted-foreground">WO {a.wo}</span>}
                </>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function TickBox({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "flex h-4 w-4 items-center justify-center border",
        on ? "border-foreground bg-foreground text-background" : "border-foreground/40 bg-card hover:border-foreground",
      )}
    >
      {on && <Check className="h-3 w-3" />}
    </button>
  );
}

// Aircraft list for the AMP review tab: own-fleet aircraft that an AMM in
// the library covers or that have AD/SB tracking on, with the number of
// lines still without a stance.
export function AmpPicker({
  data,
  amm,
  tail,
  onPick,
}: {
  data: AdsbData;
  amm: AmmData;
  tail: string;
  onPick: (t: string) => void;
}) {
  const rows = data.ownFleet
    .map((a) => {
      const reg = data.registerFor(a.tailNumber);
      const covered = manualsFor(reg, amm.manuals).length > 0;
      if (!covered && !reg.adTracking) return null;
      const amms = ammLinesForTail(reg, amm.manuals, amm.itemsByManual, amm.answers);
      const todo =
        amms.filter((l) => needsStance(l.state)).length +
        (reg.adTracking
          ? data.allLines.filter(
              (l) => l.tail === a.tailNumber && l.item.status === "in-force" && (l.state === "not-assessed" || l.state === "reassess"),
            ).length
          : 0);
      return { tail: a.tailNumber, model: reg.model || a.model, covered, todo };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  return (
    <div className="sticky top-[calc(var(--header-h,0px)+1rem)] border border-foreground/20 bg-card">
      <div className="border-b border-foreground/15 px-2.5 py-1.5 label-eyebrow-strong">AMP review · {rows.length}</div>
      {rows.length === 0 ? (
        <p className="px-2.5 py-2 text-[11px] text-muted-foreground">
          No aircraft yet — import an AMM on the AMM tab, or switch AD/SB tracking on in the Aircraft tab.
        </p>
      ) : (
        rows.map((r) => {
          const active = r.tail === tail;
          return (
            <button
              key={r.tail}
              type="button"
              onClick={() => onPick(r.tail)}
              className={cn(
                "flex w-full items-center gap-2 border-b border-foreground/10 px-2.5 py-1.5 text-left last:border-b-0 transition-colors",
                active ? "bg-primary text-primary-foreground" : "hover:bg-foreground/[0.04]",
              )}
            >
              <span className="font-mono text-[12px] font-bold tracking-stamp">{r.tail}</span>
              <span className={cn("min-w-0 flex-1 truncate text-[11px]", active ? "text-primary-foreground/75" : "text-muted-foreground")}>
                {r.model}
                {!r.covered && " · no AMM yet"}
              </span>
              {r.todo > 0 && (
                <span className="inline-flex h-4 min-w-[1.1rem] items-center justify-center border border-sev-yellow-edge bg-sev-yellow-bg px-1 font-mono text-[9px] font-bold text-sev-yellow-fg">
                  {r.todo}
                </span>
              )}
            </button>
          );
        })
      )}
    </div>
  );
}
