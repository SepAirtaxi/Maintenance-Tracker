import type { Timestamp } from "firebase/firestore";

// ── AD/SB Manager (08) ──────────────────────────────────────────────────
// See docs/adsb-manager.md for the decisions behind this model. In short:
// the module records the *disposition* of every AD/SB against every tracked
// aircraft / component. Done and due dates live in AMS, never here.

export type AdsbKind = "AD" | "SB";

// What the record is written against. Airframe records are answered per
// aircraft; engine / propeller / rotor / appliance records per component.
export type TargetCategory =
  | "airframe"
  | "engine"
  | "propeller"
  | "rotor"
  | "appliance";

// One record = one action of an AD/SB. An AD with an initial inspection,
// repetitive inspections and a terminating action is three records, linked
// as parts of the same AD — each gets its own answer per aircraft.
export type ActionType =
  | "one-time"
  | "initial"
  | "repetitive"
  | "terminating"
  | "on-findings"
  | "other";

export type ItemStatus = "in-force" | "superseded" | "cancelled";

export type AdAuthority =
  | "EASA"
  | "FAA"
  | "TCCA"
  | "DGAC"
  | "ENAC"
  | "LBA"
  | "SLV"
  | "CAA"
  | "Other";

// Links between records. Stored on the record they start from; shown from
// both ends (the far end reads the inverse wording).
export type LinkRel =
  | "part" // part of the same AD/SB (symmetric)
  | "terminates" // from terminates to
  | "callsUp" // from (AD) calls up to (SB)
  | "supersedes" // from supersedes to
  | "related"; // symmetric

export type ItemLink = { to: string; rel: LinkRel };

export type AdsbItem = {
  id: string;
  kind: AdsbKind;
  number: string;
  revision: string; // "" = original issue
  part: string; // label of this action within the AD/SB, e.g. "(g)(1)"
  actionType: ActionType;
  timing: string; // compliance time as written, e.g. "100 FH or 12 months"
  summary: string; // short corrective action, for the overview
  authority: AdAuthority | null; // ADs
  issuer: string; // SBs: manufacturer (Lycoming, Daher, …)
  subject: string;
  ata: string;
  issueDate: string; // YYYY-MM-DD or ""
  effectiveDate: string; // YYYY-MM-DD or ""
  status: ItemStatus;
  category: TargetCategory;
  affectedTypes: string[]; // type designation patterns
  serialRanges: string; // one entry per line
  conditions: string[]; // free-text conditions, checked by a person
  applicabilityText: string;
  url: string;
  remarks: string;
  links: ItemLink[];
  createdAt: Timestamp | null;
  createdBy: string;
  updatedAt: Timestamp | null;
  updatedBy: string;
};

// Answer on one line. No answer stored = "Not assessed".
export type AnswerStatus = "na" | "open" | "amp" | "complied" | "not-adopted";

export type NaReason =
  | "sn-range"
  | "pn"
  | "model"
  | "embodied"
  | "not-fitted"
  | "other";

export type TargetType = "aircraft" | "component";
export type TargetRef = { type: TargetType; id: string };

// Proof of a Complied answer (SEP, 2026-12-07): the work order, the date it
// was done and the aircraft's TTAF then (integer minutes, like every TTAF in
// the app). Only on Complied answers; imported ones carry AMS's values.
// Optional on history versions — older ones predate them.
export type ComplianceDetails = {
  wo: string;
  doneDate: string; // YYYY-MM-DD or ""
  doneTtaf: number | null; // minutes
};

export type AnswerVersion = Partial<ComplianceDetails> & {
  status: AnswerStatus;
  reason: NaReason | null;
  note: string;
  ref: string;
  revision: string;
  by: string;
  at: Timestamp;
};

export type Assessment = {
  id: string;
  itemId: string;
  targetType: TargetType;
  targetId: string;
  tail: string; // aircraft the target sat on when answered
  status: AnswerStatus;
  reason: NaReason | null;
  note: string; // reason detail / method or option used
  ref: string; // Complied: other reference, e.g. "AMS" or a work pack (optional)
  wo: string; // Complied: work order (optional)
  doneDate: string; // Complied: YYYY-MM-DD done (optional)
  doneTtaf: number | null; // Complied: aircraft TTAF when done, minutes (optional)
  revision: string; // item revision this answer was given against
  by: string; // initials
  at: Timestamp | null;
  history: AnswerVersion[]; // earlier answers, oldest first
};

// ── Component register ───────────────────────────────────────────────────

export type AirframeCategory = "aeroplane" | "helicopter";

// Airframe details + AD tracking switch, one per aircraft (doc id = tail).
export type FleetRegisterEntry = {
  tailNumber: string;
  status: string; // "Active" / "Inactive" as on the fleet sheet
  category: AirframeCategory;
  engineCount: 1 | 2;
  manufacturer: string;
  model: string; // exact model designation, used for airframe AD matching
  msn: string;
  year: string;
  tcHolder: string;
  remarks: string;
  adTracking: boolean;
  updatedAt: Timestamp | null;
  updatedBy: string;
};

export type ComponentKind = "engine" | "propeller" | "rotor" | "appliance";

// Engines/props: "single" on single-engine aircraft, "lh"/"rh" (#1/#2) on
// twins. Rotors: "main"/"tail". Appliances: "" (the description says what
// and where).
export type ComponentPosition = "single" | "lh" | "rh" | "main" | "tail" | "";

export type FleetComponent = {
  id: string;
  aircraftId: string | null; // tail it is installed on; null = not installed
  kind: ComponentKind;
  position: ComponentPosition;
  description: string; // appliances: "Magneto LH", "ELT", …
  make: string;
  model: string; // type designation used for AD matching (props: hub model)
  bladeModel: string; // propellers / rotors: blade model
  partNumber: string; // as marked / P/N, when it differs from the model
  serialNumber: string;
  overhaulDate: string; // YYYY-MM-DD or "" — last overhaul / rebuild
  remarks: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  updatedBy: string;
};
