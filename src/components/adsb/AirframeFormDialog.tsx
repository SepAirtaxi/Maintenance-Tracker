import { FormEvent, useEffect, useState } from "react";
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
import { saveRegisterEntry, type RegisterInput } from "@/services/fleetRegister";
import type { FleetRegisterEntry } from "@/adsb/types";
import { ErrorNote, Field, Section, Segmented, TextArea } from "./formKit";
import { AirframeIcon } from "./icons";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  entry: FleetRegisterEntry; // stored entry, or the empty default
  stored: boolean;
};

const toInput = (e: FleetRegisterEntry): RegisterInput => ({
  status: e.status,
  category: e.category,
  engineCount: e.engineCount,
  manufacturer: e.manufacturer,
  model: e.model,
  msn: e.msn,
  year: e.year,
  tcHolder: e.tcHolder,
  remarks: e.remarks,
});

export default function AirframeFormDialog({ open, onOpenChange, entry, stored }: Props) {
  const [f, setF] = useState<RegisterInput>(() => toInput(entry));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setF(toInput(entry));
    setError(null);
    setSaving(false);
  }, [open, entry]);

  const set = <K extends keyof RegisterInput>(k: K, v: RegisterInput[K]) =>
    setF((p) => ({ ...p, [k]: v }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await saveRegisterEntry(entry.tailNumber, f, stored ? entry : null);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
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
              <AirframeIcon className="h-5 w-5" />
              Airframe
              <span className="font-mono text-base font-bold tracking-stamp">{entry.tailNumber}</span>
            </DialogTitle>
            <DialogDescription>
              The model designation is what airframe ADs are matched against — use the
              type certificate wording (e.g. TB 9, P.68C, BN2B-26).
            </DialogDescription>
          </DialogHeader>

          <Section label="Configuration">
            <div className="flex flex-wrap gap-6">
              <Field label="Category">
                <Segmented
                  value={f.category}
                  onChange={(v) => set("category", v)}
                  options={[
                    { value: "aeroplane", label: "Aeroplane" },
                    { value: "helicopter", label: "Helicopter" },
                  ]}
                />
              </Field>
              <Field label="Engines">
                <Segmented
                  value={String(f.engineCount) as "1" | "2"}
                  onChange={(v) => set("engineCount", v === "2" ? 2 : 1)}
                  options={[
                    { value: "1", label: "Single" },
                    { value: "2", label: "Twin" },
                  ]}
                />
              </Field>
              <Field label="Status">
                <Segmented
                  value={f.status === "Inactive" ? "Inactive" : "Active"}
                  onChange={(v) => set("status", v)}
                  options={[
                    { value: "Active", label: "Active" },
                    { value: "Inactive", label: "Inactive" },
                  ]}
                />
              </Field>
            </div>
          </Section>

          <Section label="Identity">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Manufacturer" htmlFor="aMake">
                <Input
                  id="aMake"
                  value={f.manufacturer}
                  onChange={(e) => set("manufacturer", e.target.value)}
                  placeholder="e.g. SOCATA"
                />
              </Field>
              <Field label="TC holder" htmlFor="aTc">
                <Input
                  id="aTc"
                  value={f.tcHolder}
                  onChange={(e) => set("tcHolder", e.target.value)}
                  placeholder="e.g. Daher"
                />
              </Field>
            </div>
            <Field label="Model designation" htmlFor="aModel">
              <Input
                id="aModel"
                value={f.model}
                onChange={(e) => set("model", e.target.value)}
                placeholder="e.g. TB-9 Tampico Club"
                className="font-mono"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="MSN" htmlFor="aMsn">
                <Input
                  id="aMsn"
                  value={f.msn}
                  onChange={(e) => set("msn", e.target.value)}
                  className="font-mono"
                  spellCheck={false}
                />
              </Field>
              <Field label="Year of manufacture" htmlFor="aYear">
                <Input
                  id="aYear"
                  value={f.year}
                  onChange={(e) => set("year", e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
                  inputMode="numeric"
                  placeholder="YYYY"
                  className="font-mono"
                />
              </Field>
            </div>
            <Field label="Remarks (optional)" htmlFor="aRemarks">
              <TextArea
                id="aRemarks"
                rows={3}
                value={f.remarks}
                onChange={(e) => set("remarks", e.target.value)}
              />
            </Field>
          </Section>

          <ErrorNote>{error}</ErrorNote>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
