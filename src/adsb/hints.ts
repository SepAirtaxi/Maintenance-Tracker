import { resolveLinks } from "./links";
import { assessmentId, lineState, type Line } from "./matching";
import { LINE_STATE_LABEL } from "./labels";
import type { AdsbItem, Assessment } from "./types";

// Short notes on a line drawn from the record's links: a terminating action
// complied on the same aircraft/component, or the AD that calls up this SB
// and how that AD stands there. The other record is returned as a record
// (not text) so the screen can show it as an ID box.
export type LineHint = { lead: string; item: AdsbItem; tail: string };

export function lineHints(
  line: Line,
  itemsById: Map<string, AdsbItem>,
  allItems: AdsbItem[],
  answers: Map<string, Assessment>,
): LineHint[] {
  const out: LineHint[] = [];
  for (const l of resolveLinks(line.item, itemsById, allItems)) {
    const other = l.other;
    const a = answers.get(assessmentId(other.id, line.target));
    if (l.rel === "terminates" && l.direction === "in" && a?.status === "complied") {
      out.push({ lead: "Terminated by", item: other, tail: "complied" });
    }
    if (l.rel === "callsUp" && l.direction === "in") {
      out.push({ lead: "Called up by", item: other, tail: `${LINE_STATE_LABEL[lineState(other, a)].toLowerCase()} here` });
    }
  }
  return out;
}
