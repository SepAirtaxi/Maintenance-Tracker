import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { format } from "date-fns";
import { formatDate } from "@/lib/format";
import { LINE_STATE_LABEL, NA_REASON_LABEL } from "@/adsb/labels";
import { formatDoneDate, formatDoneTtaf } from "@/adsb/compliance";
import { needsAttention, type LineState } from "@/adsb/matching";
import type { FleetRegisterEntry } from "@/adsb/types";
import {
  AMM_STATUS_LABEL,
  needsStance,
  serialRangesText,
  type AmmGroup,
  type AmmLine,
  type AmmManual,
  type AmmState,
} from "@/adsb/amm";
import type { LineGroup } from "./AircraftPanel";
import type { LineView } from "./useAdsbData";
import { AdsbSections, Blank, SignatureBlock, Ticks, cssString } from "./AdsbPrint";
import { STATE_ORDER } from "./StatusChip";

// Print-only AMP review form for one aircraft (SEP, 2026-12-17): everything
// the AMP is weighed against in one document — Part A, the AMM Chapter 4 & 5
// limits of the airframe; Part B, every AD/SB in force that reaches the
// aircraft or one of its installed components. Every line needs a stance,
// N/A included: a line without one prints boxes to tick, and a line that
// can't apply (the MSN is outside the S/N range it gives) prints N/A
// pre-filled. Last done is the review record from the maintenance history;
// next due stays in AMS.
//
// Same print set-up as the AD/SB status report (index.css, .adsb-print and
// @page adsb-report): headings repeat on every sheet a section runs onto,
// rows don't split, and the footer names tail, MSN and snapshot with
// "Page N of N". With a sign-off it ends on the review and approval page —
// nothing about it is stored, the signed paper is the record.

export type AmpSignOff = {
  ampRef: string; // the AMP reviewed (reference and revision), "" = by hand
  reviewDate: string; // YYYY-MM-DD, "" = by hand
  reviewedBy: string;
  reviewedRole: string;
  approvedBy: string;
  approvedRole: string;
};

type Props = {
  reg: FleetRegisterEntry;
  ammGroups: AmmGroup[];
  manuals: AmmManual[];
  adsbGroups: LineGroup[];
  adsbTracked: boolean;
  snapshot: Date;
  preparedBy: string;
  signOff: AmpSignOff | null;
};

export default function AmpReviewPrint(props: Props) {
  return createPortal(
    <div className="adsb-print hidden bg-white text-black print:block">
      <AmpReviewForm {...props} />
    </div>,
    document.body,
  );
}

const AMM_COLS = 9;

const AMM_ORDER: AmmState[] = ["not-assessed", "reassess", "open", "amp", "na"];

export function AmpReviewForm({ reg, ammGroups, manuals, adsbGroups, adsbTracked, snapshot, preparedBy, signOff }: Props) {
  const ammTotal = ammGroups.reduce((n, g) => n + g.lines.length, 0);
  const adsbTotal = adsbGroups.reduce((n, g) => n + g.lines.length, 0);
  const stamp = format(snapshot, "dd.MM.yyyy HH:mm");
  const footer = [
    "AMP review form",
    reg.tailNumber,
    reg.msn && `MSN ${reg.msn}`,
    `snapshot ${stamp}`,
    `${ammTotal} AMM + ${adsbTotal} AD/SB lines`,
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
          <div className="text-[9px] font-bold uppercase tracking-spec">AMP review form</div>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-2xl font-bold tracking-stamp">{reg.tailNumber}</span>
            <span className="text-sm">
              {[reg.manufacturer, reg.model].filter(Boolean).join(" ")}
              {reg.msn && (
                <>
                  {" "}
                  · MSN <span className="font-mono">{reg.msn}</span>
                </>
              )}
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
            {ammTotal} AMM rows · {adsbTotal} AD/SB lines
            {signOff && <> · with review and approval page</>}
          </div>
        </div>
      </div>
      <p className="mt-1.5 text-[9px] leading-snug">
        Everything the Aircraft Maintenance Programme is weighed against for this aircraft: Part A, the AMM Chapter 4 & 5
        limits of the airframe; Part B, every AD/SB in force that reaches the aircraft or one of its installed components.
        Every line needs a stance — active in the AMP, not applicable with the reason, or open (the AMP needs changing). A
        line without one has boxes to tick; one that can't apply because the MSN is outside the S/N range it gives is
        pre-filled N/A. Last done is from the maintenance history, for the review record; next due stays in AMS.
      </p>

      {/* Part A */}
      <PartHeading letter="A" title="AMM Chapter 4 & 5 limits">
        {manuals.length
          ? manuals.map((m) => (
              <span key={m.id} className="block">
                {m.title} · P/N <span className="font-mono">{m.partNumber}</span> · revision{" "}
                <span className="font-mono">{m.revision}</span>
              </span>
            ))
          : "No maintenance manual in the library covers this model yet."}
      </PartHeading>
      {ammGroups.map((g) => (
        <AmmTable key={g.key} group={g} />
      ))}

      {/* Part B */}
      <PartHeading letter="B" title="ADs and SBs" breakBefore>
        {adsbTracked
          ? "Every AD/SB in force in the library that reaches the aircraft or one of its installed components. Superseded and cancelled records are not listed."
          : "AD/SB tracking is off for this aircraft — its ADs/SBs are not part of this form."}
      </PartHeading>
      {adsbTracked && <AdsbSections groups={adsbGroups} form />}
      {adsbTracked && adsbGroups.length === 0 && <p className="mt-2 text-[10px]">No AD/SB record reaches this aircraft.</p>}

      {signOff && (
        <ApprovalPage
          reg={reg}
          manuals={manuals}
          ammLines={ammGroups.flatMap((g) => g.lines)}
          adsbLines={adsbGroups.flatMap((g) => g.lines)}
          adsbTracked={adsbTracked}
          stamp={stamp}
          signOff={signOff}
        />
      )}
    </>
  );
}

function PartHeading({
  letter,
  title,
  children,
  breakBefore,
}: {
  letter: string;
  title: string;
  children: ReactNode;
  breakBefore?: boolean;
}) {
  return (
    <div className={breakBefore ? "mt-5 [break-after:avoid] [break-before:page]" : "mt-4 [break-after:avoid]"}>
      <div className="flex items-baseline gap-2 border-b-2 border-black pb-0.5">
        <span className="text-[9px] font-bold uppercase tracking-spec">Part {letter}</span>
        <span className="text-[13px] font-bold">{title}</span>
      </div>
      <div className="mt-1 text-[9.5px] leading-snug">{children}</div>
    </div>
  );
}

function AmmTable({ group: g }: { group: AmmGroup }) {
  return (
    <section className="mt-3">
      <table className="w-full border-collapse text-[9.5px] leading-snug">
        <thead className="[break-after:avoid] [break-inside:avoid]">
          <tr>
            <th colSpan={AMM_COLS} className="pt-1 text-left font-normal">
              <div className="flex items-baseline gap-2 border-b border-black/60 pb-0.5">
                <span className="text-[11px] font-bold uppercase tracking-spec">{g.title}</span>
                <span className="ml-auto text-[9px]">
                  {g.lines.length} row{g.lines.length === 1 ? "" : "s"}
                </span>
              </div>
            </th>
          </tr>
          <tr className="text-left">
            <th className="w-[10%] py-0.5 pr-2 font-semibold">AMM reference</th>
            <th className="w-[23%] py-0.5 pr-2 font-semibold">Item (AMM wording)</th>
            <th className="w-[15%] py-0.5 pr-2 font-semibold">Limit</th>
            <th className="w-[13%] py-0.5 pr-2 font-semibold">Applies when</th>
            <th className="w-[7%] py-0.5 pr-2 font-semibold">Stance</th>
            <th className="w-[6.5%] py-0.5 pr-2 font-semibold">Last done</th>
            <th className="w-[6%] py-0.5 pr-2 font-semibold">TTAF</th>
            <th className="w-[6%] py-0.5 pr-2 font-semibold">WO</th>
            <th className="py-0.5 font-semibold">Note · answered</th>
          </tr>
        </thead>
        <tbody>
          {g.lines.map((l) => (
            <AmmRow key={l.key} line={l} />
          ))}
        </tbody>
      </table>
    </section>
  );
}

function AmmRow({ line: l }: { line: AmmLine }) {
  const a = l.answer;
  const i = l.item;
  const open = needsStance(l.state);
  const amp = !open && a?.status === "amp";
  const reason = !open && a?.status === "na" && a.reason && a.reason !== "other" ? NA_REASON_LABEL[a.reason] : "";
  const note = [reason, !open ? a?.note : ""].filter(Boolean).join(" — ");
  return (
    <tr className="border-t border-black/15 align-top [break-inside:avoid]">
      <td className="py-0.5 pr-2 font-mono">
        {i.ref}
        {i.ata && <div className="font-sans">ATA {i.ata}</div>}
      </td>
      <td className="py-0.5 pr-2">{i.item}</td>
      <td className="py-0.5 pr-2">
        {i.limit}
        {i.tolerance && <div className="text-black/70">Tolerance {i.tolerance}</div>}
      </td>
      <td className="py-0.5 pr-2">
        {i.applies}
        {i.serialRanges && <div className="font-mono text-[9px]">S/N {serialRangesText(i.serialRanges)}</div>}
        {!i.applies && !i.serialRanges && "—"}
      </td>
      <td className="py-0.5 pr-2 font-semibold">
        {l.certainNa ? (
          <>
            {AMM_STATUS_LABEL.na}
            <div className="font-normal">MSN {l.serial} outside the S/N range · pre-filled</div>
          </>
        ) : open ? (
          <>
            {l.state === "reassess" && a && <div>Re-assess (was {AMM_STATUS_LABEL[a.status]})</div>}
            <Ticks stacked choices={["In AMP", "N/A", "Open"]} />
          </>
        ) : (
          a && AMM_STATUS_LABEL[a.status]
        )}
      </td>
      <td className="py-0.5 pr-2 font-mono">{amp ? formatDoneDate(a.lastDate) || "—" : ""}</td>
      <td className="py-0.5 pr-2 font-mono">{amp ? formatDoneTtaf(a.lastTtaf) || "—" : ""}</td>
      <td className="py-0.5 pr-2 font-mono">{amp ? a.wo || "—" : ""}</td>
      <td className="py-0.5">
        {note && <div>{note}</div>}
        {a && !open && (
          <div className="font-mono text-[9px] text-black/70">
            {a.by} {formatDate(a.at)}
          </div>
        )}
      </td>
    </tr>
  );
}

// ── Review and approval page ─────────────────────────────────────────────

function ApprovalPage({
  reg,
  manuals,
  ammLines,
  adsbLines,
  adsbTracked,
  stamp,
  signOff,
}: {
  reg: FleetRegisterEntry;
  manuals: AmmManual[];
  ammLines: AmmLine[];
  adsbLines: LineView[];
  adsbTracked: boolean;
  stamp: string;
  signOff: AmpSignOff;
}) {
  const ammCounts = new Map<AmmState, number>();
  for (const l of ammLines) ammCounts.set(l.state, (ammCounts.get(l.state) ?? 0) + 1);
  const adsbCounts = new Map<LineState, number>();
  for (const l of adsbLines) adsbCounts.set(l.state, (adsbCounts.get(l.state) ?? 0) + 1);
  // Lines printed N/A pre-filled: the MSN / S/N is outside the range given.
  const adsbCertain = (l: LineView) => l.state === "not-assessed" && l.serialCheck === "out";
  const ammOpen = ammLines.filter((l) => needsAttention(l.state) && !l.certainNa).length;
  const adsbOpen = adsbLines.filter((l) => needsAttention(l.state) && !adsbCertain(l)).length;
  const prefilled = ammLines.filter((l) => l.certainNa).length + adsbLines.filter(adsbCertain).length;
  const reviewDate = formatDoneDate(signOff.reviewDate);
  const ampRef = signOff.ampRef.trim();
  const aircraft = [reg.tailNumber, [reg.manufacturer, reg.model].filter(Boolean).join(" "), reg.msn && `MSN ${reg.msn}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="[break-before:page]">
      <div className="flex items-end justify-between border-b-2 border-black pb-2">
        <div>
          <div className="text-[9px] font-bold uppercase tracking-spec">AMP review form · review and approval</div>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-2xl font-bold tracking-stamp">{reg.tailNumber}</span>
            <span className="text-sm">AMP review</span>
          </div>
        </div>
        <div className="text-right text-[10px] leading-tight">
          Snapshot <span className="font-mono font-bold">{stamp}</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-[9rem_1fr] gap-x-4 gap-y-1 text-[11px]">
        <span className="font-semibold">Aircraft</span>
        <span>{aircraft}</span>
        <span className="font-semibold">AMP reviewed</span>
        <span>{ampRef || <Blank className="w-72" />}</span>
        <span className="font-semibold">Against</span>
        <span>
          {manuals.map((m) => (
            <span key={m.id} className="block">
              {m.title} · P/N <span className="font-mono">{m.partNumber}</span> · revision{" "}
              <span className="font-mono">{m.revision}</span> (Chapter 4 & 5)
            </span>
          ))}
          {adsbTracked && <span className="block">ADs and SBs in force in the AD/SB library ({adsbLines.length} lines)</span>}
        </span>
        <span className="font-semibold">Review date</span>
        <span className="font-mono">{reviewDate || <Blank className="w-32" />}</span>
      </div>

      <p className="mt-4 max-w-[56rem] text-[11.5px] leading-relaxed">
        The Aircraft Maintenance Programme of {reg.tailNumber}
        {ampRef && <> ({ampRef})</>} has been reviewed on{" "}
        {reviewDate ? <span className="font-mono">{reviewDate}</span> : <Blank className="w-28" />} against the AMM
        Chapter 4 & 5 limits {adsbTracked && "and the ADs/SBs "}set out on the preceding pages of this form. Each line
        carries its stance: active in the AMP, not applicable with the reason, or open — an open line is a change the AMP
        needs, listed under remarks / findings.
      </p>

      <div className="mt-4 space-y-3">
        <Tally
          title="Part A · AMM Chapter 4 & 5"
          cells={AMM_ORDER.map((s) => ({ label: LINE_STATE_LABEL[s], n: ammCounts.get(s) ?? 0 }))}
          total={ammLines.length}
        />
        {adsbTracked && (
          <Tally
            title="Part B · ADs and SBs"
            cells={STATE_ORDER.map((s) => ({ label: LINE_STATE_LABEL[s], n: adsbCounts.get(s) ?? 0 }))}
            total={adsbLines.length}
          />
        )}
        <p className="text-[10.5px]">
          {ammOpen + adsbOpen === 0 && prefilled === 0 ? (
            "Every line has a stance and none is open."
          ) : (
            <span className="font-semibold">
              {[
                ammOpen + adsbOpen > 0 &&
                  `${ammOpen + adsbOpen} line${ammOpen + adsbOpen === 1 ? " is" : "s are"} without a stance or open — marked on the form by hand`,
                prefilled > 0 &&
                  `${prefilled} line${prefilled === 1 ? " is" : "s are"} pre-filled N/A (S/N outside the range given) — to confirm`,
              ]
                .filter(Boolean)
                .join("; ")}
              .
            </span>
          )}
        </p>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-12">
        <SignatureBlock heading="Reviewed by" name={signOff.reviewedBy} role={signOff.reviewedRole} />
        <SignatureBlock heading="Verified and approved by" name={signOff.approvedBy} role={signOff.approvedRole} />
      </div>

      <div className="mt-6 [break-inside:avoid]">
        <div className="text-[9px] font-bold uppercase tracking-spec">Remarks / findings — changes the AMP needs</div>
        <div className="mt-1 border border-black/60 px-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-7 border-b border-black/25 last:border-b-0" />
          ))}
        </div>
      </div>

      <p className="mt-3 text-[9px]">
        This page is the last page of the AMP review form named in the page footer and belongs with it.
      </p>
    </section>
  );
}

function Tally({ title, cells, total }: { title: string; cells: { label: string; n: number }[]; total: number }) {
  return (
    <div>
      <div className="text-[9px] font-bold uppercase tracking-spec">{title}</div>
      <div className="mt-1 flex border border-black/60 text-[10px]">
        {cells.map((c) => (
          <div key={c.label} className="flex-1 border-r border-black/30 px-2 py-1">
            <div>{c.label}</div>
            <div className="font-mono text-[13px] font-bold">{c.n}</div>
          </div>
        ))}
        <div className="flex-1 bg-black/[0.06] px-2 py-1">
          <div className="font-semibold">Total</div>
          <div className="font-mono text-[13px] font-bold">{total}</div>
        </div>
      </div>
    </div>
  );
}
