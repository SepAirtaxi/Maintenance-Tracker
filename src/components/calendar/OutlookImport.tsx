import { useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, FileUp, Repeat as RepeatIcon } from "lucide-react";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { entryLabel } from "@/lib/manpower";
import {
  describeDays,
  parseImportFile,
  planImport,
  type ImportFile,
  type LiveData,
  type PlanStatus,
} from "@/lib/outlookImport";
import { createStaffEntry } from "@/services/staffEntries";
import { createDeptEvent } from "@/services/deptEvents";
import { createBooking, updateBooking } from "@/services/bookings";
import { OptionTag } from "@/components/calendar/OptionTag";
import { DanishFlag } from "@/components/calendar/manpowerUi";

// People manager → "Import Outlook calendar": loads the cleaned import file
// (see lib/outlookImport.ts), shows what would happen to each row against
// the live data, and writes the ticked rows one by one.

type RowKey = string; // "e3", "d0", "b5"

function repeatText(r: { everyWeeks: number } | null | undefined): string | null {
  if (!r) return null;
  return r.everyWeeks === 1 ? "every week" : `every ${r.everyWeeks} weeks`;
}

const STATUS_CLASS: Record<PlanStatus, string> = {
  new: "text-sev-green-fg",
  update: "text-foreground",
  there: "text-muted-foreground",
  problem: "text-sev-red-fg",
};

export default function OutlookImport({ live, onDone }: { live: LiveData; onDone: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<ImportFile | null>(null);
  const [fileName, setFileName] = useState("");
  const [unticked, setUnticked] = useState<Set<RowKey>>(new Set());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [finished, setFinished] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showLeftOut, setShowLeftOut] = useState(false);

  // Re-planned against the live data, so a re-load after a partial import
  // shows what's now already there.
  const plan = useMemo(() => (file ? planImport(file, live) : null), [file, live]);
  const staffById = useMemo(() => new Map(live.staff.map((s) => [s.id, s])), [live.staff]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setFinished(null);
    setFile(null);
    setUnticked(new Set());
    setFileName(f.name);
    try {
      setFile(parseImportFile(await f.text()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the file.");
    }
  };

  const doable = (s: PlanStatus) => s === "new" || s === "update";
  const work = useMemo(() => {
    if (!plan) return [];
    const out: { key: RowKey; run: () => Promise<unknown> }[] = [];
    plan.bookings.forEach((b, i) => {
      const key = `b${i}`;
      if (!doable(b.status) || unticked.has(key)) return;
      if (b.create) {
        const input = b.create;
        out.push({ key, run: () => createBooking(input) });
      } else if (b.update) {
        const u = b.update;
        out.push({ key, run: () => updateBooking(u.bookingId, { crew: u.crew, option: u.option }) });
      }
    });
    plan.entries.forEach((e, i) => {
      const key = `e${i}`;
      if (!doable(e.status) || unticked.has(key) || !e.input) return;
      const input = e.input;
      out.push({ key, run: () => createStaffEntry(input) });
    });
    plan.deptEvents.forEach((d, i) => {
      const key = `d${i}`;
      if (!doable(d.status) || unticked.has(key) || !d.input) return;
      const input = d.input;
      out.push({ key, run: () => createDeptEvent(input) });
    });
    return out;
  }, [plan, unticked]);

  const onImport = async () => {
    setBusy(true);
    setError(null);
    setProgress({ done: 0, total: work.length });
    let done = 0;
    for (const w of work) {
      try {
        await w.run();
      } catch (err) {
        setError(
          `Stopped after ${done} of ${work.length}: ${err instanceof Error ? err.message : "a save failed"}. ` +
            "Load the file again to carry on — what's saved shows as already there.",
        );
        setBusy(false);
        setFile(null);
        return;
      }
      done += 1;
      setProgress({ done, total: work.length });
    }
    setBusy(false);
    setFile(null);
    setFinished(`Done — ${done} ${done === 1 ? "change" : "changes"} saved.`);
  };

  const toggle = (key: RowKey) =>
    setUnticked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const counts = useMemo(() => {
    const c: Record<PlanStatus, number> = { new: 0, update: 0, there: 0, problem: 0 };
    if (!plan) return c;
    for (const r of [...plan.bookings, ...plan.entries, ...plan.deptEvents]) c[r.status] += 1;
    return c;
  }, [plan]);

  const row = (
    key: RowKey,
    status: PlanStatus,
    days: string,
    what: ReactNode,
    outlook: string,
    fix: string | null | undefined,
    note: string | null,
  ) => (
    <div
      key={key}
      className={cn(
        "grid grid-cols-[20px_128px_minmax(0,1fr)_minmax(0,0.85fr)] items-start gap-3 border-b border-foreground/10 px-3 py-1.5 last:border-b-0",
        !doable(status) && "bg-foreground/[0.02]",
      )}
    >
      <span className="pt-0.5">
        {doable(status) && (
          <input
            type="checkbox"
            checked={!unticked.has(key)}
            onChange={() => toggle(key)}
            disabled={busy}
            className="h-3.5 w-3.5 rounded border-input"
            aria-label="Include this row"
          />
        )}
      </span>
      <span className="font-mono text-xs tabular-nums">{days}</span>
      <span className="min-w-0">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm">{what}</span>
        <span className="block truncate text-[11px] text-muted-foreground" title={outlook}>
          Outlook: “{outlook}”
        </span>
        {fix && <span className="block text-[11px] text-muted-foreground">Cleaned: {fix}</span>}
      </span>
      <span className={cn("text-xs", STATUS_CLASS[status], status === "new" && "font-semibold")}>
        {status === "new" ? note ? `Will be added · ${note}` : "Will be added" : note}
      </span>
    </div>
  );

  const section = (title: string, n: number, children: ReactNode) =>
    n > 0 && (
      <div className="border border-foreground/15">
        <div className="border-b border-foreground/15 bg-foreground/[0.04] px-3 py-1">
          <span className="label-eyebrow-strong">
            {title} · {n}
          </span>
        </div>
        {children}
      </div>
    );

  const initials = (s: string) => (
    <span className="bg-foreground/[0.07] px-1 font-mono text-[11px] font-bold">{s}</span>
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDone}
            disabled={busy}
            className="inline-flex h-6 w-6 items-center justify-center text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
            aria-label="Back to the list"
            title="Back to the list"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          Import the Outlook calendar
        </DialogTitle>
        <DialogDescription>
          Load the import file made from the Outlook export. You'll see what
          happens to every row before anything is saved. Anything already in
          the app is skipped, so loading it again is safe.
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={busy}>
          <FileUp className="h-3.5 w-3.5" />
          Choose file…
        </Button>
        <span className="truncate text-xs text-muted-foreground">
          {fileName || "No file chosen"}
          {file?.source && ` · ${file.source}`}
        </span>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>

      {plan && file && (
        <>
          <p className="text-xs text-muted-foreground">
            <span className="font-semibold text-sev-green-fg">{counts.new} to add</span>
            {counts.update > 0 && <> · {counts.update} add to existing bookings</>}
            {counts.there > 0 && <> · {counts.there} already there</>}
            {counts.problem > 0 && <span className="text-sev-red-fg"> · {counts.problem} can't be added</span>}
            {" "}· untick anything you don't want.
          </p>

          <div className="max-h-[52vh] space-y-3 overflow-y-auto">
            {section(
              "Aircraft visits",
              plan.bookings.length,
              plan.bookings.map((b, i) =>
                row(
                  `b${i}`,
                  b.status,
                  describeDays(b.src.from, b.src.to),
                  <>
                    <span className="font-mono text-xs font-bold tracking-stamp">{b.src.tail}</span>
                    {b.src.option && <OptionTag />}
                    {(b.src.crew ?? []).map((c) => (
                      <span key={c}>{initials(c)}</span>
                    ))}
                    {b.src.notes && <span className="truncate">{b.src.notes}</span>}
                  </>,
                  b.src.outlook,
                  b.src.fix,
                  b.note,
                ),
              ),
            )}
            {section(
              "People",
              plan.entries.length,
              plan.entries.map((e, i) =>
                row(
                  `e${i}`,
                  e.status,
                  e.src.type === "birthday" ? describeDays(e.src.from, e.src.from).slice(0, 5) : describeDays(e.src.from, e.src.to),
                  <>
                    {initials(e.src.initials)}
                    {e.src.type === "birthday" && <DanishFlag />}
                    <span className="truncate">
                      {entryLabel({
                        type: e.src.type,
                        text: e.src.text ?? null,
                        startTime: e.src.startTime ?? null,
                        endTime: e.src.endTime ?? null,
                      })}
                    </span>
                    {e.src.type === "birthday" && <span className="text-xs text-muted-foreground">every year</span>}
                    {e.src.repeat && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <RepeatIcon className="h-3 w-3" />
                        {repeatText(e.src.repeat)}
                      </span>
                    )}
                  </>,
                  e.src.outlook,
                  e.src.fix,
                  e.note,
                ),
              ),
            )}
            {section(
              "Department",
              plan.deptEvents.length,
              plan.deptEvents.map((d, i) =>
                row(
                  `d${i}`,
                  d.status,
                  describeDays(d.src.from, d.src.to),
                  <>
                    <span className="truncate">{d.src.title}</span>
                    {d.input?.attendeeIds.map((id) => (
                      <span key={id}>{initials(staffById.get(id)?.initials ?? "?")}</span>
                    ))}
                  </>,
                  d.src.outlook,
                  d.src.fix,
                  d.note,
                ),
              ),
            )}
            {file.leftOut.length > 0 && (
              <div className="border border-foreground/15">
                <button
                  type="button"
                  onClick={() => setShowLeftOut((v) => !v)}
                  className="flex w-full items-center gap-1 bg-foreground/[0.04] px-3 py-1 text-left"
                >
                  {showLeftOut ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  <span className="label-eyebrow-strong">Left out (stays in Outlook) · {file.leftOut.length}</span>
                </button>
                {showLeftOut &&
                  file.leftOut.map((l, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 border-t border-foreground/10 px-3 py-1 text-xs"
                    >
                      <span className="truncate text-muted-foreground" title={l.outlook}>
                        “{l.outlook}”
                      </span>
                      <span>{l.why}</span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </>
      )}

      {progress && busy && (
        <p className="text-sm text-muted-foreground tabular-nums">
          Saving {progress.done} of {progress.total}…
        </p>
      )}
      {finished && <p className="text-sm font-semibold text-sev-green-fg">{finished}</p>}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={busy}>
          {finished ? "Close" : "Cancel"}
        </Button>
        {plan && (
          <Button type="button" onClick={onImport} disabled={busy || work.length === 0}>
            {busy ? "Saving…" : `Import ${work.length}`}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
