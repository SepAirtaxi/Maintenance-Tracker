import type { Aircraft } from "@/types";
import type {
  AirframeCategory,
  ComponentKind,
  ComponentPosition,
  FleetComponent,
  FleetRegisterEntry,
} from "./types";
import type { ComponentInput, ImportPlanRow, RegisterInput } from "@/services/fleetRegister";
import { compareComponents, POSITION_LABEL } from "./matching";

// The Excel fleet sheet — read once to load the register, and written on
// demand ("Download fleet sheet") for use outside the tracker. Same columns
// as SEP's original sheet so it drops into the places it's used today.

type ExcelJSModule = typeof import("exceljs");

export async function loadExcel(): Promise<ExcelJSModule> {
  const mod = await import("exceljs");
  return (mod as unknown as { default?: ExcelJSModule }).default ?? mod;
}

export const SHEET_COLUMNS = [
  { header: "Registration", width: 13 },
  { header: "Status", width: 10 },
  { header: "Category", width: 12 },
  { header: "Manufacturer", width: 24 },
  { header: "Model", width: 22 },
  { header: "MSN", width: 12 },
  { header: "Year of manufacture", width: 12 },
  { header: "Engine 1 make/model", width: 30 },
  { header: "Engine 1 SN", width: 15 },
  { header: "Engine 2 make/model", width: 30 },
  { header: "Engine 2 SN", width: 15 },
  { header: "Propeller 1 make/model", width: 34 },
  { header: "Propeller 1 SN", width: 14 },
  { header: "Propeller 2 make/model", width: 34 },
  { header: "Propeller 2 SN", width: 14 },
  { header: "AD-relevant components fitted (make/model, if known) - OPTIONAL", width: 48 },
  { header: "Remarks", width: 70 },
] as const;

// ── Reading ──────────────────────────────────────────────────────────────

export type SheetRow = {
  registration: string;
  status: string;
  category: string;
  manufacturer: string;
  model: string;
  msn: string;
  year: string;
  engines: { text: string; sn: string }[];
  props: { text: string; sn: string }[];
  fitted: string;
  remarks: string;
};

export function cellText(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (o.richText) return o.richText.map((r) => r.text).join("").trim();
    if (o.text != null) return String(o.text).trim();
    if (o.result != null) return String(o.result).trim();
    if (v instanceof Date) return String(v.getFullYear());
  }
  return String(v).trim();
}

const isBlank = (s: string) => !s || /^n\/?a$/i.test(s.trim()) || s.trim() === "-";

export async function readFleetSheet(file: File): Promise<SheetRow[]> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("The workbook has no sheets.");

  // Find columns by their header text, so a re-ordered sheet still reads.
  const header = ws.getRow(1);
  const col = new Map<string, number>();
  header.eachCell((cell, n) => col.set(cellText(cell.value).toLowerCase(), n));
  const find = (start: string): number | null => {
    for (const [h, n] of col) if (h.startsWith(start.toLowerCase())) return n;
    return null;
  };
  const reg = find("registration");
  if (!reg) throw new Error('No "Registration" column found in the first row.');
  const idx = {
    status: find("status"),
    category: find("category"),
    manufacturer: find("manufacturer"),
    model: find("model"),
    msn: find("msn"),
    year: find("year"),
    e1: find("engine 1 make"),
    e1sn: find("engine 1 sn"),
    e2: find("engine 2 make"),
    e2sn: find("engine 2 sn"),
    p1: find("propeller 1 make"),
    p1sn: find("propeller 1 sn"),
    p2: find("propeller 2 make"),
    p2sn: find("propeller 2 sn"),
    fitted: find("ad-relevant"),
    remarks: find("remarks"),
  };

  const rows: SheetRow[] = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const get = (i: number | null) => (i ? cellText(row.getCell(i).value) : "");
    const registration = get(reg).toUpperCase();
    if (!registration) return;
    rows.push({
      registration,
      status: get(idx.status),
      category: get(idx.category),
      manufacturer: get(idx.manufacturer),
      model: get(idx.model),
      msn: get(idx.msn),
      year: get(idx.year),
      engines: [
        { text: get(idx.e1), sn: get(idx.e1sn) },
        { text: get(idx.e2), sn: get(idx.e2sn) },
      ],
      props: [
        { text: get(idx.p1), sn: get(idx.p1sn) },
        { text: get(idx.p2), sn: get(idx.p2sn) },
      ],
      fitted: get(idx.fitted),
      remarks: get(idx.remarks),
    });
  });
  return rows;
}

// "Lycoming O-320-D2A", "Hartzell HC-C2YK-1BF/F8477B-4", "MT Propeller
// MTV-12-B-C-F/CF183-59B", "Lycoming RENPL-RT1F8748 (rebuilt O-320-D2A)".
const KNOWN_MAKES = [
  "Pratt & Whitney Canada",
  "Pratt & Whitney",
  "Textron Lycoming",
  "MT Propeller",
  "MT-Propeller",
  "P&W",
  "Lycoming",
  "Continental",
  "Rotax",
  "Hartzell",
  "McCauley",
  "Sensenich",
  "Hoffmann",
  "Robinson",
];

export type ParsedDesignation = {
  make: string;
  model: string;
  bladeModel: string;
  partNumber: string;
  remarks: string;
};

export function parseDesignation(text: string, splitBlades: boolean): ParsedDesignation {
  let rest = text.trim();
  let make = "";
  let partNumber = "";
  let remarks = "";
  let model = "";

  const known = KNOWN_MAKES.find((m) => rest.toLowerCase().startsWith(m.toLowerCase() + " "));
  if (known) {
    make = rest.slice(0, known.length);
    rest = rest.slice(known.length).trim();
  } else {
    const first = rest.split(/\s+/)[0] ?? "";
    if (first && !/\d/.test(first) && rest.includes(" ")) {
      make = first;
      rest = rest.slice(first.length).trim();
    }
  }

  // "(rebuilt O-320-D2A)" — the plate shows a rebuild P/N; the type
  // designation ADs are written against is in brackets.
  const paren = rest.match(/^(.*?)\s*\((.*)\)\s*$/);
  if (paren) {
    const inner = paren[2].trim();
    const outer = paren[1].trim();
    const rebuilt = inner.match(/^(rebuilt|overhauled|remanufactured)\s+(.+)$/i);
    const pn = inner.match(/^p\/?n\s+(.+)$/i);
    if (rebuilt) {
      model = rebuilt[2].trim();
      partNumber = outer;
      remarks = `${rebuilt[1][0].toUpperCase()}${rebuilt[1].slice(1).toLowerCase()} engine`;
    } else if (pn) {
      model = outer;
      partNumber = pn[1].trim();
    } else {
      model = outer;
      remarks = inner;
    }
  } else {
    model = rest;
  }

  let bladeModel = "";
  if (splitBlades && model.includes("/")) {
    const i = model.indexOf("/");
    bladeModel = model.slice(i + 1).trim();
    model = model.slice(0, i).trim();
  }
  return { make, model, bladeModel, partNumber, remarks };
}

// "TC holder: Daher. MSN/year per …" → tcHolder "Daher", rest of remarks.
function splitTcHolder(remarks: string): { tcHolder: string; remarks: string } {
  const m = remarks.match(/TC holder:\s*([^.]+)\.\s*/i);
  if (!m) return { tcHolder: "", remarks: remarks.trim() };
  return {
    tcHolder: m[1].trim(),
    remarks: (remarks.slice(0, m.index) + remarks.slice(m.index! + m[0].length)).trim(),
  };
}

const emptyComponent = (
  aircraftId: string,
  kind: ComponentKind,
  position: ComponentPosition,
): ComponentInput => ({
  aircraftId,
  kind,
  position,
  description: "",
  make: "",
  model: "",
  bladeModel: "",
  partNumber: "",
  serialNumber: "",
  overhaulDate: "",
  remarks: "",
});

export type ImportPreviewRow = {
  sheet: SheetRow;
  plan: ImportPlanRow | null; // null = tail not in the own fleet
  hasExisting: boolean; // register already holds data for this tail
};

export function planFleetImport(
  rows: SheetRow[],
  ownFleet: Aircraft[],
  register: Map<string, FleetRegisterEntry>,
  components: FleetComponent[],
): ImportPreviewRow[] {
  const tails = new Set(ownFleet.map((a) => a.tailNumber));
  return rows.map((sheet) => {
    const tail = sheet.registration;
    if (!tails.has(tail)) return { sheet, plan: null, hasExisting: false };

    const twin = !isBlank(sheet.engines[1].text) || !isBlank(sheet.engines[1].sn);
    const category: AirframeCategory = /heli/i.test(sheet.category) ? "helicopter" : "aeroplane";
    const { tcHolder, remarks } = splitTcHolder(sheet.remarks);
    const registerInput: RegisterInput = {
      status: sheet.status || "Active",
      category,
      engineCount: twin ? 2 : 1,
      manufacturer: sheet.manufacturer,
      model: sheet.model,
      msn: sheet.msn,
      year: sheet.year,
      tcHolder,
      remarks,
    };

    const existing = components.filter((c) => c.aircraftId === tail);
    const existingFor = (kind: ComponentKind, position: ComponentPosition, description = "") =>
      existing.find(
        (c) =>
          c.kind === kind &&
          c.position === position &&
          (kind !== "appliance" || c.description.toLowerCase() === description.toLowerCase()),
      )?.id ?? null;

    const comps: ImportPlanRow["components"] = [];
    const positions: ComponentPosition[] = twin ? ["lh", "rh"] : ["single"];
    positions.forEach((pos, i) => {
      const e = sheet.engines[i];
      if (!isBlank(e.text) || !isBlank(e.sn)) {
        const d = parseDesignation(isBlank(e.text) ? "" : e.text, false);
        comps.push({
          existingId: existingFor("engine", pos),
          input: {
            ...emptyComponent(tail, "engine", pos),
            make: d.make,
            model: d.model,
            partNumber: d.partNumber,
            serialNumber: isBlank(e.sn) ? "" : e.sn,
            remarks: d.remarks,
          },
        });
      }
      const p = sheet.props[i];
      if (!isBlank(p.text) || !isBlank(p.sn)) {
        const d = parseDesignation(isBlank(p.text) ? "" : p.text, true);
        // "HC-C2YK-2CUF" on the #2 column without a make — same make as #1.
        const make = d.make || (i === 1 ? parseDesignation(sheet.props[0].text, true).make : "");
        comps.push({
          existingId: existingFor("propeller", pos),
          input: {
            ...emptyComponent(tail, "propeller", pos),
            make,
            model: d.model,
            bladeModel: d.bladeModel,
            partNumber: d.partNumber,
            serialNumber: isBlank(p.sn) ? "" : p.sn,
            remarks: d.remarks,
          },
        });
      }
    });

    // "Magneto LH: Slick 4371 · S/N 123; ELT: Kannad 406 AF · S/N 456"
    if (!isBlank(sheet.fitted)) {
      for (const entry of sheet.fitted.split(/;\s*/)) {
        if (!entry.trim()) continue;
        const colon = entry.indexOf(":");
        const description = colon > 0 ? entry.slice(0, colon).trim() : entry.trim();
        let body = colon > 0 ? entry.slice(colon + 1).trim() : "";
        const sn = body.match(/S\/N\s+([^\s·;)]+)/i)?.[1] ?? "";
        const pn = body.match(/P\/N\s+([^\s·;)]+)/i)?.[1] ?? "";
        body = body
          .replace(/\(?\s*[SP]\/N\s+[^\s·;)]+\s*\)?/gi, "")
          .replace(/(\s*·\s*)+/g, " · ")
          .replace(/^\s*·\s*|\s*·\s*$/g, "")
          .trim();
        const d = parseDesignation(body, true);
        const rotor = description.match(/^(main|tail)\s+rotor/i);
        const kind: ComponentKind = rotor ? "rotor" : "appliance";
        const position: ComponentPosition = rotor
          ? (rotor[1].toLowerCase() as "main" | "tail")
          : "";
        comps.push({
          existingId: existingFor(kind, position, rotor ? "" : description),
          input: {
            ...emptyComponent(tail, kind, position),
            description: rotor ? "" : description,
            make: d.make,
            model: d.model,
            bladeModel: d.bladeModel,
            partNumber: pn || d.partNumber,
            serialNumber: sn,
          },
        });
      }
    }

    return {
      sheet,
      plan: { tail, register: registerInput, components: comps },
      hasExisting: register.has(tail) || existing.length > 0,
    };
  });
}

// ── Writing ──────────────────────────────────────────────────────────────

// Engine / propeller cells: "Lycoming O-320-D2A", "Hartzell HC-C2YK-1BF/
// F8477B-4". A rebuilt engine keeps the sheet's own notation, "Lycoming
// RENPL-RT1F8748 (rebuilt O-320-D2A)"; any other P/N goes in brackets.
function designationText(c: FleetComponent): string {
  const model = [c.model, c.bladeModel].filter((s) => s.trim()).join("/");
  const pn = c.partNumber.trim();
  const rebuilt = c.remarks.match(/^(rebuilt|overhauled|remanufactured)\b/i);
  if (pn && rebuilt) {
    return [c.make, pn].filter((s) => s.trim()).join(" ") + ` (${rebuilt[1].toLowerCase()} ${model})`;
  }
  const base = [c.make, model].filter((s) => s.trim()).join(" ");
  return pn ? `${base} (P/N ${pn})` : base;
}

// "Magneto LH: Slick 4371 · P/N 10-123 · S/N 456" — read back by the import.
function fittedText(c: FleetComponent): string {
  const label =
    c.kind === "rotor" ? `${POSITION_LABEL[c.position] || ""} rotor`.trim() : c.description || "Appliance";
  const model = [c.model, c.bladeModel].filter((s) => s.trim()).join("/");
  const parts = [
    [c.make, model].filter((s) => s.trim()).join(" "),
    c.partNumber ? `P/N ${c.partNumber}` : "",
    c.serialNumber ? `S/N ${c.serialNumber}` : "",
  ].filter(Boolean);
  return `${label}: ${parts.join(" · ")}`;
}

export async function downloadFleetSheet(
  ownFleet: Aircraft[],
  register: Map<string, FleetRegisterEntry>,
  components: FleetComponent[],
): Promise<void> {
  const buf = await buildFleetSheet(ownFleet, register, components);
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const d = new Date();
  const stamp = `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Fleet sheet ${stamp}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function buildFleetSheet(
  ownFleet: Aircraft[],
  register: Map<string, FleetRegisterEntry>,
  components: FleetComponent[],
): Promise<ArrayBuffer> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Maintenance Tracker";
  wb.created = new Date();
  const ws = wb.addWorksheet("Fleet", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = SHEET_COLUMNS.map((c) => ({ header: c.header, width: c.width }));

  const tails = [...ownFleet].sort((a, b) => a.tailNumber.localeCompare(b.tailNumber));
  for (const a of tails) {
    const r = register.get(a.tailNumber);
    const comps = components
      .filter((c) => c.aircraftId === a.tailNumber)
      .sort(compareComponents);
    const twin = r?.engineCount === 2;
    const at = (kind: ComponentKind, pos: ComponentPosition) =>
      comps.find((c) => c.kind === kind && c.position === pos);
    const pos1: ComponentPosition = twin ? "lh" : "single";
    const e1 = at("engine", pos1) ?? comps.find((c) => c.kind === "engine");
    const p1 = at("propeller", pos1) ?? comps.find((c) => c.kind === "propeller");
    const e2 = twin ? at("engine", "rh") : undefined;
    const p2 = twin ? at("propeller", "rh") : undefined;
    const heli = r?.category === "helicopter";
    const na = "N/A";
    const fitted = comps
      .filter((c) => c.kind === "appliance" || c.kind === "rotor")
      .map(fittedText)
      .join("; ");
    const remarks = [r?.tcHolder ? `TC holder: ${r.tcHolder}.` : "", r?.remarks ?? ""]
      .filter(Boolean)
      .join(" ");
    ws.addRow([
      a.tailNumber,
      r?.status ?? "",
      r ? (heli ? "Helicopter" : "Aeroplane") : "",
      r?.manufacturer ?? "",
      r?.model || a.model,
      r?.msn ?? "",
      r?.year ?? "",
      e1 ? designationText(e1) : "",
      e1?.serialNumber ?? "",
      twin ? (e2 ? designationText(e2) : "") : na,
      twin ? (e2?.serialNumber ?? "") : na,
      heli ? na : p1 ? designationText(p1) : "",
      heli ? na : (p1?.serialNumber ?? ""),
      twin && !heli ? (p2 ? designationText(p2) : "") : na,
      twin && !heli ? (p2?.serialNumber ?? "") : na,
      fitted,
      remarks,
    ]);
  }

  const head = ws.getRow(1);
  head.font = { bold: true };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 30;
  head.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6E9EF" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FF5A6170" } } };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: SHEET_COLUMNS.length } };
  ws.eachRow((row, n) => {
    if (n > 1) row.alignment = { vertical: "top", wrapText: true };
  });

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
