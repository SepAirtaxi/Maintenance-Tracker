import { FormEvent, useEffect, useMemo, useState } from "react";
import { Check, ListChecks, RotateCcw } from "lucide-react";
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
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import {
  ANSWER_HELP,
  ANSWER_LABEL,
  NA_REASONS,
  NA_REASON_LABEL,
} from "@/adsb/labels";
import { partSiblings } from "@/adsb/links";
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
    } else {
      setStatus(single?.serialCheck === "out" ? "na" : single?.kind === "fitted" ? "na" : "amp");
      setReason(single?.kind === "fitted" ? "not-fitted" : "sn-range");
      setNote("");
      setRef("");
    }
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

  const statuses: AnswerStatus[] = isSb
    ? ["na", "open", "amp", "complied", "not-adopted"]
    : ["na", "open", "amp", "complied"];

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const answer = { status, reason: status === "na" ? reason : null, note, ref };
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

          {status === "complied" && (
            <Field label="WO / date reference (optional)" htmlFor="aRef" hint="Where an auditor finds the proof — compliance dates and hours stay in AMS.">
              <Input id="aRef" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. WO 24-0153, 12.03.2024" className="font-mono" />
            </Field>
          )}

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
