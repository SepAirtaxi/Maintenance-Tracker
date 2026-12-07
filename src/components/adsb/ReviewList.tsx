import { useMemo, useState } from "react";
import { CheckCheck } from "lucide-react";
import { needsAttention, type LineState } from "@/adsb/matching";
import type { AdsbData, LineView } from "./useAdsbData";
import LinesTable from "./LinesTable";
import { BulkBar } from "./AircraftPanel";
import { Segmented, ZoneLabel } from "./formKit";

// Everything that wants a person: lines nobody has answered, answers given
// against an older revision, and "Open" lines (applies, but neither in the
// AMP nor complied). In-force records on tracked aircraft only.

type Filter = "all" | "not-assessed" | "reassess" | "open";

export function reviewLines(data: AdsbData): LineView[] {
  return data.allLines.filter((l) => l.item.status === "in-force" && needsAttention(l.state));
}

export default function ReviewList({
  data,
  onAnswer,
}: {
  data: AdsbData;
  onAnswer: (lines: LineView[]) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const all = useMemo(() => reviewLines(data), [data]);
  const count = (s: LineState) => all.filter((l) => l.state === s).length;
  const visible = filter === "all" ? all : all.filter((l) => l.state === filter);

  const byTail = useMemo(() => {
    const m = new Map<string, LineView[]>();
    for (const l of visible) {
      const list = m.get(l.tail) ?? [];
      list.push(l);
      m.set(l.tail, list);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [visible]);

  const selectedLines = visible.filter((l) => selected.has(l.key));

  if (all.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 border border-dashed border-foreground/25 bg-card/60 px-6 py-12 text-center">
        <CheckCheck className="h-6 w-6 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          {data.ctx.trackedTails.length === 0
            ? "No aircraft is tracked yet — switch tracking on in the Aircraft tab."
            : "Nothing to review: every line on the tracked aircraft has a current answer and none is open."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Segmented
        value={filter}
        onChange={(f) => {
          setFilter(f);
          setSelected(new Set());
        }}
        options={[
          { value: "all", label: <>All <span className="font-mono text-[9px] opacity-70">{all.length}</span></> },
          { value: "not-assessed", label: <>Not assessed <span className="font-mono text-[9px] opacity-70">{count("not-assessed")}</span></> },
          { value: "reassess", label: <>Re-assess <span className="font-mono text-[9px] opacity-70">{count("reassess")}</span></> },
          { value: "open", label: <>Open <span className="font-mono text-[9px] opacity-70">{count("open")}</span></> },
        ]}
      />

      {selectedLines.length > 0 && (
        <BulkBar count={selectedLines.length} onAnswer={() => onAnswer(selectedLines)} onClear={() => setSelected(new Set())} />
      )}

      {byTail.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing in this view.</p>
      ) : (
        byTail.map(([tail, lines]) => (
          <section key={tail} className="space-y-1.5">
            <ZoneLabel>
              <span className="font-mono">{tail}</span> · {lines.length} line{lines.length === 1 ? "" : "s"}
            </ZoneLabel>
            <LinesTable
              lines={lines}
              data={data}
              showTarget
              showItem
              selected={selected}
              onSelectedChange={setSelected}
              onAnswer={onAnswer}
            />
          </section>
        ))
      )}
    </div>
  );
}
