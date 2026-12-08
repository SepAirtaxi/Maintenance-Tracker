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
import { ANSWER_LABEL, CATEGORY_LABEL, ITEM_STATUS_LABEL, NA_REASON_LABEL } from "@/adsb/labels";
import {
  answerRowState,
  planAnswerImport,
  planRecordImport,
  readImportWorkbook,
  rowState,
  type AnswerPlanRow,
  type AnswerRowState,
  type PlannedLink,
  type RecordPlanRow,
  type RecordRowState,
} from "@/adsb/recordSheet";
import {
  fillComplianceDetails,
  importAnswers,
  importRecords,
  type ImportAnswer,
  type ImportLink,
} from "@/services/adsb";
import { complianceText } from "@/adsb/compliance";
import type { AdsbData } from "./useAdsbData";
import { ErrorNote, Segmented } from "./formKit";
import { StatusChip } from "./StatusChip";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  data: AdsbData;
};

type View = "records" | "answers";
type RecordFilter = "all" | RecordRowState;
type AnswerFilter = "all" | AnswerRowState;

const STATE_LABEL: Record<RecordRowState, string> = {
  new: "New",
  existing: "Already in library",
  problem: "Problem",
};

const ANSWER_STATE_LABEL: Record<AnswerRowState, string> = {
  new: "New",
  fill: "Adds details",
  answered: "Already answered",
  problem: "Problem",
};

const toImportLinks = (links: PlannedLink[]): ImportLink[] =>
  links.filter((l) => l.target).map((l) => ({ rel: l.rel, to: l.target! }));

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Seeds the library from a prepared workbook: a Records sheet (one row per
// action of an AD/SB) and, optionally, an Answers sheet (an aircraft's
// compliance history, one answer per line). Shows what each row will do
// before anything is saved: new records and answers are ticked, records
// already in the library are never created twice (they can only gain missing
// links and affected types, and a document link where they have none), lines that already have an answer keep it (a
// Complied one only gains a missing work order / date / TTAF), and
// rows with a problem can't be imported until the sheet is fixed. Imported
// answers carry the importing person's initials.
export default function RecordImportDialog({ open, onOpenChange, data }: Props) {
  const [rows, setRows] = useState<RecordPlanRow[] | null>(null);
  const [answers, setAnswers] = useState<AnswerPlanRow[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [pickedAnswers, setPickedAnswers] = useState<Set<number>>(new Set());
  const [view, setView] = useState<View>("records");
  const [filter, setFilter] = useState<RecordFilter>("all");
  const [answerFilter, setAnswerFilter] = useState<AnswerFilter>("all");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRows(null);
    setAnswers([]);
    setPicked(new Set());
    setPickedAnswers(new Set());
    setView("records");
    setFilter("all");
    setAnswerFilter("all");
    setFileName("");
    setBusy(false);
    setError(null);
    setDone(null);
  }, [open]);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      const wb = await readImportWorkbook(file);
      const plan = planRecordImport(wb.records, data.items);
      const answerPlan = planAnswerImport(wb.answers, plan, data.items, data.ctx, data.answers);
      setRows(plan);
      setAnswers(answerPlan);
      setFileName(file.name);
      setPicked(new Set(plan.filter((r) => rowState(r) === "new").map((r) => r.rowNo)));
      setPickedAnswers(
        new Set(
          answerPlan.filter((r) => ["new", "fill"].includes(answerRowState(r))).map((r) => r.rowNo),
        ),
      );
      setFilter(plan.some((r) => rowState(r) === "problem") ? "problem" : "all");
      setAnswerFilter(answerPlan.some((r) => answerRowState(r) === "problem") ? "problem" : "all");
      setView("records");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the file.");
    } finally {
      setBusy(false);
    }
  };

  const counts = useMemo(() => {
    const c = { all: 0, new: 0, existing: 0, problem: 0 };
    for (const r of rows ?? []) {
      c.all++;
      c[rowState(r)]++;
    }
    return c;
  }, [rows]);

  const answerCounts = useMemo(() => {
    const c = { all: 0, new: 0, fill: 0, answered: 0, problem: 0 };
    for (const r of answers) {
      c.all++;
      c[answerRowState(r)]++;
    }
    return c;
  }, [answers]);

  const chosenNew = useMemo(
    () => (rows ?? []).filter((r) => rowState(r) === "new" && picked.has(r.rowNo)),
    [rows, picked],
  );
  // Records already in the library that gain links, affected types or a
  // document link.
  const updates = useMemo(
    () =>
      (rows ?? []).filter(
        (r) => rowState(r) === "existing" && (r.newLinks.length > 0 || r.newTypes.length > 0 || r.newUrl !== null),
      ),
    [rows],
  );
  // An answer on a new record only goes in with its record.
  const waitsForRecord = (a: AnswerPlanRow) => !!a.record && "row" in a.record && !picked.has(a.record.row);
  const chosenAnswers = answers.filter(
    (a) => answerRowState(a) === "new" && pickedAnswers.has(a.rowNo) && !waitsForRecord(a),
  );
  const chosenFills = answers.filter((a) => answerRowState(a) === "fill" && pickedAnswers.has(a.rowNo));

  const visible = (rows ?? []).filter((r) => filter === "all" || rowState(r) === filter);
  const visibleAnswers = answers.filter((a) => answerFilter === "all" || answerRowState(a) === answerFilter);

  const toggle = (set: (f: (p: Set<number>) => Set<number>) => void, rowNo: number) =>
    set((p) => {
      const n = new Set(p);
      if (n.has(rowNo)) n.delete(rowNo);
      else n.add(rowNo);
      return n;
    });

  const onImport = async () => {
    setError(null);
    setBusy(true);
    let recordsDone: string | null = null;
    try {
      const res =
        chosenNew.length || updates.length
          ? await importRecords(
              chosenNew.map((r) => ({ row: r.rowNo, input: r.input!, links: toImportLinks(r.links) })),
              updates.map((r) => ({
                itemId: r.existing!.id,
                links: toImportLinks(r.newLinks),
                affectedTypes: r.newTypes,
                url: r.newUrl,
              })),
            )
          : {
              created: 0,
              linksAdded: 0,
              recordsWidened: 0,
              urlsAdded: 0,
              urlsRemoved: 0,
              idByRow: new Map<number, string>(),
            };
      recordsDone = [
        `Imported ${plural(res.created, "record")} and ${plural(res.linksAdded, "link")}`,
        res.recordsWidened ? `widened the affected types of ${plural(res.recordsWidened, "existing record")}` : "",
        res.urlsAdded ? `added a document link to ${plural(res.urlsAdded, "existing record")}` : "",
        res.urlsRemoved ? `removed the dead document link from ${plural(res.urlsRemoved, "record")}` : "",
      ]
        .filter(Boolean)
        .join("; ");
      const writes: ImportAnswer[] = [];
      for (const a of chosenAnswers) {
        const itemId = "id" in a.record! ? a.record.id : res.idByRow.get(a.record!.row);
        if (!itemId || !a.line || !a.answer) continue;
        writes.push({ itemId, revision: a.revision, target: a.line.target, tail: a.line.tail, answer: a.answer });
      }
      const answered = writes.length ? await importAnswers(writes, data.answers) : 0;
      const filled = chosenFills.length
        ? await fillComplianceDetails(
            chosenFills.map((a) => ({ answer: a.existingAnswer!, details: a.fill! })),
            data.answers,
          )
        : 0;
      setDone(
        `${recordsDone}${answered ? `; recorded ${plural(answered, "answer")}` : ""}${
          filled ? `; added work order / date / TTAF to ${plural(filled, "answer")}` : ""
        }.`,
      );
      setRows(null);
      setAnswers([]);
      setFileName("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Couldn't save.";
      setError(
        recordsDone ? `${recordsDone} — but the answers failed: ${msg} Import the file again to add them.` : msg,
      );
    } finally {
      setBusy(false);
    }
  };

  const nothingToDo =
    chosenNew.length === 0 && updates.length === 0 && chosenAnswers.length === 0 && chosenFills.length === 0;
  const importLabel = [
    chosenNew.length ? plural(chosenNew.length, "record") : "",
    updates.length ? `update ${updates.length} existing` : "",
    chosenAnswers.length ? plural(chosenAnswers.length, "answer") : "",
    chosenFills.length ? `details on ${chosenFills.length}` : "",
  ]
    .filter(Boolean)
    .join(" + ");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[min(96vw,1180px)] w-[min(96vw,1180px)]">
        <DialogHeader>
          <DialogTitle>Import records and answers</DialogTitle>
          <DialogDescription>
            Reads a prepared workbook into the library: records (one row per action of an AD/SB) and, if it has an
            Answers sheet, an aircraft's compliance history. Records already in the library are never created twice
            (they only gain missing links, and a document link where they have none — “none” removes a dead one), and
            lines that already have an answer keep it — a Complied one only gains a missing work order, date or
            TTAF. Imported answers carry your initials. Nothing is saved until you press Import.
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
              "Choose the .xlsx import workbook"
            )}
          </span>
          <input type="file" accept=".xlsx" className="hidden" onChange={onFile} />
        </label>

        {done && (
          <p className="border border-sev-green-edge/60 bg-sev-green-bg px-3 py-2 text-sm text-sev-green-fg">{done}</p>
        )}

        {rows && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              {answers.length > 0 && (
                <Segmented
                  value={view}
                  onChange={setView}
                  options={[
                    {
                      value: "records",
                      label: (
                        <>
                          Records <span className="font-mono text-[9px] opacity-70">{counts.all}</span>
                        </>
                      ),
                    },
                    {
                      value: "answers",
                      label: (
                        <>
                          Answers <span className="font-mono text-[9px] opacity-70">{answerCounts.all}</span>
                        </>
                      ),
                    },
                  ]}
                />
              )}
              {view === "records" ? (
                <Segmented
                  value={filter}
                  onChange={setFilter}
                  options={(["all", "new", "existing", "problem"] as const).map((f) => ({
                    value: f,
                    label: (
                      <>
                        {f === "all" ? "All" : STATE_LABEL[f]}{" "}
                        <span className="font-mono text-[9px] opacity-70">{counts[f]}</span>
                      </>
                    ),
                  }))}
                />
              ) : (
                <Segmented
                  value={answerFilter}
                  onChange={setAnswerFilter}
                  options={(["all", "new", "fill", "answered", "problem"] as const)
                    .filter((f) => f !== "fill" || answerCounts.fill > 0)
                    .map((f) => ({
                    value: f,
                    label: (
                      <>
                        {f === "all" ? "All" : ANSWER_STATE_LABEL[f]}{" "}
                        <span className="font-mono text-[9px] opacity-70">{answerCounts[f]}</span>
                      </>
                    ),
                  }))}
                />
              )}
            </div>

            <div className="max-h-[52vh] overflow-y-auto border border-foreground/15">
              {view === "records" ? (
                <table className="w-full border-collapse text-[12px]">
                  <thead className="sticky top-0 z-10 bg-card">
                    <tr className="border-b border-foreground/15 text-left">
                      <th className="w-8 px-2 py-1.5" />
                      <th className="w-10 px-2 py-1.5 label-eyebrow">Row</th>
                      <th className="px-2 py-1.5 label-eyebrow">Record</th>
                      <th className="px-2 py-1.5 label-eyebrow">Subject</th>
                      <th className="px-2 py-1.5 label-eyebrow">Against</th>
                      <th className="w-[34%] px-2 py-1.5 label-eyebrow">What happens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => {
                      const state = rowState(r);
                      return (
                        <tr key={r.rowNo} className="border-b border-foreground/10 align-top">
                          <td className="px-2 py-1.5">
                            {state === "new" && (
                              <Tick
                                on={picked.has(r.rowNo)}
                                label={`Import ${r.key}`}
                                onClick={() => toggle(setPicked, r.rowNo)}
                              />
                            )}
                          </td>
                          <td className="px-2 py-1.5 font-mono text-muted-foreground">{r.rowNo}</td>
                          <td className="px-2 py-1.5">
                            <div className="font-mono font-bold">{r.key}</div>
                            {r.input && (r.input.revision || r.input.status !== "in-force") && (
                              <div className="font-mono text-[11px] text-muted-foreground">
                                {[r.input.revision, r.input.status !== "in-force" && ITEM_STATUS_LABEL[r.input.status]]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5">{r.input?.subject}</td>
                          <td className="px-2 py-1.5 text-muted-foreground">
                            {r.input ? CATEGORY_LABEL[r.input.category] : ""}
                          </td>
                          <td className="px-2 py-1.5">
                            <StateText row={r} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full border-collapse text-[12px]">
                  <thead className="sticky top-0 z-10 bg-card">
                    <tr className="border-b border-foreground/15 text-left">
                      <th className="w-8 px-2 py-1.5" />
                      <th className="w-10 px-2 py-1.5 label-eyebrow">Row</th>
                      <th className="px-2 py-1.5 label-eyebrow">Record</th>
                      <th className="px-2 py-1.5 label-eyebrow">Line</th>
                      <th className="w-[36%] px-2 py-1.5 label-eyebrow">Answer</th>
                      <th className="w-[22%] px-2 py-1.5 label-eyebrow">What happens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleAnswers.map((a) => {
                      const state = answerRowState(a);
                      const waits = state === "new" && waitsForRecord(a);
                      return (
                        <tr key={a.rowNo} className="border-b border-foreground/10 align-top">
                          <td className="px-2 py-1.5">
                            {(state === "new" || state === "fill") && !waits && (
                              <Tick
                                on={pickedAnswers.has(a.rowNo)}
                                label={
                                  state === "fill"
                                    ? `Add the details to the answer on ${a.recordText}`
                                    : `Import the answer on ${a.recordText}`
                                }
                                onClick={() => toggle(setPickedAnswers, a.rowNo)}
                              />
                            )}
                          </td>
                          <td className="px-2 py-1.5 font-mono text-muted-foreground">{a.rowNo}</td>
                          <td className="px-2 py-1.5 font-mono font-bold">{a.recordText}</td>
                          <td className="px-2 py-1.5">
                            <div>
                              <span className="font-mono font-bold">{a.tail}</span>
                              {a.line && <span> · {a.line.title}</span>}
                            </div>
                            {a.line && <div className="text-[11px] text-muted-foreground">{a.line.detail}</div>}
                          </td>
                          <td className="px-2 py-1.5">
                            {a.answer && (
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <StatusChip state={a.answer.status} />
                                  {a.answer.status === "na" && a.answer.reason && a.answer.reason !== "other" && (
                                    <span className="text-muted-foreground">{NA_REASON_LABEL[a.answer.reason]}</span>
                                  )}
                                </div>
                                {a.answer.note && <div>{a.answer.note}</div>}
                                {a.answer.status === "complied" && complianceText(a.answer) && (
                                  <div className="font-mono text-[11px]">{complianceText(a.answer)}</div>
                                )}
                                {a.answer.status === "complied" && a.answer.ref && (
                                  <div className="font-mono text-[11px] text-muted-foreground">Ref: {a.answer.ref}</div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5">
                            <AnswerStateText row={a} waits={waits} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {(view === "records" ? visible : visibleAnswers).length === 0 && (
                <p className="px-3 py-4 text-sm text-muted-foreground">No rows in this view.</p>
              )}
            </div>
          </>
        )}

        <ErrorNote>{error}</ErrorNote>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {done ? "Close" : "Cancel"}
          </Button>
          {!done && (
            <Button type="button" onClick={onImport} disabled={busy || !rows || nothingToDo}>
              {busy && rows ? "Importing…" : nothingToDo ? "Nothing to import" : `Import ${importLabel}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Tick({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex h-4 w-4 items-center justify-center border",
        on ? "border-foreground bg-foreground text-background" : "border-foreground/35",
      )}
    >
      {on && <Check className="h-3 w-3" />}
    </button>
  );
}

function StatePill({ tone, children }: { tone: "plain" | "quiet" | "problem"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex border px-1.5 text-[9px] font-bold uppercase tracking-spec",
        tone === "plain" && "border-foreground/30",
        tone === "quiet" && "border-foreground/20 text-muted-foreground",
        tone === "problem" && "border-sev-red-edge bg-sev-red-bg text-sev-red-fg",
      )}
    >
      {children}
    </span>
  );
}

function StateText({ row }: { row: RecordPlanRow }) {
  const state = rowState(row);
  return (
    <div className="space-y-0.5">
      <StatePill tone={state === "new" ? "plain" : state === "existing" ? "quiet" : "problem"}>
        {STATE_LABEL[state]}
      </StatePill>
      {row.problems.map((p, i) => (
        <div key={`p${i}`} className="text-sev-red-fg">
          {p}
        </div>
      ))}
      {state === "new" && row.links.length > 0 && (
        <div className="text-muted-foreground">
          {row.links.map((l) => `${l.label} ${l.text}`).join(" · ")}
        </div>
      )}
      {state === "existing" && row.newLinks.length > 0 && (
        <div className="text-muted-foreground">
          Adds {row.newLinks.map((l) => `${l.label.toLowerCase()} ${l.text}`).join(" · ")}
        </div>
      )}
      {state === "existing" && row.newTypes.length > 0 && (
        <div className="text-muted-foreground">
          Adds affected types: <span className="font-mono">{row.newTypes.join(", ")}</span>
        </div>
      )}
      {state === "existing" && row.newUrl && (
        <div className="text-muted-foreground">
          Adds document link: <span className="break-all font-mono">{row.newUrl}</span>
        </div>
      )}
      {state === "existing" && row.newUrl === "" && (
        <div className="text-muted-foreground">
          Removes document link (no longer opens):{" "}
          <span className="break-all font-mono line-through">{row.existing?.url}</span>
        </div>
      )}
      {row.notes.map((n, i) => (
        <div key={`n${i}`} className="text-sev-yellow-fg">
          {n}
        </div>
      ))}
    </div>
  );
}

function AnswerStateText({ row, waits }: { row: AnswerPlanRow; waits: boolean }) {
  const state = answerRowState(row);
  const prev = row.existingAnswer;
  return (
    <div className="space-y-0.5">
      <StatePill tone={state === "new" || state === "fill" ? "plain" : state === "answered" ? "quiet" : "problem"}>
        {ANSWER_STATE_LABEL[state]}
      </StatePill>
      {row.problems.map((p, i) => (
        <div key={`p${i}`} className="text-sev-red-fg">
          {p}
        </div>
      ))}
      {prev && (
        <div className="text-muted-foreground">
          Keeps {ANSWER_LABEL[prev.status]} by <span className="font-mono">{prev.by}</span>
        </div>
      )}
      {row.fill && <div>Adds {complianceText(row.fill)}</div>}
      {waits && row.record && "row" in row.record && (
        <div className="text-sev-yellow-fg">Goes in with record row {row.record.row}, which isn't ticked.</div>
      )}
      {row.notes.map((n, i) => (
        <div key={`n${i}`} className="text-sev-yellow-fg">
          {n}
        </div>
      ))}
    </div>
  );
}
