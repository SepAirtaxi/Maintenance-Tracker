import { createPortal } from "react-dom";
import { format } from "date-fns";
import { formatDate } from "@/lib/format";
import { ACTION_TYPE_LABEL, ANSWER_LABEL, LINE_STATE_LABEL, NA_REASON_LABEL, itemNumber, itemSource } from "@/adsb/labels";
import type { FleetRegisterEntry } from "@/adsb/types";
import { formatDoneDate, formatDoneTtaf } from "@/adsb/compliance";
import type { LineGroup } from "./AircraftPanel";

// Print-only AD/SB disposition list for one aircraft. Sits directly under
// <body> while the aircraft is shown; on paper it is the only thing printed
// (index.css, .adsb-print), so the Print button and Ctrl+P give the same
// list. Complied answers carry their work order, date done and the aircraft
// TTAF then (SEP, 2026-12-07); repeat timing stays in AMS.
//
// Page breaks: a section (airframe, each component) may run over several
// sheets — it must never be held back whole, or a long airframe list leaves
// sheet 1 empty. Only the section heading sticks to its table's first rows,
// rows don't split, and the column heads repeat on every sheet.

type Props = {
  reg: FleetRegisterEntry;
  groups: LineGroup[];
  snapshot: Date;
  preparedBy: string;
};

export default function AdsbPrint({ reg, groups, snapshot, preparedBy }: Props) {
  const total = groups.reduce((n, g) => n + g.lines.length, 0);
  return createPortal(
    <div className="adsb-print hidden bg-white text-black print:block">
      <div className="flex items-end justify-between border-b-2 border-black pb-2">
        <div>
          <div className="text-[9px] font-bold uppercase tracking-spec">AD/SB disposition list</div>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-2xl font-bold tracking-stamp">{reg.tailNumber}</span>
            <span className="text-sm">
              {[reg.manufacturer, reg.model].filter(Boolean).join(" ")}
              {reg.msn && <> · MSN <span className="font-mono">{reg.msn}</span></>}
              {reg.year && <> · {reg.year}</>}
            </span>
          </div>
        </div>
        <div className="text-right text-[10px] leading-tight">
          <div>
            Snapshot <span className="font-mono font-bold">{format(snapshot, "dd.MM.yyyy HH:mm")}</span>
          </div>
          {preparedBy && <div>Prepared by {preparedBy}</div>}
          <div>{total} line{total === 1 ? "" : "s"}</div>
        </div>
      </div>
      <p className="mt-1.5 text-[9px] leading-snug">
        Every AD/SB in force in the library that reaches this aircraft or one of its installed components, with its
        disposition. Complied one-off actions show the work order, the date done and the aircraft TTAF then; those
        taken over from AMS are as AMS records them — the work pack is the proof. Repetitive items are controlled
        through the AMP, their timing held in AMS. Superseded and cancelled records are not listed.
      </p>

      {groups.map((g) => (
        <section key={g.key} className="mt-3">
          <div className="flex items-baseline gap-2 border-b border-black/60 pb-0.5 [break-after:avoid]">
            <span className="text-[11px] font-bold uppercase tracking-spec">{g.title}</span>
            <span className="font-mono text-[10px]">{g.detail}</span>
          </div>
          <table className="w-full border-collapse text-[9.5px] leading-snug">
            <thead>
              <tr className="text-left">
                <th className="w-[12%] py-0.5 pr-2 font-semibold">AD / SB</th>
                <th className="w-[8%] py-0.5 pr-2 font-semibold">Action</th>
                <th className="w-[21%] py-0.5 pr-2 font-semibold">Subject</th>
                <th className="w-[9%] py-0.5 pr-2 font-semibold">Disposition</th>
                <th className="w-[7%] py-0.5 pr-2 font-semibold">Work order</th>
                <th className="w-[7%] py-0.5 pr-2 font-semibold">Done</th>
                <th className="w-[6%] py-0.5 pr-2 font-semibold">TTAF</th>
                <th className="py-0.5 pr-2 font-semibold">Reason · method · note</th>
                <th className="w-[8%] py-0.5 font-semibold">Answered</th>
              </tr>
            </thead>
            <tbody>
              {g.lines.map((l) => {
                const a = l.answer;
                const reason = a?.status === "na" && a.reason && a.reason !== "other" ? NA_REASON_LABEL[a.reason] : "";
                const note = [reason, a?.note, a?.status === "complied" && a.ref ? `Ref: ${a.ref}` : ""]
                  .filter(Boolean)
                  .join(" — ");
                const complied = a?.status === "complied";
                return (
                  <tr key={l.key} className="border-t border-black/15 align-top [break-inside:avoid]">
                    <td className="py-0.5 pr-2 font-mono font-bold">
                      {itemNumber(l.item)}
                      <div className="font-sans font-normal">{itemSource(l.item)}</div>
                    </td>
                    <td className="py-0.5 pr-2">
                      {ACTION_TYPE_LABEL[l.item.actionType]}
                      {l.item.part && <span className="font-mono"> {l.item.part}</span>}
                    </td>
                    <td className="py-0.5 pr-2">
                      {l.item.subject}
                      {l.item.timing && <div className="text-black/70">{l.item.timing}</div>}
                    </td>
                    <td className="py-0.5 pr-2 font-semibold">
                      {a ? ANSWER_LABEL[a.status] : LINE_STATE_LABEL[l.state]}
                      {l.state === "reassess" && <div className="font-normal">(re-assess: revised)</div>}
                    </td>
                    <td className="py-0.5 pr-2 font-mono">{complied ? a.wo || "—" : ""}</td>
                    <td className="py-0.5 pr-2 font-mono">{complied ? formatDoneDate(a.doneDate) || "—" : ""}</td>
                    <td className="py-0.5 pr-2 font-mono">{complied ? formatDoneTtaf(a.doneTtaf) || "—" : ""}</td>
                    <td className="py-0.5 pr-2">{note || "—"}</td>
                    <td className="py-0.5 font-mono">
                      {a ? (
                        <>
                          {a.by} {formatDate(a.at)}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      {groups.length === 0 && <p className="mt-4 text-sm">No AD/SB records reach this aircraft yet.</p>}
    </div>,
    document.body,
  );
}
