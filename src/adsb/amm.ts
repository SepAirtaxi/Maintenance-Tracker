import type { Timestamp } from "firebase/firestore";
import { checkSerial, matchDesignation, naturalCompare, normaliseDesignation, parseSerialRanges, type SerialCheck } from "./matching";
import type { AdsbItem, AdsbKind, FleetRegisterEntry, NaReason } from "./types";

// AMM Chapter 4 & 5 limits — the airframe's "AMM master" the AMP is weighed
// against at the yearly AMP review (SEP, 2026-12-17; docs/compliance.md).
//
//  · A manual (`ammManuals`) is one maintenance manual — P/N, the models it
//    covers, and the revision it stands at, with a record of each revision
//    imported.
//  · Its rows (`ammItems`) are the scheduled inspections and limits in the
//    AMM's own wording, one row per inspection, never every step of it.
//  · An answer (`ammAnswers`) is where a row stands on one aircraft — in the
//    AMP, not applicable (with the reason) or open — with the last time it
//    was done, entered while doing the AMP review. Nothing here ever works
//    out a next due date or turns anything overdue (SEP's decision).

export type AmmManual = {
  id: string;
  title: string;
  partNumber: string;
  models: string[]; // type designations it covers, matched like AD/SB affected types
  revision: string; // short label, e.g. "Ch 04 R18 + TR018-04 · Ch 05 R19 + TR015-05"
  details: { label: string; value: string }[]; // the Manual sheet as it stands
  history: ManualRevision[];
  createdAt: Timestamp | null;
  createdBy: string;
  updatedAt: Timestamp | null;
  updatedBy: string;
};

export type ManualRevision = {
  revision: string;
  at: Timestamp;
  by: string;
  added: number;
  changed: number; // changed in substance → their answers to re-assess
  updated: number; // details only (reference, page date, remarks …)
  removed: number;
};

export type AmmItemStatus = "in-force" | "removed";

// Fields whose change alters what the row asks for — a change sends the
// row's answers to Re-assess. The others (where it sits in the manual, page
// date, remarks …) are updated quietly.
export const SUBSTANCE_FIELDS = [
  "item",
  "limit",
  "hours",
  "months",
  "other",
  "tolerance",
  "applies",
  "serialRanges",
] as const;

export const DETAIL_FIELDS = ["group", "ch", "ref", "ata", "kind", "pageDate", "links", "remarks"] as const;

export type AmmRowContent = {
  key: string; // the row's identity across revisions
  group: string;
  ch: string;
  ref: string;
  ata: string;
  item: string; // AMM wording
  limit: string; // the limit as the AMM writes it
  hours: number | null;
  months: number | null;
  other: string;
  tolerance: string;
  applies: string; // what makes it apply, in words (P/N, option, if installed …)
  serialRanges: string; // one range per line, as the AD/SB records
  kind: string;
  pageDate: string;
  links: string; // "SB Daher 10-081-57" …
  remarks: string;
};

export type AmmItem = AmmRowContent & {
  id: string;
  manualId: string;
  order: number;
  status: AmmItemStatus;
  version: number; // bumped on each change in substance
  revision: string; // the manual revision the row last changed in
  removedIn: string;
  updatedAt: Timestamp | null;
  updatedBy: string;
};

export type AmmStatus = "amp" | "na" | "open";

export type AmmAnswerVersion = {
  status: AmmStatus;
  reason: NaReason | null;
  note: string;
  lastDate: string;
  lastTtaf: number | null;
  wo: string;
  itemVersion: number;
  revision: string;
  by: string;
  at: Timestamp;
};

export type AmmAnswer = {
  id: string; // `${itemId}__${tail}`
  itemId: string;
  manualId: string;
  tail: string;
  status: AmmStatus;
  reason: NaReason | null;
  note: string;
  lastDate: string; // YYYY-MM-DD — last done, from the maintenance history
  lastTtaf: number | null; // minutes
  wo: string;
  itemVersion: number;
  revision: string;
  by: string;
  at: Timestamp | null;
  history: AmmAnswerVersion[];
};

export const AMM_STATUS_LABEL: Record<AmmStatus, string> = {
  amp: "Active in AMP",
  na: "Not applicable",
  open: "Open",
};

export const AMM_STATUS_HELP: Record<AmmStatus, string> = {
  amp: "The AMP carries this at the AMM's limit, or a stricter one.",
  na: "Doesn't apply to this aircraft — give the reason.",
  open: "Applies, but the AMP doesn't carry it as the AMM asks — to put right in the AMP.",
};

export const AMM_NA_REASONS: NaReason[] = ["sn-range", "not-fitted", "pn", "model", "other"];

export type AmmState = "not-assessed" | "reassess" | AmmStatus;

export const ammAnswerId = (itemId: string, tail: string) => `${itemId}__${tail}`;

export function ammState(item: AmmItem, a: AmmAnswer | undefined): AmmState {
  if (!a) return "not-assessed";
  if (a.itemVersion !== item.version) return "reassess";
  return a.status;
}

export type AmmLine = {
  key: string; // = answer id
  item: AmmItem;
  manual: AmmManual;
  tail: string;
  serial: string; // MSN
  serialCheck: SerialCheck;
  answer: AmmAnswer | undefined;
  state: AmmState;
  // The MSN is outside every S/N range the row gives — it can't apply. Shown
  // pre-filled as N/A; a person confirms it (SEP, 2026-12-17).
  certainNa: boolean;
};

// The manuals that cover an aircraft's model.
export function manualsFor(reg: FleetRegisterEntry, manuals: AmmManual[]): AmmManual[] {
  if (!reg.model) return [];
  return manuals.filter((m) => matchDesignation(m.models, [reg.model]) !== null);
}

export function needsStance(state: AmmState): boolean {
  return state === "not-assessed" || state === "reassess";
}

// Every in-force row of the manuals covering this aircraft, in manual order.
export function ammLinesForTail(
  reg: FleetRegisterEntry,
  manuals: AmmManual[],
  itemsByManual: Map<string, AmmItem[]>,
  answers: Map<string, AmmAnswer>,
): AmmLine[] {
  const out: AmmLine[] = [];
  for (const manual of manualsFor(reg, manuals)) {
    for (const item of itemsByManual.get(manual.id) ?? []) {
      if (item.status !== "in-force") continue;
      const key = ammAnswerId(item.id, reg.tailNumber);
      const answer = answers.get(key);
      const state = ammState(item, answer);
      const serialCheck = checkSerial(reg.msn, parseSerialRanges(item.serialRanges));
      out.push({
        key,
        item,
        manual,
        tail: reg.tailNumber,
        serial: reg.msn,
        serialCheck,
        answer,
        state,
        certainNa: serialCheck === "out" && needsStance(state),
      });
    }
  }
  return out;
}

export type AmmGroup = { key: string; manual: AmmManual; title: string; lines: AmmLine[] };

// Lines grouped per manual and section, in the order the sheet gave them.
export function groupAmmLines(lines: AmmLine[]): AmmGroup[] {
  const groups = new Map<string, AmmGroup>();
  for (const l of lines) {
    const key = `${l.manual.id}::${l.item.group}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, manual: l.manual, title: l.item.group || "Limits", lines: [] };
      groups.set(key, g);
    }
    g.lines.push(l);
  }
  return [...groups.values()];
}

export function compareAmmItems(a: AmmItem, b: AmmItem): number {
  return a.order - b.order || naturalCompare(a.ref, b.ref);
}

// "1 to 1648 · 1657 · 1665"
export function serialRangesText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" · ");
}

// The AD/SB records a row's link text names ("SB Daher 10-081-57; AD …"),
// found in the AD/SB library by kind and number. Parts that match no record
// are handed back as text.
export function resolveAmmLinks(
  text: string,
  items: AdsbItem[],
): { text: string; items: AdsbItem[] }[] {
  return text
    .split(/[;,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/\b(AD|SB)\b\s*(?:[A-Za-z][A-Za-z.]*\s+)?([0-9][\w\-/.]*)/i);
      if (!m) return { text: part, items: [] };
      const kind = m[1].toUpperCase() as AdsbKind;
      const num = normaliseDesignation(m[2]);
      const found = items.filter((i) => i.kind === kind && normaliseDesignation(i.number) === num);
      return { text: part, items: found };
    });
}
