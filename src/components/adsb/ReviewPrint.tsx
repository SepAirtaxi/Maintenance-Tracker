import { createPortal } from "react-dom";
import { format } from "date-fns";
import { formatDate } from "@/lib/format";
import { ACTION_TYPE_LABEL, ANSWER_LABEL, LINE_STATE_LABEL, NA_REASON_LABEL, itemNumber, itemSource } from "@/adsb/labels";
import { lineHints } from "@/adsb/hints";
import { complianceText } from "@/adsb/compliance";
import type { SerialCheck } from "@/adsb/matching";
import type { AdsbData, LineView } from "./useAdsbData";
import { groupLinesForTail, type LineGroup } from "./AircraftPanel";

// Print-only review list: the lines shown on the Review tab, to go through on
// paper with the CAMO engineer (SEP, 2026-12-08). Per aircraft, grouped per
// target like the status report, with what makes each record apply and a
// column to mark the decision by hand — the answers are entered in the app
// afterwards, so nothing on this paper is a record in itself.
//
// Same print set-up as the status report (index.css, .adsb-print): while it
// is mounted it is the only thing on paper, so the Print button and Ctrl+P
// give the same list. Each aircraft after the first starts a new sheet; the
// group heading repeats with the column heads; rows never split.

type Props = {
  lines: LineView[];
  data: AdsbData;
  view: string; // "" = everything on the Review tab, else the filter shown
  snapshot: Date;
  preparedBy: string;
};

export default function ReviewPrint(props: Props) {
  return createPortal(
    <div className="adsb-print hidden bg-white text-black print:block">
      <ReviewReport {...props} />
    </div>,
    document.body,
  );
}

const COLS = 5;

const SN_TEXT: Record<SerialCheck, string> = {
  in: "in the affected range",
  out: "outside the affected range",
  unknown: "can't be checked against the ranges",
  none: "",
};

// A CSS string for the page footer. It is written into a <style> as is, so
// no quote, backslash or tag may break out of it.
const cssString = (s: string) => `"${s.replace(/[\\"]/g, "\\$&").replace(/[\r\n<>]/g, " ")}"`;

export function ReviewReport({ lines, data, view, snapshot, preparedBy }: Props) {
  const keys = new Set(lines.map((l) => l.key));
  const tails = [...new Set(lines.map((l) => l.tail))].sort((a, b) => a.localeCompare(b));
  // The status report's grouping (airframe, components in board order,
  // appliances not registered), kept to the lines shown.
  const perTail = tails.map((tail) => ({
    tail,
    groups: groupLinesForTail(tail, data, true)
      .map((g) => ({ ...g, lines: g.lines.filter((l) => keys.has(l.key)) }))
      .filter((g) => g.lines.length > 0),
  }));
  const total = lines.length;
  const stamp = format(snapshot, "dd.MM.yyyy HH:mm");
  const footer = [
    "AD/SB review list",
    tails.join(", "),
    `snapshot ${stamp}`,
    `${total} line${total === 1 ? "" : "s"}`,
  ].join("  ·  ");

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `@media print { @page adsb-report { @bottom-left { content: ${cssString(footer)}; } } }`,
        }}
      />

      {perTail.map(({ tail, groups }, i) => {
        const reg = data.registerFor(tail);
        const count = groups.reduce((n, g) => n + g.lines.length, 0);
        return (
          <section key={tail} className={i > 0 ? "[break-before:page]" : undefined}>
            <div className="flex items-end justify-between border-b-2 border-black pb-2">
              <div>
                <div className="text-[9px] font-bold uppercase tracking-spec">AD/SB review list</div>
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-2xl font-bold tracking-stamp">{tail}</span>
                  <span className="text-sm">
                    {[reg.manufacturer, reg.model].filter(Boolean).join(" ")}
                    {reg.msn && (
                      <>
                        {" "}
                        · MSN <span className="font-mono">{reg.msn}</span>
                      </>
                    )}
                  </span>
                </div>
              </div>
              <div className="text-right text-[10px] leading-tight">
                <div>
                  Snapshot <span className="font-mono font-bold">{stamp}</span>
                </div>
                {preparedBy && <div>Prepared by {preparedBy}</div>}
                <div>
                  {count} line{count === 1 ? "" : "s"}
                  {view && <> · {view} only</>}
                </div>
              </div>
            </div>
            {i === 0 && (
              <p className="mt-1.5 text-[9px] leading-snug">
                Lines on the tracked aircraft that want a decision: <b>not assessed</b> (no answer yet),{" "}
                <b>re-assess</b> (the record was revised after it was answered) and <b>open</b> (applies, but neither
                in the AMP nor complied). “Applies when” is what the record says makes it apply. Mark the decision on
                the right; it is entered in the app afterwards, stamped with the initials of whoever enters it.
              </p>
            )}

            {groups.map((g) => (
              <ReviewGroup key={g.key} group={g} data={data} />
            ))}
          </section>
        );
      })}
    </>
  );
}

function ReviewGroup({ group: g, data }: { group: LineGroup; data: AdsbData }) {
  return (
    <section className="mt-3">
      <table className="w-full border-collapse text-[9.5px] leading-snug">
        {/* The group heading is part of the table head, so it comes back at
            the top of every sheet the group runs onto. */}
        <thead className="[break-after:avoid] [break-inside:avoid]">
          <tr>
            <th colSpan={COLS} className="pt-1 text-left font-normal">
              <div className="flex items-baseline gap-2 border-b border-black/60 pb-0.5">
                <span className="text-[11px] font-bold uppercase tracking-spec">{g.title}</span>
                <span className="font-mono text-[10px]">{g.detail}</span>
                <span className="ml-auto text-[9px]">
                  {g.lines.length} line{g.lines.length === 1 ? "" : "s"}
                </span>
              </div>
            </th>
          </tr>
          <tr className="text-left">
            <th className="w-[11%] py-0.5 pr-2 font-semibold">AD / SB</th>
            <th className="w-[21%] py-0.5 pr-2 font-semibold">Subject · compliance time</th>
            <th className="w-[21%] py-0.5 pr-2 font-semibold">Applies when</th>
            <th className="w-[16%] py-0.5 pr-2 font-semibold">Now</th>
            <th className="py-0.5 font-semibold">Decision</th>
          </tr>
        </thead>
        <tbody>
          {g.lines.map((l) => (
            <ReviewRow key={l.key} line={l} data={data} />
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ReviewRow({ line: l, data }: { line: LineView; data: AdsbData }) {
  const item = l.item;
  const a = l.answer;
  const reason = a?.status === "na" && a.reason && a.reason !== "other" ? NA_REASON_LABEL[a.reason] : "";
  const note = [reason, a?.note].filter(Boolean).join(" — ");
  const proof = a?.status === "complied" ? complianceText(a) : "";
  const hints = lineHints(l, data.itemsById, data.items, data.answers);
  const ranges = item.serialRanges
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  // The ranges as the app checks them — left out when the conditions already
  // name every range's first S/N (they say the same in words).
  const condText = item.conditions.join(" ");
  const showRanges = ranges.some((r) => !condText.includes(r.split(/\s/)[0]));
  const snText = l.serial && SN_TEXT[l.serialCheck];
  const choices = ["Not applicable", "Open", "Active in AMP", "Complied", ...(item.kind === "SB" ? ["Not adopted"] : [])];

  return (
    <tr className="border-t border-black/15 align-top [break-inside:avoid]">
      <td className="py-1 pr-2">
        <div className="font-mono font-bold">{itemNumber(item)}</div>
        <div>
          {itemSource(item)} · {ACTION_TYPE_LABEL[item.actionType]}
          {item.part && <span className="font-mono"> {item.part}</span>}
        </div>
      </td>
      <td className="py-1 pr-2">
        {item.subject}
        {item.timing && <div className="text-black/70">{item.timing}</div>}
      </td>
      <td className="py-1 pr-2">
        {item.conditions.map((c, i) => (
          <div key={i}>{c}</div>
        ))}
        {showRanges && <div className="font-mono text-[9px]">S/N {ranges.join(" · ")}</div>}
        {snText && (
          <div className="font-semibold">
            Fitted S/N <span className="font-mono">{l.serial}</span>: {snText}
          </div>
        )}
        {!item.conditions.length && !showRanges && !snText && <span className="text-black/60">—</span>}
      </td>
      <td className="py-1 pr-2">
        <div className="font-semibold">
          {LINE_STATE_LABEL[l.state]}
          {l.state === "reassess" && a && <span className="font-normal"> — was {ANSWER_LABEL[a.status]}</span>}
        </div>
        {note && <div>{note}</div>}
        {proof && <div className="font-mono text-[9px]">{proof}</div>}
        {a && (
          <div className="font-mono text-[9px] text-black/70">
            {a.by} {formatDate(a.at)}
          </div>
        )}
        {hints.map((h) => (
          <div key={`${h.lead}-${h.item.id}`} className="text-[9px] text-black/70">
            ↳ {h.lead} {itemSource(h.item)} {itemNumber(h.item)}
            {h.item.part && ` ${h.item.part}`} — {h.tail}
          </div>
        ))}
      </td>
      <td className="py-1">
        <div className="flex flex-wrap gap-x-3 gap-y-0.5">
          {choices.map((c) => (
            <span key={c} className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className="inline-block h-2.5 w-2.5 border border-black" />
              {c}
            </span>
          ))}
        </div>
        <div className="mt-2.5 h-0 border-b border-black/50" />
        <div className="mt-3.5 h-0 border-b border-black/50" />
      </td>
    </tr>
  );
}
