import { FormEvent, useEffect, useState } from "react";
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
import { formatMinutesAsDuration, parseTtafInput } from "@/lib/time";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { NA_REASON_LABEL } from "@/adsb/labels";
import { formatDoneDate } from "@/adsb/compliance";
import {
  AMM_NA_REASONS,
  AMM_STATUS_HELP,
  AMM_STATUS_LABEL,
  serialRangesText,
  type AmmLine,
  type AmmStatus,
} from "@/adsb/amm";
import type { NaReason } from "@/adsb/types";
import { saveAmmAnswers } from "@/services/amm";
import type { AmmData } from "./useAmmData";
import { ErrorNote, Field, Select, TextArea } from "./formKit";
import { STATE_TONE, StatusChip } from "./StatusChip";

// Where AMM rows stand on one aircraft — given while doing the AMP review
// (SEP, 2026-12-17). "Active in AMP" carries the last time it was done, from
// the maintenance history: a record of the review only — nothing works out a
// next due date from it or turns it overdue.

type Props = {
  lines: AmmLine[];
  amm: AmmData;
  onClose: () => void;
};

const STATUSES: AmmStatus[] = ["amp", "na", "open"];

export default function AmmAnswerDialog({ lines, amm, onClose }: Props) {
  const open = lines.length > 0;
  const single = lines.length === 1 ? lines[0] : null;
  const tail = lines[0]?.tail ?? "";

  const [status, setStatus] = useState<AmmStatus>("amp");
  const [reason, setReason] = useState<NaReason>("not-fitted");
  const [note, setNote] = useState("");
  const [lastDate, setLastDate] = useState("");
  const [ttafText, setTtafText] = useState("");
  const [wo, setWo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const a = single?.answer;
    const certain = lines.every((l) => l.certainNa);
    if (a) {
      setStatus(a.status);
      setReason(a.reason ?? "other");
      setNote(a.note);
      setLastDate(a.lastDate);
      setTtafText(a.lastTtaf != null ? formatMinutesAsDuration(a.lastTtaf) : "");
      setWo(a.wo);
    } else {
      setStatus(certain ? "na" : "amp");
      setReason(certain ? "sn-range" : "not-fitted");
      setNote(certain && single ? `MSN ${single.serial} outside S/N ${serialRangesText(single.item.serialRanges)}` : "");
      setLastDate("");
      setTtafText("");
      setWo("");
    }
    setError(null);
    // Each opening starts from the rows handed in.
  }, [open, lines]);

  const ttaf = ttafText.trim() ? parseTtafInput(ttafText) : null;
  const many = lines.length > 1;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (ttafText.trim() && ttaf == null) {
      setError("TTAF must look like 6380:12 (hours:minutes) or 6380.2 (decimal hours).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveAmmAnswers(
        lines.map((l) => ({ item: l.item, tail: l.tail })),
        { status, reason: status === "na" ? reason : null, note, lastDate, lastTtaf: ttaf, wo },
        amm.answers,
        many,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={onSubmit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>
              {tail} · {many ? `${lines.length} AMM rows` : "AMM row"}
            </DialogTitle>
            <DialogDescription>
              Where {many ? "these rows stand" : "this row stands"} on {tail}, for the AMP review. Stamped with your
              initials and today's date; an earlier answer is kept in the history.
            </DialogDescription>
          </DialogHeader>

          {single ? (
            <div className="space-y-1 border border-foreground/15 bg-muted/40 px-3 py-2 text-[12px]">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-muted-foreground">{single.item.ref}</span>
                <span className="flex-1" />
                <StatusChip state={single.state} />
              </div>
              <div className="font-semibold leading-snug">{single.item.item}</div>
              <div>{single.item.limit}</div>
              {(single.item.applies || single.item.serialRanges) && (
                <div className="text-muted-foreground">
                  {[single.item.applies, single.item.serialRanges && `S/N ${serialRangesText(single.item.serialRanges)}`]
                    .filter(Boolean)
                    .join(" · ")}
                  {single.serialCheck === "out" && (
                    <span className="font-semibold text-foreground"> — MSN {single.serial} is outside</span>
                  )}
                  {single.serialCheck === "in" && <span> — MSN {single.serial} is inside</span>}
                </div>
              )}
              {single.answer && single.state === "reassess" && (
                <div className="font-semibold text-sev-yellow-fg">
                  The row changed in revision {single.item.revision} after it was answered — answer it again.
                </div>
              )}
            </div>
          ) : (
            <div className="max-h-40 overflow-y-auto border border-foreground/15 bg-muted/40 px-3 py-2 text-[12px]">
              {lines.map((l) => (
                <div key={l.key} className="flex items-baseline gap-2 py-0.5">
                  <span className="w-28 shrink-0 truncate font-mono text-[10px] text-muted-foreground">{l.item.ref}</span>
                  <span className="min-w-0 flex-1 truncate">{l.item.item}</span>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <div role="radiogroup" className="grid grid-cols-3 gap-2">
              {STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={status === s}
                  onClick={() => setStatus(s)}
                  className={cn(
                    "border px-3 py-2 text-left transition-colors",
                    status === s ? STATE_TONE[s] : "border-foreground/20 hover:border-foreground/50",
                  )}
                >
                  <span className="block text-[11px] font-bold uppercase tracking-spec">{AMM_STATUS_LABEL[s]}</span>
                  <span className="mt-0.5 block text-[11px] leading-snug opacity-80">{AMM_STATUS_HELP[s]}</span>
                </button>
              ))}
            </div>
          </div>

          {status === "na" && (
            <Field label="Reason" htmlFor="ammReason">
              <Select id="ammReason" value={reason} onChange={(e) => setReason(e.target.value as NaReason)}>
                {AMM_NA_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {NA_REASON_LABEL[r]}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          {status === "amp" && (
            <div className="space-y-2">
              <div className="grid grid-cols-[9.5rem_9rem_minmax(0,1fr)] gap-3">
                <Field label="Last done" htmlFor="ammDate">
                  <DateInput id="ammDate" value={lastDate} onChange={setLastDate} />
                </Field>
                <Field label={`${tail} TTAF then`} htmlFor="ammTtaf">
                  <Input
                    id="ammTtaf"
                    value={ttafText}
                    onChange={(e) => setTtafText(e.target.value)}
                    placeholder="6380:12"
                    className="font-mono"
                  />
                </Field>
                <Field label="Work order" htmlFor="ammWo">
                  <Input id="ammWo" value={wo} onChange={(e) => setWo(e.target.value)} className="font-mono" />
                </Field>
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground">
                From the maintenance history, for the review record. Leave empty where it doesn't apply (an
                after-event inspection) or isn't found yet.
                {many && " Fields left empty keep what each row already has."}
              </p>
            </div>
          )}

          <Field label={status === "open" ? "What is missing in the AMP" : "Note"} htmlFor="ammNote">
            <TextArea id="ammNote" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="w-full" />
          </Field>

          {single?.answer && (
            <p className="text-[11px] text-muted-foreground">
              Now: {AMM_STATUS_LABEL[single.answer.status]}
              {single.answer.lastDate && ` · last done ${formatDoneDate(single.answer.lastDate)}`} — {single.answer.by}{" "}
              {formatDate(single.answer.at)}
              {single.answer.history.length > 0 && ` · ${single.answer.history.length} earlier`}
            </p>
          )}

          <ErrorNote>{error}</ErrorNote>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : many ? `Save on ${lines.length} rows` : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
