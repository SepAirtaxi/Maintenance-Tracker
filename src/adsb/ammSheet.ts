import { cellText, loadExcel } from "./fleetSheet";
import { normaliseDesignation } from "./matching";
import { DETAIL_FIELDS, SUBSTANCE_FIELDS, type AmmItem, type AmmManual, type AmmRowContent } from "./amm";

// Reading an AMM limits workbook (built by Claude with tools/amm-seeding/)
// and comparing it with what the library holds.
//
//  · "Manual" sheet — label / value lines. The app needs "Manual", "Part
//    number", "Models" and "Revision"; every line is kept as it stands.
//  · "Library" sheet — one row per inspection / limit, with a "Key" that
//    stays the same for the same task across revisions.
//
// The manual is found in the library by its part number. A row whose key is
// new is added; a row whose content changed is updated — in substance
// (SUBSTANCE_FIELDS: its answers go to Re-assess) or in its details only;
// a row the sheet no longer has is marked removed, never deleted, so its
// answers stay on record.

type Col = { key: keyof AmmRowContent; header: string; number?: true };

const COLUMNS: Col[] = [
  { key: "key", header: "Key" },
  { key: "group", header: "Group" },
  { key: "ch", header: "Ch" },
  { key: "ref", header: "AMM reference" },
  { key: "ata", header: "ATA" },
  { key: "item", header: "Item (AMM wording)" },
  { key: "limit", header: "Limit as written" },
  { key: "hours", header: "Hours", number: true },
  { key: "months", header: "Months", number: true },
  { key: "other", header: "Other" },
  { key: "tolerance", header: "Tolerance" },
  { key: "applies", header: "Applies when" },
  { key: "serialRanges", header: "S/N ranges" },
  { key: "kind", header: "Kind" },
  { key: "pageDate", header: "Page date / TR" },
  { key: "links", header: "AD/SB link" },
  { key: "remarks", header: "Remarks" },
];

export const FIELD_LABEL: Record<keyof AmmRowContent, string> = Object.fromEntries(
  COLUMNS.map((c) => [c.key, c.header]),
) as Record<keyof AmmRowContent, string>;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export type ManualSheet = {
  title: string;
  partNumber: string;
  models: string[];
  revision: string;
  details: { label: string; value: string }[];
};

export type AmmSheetRow = { rowNo: number; content: AmmRowContent };

export type AmmWorkbook = { manual: ManualSheet; rows: AmmSheetRow[]; problems: string[] };

type Worksheet = import("exceljs").Worksheet;

const sheetNamed = (wb: import("exceljs").Workbook, name: string) =>
  wb.worksheets.find((w) => w.name.trim().toLowerCase() === name.toLowerCase());

export async function readAmmWorkbook(file: File): Promise<AmmWorkbook> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const manualWs = sheetNamed(wb, "Manual");
  const libraryWs = sheetNamed(wb, "Library");
  if (!manualWs || !libraryWs) {
    throw new Error('This isn\'t an AMM limits workbook — it needs a "Manual" and a "Library" sheet.');
  }
  const manual = readManual(manualWs);
  const { rows, problems } = readRows(libraryWs);
  return { manual, rows, problems };
}

function readManual(ws: Worksheet): ManualSheet {
  const details: { label: string; value: string }[] = [];
  ws.eachRow((row) => {
    const label = cellText(row.getCell(1).value);
    const value = cellText(row.getCell(2).value);
    if (label) details.push({ label, value });
  });
  const get = (label: string) => details.find((d) => norm(d.label) === norm(label))?.value.trim() ?? "";
  const manual: ManualSheet = {
    title: get("Manual"),
    partNumber: get("Part number"),
    models: get("Models")
      .split(/[,;/\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
    revision: get("Revision"),
    details,
  };
  const missing = [
    !manual.title && "Manual",
    !manual.partNumber && "Part number",
    !manual.models.length && "Models",
    !manual.revision && "Revision",
  ].filter(Boolean);
  if (missing.length) {
    throw new Error(`The Manual sheet has no ${missing.join(", ")} line.`);
  }
  return manual;
}

function readRows(ws: Worksheet): { rows: AmmSheetRow[]; problems: string[] } {
  const byHeader = new Map<string, number>();
  ws.getRow(1).eachCell((cell, n) => byHeader.set(norm(cellText(cell.value)), n));
  const idx = new Map<keyof AmmRowContent, number>();
  for (const c of COLUMNS) {
    const n = byHeader.get(norm(c.header));
    if (n) idx.set(c.key, n);
  }
  for (const need of ["key", "item"] as const) {
    if (!idx.has(need)) throw new Error(`No "${FIELD_LABEL[need]}" column in the Library sheet's first row.`);
  }

  const rows: AmmSheetRow[] = [];
  const problems: string[] = [];
  const seen = new Map<string, number>();
  ws.eachRow((row, rowNo) => {
    if (rowNo === 1) return;
    const content = {} as Record<keyof AmmRowContent, string | number | null>;
    for (const c of COLUMNS) {
      const n = idx.get(c.key);
      const raw = n ? row.getCell(n).value : null;
      const text = cellText(raw);
      if (c.number) {
        const v = text ? Number(text.replace(",", ".")) : NaN;
        content[c.key] = Number.isFinite(v) ? v : null;
        if (text && !Number.isFinite(v)) problems.push(`Row ${rowNo}: "${FIELD_LABEL[c.key]}" isn't a number (${text}).`);
      } else {
        content[c.key] = c.key === "serialRanges" ? cleanRanges(text) : text;
      }
    }
    const r = content as unknown as AmmRowContent;
    if (!r.key && !r.item) return; // blank row
    if (!r.key) {
      problems.push(`Row ${rowNo}: no key — left out.`);
      return;
    }
    if (!r.item) {
      problems.push(`Row ${rowNo} (${r.key}): no item text — left out.`);
      return;
    }
    const dup = seen.get(r.key);
    if (dup) {
      problems.push(`Row ${rowNo}: key ${r.key} is also on row ${dup} — left out.`);
      return;
    }
    seen.set(r.key, rowNo);
    rows.push({ rowNo, content: r });
  });
  return { rows, problems };
}

const cleanRanges = (s: string) =>
  s
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .join("\n");

// ── Comparing with the library ───────────────────────────────────────────

export type ChangedRow = {
  item: AmmItem;
  row: AmmSheetRow;
  substance: (keyof AmmRowContent)[];
  details: (keyof AmmRowContent)[];
};

export type AmmImportPlan = {
  manual: ManualSheet;
  existing: AmmManual | null;
  sameRevision: boolean;
  added: AmmSheetRow[];
  changed: ChangedRow[]; // in substance (and maybe details)
  updated: ChangedRow[]; // details only
  reinstated: ChangedRow[]; // removed earlier, back in this sheet
  removed: AmmItem[];
  unchanged: number;
  order: Map<string, number>; // key → position in the sheet
  answersToReassess: number;
  problems: string[];
};

const same = (a: unknown, b: unknown) => (a ?? "") === (b ?? "");

export function planAmmImport(
  wb: AmmWorkbook,
  manuals: AmmManual[],
  items: AmmItem[],
  answerCountByItem: Map<string, number>,
): AmmImportPlan {
  const pn = normaliseDesignation(wb.manual.partNumber);
  const existing = manuals.find((m) => normaliseDesignation(m.partNumber) === pn) ?? null;
  const current = existing ? items.filter((i) => i.manualId === existing.id) : [];
  const byKey = new Map(current.map((i) => [i.key, i]));
  const sheetKeys = new Set(wb.rows.map((r) => r.content.key));

  const plan: AmmImportPlan = {
    manual: wb.manual,
    existing,
    sameRevision: !!existing && existing.revision.trim() === wb.manual.revision.trim(),
    added: [],
    changed: [],
    updated: [],
    reinstated: [],
    removed: [],
    unchanged: 0,
    order: new Map(wb.rows.map((r, i) => [r.content.key, i])),
    answersToReassess: 0,
    problems: wb.problems,
  };

  for (const row of wb.rows) {
    const item = byKey.get(row.content.key);
    if (!item) {
      plan.added.push(row);
      continue;
    }
    const substance = SUBSTANCE_FIELDS.filter((f) => !same(item[f], row.content[f]));
    const details = DETAIL_FIELDS.filter((f) => !same(item[f], row.content[f]));
    const c: ChangedRow = { item, row, substance, details };
    if (item.status === "removed") plan.reinstated.push(c);
    else if (substance.length) plan.changed.push(c);
    else if (details.length) plan.updated.push(c);
    else plan.unchanged++;
    if (item.status === "removed" || substance.length) plan.answersToReassess += answerCountByItem.get(item.id) ?? 0;
  }
  plan.removed = current.filter((i) => i.status === "in-force" && !sheetKeys.has(i.key));

  const models = existing ? existing.models.join(", ") : "";
  if (existing && models !== wb.manual.models.join(", ")) {
    plan.problems.push(`Models change from ${models} to ${wb.manual.models.join(", ")}.`);
  }
  return plan;
}

export function planIsEmpty(p: AmmImportPlan): boolean {
  return (
    !!p.existing &&
    p.sameRevision &&
    !p.added.length &&
    !p.changed.length &&
    !p.updated.length &&
    !p.reinstated.length &&
    !p.removed.length
  );
}
