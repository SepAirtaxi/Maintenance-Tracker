import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { format, getDaysInMonth } from "date-fns";
import { CloudOff, Printer } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatMinutesAsDuration } from "@/lib/time";
import {
  computeFlightStats,
  type FlightStats,
  type MonthStat,
} from "@/lib/flightStats";
import { fetchCounterHistory, type CounterReading } from "@/services/audit";
import type { Aircraft, Booking, Defect } from "@/types";

// Statistics for one aircraft: flight hours by month (seasonal, years side by
// side so next year can be read against this one), the accumulated hours
// since tracking started, and a month-by-month ledger with landings, hangar
// days and defects. Everything is a record of what happened — no forecasts.

type Props = {
  // Null = closed.
  aircraft: Aircraft | null;
  // This tail's bookings (past and future) and defects (open and resolved).
  bookings: Booking[];
  defects: Defect[];
  onClose: () => void;
};

const MONTH_ABBR = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
// Newest year first — the darkest step of the navy ramp (see --chart-y*).
const YEAR_COLORS = [
  "hsl(var(--chart-y0))",
  "hsl(var(--chart-y1))",
  "hsl(var(--chart-y2))",
];
const MAX_YEARS = YEAR_COLORS.length;

// The moment a print was taken, as stamped on the paper.
function fmtSnapshot(d: Date): string {
  return format(d, "dd.MM.yyyy HH:mm");
}

// Signed H:MM, rounded to the minute.
function fmtH(minutes: number): string {
  const r = Math.round(minutes);
  return r < 0
    ? `-${formatMinutesAsDuration(-r)}`
    : formatMinutesAsDuration(r);
}

function monthLabel(m: Pick<MonthStat, "year" | "month">): string {
  return `${MONTH_ABBR[m.month]} ${m.year}`;
}

function timePerLanding(minutes: number, landings: number | null): string {
  if (landings == null || landings <= 0 || minutes <= 0) return "—";
  return fmtH(minutes / landings);
}

// Clean axis: a step from a fixed list giving at most five gridlines.
function niceScale(maxHours: number): { step: number; top: number } {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
  const max = Math.max(maxHours, 1);
  for (const step of steps) {
    if (Math.ceil(max / step) <= 5) {
      return { step, top: Math.ceil(max / step) * step };
    }
  }
  const step = Math.ceil(max / 5);
  return { step, top: step * 5 };
}

export default function StatisticsDialog({
  aircraft,
  bookings,
  defects,
  onClose,
}: Props) {
  const tail = aircraft?.tailNumber ?? null;
  const open = !!aircraft;
  const [readings, setReadings] = useState<CounterReading[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"month" | "cumulative">("month");
  // When the printout was taken — restamped as printing starts.
  const [snapshot, setSnapshot] = useState(() => new Date());

  useEffect(() => {
    if (!tail) return;
    let cancelled = false;
    setReadings(null);
    setError(null);
    setView("month");
    fetchCounterHistory(tail)
      .then((r) => !cancelled && setReadings(r))
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load TTAF history.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [tail]);

  // Printing. While the dialog is open, a print-only copy of the statistics
  // sits directly under <body>, and on paper it is the only thing shown
  // (index.css) — no page behind, no overlay, no dialog scroll box cutting
  // it off. So the Print button and Ctrl+P give the same clean report. The
  // snapshot stamp is written synchronously as printing starts, so the time
  // on the paper is the time it was printed.
  useEffect(() => {
    if (!open) return;
    const stamp = () => flushSync(() => setSnapshot(new Date()));
    window.addEventListener("beforeprint", stamp);
    return () => window.removeEventListener("beforeprint", stamp);
  }, [open]);

  const stats = useMemo(
    () => (readings ? computeFlightStats(readings, bookings, defects) : null),
    [readings, bookings, defects],
  );

  const syncOff = aircraft?.syncTtafFromFlightlogger === false;
  const hasData = !!stats?.trackedFrom && stats.months.length > 0;

  // The same view (incl. By month / Accumulated) for screen and paper.
  const content = (print: boolean) =>
    error ? (
      <p className="text-sm text-destructive" role="alert">
        {error}
      </p>
    ) : !stats ? (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Loading TTAF history…
      </p>
    ) : !stats.trackedFrom || stats.months.length === 0 ? (
      <p className="py-10 text-center text-sm text-muted-foreground">
        No TTAF readings on file for this aircraft yet.
      </p>
    ) : (
      <StatsBody
        stats={stats}
        currentTtaf={aircraft?.totalTimeMinutes ?? null}
        syncOff={syncOff}
        view={view}
        onViewChange={setView}
        print={print}
        ledgerCaption={
          print && tail ? (
            <LedgerCaption tail={tail} snapshot={snapshot} />
          ) : undefined
        }
      />
    );

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-[min(96vw,1000px)] w-[min(96vw,1000px)] max-h-[92vh] gap-4">
          <DialogHeader className="flex-row items-center justify-between gap-4 pr-8">
            <div className="flex min-w-0 flex-col gap-1.5">
              <DialogTitle className="flex items-baseline gap-2.5">
                Statistics
                <span className="font-mono text-base font-bold tracking-stamp">
                  {aircraft?.tailNumber}
                </span>
              </DialogTitle>
              <DialogDescription>
                {aircraft?.model}
                {stats?.trackedFrom && (
                  <>
                    {" · "}flight hours from the TTAF history, counted since{" "}
                    <span className="font-mono">
                      {format(stats.trackedFrom, "dd.MM.yyyy")}
                    </span>
                  </>
                )}
              </DialogDescription>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!hasData}
              title="Print the statistics as shown, stamped with the date and time of printing"
              className="inline-flex shrink-0 items-center gap-1.5 border border-foreground/25 px-3 py-1.5 text-[10px] font-bold uppercase tracking-spec text-foreground/80 transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus:outline-none focus-visible:ring-1 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-40"
            >
              <Printer className="h-3 w-3" />
              Print
            </button>
          </DialogHeader>

          {content(false)}
        </DialogContent>
      </Dialog>

      {aircraft &&
        createPortal(
          <div className="stats-print hidden print:block">
            <PrintMasthead
              aircraft={aircraft}
              trackedFrom={stats?.trackedFrom ?? null}
              snapshot={snapshot}
            />
            {content(true)}
          </div>,
          document.body,
        )}
    </>
  );
}

// Paper-only heading: what, which aircraft, and when the snapshot was taken.
function PrintMasthead({
  aircraft,
  trackedFrom,
  snapshot,
}: {
  aircraft: Aircraft;
  trackedFrom: Date | null;
  snapshot: Date;
}) {
  return (
    <header className="mb-4 flex items-end justify-between gap-6 border-b-2 border-foreground pb-3">
      <div className="min-w-0">
        <h1 className="flex items-baseline gap-3 font-display text-2xl font-medium leading-tight tracking-tight text-foreground">
          Flight statistics
          <span className="font-mono text-xl font-bold tracking-stamp">
            {aircraft.tailNumber}
          </span>
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {aircraft.model}
          {trackedFrom && (
            <>
              {" · "}flight hours from the TTAF history, counted since{" "}
              <span className="font-mono">
                {format(trackedFrom, "dd.MM.yyyy")}
              </span>
            </>
          )}
        </p>
      </div>
      <div className="shrink-0 border border-foreground/25 px-3 py-2 text-right">
        <div className="label-eyebrow">Snapshot</div>
        <div className="mt-1 font-mono text-base font-bold leading-none text-foreground">
          {fmtSnapshot(snapshot)}
        </div>
      </div>
    </header>
  );
}

// Heads the ledger, which starts its own sheet, so a loose page still says
// which aircraft and which snapshot it belongs to.
function LedgerCaption({ tail, snapshot }: { tail: string; snapshot: Date }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-4">
      <span className="label-eyebrow-strong">
        Month by month ·{" "}
        <span className="font-mono tracking-stamp">{tail}</span>
      </span>
      <span className="label-eyebrow">
        Snapshot{" "}
        <span className="font-mono tracking-normal text-foreground/80">
          {fmtSnapshot(snapshot)}
        </span>
      </span>
    </div>
  );
}

function StatsBody({
  stats,
  currentTtaf,
  syncOff,
  view,
  onViewChange,
  print = false,
  ledgerCaption,
}: {
  stats: FlightStats;
  currentTtaf: number | null;
  syncOff: boolean;
  view: "month" | "cumulative";
  onViewChange: (v: "month" | "cumulative") => void;
  // The paper copy: no view switch, and the ledger starts a new sheet.
  print?: boolean;
  ledgerCaption?: ReactNode;
}) {
  const trackedFrom = stats.trackedFrom!;
  const cur = stats.currentMonth;
  const lastYearSame = cur
    ? stats.months.find((m) => m.year === cur.year - 1 && m.month === cur.month)
    : undefined;
  const full = stats.fullMonths;
  const fullRange =
    full.length === 0
      ? null
      : full.length === 1
        ? monthLabel(full[0])
        : `${monthLabel(full[0])} – ${monthLabel(full[full.length - 1])}`;
  const hours = stats.totalMinutes / 60;

  return (
    // On paper the blocks stack as plain blocks (not flex), so the page
    // break before the ledger is honoured by every browser.
    <div className={print ? "space-y-4" : "flex flex-col gap-4"}>
      {syncOff && (
        <div className="flex break-inside-avoid items-start gap-2 border border-sev-yellow-edge/60 border-l-4 border-l-sev-yellow-edge bg-sev-yellow-bg px-3 py-2 text-xs text-sev-yellow-fg">
          <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <span className="font-bold uppercase tracking-spec text-[10px]">
              Sync off ·{" "}
            </span>
            TTAF on this aircraft is entered by hand, so hours count in the
            month they were entered — not necessarily the month they were
            flown. Months between updates can read low, the next one high.
          </span>
        </div>
      )}

      {/* Headline figures — flight hours */}
      <div className="grid break-inside-avoid grid-cols-4 divide-x divide-foreground/10 border border-foreground/15">
        <Kpi
          label="Average / full month"
          value={
            stats.avgMonthMinutes != null ? fmtH(stats.avgMonthMinutes) : "—"
          }
          unit={stats.avgMonthMinutes != null ? "h" : undefined}
          sub={
            fullRange
              ? `${full.length} full month${full.length === 1 ? "" : "s"} · ${fullRange}`
              : "No full month tracked yet"
          }
        />
        <Kpi
          label="This month"
          value={cur ? fmtH(cur.minutes) : "—"}
          unit={cur ? "h" : undefined}
          sub={
            cur
              ? lastYearSame
                ? `${monthLabel(lastYearSame)}: ${fmtH(lastYearSame.minutes)} h`
                : `So far · day ${cur.end.getDate()} of ${getDaysInMonth(cur.end)}`
              : undefined
          }
          title="Flying credited to the current month so far. Today's flying shows up after tomorrow's first sync."
        />
        <Kpi
          label={`Flown since ${format(trackedFrom, "dd.MM.yyyy")}`}
          value={fmtH(stats.totalMinutes)}
          unit="h"
          sub={`TTAF now ${formatMinutesAsDuration(currentTtaf)}`}
        />
        <Kpi
          label="Busiest full month"
          value={stats.busiest ? fmtH(stats.busiest.minutes) : "—"}
          unit={stats.busiest ? "h" : undefined}
          valueNote={stats.busiest ? monthLabel(stats.busiest) : undefined}
          sub={
            stats.quietest
              ? `Quietest: ${monthLabel(stats.quietest)} · ${fmtH(stats.quietest.minutes)} h`
              : "Needs at least one full month"
          }
        />
      </div>

      {/* Chart */}
      <div className="break-inside-avoid border border-foreground/15">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-foreground/10 px-3 py-2">
          <span className="text-[10px] font-bold uppercase tracking-spec text-foreground/85">
            {view === "month" ? "Flight hours by month" : "Hours flown since tracking start"}
          </span>
          {!print && (
            <div className="inline-flex border border-foreground/20 divide-x divide-foreground/15">
              {(
                [
                  ["month", "By month"],
                  ["cumulative", "Accumulated"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onViewChange(v)}
                  aria-pressed={view === v}
                  className={cn(
                    "px-2 py-0.5 text-[10px] font-bold uppercase tracking-spec transition-colors",
                    view === v
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground/70 hover:bg-foreground/[0.05] hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {view === "month" && <MonthLegend stats={stats} />}
        </div>
        {view === "month" ? (
          <MonthlyChart stats={stats} />
        ) : (
          <CumulativeChart stats={stats} />
        )}
      </div>

      {/* Other indicators */}
      <div className="grid break-inside-avoid grid-cols-3 divide-x divide-foreground/10 border border-foreground/15">
        <Kpi
          small
          label="Average time per landing"
          value={timePerLanding(
            stats.landingsSpanMinutes ?? 0,
            stats.landingsTotal,
          )}
          unit={
            stats.landingsTotal && stats.landingsTotal > 0 ? "h" : undefined
          }
          sub={
            stats.landingsFrom && stats.landingsTotal != null
              ? `${stats.landingsTotal.toLocaleString("en-US")} landings since ${format(stats.landingsFrom, "dd.MM.yyyy")}`
              : "Landings not tracked"
          }
          title="Flight time divided by landings over the same period. Short = circuits / touch-and-goes; long = cross-country. Touch-and-goes count as landings."
        />
        <Kpi
          small
          label="Days in maintenance"
          value={String(stats.hangarDaysTotal)}
          unit="d"
          sub={`${Math.round((stats.hangarDaysTotal / Math.max(1, stats.trackedDays)) * 100)}% of ${stats.trackedDays} tracked days`}
          title="Calendar days covered by a hangar booking since tracking started (past days only)."
        />
        <Kpi
          small
          label="Defects per 100 flight hours"
          value={hours >= 1 ? ((stats.defectsTotal / hours) * 100).toFixed(1) : "—"}
          sub={`${stats.defectsTotal} defect${stats.defectsTotal === 1 ? "" : "s"} reported since ${format(trackedFrom, "dd.MM.yyyy")}`}
          title="Defects reported since tracking started, per 100 flight hours flown in the same period."
        />
      </div>

      <div className={print ? "break-before-page" : undefined}>
        {ledgerCaption}
        <MonthLedger stats={stats} />
      </div>

      <p className="break-inside-avoid text-[11px] leading-relaxed text-muted-foreground">
        How it's counted: Flightlogger is read at the first app load of the
        day, so each TTAF increase is counted on the day before the reading.
        If nobody opens the app for a few days, those days' flying lands on
        the day before the next reading — only noticeable when that crosses
        into a new month. The average uses full months only; pale outlined
        bars are part months.
      </p>
    </div>
  );
}

function Kpi({
  label,
  value,
  unit,
  valueNote,
  sub,
  title,
  small = false,
}: {
  label: string;
  value: string;
  unit?: string;
  valueNote?: string;
  sub?: string;
  title?: string;
  small?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-4 py-3" title={title}>
      <span className="truncate text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
        {label}
      </span>
      <span className="flex items-baseline gap-1.5 leading-none">
        <span
          className={cn(
            "font-mono font-bold leading-none text-foreground",
            small ? "text-lg" : "text-[26px]",
          )}
        >
          {value}
        </span>
        {unit && (
          <span className="text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
            {unit}
          </span>
        )}
        {valueNote && (
          <span className="ml-1 font-mono text-[11px] font-semibold text-foreground/75">
            {valueNote}
          </span>
        )}
      </span>
      {sub && (
        <span className="truncate text-[11px] text-muted-foreground" title={sub}>
          {sub}
        </span>
      )}
    </div>
  );
}

// ─── Monthly (seasonal) chart ────────────────────────────────────────────

// The calendar years shown side by side, oldest first (at most three).
function shownYears(stats: FlightStats): number[] {
  const years = Array.from(new Set(stats.months.map((m) => m.year))).sort(
    (a, b) => a - b,
  );
  return years.slice(-MAX_YEARS);
}

function yearColor(years: number[], year: number): string {
  return YEAR_COLORS[years.length - 1 - years.indexOf(year)];
}

function MonthLegend({ stats }: { stats: FlightStats }) {
  const years = shownYears(stats);
  return (
    <div className="ml-auto flex items-center gap-3 text-[10px] text-muted-foreground">
      {years.length > 1 &&
        years
          .slice()
          .reverse()
          .map((y) => (
            <span key={y} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5"
                style={{ background: yearColor(years, y) }}
              />
              <span className="font-mono text-foreground/80">{y}</span>
            </span>
          ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 border-[1.5px] border-chart-y0 bg-chart-y0/10" />
        Part month
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block w-3 border-t border-dashed border-foreground/60" />
        Average
      </span>
    </div>
  );
}

const CHART_W = 920;
const CHART_H = 250;

function MonthlyChart({ stats }: { stats: FlightStats }) {
  const [hover, setHover] = useState<number | null>(null);
  const years = shownYears(stats);
  const byKey = new Map(stats.months.map((m) => [m.key, m]));
  const get = (year: number, month: number) =>
    byKey.get(`${year}-${String(month + 1).padStart(2, "0")}`) ?? null;

  const M = { l: 44, r: 84, t: 22, b: 28 };
  const plotW = CHART_W - M.l - M.r;
  const plotH = CHART_H - M.t - M.b;
  const shownMonths = stats.months.filter((m) => years.includes(m.year));
  const maxMinutes = Math.max(
    60,
    ...shownMonths.map((m) => m.minutes),
    stats.avgMonthMinutes ?? 0,
  );
  const { step, top } = niceScale(maxMinutes / 60);
  const y = (minutes: number) =>
    M.t + plotH - (Math.max(0, minutes) / 60 / top) * plotH;
  const band = plotW / 12;
  const n = years.length;
  const gap = 2;
  const barW = Math.min(24, (band - 20 - (n - 1) * gap) / n);
  const groupW = n * barW + (n - 1) * gap;
  const ticks: number[] = [];
  for (let h = 0; h <= top; h += step) ticks.push(h);

  // One selective direct label: the busiest full month.
  const busiestKey = stats.busiest?.key ?? null;
  const avg = stats.avgMonthMinutes;

  const hoverX = hover != null ? M.l + band * hover + band / 2 : 0;

  return (
    <div className="relative px-2 pb-1 pt-2" onMouseLeave={() => setHover(null)}>
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="block h-auto w-full"
        role="img"
        aria-label="Flight hours by calendar month"
      >
        {/* Gridlines + y ticks */}
        {ticks.map((h) => (
          <g key={h}>
            <line
              x1={M.l}
              x2={CHART_W - M.r}
              y1={y(h * 60)}
              y2={y(h * 60)}
              stroke="hsl(var(--foreground))"
              strokeOpacity={h === 0 ? 0.35 : 0.08}
              strokeWidth={1}
              shapeRendering="crispEdges"
            />
            <text
              x={M.l - 8}
              y={y(h * 60)}
              dy="0.32em"
              textAnchor="end"
              className="fill-muted-foreground font-mono text-[10px] tabular-nums"
            >
              {h}
            </text>
          </g>
        ))}
        <text
          x={M.l - 8}
          y={M.t - 10}
          textAnchor="end"
          className="fill-muted-foreground text-[9px] font-bold uppercase tracking-spec"
        >
          Hours
        </text>

        {/* Hover wash */}
        {hover != null && (
          <rect
            x={M.l + band * hover}
            y={M.t}
            width={band}
            height={plotH}
            fill="hsl(var(--foreground))"
            fillOpacity={0.04}
          />
        )}

        {/* Bars */}
        {MONTH_ABBR.map((abbr, mi) => {
          const gx = M.l + band * mi + (band - groupW) / 2;
          return (
            <g key={abbr}>
              {years.map((yr, yi) => {
                const m = get(yr, mi);
                if (!m) return null;
                const color = yearColor(years, yr);
                const x = gx + yi * (barW + gap);
                const yTop = y(m.minutes);
                const h = Math.max(0, M.t + plotH - yTop);
                const part = m.coverage !== "full";
                return (
                  <g key={yr}>
                    {part ? (
                      <rect
                        x={x + 0.75}
                        y={yTop + 0.75}
                        width={Math.max(0, barW - 1.5)}
                        height={Math.max(0, h - 0.75)}
                        fill={color}
                        fillOpacity={0.1}
                        stroke={color}
                        strokeWidth={1.5}
                      />
                    ) : (
                      <rect x={x} y={yTop} width={barW} height={h} fill={color} />
                    )}
                    {m.key === busiestKey && (
                      <text
                        x={x + barW / 2}
                        y={yTop - 6}
                        textAnchor="middle"
                        className="fill-foreground font-mono text-[10px] font-semibold"
                      >
                        {fmtH(m.minutes)}
                      </text>
                    )}
                  </g>
                );
              })}
              <text
                x={M.l + band * mi + band / 2}
                y={CHART_H - M.b + 17}
                textAnchor="middle"
                className={cn(
                  "text-[10px] font-semibold uppercase tracking-spec",
                  hover === mi ? "fill-foreground" : "fill-muted-foreground",
                )}
              >
                {abbr}
              </text>
            </g>
          );
        })}

        {/* Average reference line */}
        {avg != null && (
          <g>
            <line
              x1={M.l}
              x2={CHART_W - M.r + 4}
              y1={y(avg)}
              y2={y(avg)}
              stroke="hsl(var(--foreground))"
              strokeOpacity={0.6}
              strokeWidth={1}
              strokeDasharray="4 3"
              shapeRendering="crispEdges"
            />
            <text
              x={CHART_W - M.r + 8}
              y={y(avg)}
              dy="0.32em"
              className="fill-foreground font-mono text-[10px] font-semibold"
            >
              Avg {fmtH(avg)}
            </text>
          </g>
        )}

        {/* Hit targets — one per month column, keyboard reachable */}
        {MONTH_ABBR.map((abbr, mi) => (
          <rect
            key={abbr}
            x={M.l + band * mi}
            y={M.t}
            width={band}
            height={plotH + M.b}
            fill="transparent"
            tabIndex={0}
            aria-label={`${abbr}: ${years
              .map((yr) => {
                const m = get(yr, mi);
                return `${yr} ${m ? `${fmtH(m.minutes)} hours` : "no data"}`;
              })
              .join(", ")}`}
            onMouseEnter={() => setHover(mi)}
            onFocus={() => setHover(mi)}
            onBlur={() => setHover(null)}
            className="outline-none"
          />
        ))}
      </svg>

      {hover != null && (
        <ChartTooltip xPct={(hoverX / CHART_W) * 100}>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
            {MONTH_ABBR[hover]}
          </div>
          {years
            .slice()
            .reverse()
            .map((yr) => {
              const m = get(yr, hover);
              return (
                <div
                  key={yr}
                  className="grid grid-cols-[12px_36px_auto] items-baseline gap-x-2"
                >
                  <span
                    className="inline-block h-0.5 w-3 self-center"
                    style={{ background: yearColor(years, yr) }}
                  />
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {yr}
                  </span>
                  {m ? (
                    <span className="whitespace-nowrap text-[11px]">
                      <span className="font-mono font-bold text-foreground">
                        {fmtH(m.minutes)} h
                      </span>
                      {m.landings != null && (
                        <span className="text-muted-foreground">
                          {" "}· {m.landings} ldg
                        </span>
                      )}
                      {m.coverage !== "full" && (
                        <span className="text-muted-foreground">
                          {" "}·{" "}
                          {m.coverage === "in-progress"
                            ? "so far"
                            : `from ${format(m.start, "dd.MM")}`}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-[11px] italic text-muted-foreground">
                      not tracked
                    </span>
                  )}
                </div>
              );
            })}
        </ChartTooltip>
      )}
    </div>
  );
}

// ─── Accumulated chart ───────────────────────────────────────────────────

function CumulativeChart({ stats }: { stats: FlightStats }) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pts = stats.cumulative;
  const n = pts.length;

  const M = { l: 44, r: 84, t: 22, b: 28 };
  const plotW = CHART_W - M.l - M.r;
  const plotH = CHART_H - M.t - M.b;
  const maxMinutes = Math.max(60, ...pts.map((p) => p.minutes));
  const { step, top } = niceScale(maxMinutes / 60);
  const x = (i: number) => M.l + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (minutes: number) =>
    M.t + plotH - (Math.max(0, minutes) / 60 / top) * plotH;
  const ticks: number[] = [];
  for (let h = 0; h <= top; h += step) ticks.push(h);

  const line = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.minutes).toFixed(1)}`)
    .join("");
  const base = M.t + plotH;
  const area = n > 0 ? `${line}L${x(n - 1).toFixed(1)},${base}L${x(0).toFixed(1)},${base}Z` : "";

  // Month ticks on the 1st of each month (thinned when there are many). The
  // tracking-start day only gets a label when the next month start isn't
  // right next to it.
  const monthTicks = pts
    .map((p, i) => ({ p, i }))
    .filter(({ p, i }) => i === 0 || p.day.getDate() === 1);
  const every = Math.max(1, Math.ceil(monthTicks.length / 12));
  const shownTicks = monthTicks
    .filter((_, k) => k % every === 0)
    .filter(
      ({ i }, k, arr) => i !== 0 || !arr[k + 1] || x(arr[k + 1].i) - x(0) > 64,
    );
  const tickLabel = (d: Date, first: boolean) =>
    first || d.getMonth() === 0
      ? `${format(d, "MMM")} '${format(d, "yy")}`
      : format(d, "MMM");

  const pick = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || n === 0) return;
    const rect = svg.getBoundingClientRect();
    const vx = ((clientX - rect.left) / rect.width) * CHART_W;
    const i = Math.round(((vx - M.l) / plotW) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  const last = pts[n - 1];
  const hp = hover != null ? pts[hover] : null;

  return (
    <div className="relative px-2 pb-1 pt-2">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="block h-auto w-full outline-none"
        role="img"
        aria-label="Hours flown since tracking started"
        tabIndex={0}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onFocus={() => setHover((h) => h ?? n - 1)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft")
            setHover((h) => Math.max(0, (h ?? n - 1) - 1));
          if (e.key === "ArrowRight")
            setHover((h) => Math.min(n - 1, (h ?? n - 1) + 1));
        }}
      >
        {ticks.map((h) => (
          <g key={h}>
            <line
              x1={M.l}
              x2={CHART_W - M.r}
              y1={y(h * 60)}
              y2={y(h * 60)}
              stroke="hsl(var(--foreground))"
              strokeOpacity={h === 0 ? 0.35 : 0.08}
              strokeWidth={1}
              shapeRendering="crispEdges"
            />
            <text
              x={M.l - 8}
              y={y(h * 60)}
              dy="0.32em"
              textAnchor="end"
              className="fill-muted-foreground font-mono text-[10px] tabular-nums"
            >
              {h}
            </text>
          </g>
        ))}
        <text
          x={M.l - 8}
          y={M.t - 10}
          textAnchor="end"
          className="fill-muted-foreground text-[9px] font-bold uppercase tracking-spec"
        >
          Hours
        </text>
        {shownTicks.map(({ p, i }, k) => (
          <text
            key={i}
            x={x(i)}
            y={CHART_H - M.b + 17}
            textAnchor={i === 0 ? "start" : "middle"}
            className="fill-muted-foreground text-[10px] font-semibold uppercase tracking-spec"
          >
            {tickLabel(p.day, k === 0)}
          </text>
        ))}

        <path d={area} fill="hsl(var(--chart-y0))" fillOpacity={0.1} />
        <path
          d={line}
          fill="none"
          stroke="hsl(var(--chart-y0))"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {last && (
          <>
            <circle
              cx={x(n - 1)}
              cy={y(last.minutes)}
              r={4}
              fill="hsl(var(--chart-y0))"
              stroke="hsl(var(--card))"
              strokeWidth={2}
            />
            <text
              x={x(n - 1) + 10}
              y={y(last.minutes)}
              dy="0.32em"
              className="fill-foreground font-mono text-[10px] font-semibold"
            >
              {fmtH(last.minutes)}
            </text>
          </>
        )}

        {hp && hover != null && (
          <g pointerEvents="none">
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={M.t}
              y2={base}
              stroke="hsl(var(--foreground))"
              strokeOpacity={0.35}
              strokeWidth={1}
              shapeRendering="crispEdges"
            />
            <circle
              cx={x(hover)}
              cy={y(hp.minutes)}
              r={4}
              fill="hsl(var(--chart-y0))"
              stroke="hsl(var(--card))"
              strokeWidth={2}
            />
          </g>
        )}
      </svg>

      {hp && hover != null && (
        <ChartTooltip xPct={(x(hover) / CHART_W) * 100}>
          <div className="mb-1 font-mono text-[10px] font-semibold text-muted-foreground">
            {format(hp.day, "EEE dd.MM.yyyy")}
          </div>
          <div className="text-[11px]">
            <span className="font-mono font-bold text-foreground">
              {fmtH(hp.minutes)} h
            </span>{" "}
            <span className="text-muted-foreground">flown since start</span>
          </div>
          {stats.startTtafMinutes != null && (
            <div className="text-[11px] text-muted-foreground">
              TTAF{" "}
              <span className="font-mono font-semibold text-foreground/85">
                {fmtH(stats.startTtafMinutes + hp.minutes)}
              </span>{" "}
              at end of day
            </div>
          )}
        </ChartTooltip>
      )}
    </div>
  );
}

function ChartTooltip({
  xPct,
  children,
}: {
  xPct: number;
  children: React.ReactNode;
}) {
  // Anchor at the hovered x; flip to the left/right edge near the sides so
  // the box never spills out of the chart.
  const shift = xPct < 18 ? "0%" : xPct > 82 ? "-100%" : "-50%";
  return (
    <div
      className="pointer-events-none absolute top-1 z-10 border border-foreground/25 bg-card px-2.5 py-1.5 shadow-dialog"
      style={{ left: `${xPct}%`, transform: `translateX(${shift})` }}
    >
      {children}
    </div>
  );
}

// ─── Month-by-month ledger (the table view of the chart) ─────────────────

function MonthLedger({ stats }: { stats: FlightStats }) {
  const rows = stats.months.slice().reverse();
  const cols =
    "grid grid-cols-[minmax(0,1.3fr)_repeat(5,minmax(0,1fr))] items-baseline gap-3";
  const totalLandings = stats.landingsTotal;
  return (
    <div className="border border-foreground/15">
      <div
        className={cn(
          cols,
          "border-b border-foreground/15 bg-foreground/[0.04] px-3 py-1.5 text-[10px] font-bold uppercase tracking-spec text-foreground/75",
        )}
      >
        <span>Month</span>
        <span className="text-right">Flight hours</span>
        <span className="text-right">Landings</span>
        <span className="text-right">Time / landing</span>
        <span className="text-right">Hangar days</span>
        <span className="text-right">Defects</span>
      </div>
      {rows.map((m) => (
        <div
          key={m.key}
          className={cn(
            cols,
            "break-inside-avoid border-b border-foreground/[0.07] px-3 py-1.5 text-xs last:border-b-0",
          )}
        >
          <span className="flex items-baseline gap-2">
            <span className="font-mono font-semibold text-foreground">
              {monthLabel(m)}
            </span>
            {m.coverage !== "full" && (
              <span className="border border-foreground/20 px-1 text-[9px] font-bold uppercase leading-tight tracking-spec text-muted-foreground">
                {m.coverage === "in-progress"
                  ? "So far"
                  : `From ${format(m.start, "dd.MM")}`}
              </span>
            )}
          </span>
          <span className="text-right font-mono font-bold tabular-nums text-foreground">
            {fmtH(m.minutes)}
          </span>
          <span className="text-right font-mono tabular-nums text-foreground/85">
            {m.landings ?? "—"}
          </span>
          <span className="text-right font-mono tabular-nums text-foreground/85">
            {timePerLanding(m.minutes, m.landings)}
          </span>
          <span className="text-right font-mono tabular-nums text-foreground/85">
            {m.hangarDays || "—"}
          </span>
          <span className="text-right font-mono tabular-nums text-foreground/85">
            {m.defects || "—"}
          </span>
        </div>
      ))}
      <div
        className={cn(
          cols,
          "border-t border-foreground/25 bg-foreground/[0.03] px-3 py-1.5 text-xs",
        )}
      >
        <span className="text-[10px] font-bold uppercase tracking-spec text-foreground/75">
          Total
        </span>
        <span className="text-right font-mono font-bold tabular-nums text-foreground">
          {fmtH(stats.totalMinutes)}
        </span>
        <span className="text-right font-mono font-semibold tabular-nums text-foreground/85">
          {totalLandings != null ? totalLandings.toLocaleString("en-US") : "—"}
        </span>
        <span className="text-right font-mono font-semibold tabular-nums text-foreground/85">
          {timePerLanding(stats.landingsSpanMinutes ?? 0, totalLandings)}
        </span>
        <span className="text-right font-mono font-semibold tabular-nums text-foreground/85">
          {stats.hangarDaysTotal}
        </span>
        <span className="text-right font-mono font-semibold tabular-nums text-foreground/85">
          {stats.defectsTotal}
        </span>
      </div>
    </div>
  );
}
