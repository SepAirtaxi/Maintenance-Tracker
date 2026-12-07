import { FormEvent, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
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
import {
  createComponent,
  deleteComponent,
  updateComponent,
  type ComponentInput,
} from "@/services/fleetRegister";
import { COMPONENT_KIND_LABEL, POSITION_LABEL } from "@/adsb/matching";
import type {
  ComponentKind,
  ComponentPosition,
  FleetComponent,
  FleetRegisterEntry,
} from "@/adsb/types";
import { ErrorNote, Field, Section, Segmented, Select, TextArea } from "./formKit";
import { ComponentKindIcon } from "./icons";

export type ComponentPreset = {
  aircraftId: string | null;
  kind: ComponentKind;
  position: ComponentPosition;
};

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  component: FleetComponent | null; // null = new
  preset: ComponentPreset | null;
  tails: string[];
  registerFor: (tail: string) => FleetRegisterEntry;
  answerCount: number; // AD/SB answers recorded against this component
};

function positionsFor(kind: ComponentKind, reg: FleetRegisterEntry | null): ComponentPosition[] {
  if (kind === "rotor") return ["main", "tail"];
  if (kind === "appliance") return [""];
  return reg?.engineCount === 2 ? ["lh", "rh"] : ["single", "lh", "rh"];
}

const positionLabel = (p: ComponentPosition) =>
  p === "single" ? "Single" : POSITION_LABEL[p] || "—";

export default function ComponentFormDialog({
  open,
  onOpenChange,
  component,
  preset,
  tails,
  registerFor,
  answerCount,
}: Props) {
  const isEdit = component !== null;
  const [f, setF] = useState<ComponentInput>(() => blank(preset));
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setF(component ? toInput(component) : blank(preset));
    setError(null);
    setSaving(false);
    setConfirmDelete(false);
  }, [open, component, preset]);

  const set = <K extends keyof ComponentInput>(k: K, v: ComponentInput[K]) =>
    setF((prev) => ({ ...prev, [k]: v }));

  const reg = f.aircraftId ? registerFor(f.aircraftId) : null;
  const positions = positionsFor(f.kind, reg);
  const hasBlades = f.kind === "propeller" || f.kind === "rotor";

  const changeKind = (kind: ComponentKind) => {
    const ps = positionsFor(kind, reg);
    setF((prev) => ({ ...prev, kind, position: ps.includes(prev.position) ? prev.position : ps[0] }));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (component) await updateComponent(component, f);
      else await createComponent(f);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!component) return;
    setError(null);
    setSaving(true);
    try {
      await deleteComponent(component, answerCount);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete.");
      setConfirmDelete(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <form onSubmit={onSubmit} className="space-y-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ComponentKindIcon kind={f.kind} className="h-5 w-5" />
              {isEdit ? `Edit ${COMPONENT_KIND_LABEL[f.kind].toLowerCase()}` : `Add ${COMPONENT_KIND_LABEL[f.kind].toLowerCase()}`}
              {f.aircraftId && (
                <span className="font-mono text-base font-bold tracking-stamp">{f.aircraftId}</span>
              )}
            </DialogTitle>
            <DialogDescription>
              The model is what AD/SB records are matched against — write it the way
              ADs name it (e.g. O-320-D2A, HC-C2YK-1BF).
            </DialogDescription>
          </DialogHeader>

          <Section label="Where">
            {!isEdit && (
              <Field label="Kind">
                <Segmented
                  value={f.kind}
                  onChange={changeKind}
                  options={(["engine", "propeller", "rotor", "appliance"] as ComponentKind[]).map((k) => ({
                    value: k,
                    label: COMPONENT_KIND_LABEL[k],
                  }))}
                />
              </Field>
            )}
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <Field
                label="Installed on"
                htmlFor="cTail"
                hint={
                  isEdit && component?.aircraftId && f.aircraftId !== component.aircraftId
                    ? "Answers given against this component move with it."
                    : undefined
                }
              >
                <Select
                  id="cTail"
                  value={f.aircraftId ?? ""}
                  onChange={(e) => set("aircraftId", e.target.value || null)}
                  className="font-mono"
                >
                  <option value="">Not installed</option>
                  {tails.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </Field>
              {f.kind !== "appliance" && (
                <Field label="Position">
                  <Segmented
                    value={f.position}
                    onChange={(p) => set("position", p)}
                    options={positions.map((p) => ({ value: p, label: positionLabel(p) }))}
                  />
                </Field>
              )}
            </div>
            {f.kind === "appliance" && (
              <Field label="Description" htmlFor="cDesc">
                <Input
                  id="cDesc"
                  value={f.description}
                  onChange={(e) => set("description", e.target.value)}
                  placeholder="e.g. Magneto LH, ELT, Vacuum pump, Fuel servo"
                />
              </Field>
            )}
          </Section>

          <Section label="Identity">
            <div className="grid grid-cols-[10rem_1fr] gap-3">
              <Field label="Make" htmlFor="cMake">
                <Input
                  id="cMake"
                  value={f.make}
                  onChange={(e) => set("make", e.target.value)}
                  placeholder="e.g. Lycoming"
                />
              </Field>
              <Field label={f.kind === "propeller" ? "Hub model" : "Model"} htmlFor="cModel">
                <Input
                  id="cModel"
                  value={f.model}
                  onChange={(e) => set("model", e.target.value)}
                  placeholder={f.kind === "propeller" ? "e.g. HC-C2YK-1BF" : "e.g. O-320-D2A"}
                  className="font-mono"
                  spellCheck={false}
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {hasBlades && (
                <Field label="Blade model" htmlFor="cBlade">
                  <Input
                    id="cBlade"
                    value={f.bladeModel}
                    onChange={(e) => set("bladeModel", e.target.value)}
                    placeholder="e.g. F8477B-4"
                    className="font-mono"
                    spellCheck={false}
                  />
                </Field>
              )}
              <Field label="P/N as marked (optional)" htmlFor="cPn">
                <Input
                  id="cPn"
                  value={f.partNumber}
                  onChange={(e) => set("partNumber", e.target.value)}
                  placeholder="When it differs from the model"
                  className="font-mono"
                  spellCheck={false}
                />
              </Field>
              <Field label="Serial number" htmlFor="cSn">
                <Input
                  id="cSn"
                  value={f.serialNumber}
                  onChange={(e) => set("serialNumber", e.target.value)}
                  placeholder="e.g. L-14697-39A"
                  className="font-mono"
                  spellCheck={false}
                />
              </Field>
              <Field label="Last overhaul / rebuild (optional)" htmlFor="cOh">
                <DateInput
                  id="cOh"
                  value={f.overhaulDate}
                  onChange={(v) => set("overhaulDate", v)}
                />
              </Field>
            </div>
            <Field label="Remarks (optional)" htmlFor="cRemarks">
              <TextArea
                id="cRemarks"
                rows={2}
                value={f.remarks}
                onChange={(e) => set("remarks", e.target.value)}
                placeholder="e.g. Rebuilt engine, exchange unit from …"
              />
            </Field>
          </Section>

          <ErrorNote>{error}</ErrorNote>

          <DialogFooter className="sm:justify-between">
            <div>
              {isEdit &&
                (confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Delete for good?</span>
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
                    title={
                      answerCount > 0
                        ? "Has AD/SB answers — set it to Not installed instead"
                        : "Delete an entry made by mistake"
                    }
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
                {saving ? "Saving…" : isEdit ? "Save" : "Add"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function toInput(c: FleetComponent): ComponentInput {
  const { id: _id, createdAt: _c, updatedAt: _u, updatedBy: _b, ...input } = c;
  return input;
}

function blank(preset: ComponentPreset | null): ComponentInput {
  return {
    aircraftId: preset?.aircraftId ?? null,
    kind: preset?.kind ?? "engine",
    position: preset?.position ?? "single",
    description: "",
    make: "",
    model: "",
    bladeModel: "",
    partNumber: "",
    serialNumber: "",
    overhaulDate: "",
    remarks: "",
  };
}
