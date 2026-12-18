import { Link } from "react-router-dom";
import { Check, CornerDownRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { NA_REASON_LABEL } from "@/adsb/labels";
import { lineHints } from "@/adsb/hints";
import { complianceText } from "@/adsb/compliance";
import type { SerialCheck } from "@/adsb/matching";
import type { AdsbData, LineView } from "./useAdsbData";
import { StatusChip } from "./StatusChip";
import { ComponentKindIcon } from "./icons";
import { ActionTag, IdBox } from "./IdBox";

// One table for AD/SB lines, used on the record page (one record, many
// aircraft), the aircraft view (one aircraft, many records) and the review
// queue (both). Rows can be ticked for a single answer on many lines.

type Props = {
  lines: LineView[];
  data: AdsbData;
  showItem?: boolean;
  showTarget?: boolean;
  showSerialCheck?: boolean;
  selected?: Set<string>;
  onSelectedChange?: (s: Set<string>) => void;
  onAnswer: (lines: LineView[]) => void;
  onQuickNa?: (line: LineView) => void; // S/N outside range → N/A
  empty?: React.ReactNode;
};

const SN_TEXT: Record<SerialCheck, string> = {
  in: "In range",
  out: "Outside range",
  unknown: "Can't check",
  none: "—",
};

export default function LinesTable({
  lines,
  data,
  showItem = false,
  showTarget = false,
  showSerialCheck = false,
  selected,
  onSelectedChange,
  onAnswer,
  onQuickNa,
  empty,
}: Props) {
  const selectable = !!selected && !!onSelectedChange;
  const allOn = selectable && lines.length > 0 && lines.every((l) => selected!.has(l.key));

  const toggle = (key: string) => {
    if (!selected || !onSelectedChange) return;
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectedChange(next);
  };
  const toggleAll = () => {
    if (!selected || !onSelectedChange) return;
    const next = new Set(selected);
    for (const l of lines) {
      if (allOn) next.delete(l.key);
      else next.add(l.key);
    }
    onSelectedChange(next);
  };

  if (lines.length === 0) {
    return (
      <div className="border border-dashed border-foreground/25 bg-card/60 px-4 py-6 text-center text-sm text-muted-foreground">
        {empty ?? "No lines."}
      </div>
    );
  }

  return (
    <div className="border border-foreground/20 bg-card">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-foreground/15 text-left">
            {selectable && (
              <th className="w-8 px-2 py-1.5">
                <Tick on={allOn} onClick={toggleAll} title="Tick all" />
              </th>
            )}
            {showTarget && <Th className="w-[17rem]">Aircraft · target</Th>}
            {showItem && <Th>Record</Th>}
            {showSerialCheck && <Th className="w-28">S/N check</Th>}
            <Th className="w-36">Status</Th>
            <Th>Reason · method · note</Th>
            <Th className="w-28">Answered</Th>
            <th className="w-20" />
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const a = l.answer;
            const hints = lineHints(l, data.itemsById, data.items, data.answers);
            const reason =
              a?.status === "na" && a.reason && a.reason !== "other" ? NA_REASON_LABEL[a.reason] : "";
            const noteText = [reason, a?.note, a?.status === "complied" && a.ref ? `Ref: ${a.ref}` : ""]
              .filter(Boolean)
              .join(" — ");
            const proof = a?.status === "complied" ? complianceText(a) : "";
            const isSel = selected?.has(l.key) ?? false;
            return (
              <tr
                key={l.key}
                className={cn(
                  "border-b border-foreground/10 align-top last:border-b-0",
                  isSel && "bg-accent/[0.07]",
                )}
              >
                {selectable && (
                  <td className="px-2 py-2">
                    <Tick on={isSel} onClick={() => toggle(l.key)} title="Tick" />
                  </td>
                )}
                {showTarget && (
                  <td className="px-2 py-2">
                    <div className="flex items-start gap-2">
                      <span className="tail-stamp shrink-0 px-1.5 py-0.5 text-[11px]">{l.tail}</span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[12px] font-semibold">
                          <ComponentKindIcon
                            kind={l.kind === "fitted" ? "appliance" : l.kind}
                            className="h-3.5 w-3.5 shrink-0"
                          />
                          {l.title}
                        </div>
                        <div className="truncate font-mono text-[11px] text-muted-foreground" title={l.detail}>
                          {l.detail}
                        </div>
                      </div>
                    </div>
                  </td>
                )}
                {showItem && (
                  <td className="px-2 py-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link
                        to={`/compliance/item/${l.item.id}`}
                        title="Open the record"
                        className="transition-opacity hover:opacity-80"
                      >
                        <IdBox item={l.item} />
                      </Link>
                      <ActionTag item={l.item} />
                    </div>
                    <div className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
                      {l.item.subject}
                      {l.item.timing && <span className="font-mono"> · {l.item.timing}</span>}
                    </div>
                  </td>
                )}
                {showSerialCheck && (
                  <td className="px-2 py-2">
                    <span
                      className={cn(
                        "text-[11px]",
                        l.serialCheck === "out" && "font-semibold text-foreground",
                        l.serialCheck === "in" && "font-semibold text-sev-red-fg",
                        (l.serialCheck === "unknown" || l.serialCheck === "none") && "text-muted-foreground",
                      )}
                      title={l.serial ? `S/N ${l.serial}` : "No S/N recorded"}
                    >
                      {SN_TEXT[l.serialCheck]}
                    </span>
                    {l.serialCheck === "out" && onQuickNa && l.state === "not-assessed" && (
                      <button
                        type="button"
                        onClick={() => onQuickNa(l)}
                        title="Answer Not applicable — S/N outside the affected range"
                        className="mt-1 flex items-center gap-1 border border-foreground/25 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-spec text-foreground/80 hover:border-foreground/60 hover:text-foreground"
                      >
                        <Check className="h-2.5 w-2.5" />
                        Set N/A
                      </button>
                    )}
                  </td>
                )}
                <td className="px-2 py-2">
                  <StatusChip state={l.state} />
                </td>
                <td className="px-2 py-2 text-[12px] leading-snug">
                  {noteText || (!proof && <span className="text-muted-foreground">—</span>)}
                  {proof && <div className="font-mono text-[11px] text-foreground/80">{proof}</div>}
                  {hints.map((h) => (
                    <div
                      key={`${h.lead}-${h.item.id}`}
                      className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground"
                    >
                      <CornerDownRight className="h-3 w-3 shrink-0" />
                      {h.lead}
                      <IdBox item={h.item} size="xs" />
                      <ActionTag item={h.item} className="text-[9px] text-muted-foreground" />— {h.tail}
                    </div>
                  ))}
                </td>
                <td className="px-2 py-2 font-mono text-[11px] text-muted-foreground">
                  {a ? (
                    <>
                      <div className="font-semibold text-foreground">{a.by}</div>
                      {formatDate(a.at)}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-2 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => onAnswer([l])}
                    className="border border-foreground/25 px-2 py-1 text-[10px] font-bold uppercase tracking-spec text-foreground/80 transition-colors hover:border-foreground/60 hover:text-foreground"
                  >
                    {a ? "Change" : "Answer"}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Th({ children, className }: { children?: React.ReactNode; className?: string }) {
  return (
    <th className={cn("px-2 py-1.5 text-[10px] font-semibold uppercase tracking-spec text-muted-foreground", className)}>
      {children}
    </th>
  );
}

function Tick({ on, onClick, title }: { on: boolean; onClick: () => void; title: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      title={title}
      onClick={onClick}
      className={cn(
        "flex h-4 w-4 items-center justify-center border transition-colors",
        on ? "border-foreground bg-foreground text-background" : "border-foreground/35 hover:border-foreground",
      )}
    >
      {on && <Check className="h-3 w-3" />}
    </button>
  );
}
