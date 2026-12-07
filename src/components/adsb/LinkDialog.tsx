import { FormEvent, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { itemName, ITEM_STATUS_LABEL } from "@/adsb/labels";
import { LINK_CHOICES, type LinkChoice } from "@/adsb/links";
import type { AdsbItem } from "@/adsb/types";
import { addLink } from "@/services/adsb";
import { ErrorNote, Field, Select } from "./formKit";

type Props = {
  item: AdsbItem | null; // null = closed
  items: AdsbItem[];
  onClose: () => void;
};

export default function LinkDialog({ item, items, onClose }: Props) {
  const [choice, setChoice] = useState<LinkChoice>("part");
  const [otherId, setOtherId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setChoice("part");
    setOtherId(null);
    setQ(item.number);
    setSaving(false);
    setError(null);
  }, [item]);

  const candidates = useMemo(() => {
    if (!item) return [];
    const s = q.trim().toLowerCase();
    return items
      .filter((o) => o.id !== item.id)
      .filter(
        (o) =>
          !s ||
          [o.number, o.part, o.subject, o.summary, o.kind].some((t) => t.toLowerCase().includes(s)),
      )
      .slice(0, 60);
  }, [items, item, q]);

  const other = otherId ? items.find((o) => o.id === otherId) : undefined;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!item || !otherId) {
      setError("Pick the record to link to.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await addLink(choice, item.id, otherId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't link.");
    } finally {
      setSaving(false);
    }
  };

  const supersedeNote =
    choice === "supersedes" && other
      ? `${itemName(other)} will be marked superseded.`
      : choice === "supersededBy" && item
        ? `${itemName(item)} will be marked superseded.`
        : null;

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={onSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Link record</DialogTitle>
            <DialogDescription>
              Links tie together the parts of one AD/SB (initial / repetitive / terminating), an AD
              and the SB it calls up, and a supersession.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-sm">
            <span className="label-eyebrow">This</span>
            <span className="font-mono text-[13px] font-bold">{item ? itemName(item) : ""}</span>
            <span className="label-eyebrow">Relation</span>
            <Select value={choice} onChange={(e) => setChoice(e.target.value as LinkChoice)}>
              {LINK_CHOICES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
            <span className="label-eyebrow">That</span>
            <span className="font-mono text-[13px] font-bold">
              {other ? itemName(other) : <span className="font-sans font-normal italic text-muted-foreground">pick below</span>}
            </span>
          </div>

          <Field label="Find the other record">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Number, subject…" className="pl-8" />
            </div>
          </Field>
          <div className="max-h-64 overflow-y-auto border border-foreground/15">
            {candidates.length === 0 ? (
              <p className="px-3 py-4 text-center text-sm text-muted-foreground">No matching records.</p>
            ) : (
              candidates.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setOtherId(o.id)}
                  className={cn(
                    "flex w-full items-baseline gap-3 border-b border-foreground/10 px-3 py-1.5 text-left last:border-b-0",
                    otherId === o.id ? "bg-foreground text-background" : "hover:bg-foreground/[0.04]",
                  )}
                >
                  <span className="shrink-0 font-mono text-[12px] font-bold">{itemName(o)}</span>
                  <span className="truncate text-[12px] opacity-80">{o.subject}</span>
                  {o.status !== "in-force" && (
                    <span className="ml-auto shrink-0 text-[10px] uppercase tracking-spec opacity-70">
                      {ITEM_STATUS_LABEL[o.status]}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>

          {supersedeNote && <p className="text-[12px] text-muted-foreground">{supersedeNote}</p>}
          <ErrorNote>{error}</ErrorNote>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !otherId}>
              {saving ? "Linking…" : "Link"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
