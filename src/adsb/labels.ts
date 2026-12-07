import type {
  ActionType,
  AdAuthority,
  AdsbItem,
  AnswerStatus,
  ItemStatus,
  NaReason,
  TargetCategory,
} from "./types";
import type { LineState } from "./matching";

export const CATEGORY_LABEL: Record<TargetCategory, string> = {
  airframe: "Airframe",
  engine: "Engine",
  propeller: "Propeller",
  rotor: "Rotor",
  appliance: "Appliance",
};

export const CATEGORIES: TargetCategory[] = [
  "airframe",
  "engine",
  "propeller",
  "rotor",
  "appliance",
];

export const ACTION_TYPE_LABEL: Record<ActionType, string> = {
  "one-time": "One-time",
  initial: "Initial",
  repetitive: "Repetitive",
  terminating: "Terminating",
  "on-findings": "On findings",
  other: "Other",
};

export const ACTION_TYPES: ActionType[] = [
  "one-time",
  "initial",
  "repetitive",
  "terminating",
  "on-findings",
  "other",
];

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
  "in-force": "In force",
  superseded: "Superseded",
  cancelled: "Cancelled",
};

export const AUTHORITIES: { value: AdAuthority; label: string }[] = [
  { value: "EASA", label: "EASA" },
  { value: "FAA", label: "FAA (USA)" },
  { value: "TCCA", label: "Transport Canada" },
  { value: "DGAC", label: "DGAC France (pre-2003)" },
  { value: "ENAC", label: "ENAC/RAI Italy (pre-2003)" },
  { value: "LBA", label: "LBA Germany (pre-2003)" },
  { value: "SLV", label: "SLV Denmark (pre-2003)" },
  { value: "CAA", label: "UK CAA" },
  { value: "Other", label: "Other" },
];

export const ANSWER_LABEL: Record<AnswerStatus, string> = {
  na: "Not applicable",
  open: "Open",
  amp: "Active in AMP",
  complied: "Complied",
  "not-adopted": "Not adopted",
};

export const ANSWER_HELP: Record<AnswerStatus, string> = {
  na: "Does not apply to this aircraft / component — give the reason.",
  open: "Applies, but is neither in the AMP nor complied yet.",
  amp: "Applies and is controlled through the AMP (timing tracked in AMS).",
  complied: "One-time or terminating action done — nothing further.",
  "not-adopted": "SB assessed and deliberately not adopted — give the reason.",
};

export const LINE_STATE_LABEL: Record<LineState, string> = {
  "not-assessed": "Not assessed",
  reassess: "Re-assess",
  ...ANSWER_LABEL,
};

export const NA_REASON_LABEL: Record<NaReason, string> = {
  "sn-range": "S/N outside affected range",
  pn: "P/N not installed",
  model: "Model not affected",
  embodied: "Mod / SB already embodied",
  "not-fitted": "Not fitted",
  other: "Other",
};

export const NA_REASONS: NaReason[] = [
  "sn-range",
  "pn",
  "model",
  "embodied",
  "not-fitted",
  "other",
];

// "AD 2019-0123 R1", "SB 10-123"
export function itemNumber(item: Pick<AdsbItem, "kind" | "number" | "revision">): string {
  return [item.kind, item.number, item.revision].filter((s) => s && s.trim()).join(" ");
}

// "AD 2019-0123 R1 · Repetitive (g)(2)"
export function itemName(item: AdsbItem): string {
  const part = [ACTION_TYPE_LABEL[item.actionType], item.part].filter((s) => s && s.trim()).join(" ");
  return `${itemNumber(item)} · ${part}`;
}

export function itemSource(item: AdsbItem): string {
  return item.kind === "AD" ? (item.authority ?? "") : item.issuer;
}
