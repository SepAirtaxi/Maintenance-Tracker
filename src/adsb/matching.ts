import type {
  AdsbItem,
  Assessment,
  ComponentKind,
  ComponentPosition,
  FleetComponent,
  FleetRegisterEntry,
  TargetRef,
} from "./types";

// ── Type designations ────────────────────────────────────────────────────
// Designations are compared with spaces, dots, hyphens and slashes ignored
// and upper-cased, so "TB 9", "TB-9" and "TB9 Tampico Club" line up, and
// "P.68" covers "P.68B", "P.68C" and "P.68 Observer". A pattern matches a
// designation that *starts with* it; `*` stands for anything in between
// ("IO-360-*1B6"), and `*` on its own for any designation at all (e.g. an AD
// on propellers overhauled by a given shop, whatever the model).

export function normaliseDesignation(s: string): string {
  return s.toUpperCase().replace(/[\s.\-/_]/g, "");
}

function patternToRegex(pattern: string): RegExp | null {
  const parts = pattern.split("*").map(normaliseDesignation);
  if (parts.every((p) => p === "")) return pattern.includes("*") ? /^/ : null;
  const esc = parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${esc.join(".*")}`);
}

// The first pattern that matches any of the given designations, or null.
export function matchDesignation(
  patterns: string[],
  designations: string[],
): string | null {
  const values = designations.map(normaliseDesignation).filter(Boolean);
  for (const p of patterns) {
    const re = patternToRegex(p);
    if (re && values.some((v) => re.test(v))) return p;
  }
  return null;
}

// ── Serial-number ranges ─────────────────────────────────────────────────
// One entry per line, written the way ADs write them:
//   1271                      a single S/N
//   1000 to 1500              a range (also "thru", "through", "–", " - ")
//   2000 and subsequent       open-ended upward (also "and up", "2000+")
//   up to 999                 open-ended downward (also "up to and including")
// Two S/Ns are only compared when they share the same shape (letters and
// punctuation in the same places), e.g. L-14697-39A vs L-10000-39A. Anything
// else is "can't check" and left to a person.

export type SerialEntry =
  | { kind: "single"; a: string; raw: string }
  | { kind: "range"; a: string; b: string; raw: string }
  | { kind: "from"; a: string; raw: string }
  | { kind: "upto"; b: string; raw: string };

export function parseSerialRanges(text: string): SerialEntry[] {
  const out: SerialEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    const raw = line.trim();
    if (!raw) continue;
    let m = raw.match(/^(?:s\/?n\s*)?up\s+to(?:\s+and\s+including)?\s+(.+)$/i);
    if (m) {
      out.push({ kind: "upto", b: m[1].trim(), raw });
      continue;
    }
    m = raw.match(/^(?:from\s+)?(.+?)\s*(?:\+|\s+and\s+(?:subsequent|up|on|later))$/i);
    if (m) {
      out.push({ kind: "from", a: m[1].trim(), raw });
      continue;
    }
    m =
      raw.match(/^(.+?)\s+(?:to|thru|through|-)\s+(.+)$/i) ??
      raw.match(/^(.+?)\s*[–—]\s*(.+)$/) ??
      // Plain numbers joined by a hyphen ("1000-1500") — a range, since a
      // purely numeric S/N doesn't carry a hyphen.
      raw.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      out.push({ kind: "range", a: m[1].trim(), b: m[2].trim(), raw });
      continue;
    }
    out.push({ kind: "single", a: raw, raw });
  }
  return out;
}

function chunks(s: string): string[] {
  return s.toUpperCase().replace(/\s+/g, "").match(/\d+|\D+/g) ?? [];
}

const isNum = (c: string) => /^\d/.test(c);

function sameShape(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (isNum(a[i]) !== isNum(b[i])) return false;
    if (!isNum(a[i]) && a[i] !== b[i]) return false;
  }
  return true;
}

const chunkEq = (a: string, b: string) => (isNum(a) ? Number(a) === Number(b) : a === b);

// Natural comparison of two S/Ns of the same shape; null when the shapes
// differ (different prefix letters, suffixes, separators).
export function compareSerials(a: string, b: string): number | null {
  const ca = chunks(a);
  const cb = chunks(b);
  if (!sameShape(ca, cb)) return null;
  for (let i = 0; i < ca.length; i++) {
    if (isNum(ca[i])) {
      const d = Number(ca[i]) - Number(cb[i]);
      if (d !== 0) return d < 0 ? -1 : 1;
    }
  }
  return 0;
}

// Is the S/N within [lo, hi] (either end may be open)? Only the numbers
// that differ between the two ends are counted on; everything else — prefix
// letters, the series suffix ("-39A" vs "-51A") — must be identical, so an
// engine of another series is never taken as "in range" by its number alone.
// With one end only, the first number counts and the rest must be identical.
// null = the S/N is written differently and can't be compared.
function withinRange(sn: string, lo: string | null, hi: string | null): boolean | null {
  const cs = chunks(sn);
  const cl = lo !== null ? chunks(lo) : null;
  const ch = hi !== null ? chunks(hi) : null;
  if ((cl && !sameShape(cs, cl)) || (ch && !sameShape(cs, ch))) return null;
  const ref = (cl ?? ch)!;
  let varying: number[];
  if (cl && ch) {
    varying = cs.map((_, i) => i).filter((i) => !chunkEq(cl[i], ch[i]));
  } else {
    const first = cs.findIndex(isNum);
    varying = first < 0 ? [] : [first];
  }
  for (let i = 0; i < cs.length; i++) {
    if (!varying.includes(i) && !chunkEq(cs[i], ref[i])) return false;
  }
  const cmp = (bound: string[]) => {
    for (const i of varying) {
      const d = Number(cs[i]) - Number(bound[i]);
      if (d !== 0) return d < 0 ? -1 : 1;
    }
    return 0;
  };
  if (cl && cmp(cl) < 0) return false;
  if (ch && cmp(ch) > 0) return false;
  return true;
}

export type SerialCheck = "in" | "out" | "unknown" | "none";

export function checkSerial(serial: string, entries: SerialEntry[]): SerialCheck {
  if (entries.length === 0) return "none";
  const sn = serial.trim();
  if (!sn) return "unknown";
  let unknown = false;
  for (const e of entries) {
    let inside: boolean | null;
    if (e.kind === "single") {
      const cs = chunks(sn);
      const ce = chunks(e.a);
      inside = sameShape(cs, ce)
        ? cs.every((c, i) => chunkEq(c, ce[i]))
        : cs.join("") === ce.join("")
          ? true
          : null;
    } else if (e.kind === "range") {
      inside = withinRange(sn, e.a, e.b);
    } else if (e.kind === "from") {
      inside = withinRange(sn, e.a, null);
    } else {
      inside = withinRange(sn, null, e.b);
    }
    if (inside === true) return "in";
    if (inside === null) unknown = true;
  }
  return unknown ? "unknown" : "out";
}

// ── Lines: which aircraft / components a record reaches ──────────────────

export type FleetContext = {
  // Own-fleet tails switched on for AD tracking, alphabetical.
  trackedTails: string[];
  register: Map<string, FleetRegisterEntry>;
  // Installed components, by tail.
  componentsByTail: Map<string, FleetComponent[]>;
  componentsById: Map<string, FleetComponent>;
};

export type Line = {
  key: string; // = assessment id
  item: AdsbItem;
  target: TargetRef;
  tail: string;
  kind: "airframe" | ComponentKind | "fitted";
  position: ComponentPosition;
  title: string; // "Airframe", "Engine #1 LH", "Appliance — fitted?"
  detail: string; // "Lycoming O-320-D2A · S/N L-14697-39A"
  serial: string;
  matchedOn: string | null;
  serialCheck: SerialCheck;
};

export function assessmentId(itemId: string, target: TargetRef): string {
  return `${itemId}__${target.type}_${target.id}`;
}

export const POSITION_LABEL: Record<ComponentPosition, string> = {
  single: "",
  lh: "#1 LH",
  rh: "#2 RH",
  main: "Main",
  tail: "Tail",
  "": "",
};

export const COMPONENT_KIND_LABEL: Record<ComponentKind, string> = {
  engine: "Engine",
  propeller: "Propeller",
  rotor: "Rotor",
  appliance: "Appliance",
};

export function componentTitle(c: FleetComponent): string {
  if (c.kind === "appliance") return c.description.trim() || "Appliance";
  if (c.kind === "rotor") return `${POSITION_LABEL[c.position] || ""} rotor`.trim().replace(/^r/, "R");
  return [COMPONENT_KIND_LABEL[c.kind], POSITION_LABEL[c.position]].filter(Boolean).join(" ");
}

export function componentDesignation(c: FleetComponent): string {
  const model = [c.model, c.bladeModel].filter((s) => s.trim()).join("/");
  return [c.make, model].filter((s) => s.trim()).join(" ");
}

export function componentDetail(c: FleetComponent): string {
  return [
    componentDesignation(c),
    c.partNumber.trim() ? `P/N ${c.partNumber}` : "",
    c.serialNumber.trim() ? `S/N ${c.serialNumber}` : "S/N not recorded",
  ]
    .filter(Boolean)
    .join(" · ");
}

// Designations a component answers to: its model, the blade model (props
// and rotors — an AD may target either), and the as-marked P/N.
function componentDesignations(c: FleetComponent): string[] {
  return [c.model, c.bladeModel, c.partNumber].filter((s) => s.trim());
}

const POSITION_ORDER: Record<ComponentPosition, number> = {
  single: 0,
  lh: 1,
  rh: 2,
  main: 3,
  tail: 4,
  "": 5,
};

export function compareComponents(a: FleetComponent, b: FleetComponent): number {
  const kinds: ComponentKind[] = ["engine", "propeller", "rotor", "appliance"];
  return (
    kinds.indexOf(a.kind) - kinds.indexOf(b.kind) ||
    POSITION_ORDER[a.position] - POSITION_ORDER[b.position] ||
    a.description.localeCompare(b.description)
  );
}

export function computeLines(item: AdsbItem, ctx: FleetContext): Line[] {
  const entries = parseSerialRanges(item.serialRanges);
  const lines: Line[] = [];
  for (const tail of ctx.trackedTails) {
    const reg = ctx.register.get(tail);
    if (!reg) continue;
    if (item.category === "airframe") {
      const matchedOn = matchDesignation(item.affectedTypes, [reg.model]);
      if (!matchedOn) continue;
      const target: TargetRef = { type: "aircraft", id: tail };
      lines.push({
        key: assessmentId(item.id, target),
        item,
        target,
        tail,
        kind: "airframe",
        position: "",
        title: "Airframe",
        detail: [reg.model, reg.msn ? `MSN ${reg.msn}` : "MSN not recorded"]
          .filter(Boolean)
          .join(" · "),
        serial: reg.msn,
        matchedOn,
        serialCheck: checkSerial(reg.msn, entries),
      });
      continue;
    }
    const comps = (ctx.componentsByTail.get(tail) ?? []).filter(
      (c) => c.kind === item.category,
    );
    let any = false;
    for (const c of comps) {
      const matchedOn =
        item.category === "appliance" && item.affectedTypes.length === 0
          ? null
          : matchDesignation(item.affectedTypes, componentDesignations(c));
      if (!matchedOn) continue;
      any = true;
      const target: TargetRef = { type: "component", id: c.id };
      lines.push({
        key: assessmentId(item.id, target),
        item,
        target,
        tail,
        kind: c.kind,
        position: c.position,
        title: componentTitle(c),
        detail: componentDetail(c),
        serial: c.serialNumber,
        matchedOn,
        serialCheck: checkSerial(c.serialNumber, entries),
      });
    }
    // Appliances aren't all registered up front, so an appliance record asks
    // every tracked aircraft without a matching one whether it is fitted.
    if (item.category === "appliance" && !any) {
      const target: TargetRef = { type: "aircraft", id: tail };
      lines.push({
        key: assessmentId(item.id, target),
        item,
        target,
        tail,
        kind: "fitted",
        position: "",
        title: "Fitted?",
        detail: "No matching appliance registered on this aircraft",
        serial: "",
        matchedOn: null,
        serialCheck: "none",
      });
    }
  }
  return lines;
}

// ── Answer state on a line ───────────────────────────────────────────────

export type LineState =
  | "not-assessed"
  | "reassess"
  | "na"
  | "open"
  | "amp"
  | "complied"
  | "not-adopted";

export function lineState(item: AdsbItem, a: Assessment | undefined): LineState {
  if (!a) return "not-assessed";
  if ((a.revision ?? "") !== (item.revision ?? "")) return "reassess";
  return a.status;
}

// Lines that want someone's attention (Review queue).
export function needsAttention(state: LineState): boolean {
  return state === "not-assessed" || state === "reassess" || state === "open";
}

// A line with nothing further to do: not applicable, not adopted, or
// complied. Complied on a *repetitive* record is not counted as done — a
// repeat can't be finished once (it belongs in the AMP), so such a line
// stays in view rather than quietly folding away. Settled lines stay on
// record and in the printed list; the default views just leave them out.
export function isSettled(item: AdsbItem, state: LineState): boolean {
  return (
    state === "na" ||
    state === "not-adopted" ||
    (state === "complied" && item.actionType !== "repetitive")
  );
}

// Natural sort for AD/SB numbers and anything with embedded numbers.
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}
