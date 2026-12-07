import type { AdsbItem, LinkRel } from "./types";

// A link is stored once, on the record it starts from ("this AD calls up
// that SB" sits on the AD). Both ends show it; the far end reads the
// inverse wording.

const OUT_LABEL: Record<LinkRel, string> = {
  part: "Same AD/SB",
  terminates: "Terminates",
  callsUp: "Calls up",
  supersedes: "Supersedes",
  related: "Related",
};

const IN_LABEL: Record<LinkRel, string> = {
  part: "Same AD/SB",
  terminates: "Terminated by",
  callsUp: "Called up by",
  supersedes: "Superseded by",
  related: "Related",
};

export type ResolvedLink = {
  other: AdsbItem;
  rel: LinkRel;
  direction: "out" | "in";
  label: string;
  // The record holding the stored link (needed to remove it).
  ownerId: string;
};

export function resolveLinks(
  item: AdsbItem,
  itemsById: Map<string, AdsbItem>,
  allItems: AdsbItem[],
): ResolvedLink[] {
  const out: ResolvedLink[] = [];
  const seen = new Set<string>();
  for (const l of item.links) {
    const other = itemsById.get(l.to);
    if (!other || other.id === item.id) continue;
    const key = `${l.rel}|${other.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ other, rel: l.rel, direction: "out", label: OUT_LABEL[l.rel], ownerId: item.id });
  }
  for (const o of allItems) {
    if (o.id === item.id) continue;
    for (const l of o.links) {
      if (l.to !== item.id) continue;
      // Symmetric links stored on both ends would show twice.
      const symmetric = l.rel === "part" || l.rel === "related";
      const key = symmetric ? `${l.rel}|${o.id}` : `in|${l.rel}|${o.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ other: o, rel: l.rel, direction: "in", label: IN_LABEL[l.rel], ownerId: o.id });
    }
  }
  const order: string[] = [
    "Same AD/SB",
    "Terminates",
    "Terminated by",
    "Calls up",
    "Called up by",
    "Supersedes",
    "Superseded by",
    "Related",
  ];
  return out.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
}

// Choices in the link dialog, worded from the record you're on.
export type LinkChoice =
  | "part"
  | "terminates"
  | "terminatedBy"
  | "callsUp"
  | "calledUpBy"
  | "supersedes"
  | "supersededBy"
  | "related";

export const LINK_CHOICES: { value: LinkChoice; label: string }[] = [
  { value: "part", label: "is part of the same AD/SB as" },
  { value: "terminates", label: "terminates" },
  { value: "terminatedBy", label: "is terminated by" },
  { value: "callsUp", label: "calls up" },
  { value: "calledUpBy", label: "is called up by" },
  { value: "supersedes", label: "supersedes" },
  { value: "supersededBy", label: "is superseded by" },
  { value: "related", label: "is related to" },
];

// Where a chosen link is stored: on this record or on the other one.
export function linkStorage(
  choice: LinkChoice,
  thisId: string,
  otherId: string,
): { from: string; to: string; rel: LinkRel } {
  switch (choice) {
    case "terminatedBy":
      return { from: otherId, to: thisId, rel: "terminates" };
    case "calledUpBy":
      return { from: otherId, to: thisId, rel: "callsUp" };
    case "supersededBy":
      return { from: otherId, to: thisId, rel: "supersedes" };
    default:
      return { from: thisId, to: otherId, rel: choice };
  }
}

// Every record joined to this one as "part of the same AD/SB", following
// the chain (A–B, B–C ⇒ A, B, C), excluding the record itself.
export function partSiblings(
  item: AdsbItem,
  itemsById: Map<string, AdsbItem>,
  allItems: AdsbItem[],
): AdsbItem[] {
  const seen = new Set<string>([item.id]);
  const queue = [item];
  const result: AdsbItem[] = [];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const l of resolveLinks(cur, itemsById, allItems)) {
      if (l.rel !== "part" || seen.has(l.other.id)) continue;
      seen.add(l.other.id);
      result.push(l.other);
      queue.push(l.other);
    }
  }
  return result;
}
