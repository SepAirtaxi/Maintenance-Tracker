import { loadExcel } from "@/adsb/fleetSheet";
import { normaliseInitials, type StaffInput } from "@/services/staff";

// Reads the people list from an Excel sheet: one row per person, with
// columns found by their header (any order, first sheet):
//   Full name | Initials | Role (or Team) | Aircraft tech (Yes / No)
// A role like "Part-145 (apprentice)" becomes team "Part-145" with the tag
// "Apprentice".

export type StaffImportRow = {
  row: number;
  input: StaffInput | null;
  problem: string | null;
};

function cellText(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as { text?: unknown; result?: unknown; richText?: Array<{ text: string }> };
    if (Array.isArray(o.richText)) return o.richText.map((r) => r.text).join("");
    if (o.text != null) return String(o.text);
    if (o.result != null) return String(o.result);
  }
  return String(v);
}

function yes(v: string): boolean {
  return /^(y|yes|ja|j|x|true|1)$/i.test(v.trim());
}

function capitalise(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

const HEADERS = {
  name: ["full name", "name", "navn"],
  initials: ["initials", "initialer"],
  team: ["role", "team", "department", "afdeling", "rolle"],
  tech: ["aircraft tech", "works on aircraft", "mechanic", "tech"],
};

export async function readStaffSheet(file: File): Promise<StaffImportRow[]> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("The file has no sheets.");

  // Find the header row (first row naming a name column) and its columns.
  let headerRow = 0;
  const col: Partial<Record<keyof typeof HEADERS, number>> = {};
  for (let r = 1; r <= Math.min(ws.rowCount, 10) && !headerRow; r++) {
    const row = ws.getRow(r);
    row.eachCell((cell, c) => {
      const h = cellText(cell.value).trim().toLowerCase();
      for (const [key, names] of Object.entries(HEADERS)) {
        if (names.includes(h) && col[key as keyof typeof HEADERS] == null) {
          col[key as keyof typeof HEADERS] = c;
        }
      }
    });
    if (col.name != null) headerRow = r;
  }
  if (!headerRow || col.name == null || col.initials == null) {
    throw new Error(
      'Couldn\'t find the columns. The first sheet needs headers "Full name" and "Initials" (plus "Role" and "Aircraft tech").',
    );
  }

  const out: StaffImportRow[] = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const get = (c: number | undefined) => (c == null ? "" : cellText(row.getCell(c).value).trim());
    const name = get(col.name).replace(/\s+/g, " ");
    const initials = normaliseInitials(get(col.initials));
    if (!name && !initials) continue;
    const roleRaw = get(col.team);
    const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(roleRaw);
    const team = (m ? m[1] : roleRaw).trim();
    const label = m ? capitalise(m[2].trim()) : null;
    let problem: string | null = null;
    if (!name) problem = "No name";
    else if (!initials) problem = "No initials";
    else if (initials.length > 5) problem = "Initials longer than 5 letters";
    else if (!team) problem = "No role / team";
    out.push({
      row: r,
      problem,
      input: problem
        ? null
        : {
            name,
            initials,
            team,
            aircraftTech: yes(get(col.tech)),
            label,
            firstDay: null,
            lastDay: null,
          },
    });
  }
  return out;
}
