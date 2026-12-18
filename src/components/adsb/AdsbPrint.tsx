import { createPortal } from "react-dom";
import { format } from "date-fns";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ACTION_TYPE_LABEL, ANSWER_LABEL, LINE_STATE_LABEL, NA_REASON_LABEL, itemNumber, itemSource } from "@/adsb/labels";
import { needsAttention, type LineState } from "@/adsb/matching";
import type { FleetRegisterEntry } from "@/adsb/types";
import { formatDoneDate, formatDoneTtaf } from "@/adsb/compliance";
import type { LineGroup } from "./AircraftPanel";
import { STATE_ORDER } from "./StatusChip";

// Print-only AD/SB status report for one aircraft. Sits directly under
// <body> while the aircraft is shown; on paper it is the only thing printed
// (index.css, .adsb-print), so the report button and Ctrl+P give the same
// list. Complied answers carry their work order, date done and the aircraft
// TTAF then (SEP, 2026-12-07); repeat timing stays in AMS.
//
// Page breaks: a section (airframe, each component) may run over several
// sheets — it must never be held back whole, or a long airframe list leaves
// sheet 1 empty. The section heading sits in the table head, so it repeats
// with the column heads on every sheet the section runs onto; rows don't
// split. Every sheet's footer names the tail, MSN and snapshot time with
// "Page N of N" (index.css, @page adsb-report), so a signed approval page
// can only belong to this one list.
//
// Review and approval page (SEP, 2026-12-08): for an audit / AMP review the
// report ends on a page stating who reviewed it and who verified and
// approved it, with two signature lines to sign on paper. Nothing about it
// is stored — the signed paper is the record.

export type ReviewPurpose = "amp" | "audit" | "arc";

export const REVIEW_PURPOSES: { value: ReviewPurpose; label: string; sentence: string }[] = [
  { value: "amp", label: "AMP review", sentence: "an AMP review" },
  { value: "audit", label: "Audit", sentence: "an audit" },
  { value: "arc", label: "Airworthiness review", sentence: "an airworthiness review" },
];

export type SignOff = {
  purpose: ReviewPurpose;
  reviewDate: string; // YYYY-MM-DD, "" = written by hand
  reviewedBy: string;
  reviewedRole: string;
  approvedBy: string;
  approvedRole: string;
};

type Props = {
  reg: FleetRegisterEntry;
  groups: LineGroup[];
  snapshot: Date;
  preparedBy: string;
  signOff: SignOff | null;
};

export default function AdsbPrint(props: Props) {
  return createPortal(
    <div className="adsb-print hidden bg-white text-black print:block">
      <AdsbReport {...props} />
    </div>,
    document.body,
  );
}

const COLS = 9;

// A CSS string for the page footer. It is written into a <style> as is, so
// no quote, backslash or tag may break out of it.
export const cssString = (s: string) => `"${s.replace(/[\\"]/g, "\\$&").replace(/[\r\n<>]/g, " ")}"`;

export function AdsbReport({ reg, groups, snapshot, preparedBy, signOff }: Props) {
  const total = groups.reduce((n, g) => n + g.lines.length, 0);
  const stamp = format(snapshot, "dd.MM.yyyy HH:mm");
  const footer = [
    "AD/SB status report",
    reg.tailNumber,
    reg.msn && `MSN ${reg.msn}`,
    `snapshot ${stamp}`,
    `${total} line${total === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join("  ·  ");

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `@media print { @page adsb-report { @bottom-left { content: ${cssString(footer)}; } } }`,
        }}
      />

      <div className="flex items-end justify-between border-b-2 border-black pb-2">
        <div>
          <div className="text-[9px] font-bold uppercase tracking-spec">AD/SB status report</div>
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
            Snapshot <span className="font-mono font-bold">{stamp}</span>
          </div>
          {preparedBy && <div>Prepared by {preparedBy}</div>}
          <div>
            {total} line{total === 1 ? "" : "s"}
            {signOff && <> · with review and approval page</>}
          </div>
        </div>
      </div>
      <p className="mt-1.5 text-[9px] leading-snug">
        Every AD/SB in force in the library that reaches this aircraft or one of its installed components, with its
        disposition. Complied one-off actions show the work order, the date done and the aircraft TTAF then; those
        taken over from AMS are as AMS records them — the work pack is the proof. Repetitive items are controlled
        through the AMP, their timing held in AMS. Superseded and cancelled records are not listed.
      </p>

      <AdsbSections groups={groups} />
      {groups.length === 0 && <p className="mt-4 text-sm">No AD/SB records reach this aircraft yet.</p>}

      {signOff && <ApprovalPage reg={reg} groups={groups} stamp={stamp} total={total} signOff={signOff} />}
    </>
  );
}

// The AD/SB tables of a report, one per target (airframe, each component).
// With `form` (the AMP review form), a line still to be answered prints
// boxes to tick — or, where the S/N is outside the affected range, N/A
// pre-filled (SEP, 2026-12-17: every line needs a stance; a certain N/A may
// be pre-filled).
export function AdsbSections({ groups, form = false }: { groups: LineGroup[]; form?: boolean }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.key} className="mt-3">
          <table className="w-full border-collapse text-[9.5px] leading-snug">
            {/* The section heading is part of the table head, so it comes
                back at the top of every sheet the section runs onto. */}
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
                      {form && l.state === "not-assessed" && l.serialCheck === "out" ? (
                        <>
                          {ANSWER_LABEL.na}
                          <div className="font-normal">S/N {l.serial} outside the affected range · pre-filled</div>
                        </>
                      ) : form && (l.state === "not-assessed" || l.state === "reassess") ? (
                        <>
                          {l.state === "reassess" && a && <div>Re-assess (was {ANSWER_LABEL[a.status]})</div>}
                          <Ticks choices={["N/A", "Open", "In AMP", "Complied", ...(l.item.kind === "SB" ? ["Not adopted"] : [])]} />
                        </>
                      ) : (
                        <>
                          {a ? ANSWER_LABEL[a.status] : LINE_STATE_LABEL[l.state]}
                          {l.state === "reassess" && <div className="font-normal">(re-assess: revised)</div>}
                        </>
                      )}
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
    </>
  );
}

// Boxes to tick by hand. `stacked` puts each choice on its own line (the AMP
// review form's Part A); otherwise they flow side by side and wrap.
export function Ticks({ choices, stacked = false }: { choices: string[]; stacked?: boolean }) {
  return (
    <div
      className={
        stacked ? "flex flex-col items-start gap-y-0.5 font-normal" : "flex flex-wrap gap-x-2 gap-y-0.5 font-normal"
      }
    >
      {choices.map((c) => (
        <span key={c} className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="inline-block h-2.5 w-2.5 border border-black" />
          {c}
        </span>
      ))}
    </div>
  );
}

// ── Review and approval page ─────────────────────────────────────────────

function ApprovalPage({
  reg,
  groups,
  stamp,
  total,
  signOff,
}: {
  reg: FleetRegisterEntry;
  groups: LineGroup[];
  stamp: string;
  total: number;
  signOff: SignOff;
}) {
  const counts = new Map<LineState, number>();
  for (const g of groups) for (const l of g.lines) counts.set(l.state, (counts.get(l.state) ?? 0) + 1);
  const unsettled = STATE_ORDER.filter(needsAttention).reduce((n, s) => n + (counts.get(s) ?? 0), 0);
  const purpose = REVIEW_PURPOSES.find((p) => p.value === signOff.purpose) ?? REVIEW_PURPOSES[0];
  const reviewDate = formatDoneDate(signOff.reviewDate);
  const aircraft = [
    reg.tailNumber,
    [reg.manufacturer, reg.model].filter(Boolean).join(" "),
    reg.msn && `MSN ${reg.msn}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="[break-before:page]">
      <div className="flex items-end justify-between border-b-2 border-black pb-2">
        <div>
          <div className="text-[9px] font-bold uppercase tracking-spec">AD/SB status report · review and approval</div>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-2xl font-bold tracking-stamp">{reg.tailNumber}</span>
            <span className="text-sm">{purpose.label}</span>
          </div>
        </div>
        <div className="text-right text-[10px] leading-tight">
          Snapshot <span className="font-mono font-bold">{stamp}</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-[8rem_1fr] gap-x-4 gap-y-1 text-[11px]">
        <span className="font-semibold">Aircraft</span>
        <span>{aircraft}</span>
        <span className="font-semibold">Report</span>
        <span>
          AD/SB status report · snapshot <span className="font-mono">{stamp}</span> · {total} line
          {total === 1 ? "" : "s"} on the preceding pages
        </span>
        <span className="font-semibold">Purpose</span>
        <span>{purpose.label}</span>
        <span className="font-semibold">Review date</span>
        <span className="font-mono">{reviewDate || <Blank className="w-32" />}</span>
      </div>

      <p className="mt-4 max-w-[52rem] text-[11.5px] leading-relaxed">
        The AD/SB status of {reg.tailNumber} set out on the preceding pages of this report has been reviewed on{" "}
        {reviewDate ? <span className="font-mono">{reviewDate}</span> : <Blank className="w-28" />} in connection
        with {purpose.sentence}. The report lists every AD/SB in force in the library that reaches the aircraft or
        one of its installed components, with its disposition.
      </p>

      <div className="mt-4">
        <div className="text-[9px] font-bold uppercase tracking-spec">Dispositions</div>
        <div className="mt-1 flex border border-black/60 text-[10px]">
          {STATE_ORDER.map((s) => (
            <div key={s} className="flex-1 border-r border-black/30 px-2 py-1">
              <div>{LINE_STATE_LABEL[s]}</div>
              <div className="font-mono text-[13px] font-bold">{counts.get(s) ?? 0}</div>
            </div>
          ))}
          <div className="flex-1 bg-black/[0.06] px-2 py-1">
            <div className="font-semibold">Total</div>
            <div className="font-mono text-[13px] font-bold">{total}</div>
          </div>
        </div>
        <p className="mt-1.5 text-[10.5px]">
          {unsettled === 0 ? (
            "Every line is assessed and none is open."
          ) : (
            <span className="font-semibold">
              {unsettled} line{unsettled === 1 ? " is" : "s are"} open or awaiting assessment (not assessed,
              re-assess or open) — listed in the report as {unsettled === 1 ? "it stands" : "they stand"}.
            </span>
          )}
        </p>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-12">
        <SignatureBlock heading="Reviewed by" name={signOff.reviewedBy} role={signOff.reviewedRole} />
        <SignatureBlock heading="Verified and approved by" name={signOff.approvedBy} role={signOff.approvedRole} />
      </div>

      <div className="mt-6 [break-inside:avoid]">
        <div className="text-[9px] font-bold uppercase tracking-spec">Remarks / findings</div>
        <div className="mt-1 border border-black/60 px-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-7 border-b border-black/25 last:border-b-0" />
          ))}
        </div>
      </div>

      <p className="mt-3 text-[9px]">
        This page is the last page of the AD/SB status report named in the page footer and belongs with it.
      </p>
    </section>
  );
}

export function SignatureBlock({ heading, name, role }: { heading: string; name: string; role: string }) {
  return (
    <div className="[break-inside:avoid]">
      <div className="border-b border-black pb-0.5 text-[10px] font-bold uppercase tracking-spec">{heading}</div>
      <div className="mt-2 grid grid-cols-[5.5rem_1fr] items-end gap-x-3 gap-y-3 text-[11px]">
        <span className="font-semibold">Name</span>
        {name.trim() ? <span>{name.trim()}</span> : <Blank />}
        <span className="font-semibold">Role</span>
        {role.trim() ? <span>{role.trim()}</span> : <Blank />}
        <span className="font-semibold">Signature</span>
        <Blank className="h-10" />
        <span className="font-semibold">Date</span>
        <Blank className="h-6" />
      </div>
    </div>
  );
}

// A line to write on.
export function Blank({ className }: { className?: string }) {
  return <span className={cn("inline-block h-4 min-w-[6rem] border-b border-black align-bottom", className)} />;
}
