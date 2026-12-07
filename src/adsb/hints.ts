import { resolveLinks } from "./links";
import { assessmentId, lineState, type Line } from "./matching";
import { itemName, LINE_STATE_LABEL } from "./labels";
import type { AdsbItem, Assessment } from "./types";

// Short notes on a line drawn from the record's links: a terminating action
// complied on the same aircraft/component, or the AD that calls up this SB
// and how that AD stands there.
export function lineHints(
  line: Line,
  itemsById: Map<string, AdsbItem>,
  allItems: AdsbItem[],
  answers: Map<string, Assessment>,
): string[] {
  const out: string[] = [];
  for (const l of resolveLinks(line.item, itemsById, allItems)) {
    const other = l.other;
    const a = answers.get(assessmentId(other.id, line.target));
    if (l.rel === "terminates" && l.direction === "in" && a?.status === "complied") {
      out.push(`Terminated by ${itemName(other)} — complied`);
    }
    if (l.rel === "callsUp" && l.direction === "in") {
      out.push(`Called up by ${itemName(other)} — ${LINE_STATE_LABEL[lineState(other, a)].toLowerCase()} here`);
    }
  }
  return out;
}
