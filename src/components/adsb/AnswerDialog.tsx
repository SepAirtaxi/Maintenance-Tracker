import { FormEvent, useEffect, useMemo, useState } from "react";
import { Check, History, ListChecks, RotateCcw, Wand2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import TtafHistoryPanel from "@/components/overview/TtafHistoryPanel";
import { formatMinutesAsDuration, parseTtafInput } from "@/lib/time";
import { isoToDmy, parseDmy } from "@/lib/dmy";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import {
  ANSWER_HELP,
  ANSWER_LABEL,
  NA_REASONS,
  NA_REASON_LABEL,
} from "@/adsb/labels";
import { partSiblings } from "@/adsb/links";
import { complianceText } from "@/adsb/compliance";
import type { AnswerStatus, NaReason } from "@/adsb/types";
import { saveAnswers, type AnswerTarget } from "@/services/adsb";
import type { AdsbData, LineView } from "./useAdsbData";
import { ErrorNote, Field, Select, TextArea } from "./formKit";
import { STATE_TONE } from "./StatusChip";
import { ActionTag, IdBox, ItemRef } from "./IdBox";

type Props = {
  lines: LineView[]; // empty = closed
  data: AdsbData;
  onClose: () => void;
};

const SN_SENTENCE = {
  in: "S/N is inside the affected range.",
  out: "S/N is outside the affected range.",
  unknown: "S/N can't be checked against the ranges automatically — check it by hand.",
  none: "",
} as const;

export default function AnswerDialog({ lines, data, onClose }: Props) {
  const open = lines.length > 0;
  const single = lines.length === 1 ? lines[0] : null;
  const items = useMemo(() => [...new Map(lines.map((l) => [l.item.id, l.item])).values()], [lines]);
  const oneItem = items.length === 1 ? items[0] : null;
  const isSb = items.some((i) => i.kind === "SB");

  const [status, setStatus] = useState<AnswerStatus>("na");
  const [reason, setReason] = useState<NaReason>("sn-range");
  const [note, setNote] = useState("");
  const [ref, setRef] = useState("");
  const [wo, setWo] = useState("");
  const [doneDate, setDoneDate] = useState("");
  const [ttafText, setTtafText] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [alsoParts, setAlsoParts] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const a = single?.answer;
    if (a) {
      setStatus(a.status);
      setReason(a.reason ?? "other");
      setNote(a.note);
      setRef(a.ref);
      setWo(a.wo);
      setDoneDate(a.doneDate);
      setTtafText(a.doneTtaf != null ? formatMinutesAsDuration(a.doneTtaf) : "");
    } else {
      setStatus(single?.serialCheck === "out" ? "na" : single?.kind === "fitted" ? "na" : "amp");
      setReason(single?.kind === "fitted" ? "not-fitted" : "sn-range");
      setNote("");
      setRef("");
      setWo("");
      setDoneDate("");
      setTtafText("");
    }
    setHistoryOpen(false);
    setAlsoParts(true);
    setSaving(false);
    setError(null);
  }, [open, single]);

  // Parts of the same AD/SB, for answering N/A on all of them at once.
  const siblings = useMemo(
    () => (oneItem ? partSiblings(oneItem, data.itemsById, data.items) : []),
    [oneItem, data.itemsById, data.items],
  );
  const siblingLines = useMemo(() => {
    if (!siblings.length) return [];
    const keys = new Set(lines.map((l) => `${l.target.type}_${l.target.id}`));
    return siblings.flatMap((s) =>
      (data.linesByItem.get(s.id) ?? []).filter((l) => keys.has(`${l.target.type}_${l.target.id}`)),
    );
  }, [siblings, lines, data.linesByItem]);

  // Work order / date / TTAF belong to one aircraft's visit, so they are
  // asked only when every line is on the same aircraft.
  const tails = useMemo(() => [...new Set(lines.map((l) => l.tail))], [lines]);
  const oneTail = tails.length === 1 ? tails[0] : null;
  const currentTtaf = oneTail ? data.ownFleet.find((a) => a.tailNumber === oneTail)?.totalTimeMinutes ?? null : null;
  const ttafMinutes = ttafText.trim() ? parseTtafInput(ttafText) : null;

  const statuses: AnswerStatus[] = isSb
    ? ["na", "open", "amp", "complied", "not-adopted"]
    : ["na", "open", "amp", "complied"];

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (status === "complied" && oneTail && ttafText.trim() && ttafMinutes === null) {
      setError("TTAF must look like 6380:12 (hours:minutes) or 6380.2 (decimal hours).");
      return;
    }
    const withDetails = status === "complied" && !!oneTail;
    const answer = {
      status,
      reason: status === "na" ? reason : null,
      note,
      ref,
      wo: withDetails ? wo : "",
      doneDate: withDetails ? doneDate : "",
      doneTtaf: withDetails ? ttafMinutes : null,
    };
    let targets: AnswerTarget[] = lines.map((l) => ({ item: l.item, target: l.target, tail: l.tail }));
    if (status === "na" && alsoParts && siblingLines.length) {
      targets = targets.concat(
        siblingLines.map((l) => ({ item: l.item, target: l.target, tail: l.tail })),
      );
    }
    setSaving(true);
    try {
      await saveAnswers(targets, answer, data.answers);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const reassess = single?.state === "reassess" ? single.answer : undefined;
  const conditions = oneItem?.conditions ?? [];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={onSubmit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>
              {oneItem ? (
                <span className="inline-flex flex-wrap items-center gap-2"><IdBox item={oneItem} size="md" /><ActionTag item={oneItem} /></span>
              ) : (
                `Answer ${lines.length} lines`
              )}
            </DialogTitle>
            <DialogDescription>
              {oneItem ? oneItem.subject : `${items.length} records — one answer for every ticked line.`}
            </DialogDescription>
          </DialogHeader>

          {/* What is being answered */}
          <div className="space-y-2">
            {single ? (
              <div className="flex items-start gap-3 border border-foreground/15 bg-muted/40 px-3 py-2">
                <span className="tail-stamp shrink-0 px-1.5 py-0.5 text-xs">{single.tail}</span>
                <div className="min-w-0 text-sm">
                  <div className="font-semibold">{single.title}</div>
                  <div className="font-mono text-[12px] text-muted-foreground">{single.detail}</div>
                  {single.matchedOn && (
                    <div className="text-[11px] text-muted-foreground">
                      Matched on <span className="font-mono">{single.matchedOn}</span>
                    </div>
                  )}
                  {SN_SENTENCE[single.serialCheck] && (
                    <div
                      className={cn(
                        "mt-0.5 text-[12px] font-semibold",
                        single.serialCheck === "in" ? "text-sev-red-fg" : "text-foreground",
                      )}
                    >
                      {SN_SENTENCE[single.serialCheck]}
                    </div>
                  )}
                  {single.kind === "fitted" && (
                    <div className="mt-0.5 text-[12px] text-muted-foreground">
                      If it is fitted, register the appliance on the aircraft (Aircraft tab) so the line
                      follows the unit — then answer there.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-1 border border-foreground/15 bg-muted/40 px-3 py-2">
                {lines.map((l) => (
                  <span key={l.key} className="border border-foreground/20 bg-card px-1.5 py-0.5 font-mono text-[11px]">
                    {l.tail} · {l.title}
                    {!oneItem && ` · ${l.item.number}`}
                  </span>
                ))}
              </div>
            )}

            {reassess && (
              <p className="flex items-start gap-2 border border-dashed border-sev-yellow-edge bg-sev-yellow-bg px-3 py-2 text-[12px] text-sev-yellow-fg">
                <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Answered against {reassess.revision ? `revision ${reassess.revision}` : "the original issue"}; the
                record is now at {single?.item.revision ? `revision ${single.item.revision}` : "the original issue"}.
                Confirm the answer or change it.
              </p>
            )}

            {conditions.length > 0 && (
              <div className="border border-foreground/15 px-3 py-2">
                <div className="mb-1 flex items-center gap-1.5 label-eyebrow-strong">
                  <ListChecks className="h-3.5 w-3.5" />
                  Check before answering
                </div>
                <ul className="space-y-0.5 text-[12px]">
                  {conditions.map((c) => (
                    <li key={c} className="flex gap-1.5">
                      <span className="text-muted-foreground">□</span>
                      {c}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {oneItem?.applicabilityText && (
              <details className="border border-foreground/15 px-3 py-2 text-[12px]">
                <summary className="cursor-pointer label-eyebrow-strong">Applicability as written</summary>
                <p className="mt-1 whitespace-pre-wrap leading-snug">{oneItem.applicabilityText}</p>
              </details>
            )}
          </div>

          {/* The answer */}
          <div className="space-y-1.5">
            <span className="label-eyebrow-strong">Disposition</span>
            <div className="grid gap-1.5">
              {statuses.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={status === s}
                  onClick={() => setStatus(s)}
                  className={cn(
                    "flex items-center gap-3 border px-3 py-1.5 text-left transition-colors",
                    status === s ? "border-foreground bg-foreground/[0.04]" : "border-foreground/15 hover:border-foreground/40",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center border",
                      status === s ? "border-foreground bg-foreground text-background" : "border-foreground/35",
                    )}
                  >
                    {status === s && <Check className="h-3 w-3" />}
                  </span>
                  <span
                    className={cn(
                      "inline-flex h-5 w-32 shrink-0 items-center justify-center border text-[10px] font-bold uppercase tracking-spec",
                      STATE_TONE[s],
                    )}
                  >
                    {ANSWER_LABEL[s]}
                  </span>
                  <span className="text-[12px] text-muted-foreground">{ANSWER_HELP[s]}</span>
                </button>
              ))}
            </div>
          </div>

          {status === "na" && (
            <Field label="Reason" htmlFor="aReason">
              <Select id="aReason" value={reason} onChange={(e) => setReason(e.target.value as NaReason)}>
                {NA_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {NA_REASON_LABEL[r]}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <Field
            label={
              status === "na" || status === "not-adopted"
                ? reason === "other" || status === "not-adopted"
                  ? "Reason (required)"
                  : "Detail (optional)"
                : status === "complied"
                  ? "Remarks — part / method complied (optional)"
                  : "Method / option / remarks (optional)"
            }
            htmlFor="aNote"
          >
            <TextArea
              id="aNote"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                status === "na"
                  ? "e.g. S/N 1271 — affected range is 1500 to 1800"
                  : status === "amp"
                    ? "e.g. Option A — inspection every 100 FH, AMP task 72-001"
                    : ""
              }
            />
          </Field>

          {status === "complied" &&
            (oneTail ? (
              <div className="space-y-3">
                <div className="grid grid-cols-[minmax(0,1fr)_9.5rem_minmax(0,1.3fr)] items-start gap-3">
                  <Field label="Work order" htmlFor="aWo">
                    <Input
                      id="aWo"
                      value={wo}
                      onChange={(e) => setWo(e.target.value)}
                      placeholder="e.g. 24-0153"
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Done" htmlFor="aDone">
                    <DateInput id="aDone" value={doneDate} onChange={setDoneDate} />
                  </Field>
                  <Field
                    label={`${oneTail} TTAF then`}
                    htmlFor="aTtaf"
                    hint={
                      ttafText.trim() && ttafMinutes !== null && ttafText.includes(".")
                        ? `Reads as ${formatMinutesAsDuration(ttafMinutes)}`
                        : undefined
                    }
                  >
                    <div className="flex items-stretch gap-1.5">
                      <Input
                        id="aTtaf"
                        value={ttafText}
                        onChange={(e) => setTtafText(e.target.value)}
                        placeholder="6380:12 or 6380.2"
                        className="min-w-0 flex-1 font-mono"
                      />
                      <button
                        type="button"
                        disabled={currentTtaf == null}
                        onClick={() => currentTtaf != null && setTtafText(formatMinutesAsDuration(currentTtaf))}
                        title={
                          currentTtaf == null
                            ? "No current TTAF on file for this aircraft"
                            : `Use ${oneTail}'s current TTAF (${formatMinutesAsDuration(currentTtaf)})`
                        }
                        aria-label="Use the aircraft's current TTAF"
                        className="inline-flex h-9 shrink-0 items-center border border-foreground/30 bg-card px-2.5 text-foreground/80 transition-colors hover:bg-foreground/[0.04] hover:text-foreground disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground/40"
                      >
                        <Wand2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryOpen((v) => !v)}
                        title="Pick from TTAF history (last 30 days)"
                        aria-label="Pick from TTAF history"
                        aria-expanded={historyOpen}
                        className={cn(
                          "inline-flex h-9 shrink-0 items-center border border-foreground/30 px-2.5 transition-colors",
                          historyOpen
                            ? "bg-foreground/[0.06] text-foreground"
                            : "bg-card text-foreground/80 hover:bg-foreground/[0.04] hover:text-foreground",
                        )}
                      >
                        <History className="h-4 w-4" />
                      </button>
                    </div>
                  </Field>
                </div>
                {historyOpen && (
                  <TtafHistoryPanel
                    tailNumber={oneTail}
                    anchorDate={doneDate ? parseDmy(isoToDmy(doneDate)) : null}
                    anchorLabel="Done"
                    onPick={(minutes) => {
                      setTtafText(formatMinutesAsDuration(minutes));
                      setHistoryOpen(false);
                    }}
                  />
                )}
                <Field
                  label="Other reference (optional)"
                  htmlFor="aRef"
                  hint="Listed on the printed disposition list. Details imported from AMS are as AMS has them — the work pack is the proof."
                >
                  <Input
                    id="aRef"
                    value={ref}
                    onChange={(e) => setRef(e.target.value)}
                    placeholder="e.g. work pack, CRS no."
                    className="font-mono"
                  />
                </Field>
              </div>
            ) : (
              <p className="border border-foreground/15 bg-muted/40 px-3 py-2 text-[12px] text-muted-foreground">
                Work order, date and TTAF belong to one aircraft — answer one aircraft at a time to give them.
              </p>
            ))}

          {status === "na" && siblingLines.length > 0 && (
            <button
              type="button"
              onClick={() => setAlsoParts((v) => !v)}
              className="flex w-full items-start gap-2 border border-foreground/15 px-3 py-2 text-left text-[12px]"
            >
              <span
                className={cn(
                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border",
                  alsoParts ? "border-foreground bg-foreground text-background" : "border-foreground/35",
                )}
              >
                {alsoParts && <Check className="h-3 w-3" />}
              </span>
              <span>
                Also answer <b>Not applicable</b> on the linked parts of this {oneItem?.kind} for the same
                aircraft/component — {siblingLines.length} line{siblingLines.length === 1 ? "" : "s"}:{" "}
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 align-middle">
                  {siblings.map((s) => (
                    <ItemRef key={s.id} item={s} size="xs" />
                  ))}
                </span>
              </span>
            </button>
          )}

          {single?.answer && (single.answer.history.length > 0 || single.answer.at) && (
            <details className="text-[12px]">
              <summary className="cursor-pointer label-eyebrow">Answer history</summary>
              <ol className="mt-1 space-y-0.5 font-mono text-[11px] text-muted-foreground">
                {[...single.answer.history, single.answer].map((v, i) => (
                  <li key={i}>
                    {formatDate(v.at)} · {v.by} · {ANSWER_LABEL[v.status]}
                    {v.revision ? ` · rev ${v.revision}` : ""}
                    {v.reason && v.status === "na" ? ` · ${NA_REASON_LABEL[v.reason]}` : ""}
                    {v.note ? ` · ${v.note}` : ""}
                    {v.status === "complied" && complianceText(v) ? ` · ${complianceText(v)}` : ""}
                    {v.status === "complied" && v.ref ? ` · ref ${v.ref}` : ""}
                  </li>
                ))}
              </ol>
            </details>
          )}

          <ErrorNote>{error}</ErrorNote>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : reassess && single?.answer?.status === status ? "Confirm" : "Save answer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
