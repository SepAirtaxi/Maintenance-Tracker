import { FormEvent, KeyboardEvent, useEffect, useMemo, useState } from "react";
import { Check, Link2, Plus, Trash2, X } from "lucide-react";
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
import { DateInput } from "@/components/ui/date-input";
import { cn } from "@/lib/utils";
import {
  ACTION_TYPES,
  ACTION_TYPE_LABEL,
  AUTHORITIES,
  CATEGORIES,
  CATEGORY_LABEL,
  ITEM_STATUS_LABEL,
} from "@/adsb/labels";
import { LINK_CHOICES, partSiblings, type LinkChoice } from "@/adsb/links";
import { computeLines, normaliseDesignation, parseSerialRanges } from "@/adsb/matching";
import type { AdsbItem, AdsbKind, ItemStatus, TargetCategory } from "@/adsb/types";
import { createItem, deleteItem, updateItem, type ItemInput } from "@/services/adsb";
import type { AdsbData } from "./useAdsbData";
import { ErrorNote, Field, Section, Segmented, Select, TextArea } from "./formKit";
import { ItemRef } from "./IdBox";

export type CreateLink = { choice: LinkChoice; other: AdsbItem };

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item: AdsbItem | null; // null = new
  prefill: ItemInput | null; // new record: start from these values
  createLink: CreateLink | null; // new record: link it to this one on save
  data: AdsbData;
  onSaved?: (id: string | null) => void; // null = deleted
};

export function blankItem(kind: AdsbKind): ItemInput {
  return {
    kind,
    number: "",
    revision: "",
    part: "",
    actionType: "one-time",
    timing: "",
    summary: "",
    authority: kind === "AD" ? "EASA" : null,
    issuer: "",
    subject: "",
    ata: "",
    issueDate: "",
    effectiveDate: "",
    status: "in-force",
    category: "airframe",
    affectedTypes: [],
    serialRanges: "",
    conditions: [],
    applicabilityText: "",
    url: "",
    remarks: "",
  };
}

export function itemToInput(i: AdsbItem): ItemInput {
  const {
    id: _id,
    links: _l,
    createdAt: _ca,
    createdBy: _cb,
    updatedAt: _ua,
    updatedBy: _ub,
    ...rest
  } = i;
  return rest;
}

export default function ItemFormDialog({
  open,
  onOpenChange,
  item,
  prefill,
  createLink,
  data,
  onSaved,
}: Props) {
  const isEdit = item !== null;
  const [f, setF] = useState<ItemInput>(() => blankItem("AD"));
  const [conditionsText, setConditionsText] = useState("");
  const [typeDraft, setTypeDraft] = useState("");
  const [copyToParts, setCopyToParts] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const start = item ? itemToInput(item) : (prefill ?? blankItem("AD"));
    setF(start);
    setConditionsText(start.conditions.join("\n"));
    setTypeDraft("");
    setCopyToParts(true);
    setSaving(false);
    setConfirmDelete(false);
    setError(null);
  }, [open, item, prefill]);

  const set = <K extends keyof ItemInput>(k: K, v: ItemInput[K]) =>
    setF((p) => ({ ...p, [k]: v }));

  const siblings = useMemo(
    () => (item ? partSiblings(item, data.itemsById, data.items) : []),
    [item, data.itemsById, data.items],
  );
  const answerCount = useMemo(
    () => (item ? [...data.answers.values()].filter((a) => a.itemId === item.id).length : 0),
    [item, data.answers],
  );

  // Designations present in the fleet for the chosen category — tick to add.
  const fleetTypes = useMemo(() => {
    const out = new Set<string>();
    if (f.category === "airframe") {
      for (const a of data.ownFleet) {
        const m = data.registerFor(a.tailNumber).model;
        if (m) out.add(m);
      }
    } else {
      for (const c of data.components) {
        if (c.kind !== f.category) continue;
        if (c.model) out.add(c.model);
        if (c.bladeModel) out.add(c.bladeModel);
      }
    }
    return [...out].sort((a, b) => a.localeCompare(b));
  }, [f.category, data]);

  // Live preview: which aircraft / components this record reaches, tracked
  // or not.
  const preview = useMemo(() => {
    const temp: AdsbItem = {
      ...f,
      id: item?.id ?? "preview",
      conditions: [],
      links: [],
      createdAt: null,
      createdBy: "",
      updatedAt: null,
      updatedBy: "",
    };
    const allTails = data.ownFleet.map((a) => a.tailNumber);
    const regAll = new Map(allTails.map((t) => [t, data.registerFor(t)]));
    const lines = computeLines(temp, { ...data.ctx, trackedTails: allTails, register: regAll });
    const tracked = new Set(data.ctx.trackedTails);
    return lines.filter((l) => l.kind !== "fitted").map((l) => ({ ...l, tracked: tracked.has(l.tail) }));
  }, [f, item, data]);

  const serialEntries = useMemo(() => parseSerialRanges(f.serialRanges), [f.serialRanges]);

  const addType = (t: string) => {
    const v = t.trim();
    if (!v) return;
    if (f.affectedTypes.some((x) => normaliseDesignation(x) === normaliseDesignation(v))) return;
    set("affectedTypes", [...f.affectedTypes, v]);
  };
  const toggleType = (t: string) => {
    const has = f.affectedTypes.some((x) => normaliseDesignation(x) === normaliseDesignation(t));
    set(
      "affectedTypes",
      has
        ? f.affectedTypes.filter((x) => normaliseDesignation(x) !== normaliseDesignation(t))
        : [...f.affectedTypes, t],
    );
  };
  const onTypeKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addType(typeDraft);
      setTypeDraft("");
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const pending = typeDraft.trim();
    const input: ItemInput = {
      ...f,
      affectedTypes: pending ? [...f.affectedTypes, pending] : f.affectedTypes,
      conditions: conditionsText.split(/\r?\n/),
    };
    setSaving(true);
    try {
      if (item) {
        await updateItem(item.id, input, copyToParts ? siblings.map((s) => s.id) : []);
        onSaved?.(item.id);
      } else {
        const id = await createItem(
          input,
          createLink ? { choice: createLink.choice, otherId: createLink.other.id } : undefined,
        );
        onSaved?.(id);
      }
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!item) return;
    setSaving(true);
    setError(null);
    try {
      await deleteItem(item, data.items, answerCount);
      onOpenChange(false);
      onSaved?.(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete.");
      setConfirmDelete(false);
    } finally {
      setSaving(false);
    }
  };

  const linkLabel = createLink
    ? LINK_CHOICES.find((c) => c.value === createLink.choice)?.label ?? ""
    : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <form onSubmit={onSubmit} className="space-y-6">
          <DialogHeader>
            <DialogTitle>
              {isEdit ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  Edit <ItemRef item={item!} size="md" />
                </span>
              ) : (
                `New ${f.kind}`
              )}
            </DialogTitle>
            <DialogDescription>
              One record per action. An AD with initial, repetitive and terminating actions is
              three records, linked as parts of the same AD — each gets its own answer per aircraft.
            </DialogDescription>
          </DialogHeader>

          {createLink && (
            <p className="flex items-center gap-2 border border-foreground/15 bg-muted/40 px-3 py-2 text-[12px]">
              <Link2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                The new record <b>{linkLabel}</b>{" "}
                <ItemRef item={createLink.other} size="xs" />
              </span>
            </p>
          )}

          <Section label="Identity">
            {!isEdit && !createLink && (
              <Field label="Kind">
                <Segmented
                  value={f.kind}
                  onChange={(k) =>
                    setF((p) => ({ ...p, kind: k, authority: k === "AD" ? (p.authority ?? "EASA") : null }))
                  }
                  options={[
                    { value: "AD", label: "AD — airworthiness directive" },
                    { value: "SB", label: "SB — service bulletin" },
                  ]}
                />
              </Field>
            )}
            <div className="grid grid-cols-[1fr_6rem_14rem] gap-3">
              <Field label="Number" htmlFor="iNum">
                <Input
                  id="iNum"
                  value={f.number}
                  onChange={(e) => set("number", e.target.value)}
                  required
                  placeholder={f.kind === "AD" ? "e.g. 2019-0123 or 2005-19-11" : "e.g. SB 10-123 or MSB 632B"}
                  className="font-mono"
                  spellCheck={false}
                />
              </Field>
              <Field label="Revision" htmlFor="iRev">
                <Input
                  id="iRev"
                  value={f.revision}
                  onChange={(e) => set("revision", e.target.value)}
                  placeholder="R1"
                  className="font-mono"
                  spellCheck={false}
                />
              </Field>
              {f.kind === "AD" ? (
                <Field label="Issuing authority" htmlFor="iAuth">
                  <Select
                    id="iAuth"
                    value={f.authority ?? "EASA"}
                    onChange={(e) => set("authority", e.target.value as ItemInput["authority"])}
                  >
                    {AUTHORITIES.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <Field label="Issued by" htmlFor="iIssuer">
                  <Input
                    id="iIssuer"
                    value={f.issuer}
                    onChange={(e) => set("issuer", e.target.value)}
                    placeholder="e.g. Lycoming, Daher"
                  />
                </Field>
              )}
            </div>
            <Field label="Subject" htmlFor="iSubject">
              <Input
                id="iSubject"
                value={f.subject}
                onChange={(e) => set("subject", e.target.value)}
                required
                placeholder="e.g. Engine — crankshaft gear retaining bolt"
              />
            </Field>
            <div className="grid grid-cols-[6rem_1fr_1fr_10rem] gap-3">
              <Field label="ATA" htmlFor="iAta">
                <Input
                  id="iAta"
                  value={f.ata}
                  onChange={(e) => set("ata", e.target.value)}
                  placeholder="72"
                  className="font-mono"
                />
              </Field>
              <Field label="Issue date" htmlFor="iIssue">
                <DateInput id="iIssue" value={f.issueDate} onChange={(v) => set("issueDate", v)} />
              </Field>
              <Field label="Effective date" htmlFor="iEff">
                <DateInput id="iEff" value={f.effectiveDate} onChange={(v) => set("effectiveDate", v)} />
              </Field>
              <Field label="Status" htmlFor="iStatus">
                <Select
                  id="iStatus"
                  value={f.status}
                  onChange={(e) => set("status", e.target.value as ItemStatus)}
                >
                  {(Object.keys(ITEM_STATUS_LABEL) as ItemStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {ITEM_STATUS_LABEL[s]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Link to the official document (optional)" htmlFor="iUrl">
              <Input
                id="iUrl"
                value={f.url}
                onChange={(e) => set("url", e.target.value)}
                placeholder="https://ad.easa.europa.eu/ad/…"
                spellCheck={false}
              />
            </Field>
          </Section>

          <Section label="This action">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Action type">
                <Segmented
                  value={f.actionType}
                  onChange={(v) => set("actionType", v)}
                  options={ACTION_TYPES.map((t) => ({ value: t, label: ACTION_TYPE_LABEL[t] }))}
                />
              </Field>
              <Field label="Part / paragraph" htmlFor="iPart" className="w-36">
                <Input
                  id="iPart"
                  value={f.part}
                  onChange={(e) => set("part", e.target.value)}
                  placeholder="(g)(1)"
                  className="font-mono"
                />
              </Field>
            </div>
            <Field label="Compliance time, as written" htmlFor="iTiming">
              <Input
                id="iTiming"
                value={f.timing}
                onChange={(e) => set("timing", e.target.value)}
                placeholder={
                  f.actionType === "repetitive"
                    ? "e.g. every 100 FH or 12 months, whichever first"
                    : "e.g. within 50 FH after the effective date"
                }
              />
            </Field>
            <Field label="Corrective action — short" htmlFor="iSummary">
              <TextArea
                id="iSummary"
                rows={2}
                value={f.summary}
                onChange={(e) => set("summary", e.target.value)}
                placeholder="e.g. Inspect the bolts for torque; replace any cracked bolt before further flight."
              />
            </Field>
          </Section>

          <Section
            label="Applicability"
            hint="The system lists every tracked aircraft / component this reaches; a person answers each line."
          >
            <Field label="Written against">
              <Segmented
                value={f.category}
                onChange={(c: TargetCategory) => set("category", c)}
                options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
              />
            </Field>

            <Field
              label={f.category === "appliance" ? "Affected models / P/Ns" : "Affected type designations"}
              hint={
                <>
                  A designation covers everything that starts with it — <span className="font-mono">O-320</span> covers
                  every O-320 model; spaces, dots and hyphens are ignored; <span className="font-mono">*</span> stands for
                  anything. {f.category === "appliance" && "Leave empty to ask every tracked aircraft whether it is fitted."}
                </>
              }
            >
              <div className="flex flex-wrap items-center gap-1.5 border border-foreground/30 bg-card px-2 py-1.5">
                {f.affectedTypes.map((t) => (
                  <span key={t} className="inline-flex items-center gap-1 border border-foreground/25 bg-muted px-1.5 py-0.5 font-mono text-[12px]">
                    {t}
                    <button type="button" onClick={() => toggleType(t)} title="Remove" className="text-muted-foreground hover:text-foreground">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                <input
                  value={typeDraft}
                  onChange={(e) => setTypeDraft(e.target.value)}
                  onKeyDown={onTypeKey}
                  onBlur={() => {
                    addType(typeDraft);
                    setTypeDraft("");
                  }}
                  placeholder={f.affectedTypes.length ? "Add another…" : "Type and press Enter, e.g. TB 9"}
                  className="min-w-[10rem] flex-1 bg-transparent font-mono text-sm outline-none placeholder:font-sans placeholder:italic placeholder:text-muted-foreground"
                />
              </div>
              {fleetTypes.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  <span className="label-eyebrow mr-1">In the fleet</span>
                  {fleetTypes.map((t) => {
                    const on = f.affectedTypes.some((x) => normaliseDesignation(x) === normaliseDesignation(t));
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleType(t)}
                        className={cn(
                          "inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[11px] transition-colors",
                          on
                            ? "border-foreground bg-foreground text-background"
                            : "border-foreground/20 text-foreground/75 hover:border-foreground/60",
                        )}
                      >
                        {on ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                        {t}
                      </button>
                    );
                  })}
                </div>
              )}
            </Field>

            <div className="border border-foreground/15 bg-muted/30 px-3 py-2">
              <div className="label-eyebrow mb-1">Reaches now</div>
              {preview.length === 0 ? (
                <p className="text-[12px] text-muted-foreground">
                  {f.category === "appliance"
                    ? "No registered appliance matches — every tracked aircraft gets an appliance line to answer."
                    : "Nothing in the fleet matches yet."}
                </p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {preview.map((l) => (
                    <span
                      key={l.key}
                      title={l.tracked ? "Tracked — gets a line to answer" : "Not tracked yet — no line until tracking is switched on"}
                      className={cn(
                        "border px-1.5 py-0.5 font-mono text-[11px]",
                        l.tracked ? "border-foreground/40 bg-card" : "border-dashed border-foreground/20 text-muted-foreground",
                      )}
                    >
                      {l.tail} · {l.title}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Serial-number ranges (optional)"
                htmlFor="iSn"
                hint={
                  serialEntries.length
                    ? `${serialEntries.length} entr${serialEntries.length === 1 ? "y" : "ies"} read: ${serialEntries
                        .map((e) => (e.kind === "range" ? `${e.a} → ${e.b}` : e.kind === "from" ? `${e.a} →` : e.kind === "upto" ? `→ ${e.b}` : e.a))
                        .join(" · ")}`
                    : "One per line — the S/N check suggests N/A when a S/N falls outside."
                }
              >
                <TextArea
                  id="iSn"
                  rows={4}
                  value={f.serialRanges}
                  onChange={(e) => set("serialRanges", e.target.value)}
                  placeholder={"1000 to 1500\n2000 and subsequent\nup to 999\nL-10000-39A to L-20000-39A"}
                  className="font-mono text-[12px]"
                  spellCheck={false}
                />
              </Field>
              <Field
                label="Other conditions (optional)"
                htmlFor="iCond"
                hint="One per line — shown as a checklist when answering (overhaul dates, mods embodied, equipment fitted…)."
              >
                <TextArea
                  id="iCond"
                  rows={4}
                  value={conditionsText}
                  onChange={(e) => setConditionsText(e.target.value)}
                  placeholder={"Overhauled between 01.2015 and 06.2016\nWithout SB 10-123 embodied"}
                  className="text-[12px]"
                />
              </Field>
            </div>
            <Field label="Applicability as written (optional)" htmlFor="iApp">
              <TextArea
                id="iApp"
                rows={3}
                value={f.applicabilityText}
                onChange={(e) => set("applicabilityText", e.target.value)}
                placeholder="Paste or summarise the AD's applicability paragraph."
                className="text-[12px]"
              />
            </Field>
          </Section>

          <Section label="Remarks">
            <TextArea
              rows={2}
              value={f.remarks}
              onChange={(e) => set("remarks", e.target.value)}
              placeholder="Optional"
            />
          </Section>

          {isEdit && siblings.length > 0 && (
            <button
              type="button"
              onClick={() => setCopyToParts((v) => !v)}
              className="flex w-full items-start gap-2 border border-foreground/15 px-3 py-2 text-left text-[12px]"
            >
              <span
                className={cn(
                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border",
                  copyToParts ? "border-foreground bg-foreground text-background" : "border-foreground/35",
                )}
              >
                {copyToParts && <Check className="h-3 w-3" />}
              </span>
              <span>
                Copy the shared details (number, revision, dates, subject, status, applicability) to the
                linked parts:{" "}
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 align-middle">
                  {siblings.map((s) => (
                    <ItemRef key={s.id} item={s} size="xs" />
                  ))}
                </span>
              </span>
            </button>
          )}

          <ErrorNote>{error}</ErrorNote>

          <DialogFooter className="sm:justify-between">
            <div>
              {isEdit &&
                (confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Delete this record?</span>
                    <Button type="button" variant="destructive" size="sm" onClick={onDelete} disabled={saving}>
                      Delete
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                      Keep
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmDelete(true)}
                    title={answerCount ? "Has answers — set it to cancelled or superseded instead" : "Delete a record entered by mistake"}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                ))}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : isEdit ? "Save" : `Create ${f.kind}`}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
