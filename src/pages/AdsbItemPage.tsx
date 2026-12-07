import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ExternalLink, Link2, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { isoToDmy } from "@/lib/dmy";
import {
  ACTION_TYPE_LABEL,
  AUTHORITIES,
  CATEGORY_LABEL,
  ITEM_STATUS_LABEL,
  NA_REASON_LABEL,
  ANSWER_LABEL,
  itemName,
  itemNumber,
} from "@/adsb/labels";
import { resolveLinks, type ResolvedLink } from "@/adsb/links";
import { lineState, parseSerialRanges } from "@/adsb/matching";
import type { AdsbItem, Assessment } from "@/adsb/types";
import { removeLink, saveAnswers, type ItemInput } from "@/services/adsb";
import { useAdsbData, type LineView } from "@/components/adsb/useAdsbData";
import LinesTable from "@/components/adsb/LinesTable";
import AnswerDialog from "@/components/adsb/AnswerDialog";
import LinkDialog from "@/components/adsb/LinkDialog";
import ItemFormDialog, { itemToInput, type CreateLink } from "@/components/adsb/ItemFormDialog";
import { BulkBar } from "@/components/adsb/AircraftPanel";
import { StatusChip, StateTally } from "@/components/adsb/StatusChip";
import { ComponentKindIcon } from "@/components/adsb/icons";
import { ErrorNote, ZoneLabel } from "@/components/adsb/formKit";

type FormState = { item: AdsbItem | null; prefill: ItemInput | null; link: CreateLink | null };

export default function AdsbItemPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const data = useAdsbData();
  const item = data.itemsById.get(id);

  const [answering, setAnswering] = useState<LineView[]>([]);
  const [linking, setLinking] = useState<AdsbItem | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const lines = useMemo(() => (item ? data.linesByItem.get(item.id) ?? [] : []), [item, data.linesByItem]);
  const links = useMemo(
    () => (item ? resolveLinks(item, data.itemsById, data.items) : []),
    [item, data.itemsById, data.items],
  );
  const orphans = item ? data.orphansByItem.get(item.id) ?? [] : [];

  if (data.loading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!item) {
    return (
      <div className="space-y-3">
        <BackLink />
        <ErrorNote>{data.error}</ErrorNote>
        <p className="text-sm text-muted-foreground">This record doesn’t exist (it may have been deleted).</p>
      </div>
    );
  }

  const authorityLabel =
    item.kind === "AD" ? AUTHORITIES.find((a) => a.value === item.authority)?.label ?? item.authority : item.issuer;
  const serialEntries = parseSerialRanges(item.serialRanges);
  const selectedLines = lines.filter((l) => selected.has(l.key));

  // New record starting from this one: same number and applicability, empty
  // action — linked as chosen.
  const startLinked = (link: CreateLink, kind = item.kind) => {
    const base = itemToInput(item);
    const prefill: ItemInput =
      kind === item.kind
        ? {
            ...base,
            part: "",
            actionType: link.choice === "part" ? "repetitive" : "one-time",
            timing: "",
            summary: "",
            remarks: "",
            // A superseding AD is a new AD: new number and dates, same
            // applicability as a starting point.
            ...(link.choice === "supersedes"
              ? { number: "", revision: "", issueDate: "", effectiveDate: "", url: "", actionType: base.actionType }
              : {}),
            status: "in-force",
          }
        : {
            ...base,
            kind,
            number: "",
            revision: "",
            part: "",
            actionType: "one-time",
            timing: "",
            summary: "",
            authority: null,
            issuer: "",
            subject: base.subject,
            issueDate: "",
            effectiveDate: "",
            url: "",
            remarks: "",
            status: "in-force",
          };
    setForm({ item: null, prefill, link });
  };

  const onQuickNa = async (l: LineView) => {
    setError(null);
    try {
      await saveAnswers(
        [{ item: l.item, target: l.target, tail: l.tail }],
        { status: "na", reason: "sn-range", note: l.serial ? `S/N ${l.serial} outside the affected range` : "", ref: "" },
        data.answers,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    }
  };

  const onRemoveLink = async (l: ResolvedLink) => {
    setError(null);
    try {
      const to = l.direction === "out" ? l.other.id : item.id;
      await removeLink(l.ownerId, { to, rel: l.rel });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't remove the link.");
    }
  };

  return (
    <div className="space-y-5">
      <BackLink />

      {/* Masthead */}
      <div className={cn("flex items-stretch border border-foreground/20 bg-card", item.status !== "in-force" && "opacity-80")}>
        <div
          className={cn(
            "flex w-20 shrink-0 items-center justify-center font-mono text-2xl font-bold",
            item.kind === "AD" ? "tail-stamp" : "border-r border-primary/40 text-primary",
          )}
        >
          {item.kind}
        </div>
        <div className="min-w-0 flex-1 space-y-1 px-4 py-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-mono text-lg font-bold">{itemNumber(item).replace(/^(AD|SB) /, "")}</span>
            <span className="border border-foreground/25 px-1.5 text-[10px] font-bold uppercase tracking-spec">
              {ACTION_TYPE_LABEL[item.actionType]}
              {item.part && <span className="ml-1 font-mono normal-case tracking-normal">{item.part}</span>}
            </span>
            <span
              className={cn(
                "px-1.5 text-[10px] font-bold uppercase tracking-spec",
                item.status === "in-force" ? "bg-primary/[0.08] text-primary" : "bg-muted text-muted-foreground",
              )}
            >
              {ITEM_STATUS_LABEL[item.status]}
            </span>
          </div>
          <h1 className="font-display text-xl font-medium leading-tight tracking-tight">{item.subject}</h1>
          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-muted-foreground">
            {authorityLabel && <span>{authorityLabel}</span>}
            {item.ata && <span>ATA {item.ata}</span>}
            {item.issueDate && <span>Issued <span className="font-mono">{isoToDmy(item.issueDate).replace(/-/g, ".")}</span></span>}
            {item.effectiveDate && <span>Effective <span className="font-mono">{isoToDmy(item.effectiveDate).replace(/-/g, ".")}</span></span>}
            {item.url && (
              <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-foreground underline-offset-2 hover:underline">
                Official document <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-start gap-2 border-l border-foreground/10 p-3">
          <Button variant="outline" size="sm" onClick={() => setForm({ item, prefill: null, link: null })}>
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
        </div>
      </div>

      <ErrorNote>{error ?? data.error}</ErrorNote>

      <div className="grid grid-cols-[minmax(0,1fr)_22rem] items-start gap-5">
        {/* Left: action + applicability */}
        <div className="space-y-4">
          <Panel label="Corrective action">
            {item.timing && <div className="font-mono text-[13px]">{item.timing}</div>}
            <p className="whitespace-pre-wrap text-sm leading-snug">
              {item.summary || <span className="italic text-muted-foreground">No summary</span>}
            </p>
          </Panel>

          <Panel label="Applicability">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <ComponentKindIcon kind={item.category} className="h-4 w-4" />
              <span className="font-semibold">{CATEGORY_LABEL[item.category]}</span>
              {item.affectedTypes.length ? (
                item.affectedTypes.map((t) => (
                  <span key={t} className="border border-foreground/25 bg-muted px-1.5 py-0.5 font-mono text-[12px]">
                    {t}
                  </span>
                ))
              ) : (
                <span className="text-[12px] italic text-muted-foreground">
                  {item.category === "appliance" ? "No models given — every tracked aircraft is asked" : "No affected types given — reaches nothing"}
                </span>
              )}
            </div>
            {serialEntries.length > 0 && (
              <div className="text-[12px]">
                <span className="label-eyebrow mr-2">S/N</span>
                <span className="font-mono">{serialEntries.map((e) => e.raw).join(" · ")}</span>
              </div>
            )}
            {item.conditions.length > 0 && (
              <div className="space-y-0.5">
                <span className="label-eyebrow">Other conditions</span>
                <ul className="text-[12px]">
                  {item.conditions.map((c) => (
                    <li key={c}>— {c}</li>
                  ))}
                </ul>
              </div>
            )}
            {item.applicabilityText && (
              <p className="whitespace-pre-wrap border-l-2 border-foreground/15 pl-3 text-[12px] leading-snug text-muted-foreground">
                {item.applicabilityText}
              </p>
            )}
          </Panel>

          {item.remarks && (
            <Panel label="Remarks">
              <p className="whitespace-pre-wrap text-sm">{item.remarks}</p>
            </Panel>
          )}
        </div>

        {/* Right: links */}
        <Panel
          label="Links"
          right={
            <button
              type="button"
              onClick={() => setLinking(item)}
              className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-spec text-muted-foreground hover:text-foreground"
            >
              <Link2 className="h-3 w-3" />
              Link existing
            </button>
          }
        >
          {links.length === 0 ? (
            <p className="text-[12px] text-muted-foreground">Not linked to any other record.</p>
          ) : (
            <ul className="space-y-1">
              {links.map((l) => (
                <LinkRow key={`${l.direction}-${l.rel}-${l.other.id}`} l={l} data={data} onRemove={() => onRemoveLink(l)} />
              ))}
            </ul>
          )}
          <div className="grid gap-1.5 border-t border-foreground/10 pt-2">
            <NewLinked onClick={() => startLinked({ choice: "part", other: item })}>
              Add another part of this {item.kind} (initial / repetitive / terminating)
            </NewLinked>
            {item.kind === "AD" && (
              <NewLinked onClick={() => startLinked({ choice: "calledUpBy", other: item }, "SB")}>
                Add an SB this AD calls up
              </NewLinked>
            )}
            <NewLinked onClick={() => startLinked({ choice: "supersedes", other: item })}>
              Add the record that supersedes this one
            </NewLinked>
          </div>
        </Panel>
      </div>

      {/* Lines */}
      <section className="space-y-2">
        <ZoneLabel right={<StateTally states={lines.map((l) => l.state)} />}>
          Fleet · {lines.length} line{lines.length === 1 ? "" : "s"}
        </ZoneLabel>
        {selectedLines.length > 0 && (
          <BulkBar count={selectedLines.length} onAnswer={() => setAnswering(selectedLines)} onClear={() => setSelected(new Set())} />
        )}
        <LinesTable
          lines={lines}
          data={data}
          showTarget
          showSerialCheck={serialEntries.length > 0}
          selected={selected}
          onSelectedChange={setSelected}
          onAnswer={setAnswering}
          onQuickNa={onQuickNa}
          empty={
            data.ctx.trackedTails.length === 0
              ? "No aircraft is tracked yet — switch tracking on in the Aircraft tab."
              : "This record reaches no tracked aircraft or component. Check the affected types, or the models in the component register."
          }
        />
      </section>

      {orphans.length > 0 && (
        <section className="space-y-2">
          <ZoneLabel>Answers no longer on a line · {orphans.length}</ZoneLabel>
          <p className="text-[12px] text-muted-foreground">
            Kept for the record: the aircraft is no longer tracked, the component was removed or re-identified,
            or the affected types changed.
          </p>
          <OrphanTable orphans={orphans} item={item} data={data} />
        </section>
      )}

      <p className="font-mono text-[11px] text-muted-foreground">
        Created {formatDate(item.createdAt)} {item.createdBy} · last changed {formatDate(item.updatedAt)} {item.updatedBy}
      </p>

      <AnswerDialog lines={answering} data={data} onClose={() => setAnswering([])} />
      <LinkDialog item={linking} items={data.items} onClose={() => setLinking(null)} />
      <ItemFormDialog
        open={form !== null}
        onOpenChange={(o) => !o && setForm(null)}
        item={form?.item ?? null}
        prefill={form?.prefill ?? null}
        createLink={form?.link ?? null}
        data={data}
        onSaved={(newId) => {
          if (newId === null) navigate("/adsb");
          else if (newId !== item.id) navigate(`/adsb/item/${newId}`);
        }}
      />
    </div>
  );
}

function BackLink() {
  return (
    <Link
      to="/adsb"
      className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-spec text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="h-3.5 w-3.5" />
      AD/SB library
    </Link>
  );
}

function Panel({
  label,
  right,
  children,
}: {
  label: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2 border border-foreground/20 bg-card px-4 py-3">
      <ZoneLabel right={right}>{label}</ZoneLabel>
      {children}
    </div>
  );
}

function NewLinked({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 border border-dashed border-foreground/25 px-2 py-1.5 text-left text-[11px] text-foreground/80 transition-colors hover:border-foreground/60 hover:text-foreground"
    >
      <Plus className="h-3 w-3 shrink-0" />
      {children}
    </button>
  );
}

function LinkRow({
  l,
  data,
  onRemove,
}: {
  l: ResolvedLink;
  data: ReturnType<typeof useAdsbData>;
  onRemove: () => void;
}) {
  const otherLines = data.linesByItem.get(l.other.id) ?? [];
  return (
    <li className="group flex items-start gap-2 border border-foreground/10 px-2 py-1.5">
      <div className="min-w-0 flex-1">
        <div className="label-eyebrow">{l.label}</div>
        <Link to={`/adsb/item/${l.other.id}`} className="font-mono text-[12px] font-bold hover:underline">
          {itemName(l.other)}
        </Link>
        {l.other.status !== "in-force" && (
          <span className="ml-1.5 text-[9px] font-bold uppercase tracking-spec text-muted-foreground">
            {ITEM_STATUS_LABEL[l.other.status]}
          </span>
        )}
        <div className="truncate text-[11px] text-muted-foreground">{l.other.summary || l.other.subject}</div>
        {otherLines.length > 0 && <StateTally states={otherLines.map((x) => x.state)} className="mt-1" />}
      </div>
      <button
        type="button"
        onClick={onRemove}
        title="Remove this link"
        className="text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}

function OrphanTable({
  orphans,
  item,
  data,
}: {
  orphans: Assessment[];
  item: AdsbItem;
  data: ReturnType<typeof useAdsbData>;
}) {
  return (
    <div className="border border-foreground/15 bg-card">
      {orphans.map((a) => {
        const comp = a.targetType === "component" ? data.ctx.componentsById.get(a.targetId) : undefined;
        const where =
          a.targetType === "aircraft"
            ? `${a.targetId} airframe`
            : comp
              ? `${comp.aircraftId ?? "not installed"} · ${comp.make} ${comp.model} S/N ${comp.serialNumber || "—"}`
              : `${a.tail} · component deleted`;
        return (
          <div key={a.id} className="flex items-center gap-3 border-b border-foreground/10 px-3 py-1.5 text-[12px] last:border-b-0">
            <span className="w-72 truncate font-mono">{where}</span>
            <StatusChip state={lineState(item, a)} />
            <span className="flex-1 truncate text-muted-foreground">
              {[a.status === "na" && a.reason ? NA_REASON_LABEL[a.reason] : ANSWER_LABEL[a.status], a.note].filter(Boolean).join(" — ")}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {a.by} {formatDate(a.at)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
