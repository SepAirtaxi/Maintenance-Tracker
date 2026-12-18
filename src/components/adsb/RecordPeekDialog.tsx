import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { isoToDmy } from "@/lib/dmy";
import { AUTHORITIES, ITEM_STATUS_LABEL, NA_REASON_LABEL } from "@/adsb/labels";
import { resolveLinks } from "@/adsb/links";
import { complianceText } from "@/adsb/compliance";
import { parseSerialRanges } from "@/adsb/matching";
import type { AdsbItem } from "@/adsb/types";
import type { AdsbData, LineView } from "./useAdsbData";
import { StatusChip, StateTally } from "./StatusChip";
import { ActionTag, CategoryMark, IdBox } from "./IdBox";
import { ZoneLabel } from "./formKit";

// Quick look at one record from the Library grid: what it says, what it is
// linked to and how it stands on each line — without leaving the grid.
// Linked records open in the same dialog; "Open record" goes to the full
// record page (edit, links, bulk answers, history).

type Props = {
  itemId: string | null;
  data: AdsbData;
  onPick: (id: string) => void;
  onClose: () => void;
  onAnswer: (lines: LineView[]) => void;
};

const dmy = (iso: string) => isoToDmy(iso).replace(/-/g, ".");

export default function RecordPeekDialog({ itemId, data, onPick, onClose, onAnswer }: Props) {
  const navigate = useNavigate();
  const item = itemId ? data.itemsById.get(itemId) : undefined;
  const lines = useMemo(() => (item ? data.linesByItem.get(item.id) ?? [] : []), [item, data.linesByItem]);
  const links = useMemo(
    () => (item ? resolveLinks(item, data.itemsById, data.items) : []),
    [item, data.itemsById, data.items],
  );

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        {item && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pr-8">
                <IdBox item={item} size="md" />
                <ActionTag item={item} />
                {item.status !== "in-force" && (
                  <span className="border border-foreground/25 px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none tracking-spec text-muted-foreground">
                    {ITEM_STATUS_LABEL[item.status]}
                  </span>
                )}
                <CategoryMark category={item.category} className="ml-auto" />
              </div>
              <DialogTitle className="pt-1">{item.subject || "No subject"}</DialogTitle>
              <DialogDescription className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                <span>
                  {item.kind === "AD"
                    ? AUTHORITIES.find((a) => a.value === item.authority)?.label ?? item.authority ?? "—"
                    : item.issuer || "—"}
                </span>
                {item.ata && <span>ATA {item.ata}</span>}
                {item.issueDate && (
                  <span>
                    Issued <span className="font-mono">{dmy(item.issueDate)}</span>
                  </span>
                )}
                {item.effectiveDate && (
                  <span>
                    Effective <span className="font-mono">{dmy(item.effectiveDate)}</span>
                  </span>
                )}
                {item.url && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-foreground underline-offset-2 hover:underline"
                  >
                    Official document <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </DialogDescription>
            </DialogHeader>

            <section className="space-y-1.5">
              <ZoneLabel>Corrective action</ZoneLabel>
              {item.timing && <div className="font-mono text-[12px]">{item.timing}</div>}
              <p className="whitespace-pre-wrap text-[13px] leading-snug">
                {item.summary || <span className="italic text-muted-foreground">No summary</span>}
              </p>
              {item.remarks && (
                <p className="whitespace-pre-wrap border-l-2 border-foreground/15 pl-2.5 text-[12px] leading-snug text-muted-foreground">
                  {item.remarks}
                </p>
              )}
            </section>

            <section className="space-y-1.5">
              <ZoneLabel>Applies to</ZoneLabel>
              <Applicability item={item} />
            </section>

            {links.length > 0 && (
              <section className="space-y-1.5">
                <ZoneLabel>Links · {links.length}</ZoneLabel>
                <ul className="border border-foreground/15">
                  {links.map((l) => (
                    <li key={`${l.direction}-${l.rel}-${l.other.id}`} className="border-b border-foreground/10 last:border-b-0">
                      <button
                        type="button"
                        onClick={() => onPick(l.other.id)}
                        title="Show this record"
                        className="grid w-full grid-cols-[6.5rem_auto_minmax(0,1fr)] items-center gap-2.5 px-2.5 py-1.5 text-left hover:bg-foreground/[0.04]"
                      >
                        <span className="label-eyebrow">{l.label}</span>
                        <span className="inline-flex items-center gap-1.5">
                          <IdBox item={l.other} size="xs" />
                          <ActionTag item={l.other} />
                        </span>
                        <span className="truncate text-[12px] text-muted-foreground">
                          {l.other.status !== "in-force" && (
                            <span className="mr-1.5 text-[9px] font-bold uppercase tracking-spec">
                              {ITEM_STATUS_LABEL[l.other.status]}
                            </span>
                          )}
                          {l.other.summary || l.other.subject}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="space-y-1.5">
              <ZoneLabel right={<StateTally states={lines.map((l) => l.state)} />}>
                Fleet · {lines.length} line{lines.length === 1 ? "" : "s"}
              </ZoneLabel>
              {lines.length === 0 ? (
                <p className="border border-dashed border-foreground/25 px-3 py-3 text-center text-[12px] text-muted-foreground">
                  {data.ctx.trackedTails.length === 0
                    ? "No aircraft is tracked yet."
                    : "Reaches no tracked aircraft or component."}
                </p>
              ) : (
                <ul className="border border-foreground/15">
                  {lines.map((l) => (
                    <PeekLine
                      key={l.key}
                      line={l}
                      onAnswer={() => {
                        onClose();
                        onAnswer([l]);
                      }}
                    />
                  ))}
                </ul>
              )}
            </section>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button type="button" onClick={() => navigate(`/compliance/item/${item.id}`)}>
                Open record
                <ArrowRight className="h-4 w-4" />
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Applicability({ item }: { item: AdsbItem }) {
  const serials = parseSerialRanges(item.serialRanges);
  return (
    <div className="space-y-1.5 text-[12px]">
      <div className="flex flex-wrap items-center gap-1.5">
        {item.affectedTypes.length ? (
          item.affectedTypes.map((t) => (
            <span key={t} className="border border-foreground/20 bg-muted px-1.5 py-0.5 font-mono text-[11px]">
              {t}
            </span>
          ))
        ) : (
          <span className="italic text-muted-foreground">
            {item.category === "appliance"
              ? "No models given — every tracked aircraft is asked"
              : "No affected types given — reaches nothing"}
          </span>
        )}
      </div>
      {serials.length > 0 && (
        <div>
          <span className="label-eyebrow mr-2">S/N</span>
          <span className="font-mono">{serials.map((e) => e.raw).join(" · ")}</span>
        </div>
      )}
      {item.conditions.length > 0 && (
        <ul className="text-muted-foreground">
          {item.conditions.map((c) => (
            <li key={c}>— {c}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PeekLine({ line: l, onAnswer }: { line: LineView; onAnswer: () => void }) {
  const a = l.answer;
  const reason = a?.status === "na" && a.reason && a.reason !== "other" ? NA_REASON_LABEL[a.reason] : "";
  const note = [
    reason,
    a?.status === "complied" ? complianceText(a) : "",
    a?.note,
    a?.status === "complied" && a.ref ? `Ref: ${a.ref}` : "",
  ]
    .filter(Boolean)
    .join(" — ");
  return (
    <li className="grid grid-cols-[minmax(0,10rem)_auto_minmax(0,1fr)_auto_auto] items-center gap-2.5 border-b border-foreground/10 px-2.5 py-1.5 last:border-b-0">
      <span className="flex min-w-0 items-center gap-1.5" title={`${l.title} · ${l.detail}`}>
        <span className="tail-stamp shrink-0 px-1 py-0.5 text-[10px]">{l.tail}</span>
        <span className="truncate text-[11px] font-semibold">{l.title}</span>
      </span>
      <StatusChip state={l.state} />
      <span className={cn("truncate text-[12px]", !note && "text-muted-foreground")} title={note}>
        {note || "—"}
      </span>
      <span className="whitespace-nowrap font-mono text-[10px] text-muted-foreground">
        {a ? `${a.by} ${formatDate(a.at)}` : ""}
      </span>
      <button
        type="button"
        onClick={onAnswer}
        className="border border-foreground/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-spec text-foreground/80 transition-colors hover:border-foreground/60 hover:text-foreground"
      >
        {a ? "Change" : "Answer"}
      </button>
    </li>
  );
}
