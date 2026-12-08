import type {
  ActionType,
  AdAuthority,
  AdsbItem,
  AdsbKind,
  AnswerStatus,
  Assessment,
  ComplianceDetails,
  ItemStatus,
  LinkRel,
  NaReason,
  TargetCategory,
} from "./types";
import type { AnswerInput, ItemInput } from "@/services/adsb";
import {
  ACTION_TYPE_LABEL,
  ANSWER_LABEL,
  AUTHORITIES,
  CATEGORY_LABEL,
  ITEM_STATUS_LABEL,
  NA_REASON_LABEL,
} from "./labels";
import {
  computeLines,
  matchDesignation,
  normaliseDesignation,
  type FleetContext,
  type Line,
} from "./matching";
import { cellText, loadExcel } from "./fleetSheet";
import { formatDoneDate, formatDoneTtaf, fromLegacyRef, hasCompliance } from "./compliance";
import { parseTtafInput } from "@/lib/time";

// ── Record import sheet ─────────────────────────────────────────────────
// Library records are seeded from an Excel sheet with one row per record
// (one row per action of an AD/SB), in the columns below. The sheet is
// prepared and checked outside the app (e.g. from an aircraft's AMS export);
// the import only reads it. A row whose record is already in the library is
// never imported twice — it can only add links the library doesn't have yet.
//
// The same workbook may carry an "Answers" sheet: one answer per line (an
// aircraft's compliance history, e.g. from AMS). The person importing gives
// those answers — they are stamped with their initials — and a line that
// already has an answer keeps it.
//
// Links are written on the row they start from, naming the other record the
// way the "Record" column does: kind, authority/issuer, number and part —
// e.g. "AD EASA 2018-0030 (1)" or "SB Daher 10-081-57". Spacing, dots and
// hyphens don't matter; the authority/issuer may be left out when the number
// alone is unique.
//
// Enrolling the next aircraft runs its own sheet through the same import:
// records already in the library can gain links and affected types (so they
// reach the new aircraft's models) — never lose any — and a document link
// where they have none. "none" in the Document link column removes a
// record's link (for one that no longer opens). Nothing else on them
// changes.

export const RECORD_COLUMNS = [
  { key: "record", header: "Record", width: 30 }, // for reading; not imported
  { key: "kind", header: "Kind", width: 6 },
  { key: "authority", header: "Authority", width: 10 },
  { key: "issuer", header: "Issuer", width: 14 },
  { key: "number", header: "Number", width: 16 },
  { key: "revision", header: "Revision", width: 9 },
  { key: "part", header: "Part", width: 10 },
  { key: "actionType", header: "Action type", width: 12 },
  { key: "timing", header: "Compliance time", width: 22 },
  { key: "summary", header: "Corrective action", width: 40 },
  { key: "subject", header: "Subject", width: 44 },
  { key: "ata", header: "ATA", width: 5 },
  { key: "issueDate", header: "Issue date", width: 11 },
  { key: "effectiveDate", header: "Effective date", width: 11 },
  { key: "status", header: "Status", width: 11 },
  { key: "category", header: "Written against", width: 11 },
  { key: "affectedTypes", header: "Affected types", width: 22 },
  { key: "serialRanges", header: "S/N ranges", width: 18 },
  { key: "conditions", header: "Other conditions", width: 30 },
  { key: "applicabilityText", header: "Applicability as written", width: 40 },
  { key: "url", header: "Document link", width: 30 },
  { key: "remarks", header: "Remarks", width: 40 },
  { key: "part_of", header: "Same AD/SB as", width: 24 },
  { key: "callsUp", header: "Calls up", width: 24 },
  { key: "terminates", header: "Terminates", width: 24 },
  { key: "supersedes", header: "Supersedes", width: 24 },
  { key: "related", header: "Related to", width: 24 },
  { key: "review", header: "Notes for review", width: 50 }, // not imported
] as const;

type ColKey = (typeof RECORD_COLUMNS)[number]["key"];

const LINK_COLUMNS: { key: ColKey; rel: LinkRel; label: string }[] = [
  { key: "part_of", rel: "part", label: "Same AD/SB as" },
  { key: "callsUp", rel: "callsUp", label: "Calls up" },
  { key: "terminates", rel: "terminates", label: "Terminates" },
  { key: "supersedes", rel: "supersedes", label: "Supersedes" },
  { key: "related", rel: "related", label: "Related to" },
];

// ── Identity ─────────────────────────────────────────────────────────────

type IdentityFields = {
  kind: AdsbKind;
  number: string;
  part: string;
  authority: AdAuthority | null;
  issuer: string;
};

const sourceOf = (x: IdentityFields) => (x.kind === "AD" ? (x.authority ?? "") : x.issuer);

// "AD EASA 2018-0030 (1)" — how a record is named in the sheet's link cells.
export function recordKey(x: IdentityFields): string {
  return [x.kind, sourceOf(x), x.number, x.part].map((s) => s.trim()).filter(Boolean).join(" ");
}

const norm = (s: string) => normaliseDesignation(s);
const fullId = (x: IdentityFields) => norm(recordKey(x));
// Same, without the authority/issuer — a fallback for hand-written links.
const shortId = (x: IdentityFields) => norm([x.kind, x.number, x.part].join(" "));

// ── Reading ──────────────────────────────────────────────────────────────

export type RecordSheetRow = { rowNo: number; cells: Partial<Record<ColKey, string>>; dates: Partial<Record<ColKey, string>> };

const normHeader = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

function isoDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    // Excel stores dates without a zone; exceljs hands them over as UTC.
    return v.toISOString().slice(0, 10);
  }
  return null;
}

type Worksheet = import("exceljs").Worksheet;

const sheetNamed = (wb: import("exceljs").Workbook, name: string) =>
  wb.worksheets.find((w) => w.name.trim().toLowerCase() === name.toLowerCase());

export type ImportWorkbook = { records: RecordSheetRow[]; answers: AnswerSheetRow[] };

// Records come from the sheet named "Records" (or the first sheet); answers,
// if any, from the sheet named "Answers".
export async function readImportWorkbook(file: File): Promise<ImportWorkbook> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const recordsWs = sheetNamed(wb, "Records") ?? wb.worksheets[0];
  if (!recordsWs) throw new Error("The workbook has no sheets.");
  const answersWs = sheetNamed(wb, "Answers");
  return {
    records: readRecordRows(recordsWs),
    answers: answersWs && answersWs !== recordsWs ? readAnswerRows(answersWs) : [],
  };
}

function readRecordRows(ws: Worksheet): RecordSheetRow[] {

  const byHeader = new Map<string, number>();
  ws.getRow(1).eachCell((cell, n) => byHeader.set(normHeader(cellText(cell.value)), n));
  const idx = new Map<ColKey, number>();
  for (const c of RECORD_COLUMNS) {
    const n = byHeader.get(normHeader(c.header));
    if (n) idx.set(c.key, n);
  }
  for (const need of ["kind", "number", "subject"] as const) {
    if (!idx.has(need)) {
      const h = RECORD_COLUMNS.find((c) => c.key === need)!.header;
      throw new Error(`No "${h}" column found in the first row — is this the record import sheet?`);
    }
  }

  const rows: RecordSheetRow[] = [];
  ws.eachRow((row, rowNo) => {
    if (rowNo === 1) return;
    const cells: RecordSheetRow["cells"] = {};
    const dates: RecordSheetRow["dates"] = {};
    for (const [key, n] of idx) {
      const v = row.getCell(n).value;
      const d = key === "issueDate" || key === "effectiveDate" ? isoDate(v) : null;
      if (d) dates[key] = d;
      // cellText() turns dates into a year (fleet-sheet habit) — dates are
      // taken from `dates` above instead.
      cells[key] = d ?? cellText(v);
    }
    if (!cells.kind && !cells.number && !cells.subject) return; // blank row
    rows.push({ rowNo, cells, dates });
  });
  return rows;
}

// ── Planning ─────────────────────────────────────────────────────────────

export type LinkTarget = { row: number } | { id: string };

export type PlannedLink = {
  rel: LinkRel;
  label: string;
  text: string;
  target: LinkTarget | null;
};

export type RecordPlanRow = {
  rowNo: number;
  key: string;
  input: ItemInput | null;
  existing: AdsbItem | null;
  problems: string[]; // block the row
  notes: string[]; // worth knowing, don't block
  links: PlannedLink[];
  // Existing rows: links and affected types the library record doesn't
  // have yet, and a change to its document link: a link where it has none,
  // or "" to remove it ("none" in the sheet). null = leave it.
  newLinks: PlannedLink[];
  newTypes: string[];
  newUrl: string | null;
};

// "none" in the Document link column: the record has no working link.
const isNoLink = (s: string | undefined) => /^none$/i.test((s ?? "").trim());

const splitList = (s: string | undefined) =>
  (s ?? "")
    .split(/\r?\n|;/)
    .map((x) => x.trim())
    .filter(Boolean);

function pick<T extends string>(
  raw: string,
  options: Record<T, string>,
): T | null {
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  for (const [k, label] of Object.entries(options) as [T, string][]) {
    if (k.toLowerCase() === v || label.toLowerCase() === v) return k;
  }
  return null;
}

function pickAuthority(raw: string): AdAuthority | null {
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  for (const a of AUTHORITIES) {
    if (a.value.toLowerCase() === v || a.label.toLowerCase() === v) return a.value;
  }
  // "DGAC France", "Transport Canada", "SLV Denmark"
  for (const a of AUTHORITIES) {
    if (a.label.toLowerCase().startsWith(v) || v.startsWith(a.value.toLowerCase() + " ")) return a.value;
  }
  return null;
}

function readDate(raw: string, label: string, problems: string[]): string {
  const v = raw.trim();
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const m = v.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  problems.push(`${label} “${v}” isn't a full date (YYYY-MM-DD or DD.MM.YYYY).`);
  return "";
}

function rowToInput(r: RecordSheetRow, problems: string[]): ItemInput | null {
  const c = r.cells;
  const kindRaw = (c.kind ?? "").trim().toUpperCase();
  if (kindRaw !== "AD" && kindRaw !== "SB") {
    problems.push(kindRaw ? `Kind “${c.kind}” — must be AD or SB.` : "Kind is missing (AD or SB).");
    return null;
  }
  const kind = kindRaw as AdsbKind;

  let authority: AdAuthority | null = null;
  if (kind === "AD") {
    authority = pickAuthority(c.authority ?? "");
    if (!authority) {
      problems.push(
        c.authority?.trim()
          ? `Authority “${c.authority}” isn't one of: ${AUTHORITIES.map((a) => a.value).join(", ")}.`
          : "Authority is missing.",
      );
    }
  }
  const issuer = kind === "SB" ? (c.issuer ?? "").trim() : "";
  if (kind === "SB" && !issuer) problems.push("Issuer is missing (the SB's maker, e.g. Daher, Lycoming).");

  const number = (c.number ?? "").trim();
  if (!number) problems.push("Number is missing.");
  const subject = (c.subject ?? "").trim();
  if (!subject) problems.push("Subject is missing.");

  const actionType = c.actionType?.trim()
    ? pick<ActionType>(c.actionType, ACTION_TYPE_LABEL)
    : "one-time";
  if (!actionType) problems.push(`Action type “${c.actionType}” isn't one of: ${Object.values(ACTION_TYPE_LABEL).join(", ")}.`);

  const status = c.status?.trim() ? pick<ItemStatus>(c.status, ITEM_STATUS_LABEL) : "in-force";
  if (!status) problems.push(`Status “${c.status}” isn't one of: ${Object.values(ITEM_STATUS_LABEL).join(", ")}.`);

  const category = pick<TargetCategory>(c.category ?? "", CATEGORY_LABEL);
  if (!category) {
    problems.push(
      c.category?.trim()
        ? `Written against “${c.category}” isn't one of: ${Object.values(CATEGORY_LABEL).join(", ")}.`
        : "Written against is missing (Airframe, Engine, Propeller, Rotor or Appliance).",
    );
  }

  const issueDate = readDate(c.issueDate ?? "", "Issue date", problems);
  const effectiveDate = readDate(c.effectiveDate ?? "", "Effective date", problems);

  if (!actionType || !status || !category) return null;
  return {
    kind,
    number,
    revision: (c.revision ?? "").trim(),
    part: (c.part ?? "").trim(),
    actionType,
    timing: (c.timing ?? "").trim(),
    summary: (c.summary ?? "").trim(),
    authority,
    issuer,
    subject,
    ata: (c.ata ?? "").trim(),
    issueDate,
    effectiveDate,
    status,
    category,
    affectedTypes: splitList(c.affectedTypes),
    serialRanges: splitList(c.serialRanges).join("\n"),
    conditions: splitList(c.conditions),
    applicabilityText: (c.applicabilityText ?? "").trim(),
    url: isNoLink(c.url) ? "" : (c.url ?? "").trim(),
    remarks: (c.remarks ?? "").trim(),
  };
}

const hasStoredLink = (from: AdsbItem | undefined, rel: LinkRel, to: string) =>
  !!from?.links.some((l) => l.rel === rel && l.to === to);

export function planRecordImport(sheet: RecordSheetRow[], library: AdsbItem[]): RecordPlanRow[] {
  const libFull = new Map<string, AdsbItem>();
  const libShort = new Map<string, AdsbItem[]>();
  for (const i of library) {
    const f = fullId(i);
    if (!libFull.has(f)) libFull.set(f, i);
    const s = shortId(i);
    libShort.set(s, [...(libShort.get(s) ?? []), i]);
  }

  // Pass 1 — read each row, find it in the library, catch repeats.
  const plan: RecordPlanRow[] = [];
  const sheetFull = new Map<string, RecordPlanRow>();
  const sheetShort = new Map<string, RecordPlanRow[]>();
  for (const r of sheet) {
    const problems: string[] = [];
    const notes: string[] = [];
    const input = rowToInput(r, problems);
    const row: RecordPlanRow = {
      rowNo: r.rowNo,
      key: input ? recordKey(input) : [r.cells.kind, r.cells.number].filter(Boolean).join(" ") || `Row ${r.rowNo}`,
      input,
      existing: null,
      problems,
      notes,
      links: [],
      newLinks: [],
      newTypes: [],
      newUrl: null,
    };
    if (input && input.number) {
      const f = fullId(input);
      const twin = sheetFull.get(f);
      if (twin) {
        problems.push(`Same record as row ${twin.rowNo} — give the parts different Part labels, or remove one.`);
      } else {
        sheetFull.set(f, row);
        const s = shortId(input);
        sheetShort.set(s, [...(sheetShort.get(s) ?? []), row]);
        const lib = libFull.get(f) ?? null;
        if (!lib) {
          // Same AD/SB number already in the library under another part
          // label (e.g. entered by hand) — likely the same action twice.
          const twins = library.filter(
            (i) =>
              i.kind === input.kind &&
              norm(sourceOf(i)) === norm(sourceOf(input)) &&
              norm(i.number) === norm(input.number),
          );
          if (twins.length) {
            notes.push(
              `The library already has ${twins.map((t) => recordKey(t)).join(", ")} — make sure this isn't the same action under another part label.`,
            );
          }
        }
        if (lib) {
          row.existing = lib;
          const have = new Set(lib.affectedTypes.map(norm));
          // Only types the record doesn't already reach ("O-320-D2A" is
          // covered by "O-320").
          row.newTypes = input.affectedTypes.filter(
            (t) => !have.has(norm(t)) && !matchDesignation(lib.affectedTypes, [t]),
          );
          // A document link only fills an empty one — one already on the
          // record is someone's choice, changed on the record page — unless
          // the sheet says "none" (the record's link no longer opens).
          const libUrl = (lib.url ?? "").trim();
          if (isNoLink(r.cells.url)) {
            if (libUrl) row.newUrl = "";
          } else if (input.url && !libUrl) row.newUrl = input.url;
          else if (input.url && libUrl !== input.url) {
            notes.push(`The record already has a document link (${libUrl}) — the sheet's isn't applied; change it on the record page if it's better.`);
          }
          if (lib.revision !== input.revision) {
            notes.push(
              `The library has ${lib.revision || "the original issue"}, the sheet ${input.revision || "the original issue"} — change the revision on the record page if it's new (that marks its lines Re-assess).`,
            );
          }
        }
      }
    }
    plan.push(row);
  }

  const resolve = (text: string): LinkTarget | null => {
    const n = norm(text);
    const asRow = (row: RecordPlanRow): LinkTarget =>
      row.existing ? { id: row.existing.id } : { row: row.rowNo };
    const sRow = sheetFull.get(n);
    if (sRow) return asRow(sRow);
    const lib = libFull.get(n);
    if (lib) return { id: lib.id };
    // Without the authority/issuer — only when it points at one record.
    const rowsShort = sheetShort.get(n) ?? [];
    const libsShort = (libShort.get(n) ?? []).filter((i) => !rowsShort.some((rr) => rr.existing?.id === i.id));
    if (rowsShort.length + libsShort.length === 1) {
      return rowsShort[0] ? asRow(rowsShort[0]) : { id: libsShort[0].id };
    }
    return null;
  };

  // Pass 2 — links.
  const byRowNo = new Map(plan.map((p) => [p.rowNo, p]));
  const libById = new Map(library.map((i) => [i.id, i]));
  sheet.forEach((r, i) => {
    const row = plan[i];
    if (!row.input) return;
    for (const lc of LINK_COLUMNS) {
      for (const text of splitList(r.cells[lc.key])) {
        const target = resolve(text);
        if (!target) {
          row.problems.push(`${lc.label} “${text}” — no such record in the sheet or the library.`);
          continue;
        }
        const self =
          ("row" in target && target.row === row.rowNo) || ("id" in target && target.id === row.existing?.id);
        if (self) {
          row.problems.push(`${lc.label} “${text}” — points at this row itself.`);
          continue;
        }
        row.links.push({ rel: lc.rel, label: lc.label, text, target });
      }
    }
  });

  // Pass 3 — what each link will do, now that every row's state is known.
  for (const row of plan) {
    for (const l of row.links) {
      const t = l.target!;
      if ("row" in t) {
        const other = byRowNo.get(t.row);
        if (other && other.problems.length) {
          row.notes.push(`${l.label} “${l.text}” is skipped while row ${t.row} has a problem.`);
        }
      }
      if (row.existing && !row.problems.length) {
        const toId = "id" in t ? t.id : null;
        const symmetric = l.rel === "part" || l.rel === "related";
        const already =
          toId !== null &&
          (hasStoredLink(row.existing, l.rel, toId) ||
            (symmetric && hasStoredLink(libById.get(toId), l.rel, row.existing.id)));
        if (!already) row.newLinks.push(l);
      }
    }
  }
  return plan;
}

export type RecordRowState = "new" | "existing" | "problem";

export function rowState(r: RecordPlanRow): RecordRowState {
  if (r.problems.length) return "problem";
  return r.existing ? "existing" : "new";
}

// ── Answers sheet ────────────────────────────────────────────────────────
// One row per answer: which record, which aircraft, and — when the record
// reaches more than one line there (two engines, say) — the S/N of the
// component it is for. The S/N is also checked when given, so an answer
// can't land on the wrong engine or prop.
//
// A Complied answer may carry its work order, date done and the aircraft's
// TTAF then (decimal hours as AMS gives them, or HH:MM). On a line that is
// already answered Complied, details the stored answer lacks are added —
// nothing it already says is changed.

export const ANSWER_COLUMNS = [
  { key: "record", header: "Record", width: 32 },
  { key: "tail", header: "Aircraft", width: 10 },
  { key: "serial", header: "S/N", width: 14 },
  { key: "answer", header: "Answer", width: 15 },
  { key: "reason", header: "Reason", width: 22 },
  { key: "note", header: "Note", width: 70 },
  { key: "wo", header: "Work order", width: 12 },
  { key: "doneDate", header: "Done date", width: 12 },
  { key: "doneTtaf", header: "Done TTAF", width: 11 },
  { key: "ref", header: "Reference", width: 16 },
  { key: "source", header: "Source", width: 30 }, // for reading; not imported
] as const;

type AnswerColKey = (typeof ANSWER_COLUMNS)[number]["key"];

export type AnswerSheetRow = { rowNo: number; cells: Partial<Record<AnswerColKey, string>> };

function readAnswerRows(ws: Worksheet): AnswerSheetRow[] {
  const byHeader = new Map<string, number>();
  ws.getRow(1).eachCell((cell, n) => byHeader.set(normHeader(cellText(cell.value)), n));
  const idx = new Map<AnswerColKey, number>();
  for (const c of ANSWER_COLUMNS) {
    const n = byHeader.get(normHeader(c.header));
    if (n) idx.set(c.key, n);
  }
  for (const need of ["record", "tail", "answer"] as const) {
    if (!idx.has(need)) {
      const h = ANSWER_COLUMNS.find((c) => c.key === need)!.header;
      throw new Error(`The Answers sheet has no "${h}" column in its first row.`);
    }
  }
  const rows: AnswerSheetRow[] = [];
  ws.eachRow((row, rowNo) => {
    if (rowNo === 1) return;
    const cells: AnswerSheetRow["cells"] = {};
    for (const [key, n] of idx) {
      const v = row.getCell(n).value;
      cells[key] = v instanceof Date ? isoDate(v) ?? "" : cellText(v);
    }
    if (!cells.record && !cells.tail && !cells.answer) return;
    rows.push({ rowNo, cells });
  });
  return rows;
}

export type AnswerPlanRow = {
  rowNo: number;
  recordText: string;
  tail: string;
  serial: string;
  answer: AnswerInput | null;
  // The record: a sheet row being imported, or a library record.
  record: LinkTarget | null;
  revision: string; // the record's revision the answer is given against
  line: Line | null;
  existingAnswer: Assessment | null;
  // Already answered Complied: the work order / date / TTAF the sheet adds.
  fill: Partial<ComplianceDetails> | null;
  problems: string[];
  notes: string[];
};

export type AnswerRowState = "new" | "fill" | "answered" | "problem";

export function answerRowState(r: AnswerPlanRow): AnswerRowState {
  if (r.problems.length) return "problem";
  if (r.existingAnswer) return r.fill ? "fill" : "answered";
  return "new";
}

const ANSWER_SHORTHAND: Record<string, AnswerStatus> = { "n/a": "na", na: "na", amp: "amp" };

function readAnswer(c: AnswerSheetRow["cells"], kind: AdsbKind, problems: string[]): AnswerInput | null {
  const raw = (c.answer ?? "").trim();
  const status = ANSWER_SHORTHAND[raw.toLowerCase()] ?? pick<AnswerStatus>(raw, ANSWER_LABEL);
  if (!status) {
    problems.push(
      raw
        ? `Answer “${raw}” isn't one of: ${Object.values(ANSWER_LABEL).join(", ")}.`
        : "Answer is missing.",
    );
    return null;
  }
  if (status === "not-adopted" && kind !== "SB") {
    problems.push("Not adopted is for SBs only — an AD is either complied with, in the AMP, open or not applicable.");
    return null;
  }
  let reason: NaReason | null = null;
  const reasonRaw = (c.reason ?? "").trim();
  if (status === "na") {
    reason = reasonRaw ? pick<NaReason>(reasonRaw, NA_REASON_LABEL) : "other";
    if (!reason) {
      problems.push(`Reason “${reasonRaw}” isn't one of: ${Object.values(NA_REASON_LABEL).join(", ")}.`);
      return null;
    }
  }
  const answer: AnswerInput = { status, reason, note: (c.note ?? "").trim(), ref: (c.ref ?? "").trim() };
  // Work order / date / TTAF — own columns, or the seeding-era reference
  // text "AMS 10.05.2010 · TTAF 6380".
  const wo = (c.wo ?? "").trim();
  const doneDate = readDate(c.doneDate ?? "", "Done date", problems);
  const ttafRaw = (c.doneTtaf ?? "").trim();
  const doneTtaf = ttafRaw ? parseTtafInput(ttafRaw) : null;
  if (ttafRaw && doneTtaf === null) {
    problems.push(`Done TTAF “${ttafRaw}” isn't a TTAF (6380.2 decimal hours or 6380:12).`);
    return null;
  }
  const legacy = !wo && !doneDate && doneTtaf === null ? fromLegacyRef(answer.ref) : null;
  if (legacy) Object.assign(answer, legacy);
  else Object.assign(answer, { wo, doneDate, doneTtaf });
  if ((status === "na" || status === "not-adopted") && !answer.note && (!reason || reason === "other")) {
    problems.push("Give the reason it doesn't apply / isn't adopted (Reason or Note).");
    return null;
  }
  return answer;
}

// Works out where each answer lands. New records from the same sheet are
// matched as they will be once imported (a stand-in with their details).
export function planAnswerImport(
  sheet: AnswerSheetRow[],
  records: RecordPlanRow[],
  library: AdsbItem[],
  ctx: FleetContext,
  answers: Map<string, Assessment>,
): AnswerPlanRow[] {
  const rowsFull = new Map<string, RecordPlanRow>();
  for (const r of records) {
    if (!r.input) continue;
    const f = fullId(r.input);
    if (!rowsFull.has(f)) rowsFull.set(f, r);
  }
  const libFull = new Map<string, AdsbItem>();
  for (const i of library) if (!libFull.has(fullId(i))) libFull.set(fullId(i), i);

  const seen = new Map<string, number>();
  return sheet.map((r) => {
    const c = r.cells;
    const problems: string[] = [];
    const notes: string[] = [];
    const recordText = (c.record ?? "").trim();
    const tail = (c.tail ?? "").trim().toUpperCase();
    const serial = (c.serial ?? "").trim();
    const out: AnswerPlanRow = {
      rowNo: r.rowNo,
      recordText,
      tail,
      serial,
      answer: null,
      record: null,
      revision: "",
      line: null,
      existingAnswer: null,
      fill: null,
      problems,
      notes,
    };

    // The record and what it will look like once the sheet is imported.
    const n = norm(recordText);
    const row = rowsFull.get(n);
    let item: AdsbItem | null = null;
    if (row) {
      if (row.problems.length) {
        problems.push(`Record row ${row.rowNo} has a problem — fix that first.`);
      } else if (row.existing) {
        out.record = { id: row.existing.id };
        item = { ...row.existing, affectedTypes: [...row.existing.affectedTypes, ...row.newTypes] };
      } else {
        out.record = { row: row.rowNo };
        item = {
          ...row.input!,
          id: `__row${row.rowNo}`,
          links: [],
          createdAt: null,
          createdBy: "",
          updatedAt: null,
          updatedBy: "",
        };
      }
    } else {
      const lib = libFull.get(n);
      if (lib) {
        out.record = { id: lib.id };
        item = lib;
      } else {
        problems.push(recordText ? `No record “${recordText}” in the sheet or the library.` : "Record is missing.");
      }
    }

    if (item) {
      out.revision = item.revision;
      out.answer = readAnswer(c, item.kind, problems);
      if (!tail) {
        problems.push("Aircraft is missing.");
      } else if (!ctx.trackedTails.includes(tail)) {
        problems.push(`${tail} isn't switched on for AD tracking (Aircraft tab).`);
      } else {
        const lines = computeLines(item, ctx).filter((l) => l.tail === tail);
        const describe = (l: Line) => `${l.title}${l.serial ? ` S/N ${l.serial}` : ""}`;
        let line: Line | null = null;
        if (serial) {
          const hits = lines.filter((l) => norm(l.serial) === norm(serial));
          if (hits.length === 1) line = hits[0];
          else if (hits.length === 0) {
            problems.push(
              lines.length
                ? `No line on S/N ${serial} — on ${tail} it reaches: ${lines.map(describe).join(", ")}.`
                : `Doesn't reach ${tail} — check the record's affected types against the aircraft.`,
            );
          } else problems.push(`Several lines on ${tail} carry S/N ${serial}.`);
        } else if (lines.length === 1) {
          line = lines[0];
        } else if (lines.length === 0) {
          problems.push(`Doesn't reach ${tail} — check the record's affected types against the aircraft.`);
        } else {
          problems.push(`Reaches several lines on ${tail} (${lines.map(describe).join(", ")}) — give the S/N.`);
        }
        if (line) {
          out.line = line;
          const dupKey = `${"id" in out.record! ? out.record.id : `row${out.record!.row}`}|${line.target.type}_${line.target.id}`;
          const twin = seen.get(dupKey);
          if (twin !== undefined) problems.push(`Same line as answer row ${twin}.`);
          else seen.set(dupKey, r.rowNo);
          if (!item.id.startsWith("__row")) out.existingAnswer = answers.get(line.key) ?? null;
          const ex = out.existingAnswer;
          const an = out.answer;
          if (ex && an && ex.status === "complied" && an.status === "complied") {
            const fill: Partial<ComplianceDetails> = {};
            if (!ex.wo && an.wo) fill.wo = an.wo;
            if (!ex.doneDate && an.doneDate) fill.doneDate = an.doneDate;
            if (ex.doneTtaf == null && an.doneTtaf != null) fill.doneTtaf = an.doneTtaf;
            if (hasCompliance(fill)) out.fill = fill;
            const keeps = [
              ex.wo && an.wo && ex.wo !== an.wo && `work order ${ex.wo} (sheet: ${an.wo})`,
              ex.doneDate && an.doneDate && ex.doneDate !== an.doneDate &&
                `done ${formatDoneDate(ex.doneDate)} (sheet: ${formatDoneDate(an.doneDate)})`,
              ex.doneTtaf != null && an.doneTtaf != null && ex.doneTtaf !== an.doneTtaf &&
                `TTAF ${formatDoneTtaf(ex.doneTtaf)} (sheet: ${formatDoneTtaf(an.doneTtaf)})`,
            ].filter(Boolean);
            if (keeps.length) notes.push(`Keeps ${keeps.join(", ")}.`);
          }
        }
      }
    }
    if (out.answer && out.answer.status !== "na" && (c.reason ?? "").trim()) {
      notes.push("Reason is only kept on a Not applicable answer.");
    }
    if (out.answer && out.answer.status !== "complied" && (out.answer.ref || hasCompliance(out.answer))) {
      notes.push("Work order, done date, TTAF and reference are only kept on a Complied answer.");
    }
    return out;
  });
}
