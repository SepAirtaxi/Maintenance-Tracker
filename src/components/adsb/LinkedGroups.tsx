import { useEffect, useMemo, useRef, useState } from "react";
import { Link2 } from "lucide-react";
import { itemSource } from "@/adsb/labels";
import { linkFamilies } from "@/adsb/links";
import { naturalCompare, normaliseDesignation } from "@/adsb/matching";
import type { ActionType, AdsbItem } from "@/adsb/types";
import type { AdsbData } from "./useAdsbData";
import { IdBox } from "./IdBox";
import { Tile } from "./RecordTile";
import { ZoneLabel } from "./formKit";

// Library, "Linked groups": records joined by links (steps of one AD, the
// SBs it calls up, what it superseded) sit together in one frame; records
// with no links follow in the plain grid. A family shows the members that
// are in the current view; "Show all" opens the whole family. Frames pack
// side by side — a pair takes two tile widths, AD 2018-0030's eleven take
// whole rows.

type Props = {
  data: AdsbData;
  visible: AdsbItem[]; // in this view, already sorted
  onOpen: (id: string) => void;
};

const TILE_MIN = 288; // 18rem, as the plain grid
const GAP = 8;

const ACTION_ORDER: ActionType[] = ["initial", "one-time", "repetitive", "on-findings", "terminating", "other"];
const numberKey = (i: AdsbItem) => `${i.kind}|${itemSource(i).toLowerCase()}|${normaliseDesignation(i.number)}`;

type Family = { id: string; head: AdsbItem; members: AdsbItem[]; shown: AdsbItem[] };

export default function LinkedGroups({ data, visible, onOpen }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const wrapRef = useRef<HTMLDivElement>(null);
  const cols = useColumns(wrapRef);

  const familyOf = useMemo(() => linkFamilies(data.items), [data.items]);

  const { families, unlinked } = useMemo(() => {
    const all = new Map<string, AdsbItem[]>();
    for (const i of data.items) {
      const f = familyOf.get(i.id);
      if (!f) continue;
      const list = all.get(f) ?? [];
      list.push(i);
      all.set(f, list);
    }
    const shownBy = new Map<string, AdsbItem[]>();
    const unlinked: AdsbItem[] = [];
    for (const i of visible) {
      const f = familyOf.get(i.id);
      if (!f) {
        unlinked.push(i);
        continue;
      }
      const list = shownBy.get(f) ?? [];
      list.push(i);
      shownBy.set(f, list);
    }
    const families: Family[] = [...shownBy.keys()].map((id) => {
      const members = all.get(id) ?? [];
      const head = familyHead(members);
      const order = memberOrder(head);
      return { id, head, members: [...members].sort(order), shown: [...shownBy.get(id)!].sort(order) };
    });
    families.sort(
      (a, b) =>
        naturalCompare(b.head.number, a.head.number) || itemSource(a.head).localeCompare(itemSource(b.head)),
    );
    return { families, unlinked };
  }, [data.items, familyOf, visible]);

  const toggle = (id: string) =>
    setExpanded((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const linesOf = (i: AdsbItem) => data.linesByItem.get(i.id) ?? [];

  return (
    <div ref={wrapRef} className="space-y-4">
      {families.length > 0 && (
        <section className="space-y-2">
          <ZoneLabel>
            Linked groups · <span className="tabular-nums">{families.length}</span>
          </ZoneLabel>
          <div
            className="grid grid-flow-row-dense gap-2"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {families.map((f) => {
              const open = expanded.has(f.id);
              const tiles = open ? f.members : f.shown;
              const span = Math.min(tiles.length, cols);
              const hidden = f.members.length - f.shown.length;
              return (
                <div
                  key={f.id}
                  className="flex min-w-0 flex-col gap-1.5 border border-foreground/25 bg-foreground/[0.035] p-1.5"
                  style={{ gridColumn: `span ${span}` }}
                >
                  <div className="flex min-w-0 items-center gap-2 px-1 pt-0.5">
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <IdBox item={f.head} size="xs" />
                    <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">{f.head.subject}</span>
                    <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                      {f.members.length} linked
                    </span>
                    {(hidden > 0 || open) && (
                      <button
                        type="button"
                        onClick={() => toggle(f.id)}
                        title={
                          open
                            ? "Show only the records in this view"
                            : `${hidden} more in this group, outside the current view`
                        }
                        className="shrink-0 border border-foreground/25 bg-card px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none tracking-spec text-muted-foreground transition-colors hover:border-foreground/60 hover:text-foreground"
                      >
                        {open ? "This view only" : `+${hidden} more`}
                      </button>
                    )}
                  </div>
                  <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}>
                    {tiles.map((i) => (
                      <Tile key={i.id} item={i} lines={linesOf(i)} onOpen={() => onOpen(i.id)} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {unlinked.length > 0 && (
        <section className="space-y-2">
          <ZoneLabel>
            Not linked · <span className="tabular-nums">{unlinked.length}</span>
          </ZoneLabel>
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {unlinked.map((i) => (
              <Tile key={i.id} item={i} lines={linesOf(i)} onOpen={() => onOpen(i.id)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// The record a family is named after: an AD in force, from the number with
// the most members (AD 2018-0030 over its SB and the old DGAC AD), first
// step first.
function familyHead(members: AdsbItem[]): AdsbItem {
  const count = new Map<string, number>();
  for (const m of members) count.set(numberKey(m), (count.get(numberKey(m)) ?? 0) + 1);
  const rank = (m: AdsbItem) => [
    m.status === "in-force" ? 0 : 1,
    m.kind === "AD" ? 0 : 1,
    -(count.get(numberKey(m)) ?? 0),
  ];
  return [...members].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let k = 0; k < ra.length; k++) if (ra[k] !== rb[k]) return ra[k] - rb[k];
    return (
      naturalCompare(b.number, a.number) ||
      ACTION_ORDER.indexOf(a.actionType) - ACTION_ORDER.indexOf(b.actionType) ||
      naturalCompare(a.part, b.part)
    );
  })[0];
}

// Inside a family: the head's own steps first, then other ADs, then SBs.
function memberOrder(head: AdsbItem) {
  const hk = numberKey(head);
  return (a: AdsbItem, b: AdsbItem) =>
    (numberKey(a) === hk ? 0 : 1) - (numberKey(b) === hk ? 0 : 1) ||
    a.kind.localeCompare(b.kind) ||
    naturalCompare(b.number, a.number) ||
    ACTION_ORDER.indexOf(a.actionType) - ACTION_ORDER.indexOf(b.actionType) ||
    naturalCompare(a.part, b.part);
}

// How many 18rem tile columns fit — family frames span that many at most.
function useColumns(ref: React.RefObject<HTMLDivElement>): number {
  const [cols, setCols] = useState(4);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (w: number) => setCols(Math.max(1, Math.floor((w + GAP) / (TILE_MIN + GAP))));
    measure(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return cols;
}
