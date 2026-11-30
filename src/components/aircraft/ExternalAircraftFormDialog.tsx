import { FormEvent, useEffect, useState } from "react";
import { ArrowRightLeft } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import {
  createExternalAircraft,
  moveToOwnFleet,
  updateExternalAircraft,
} from "@/services/aircraft";
import { normaliseTailNumber } from "@/lib/tails";
import type { Aircraft } from "@/types";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  aircraft: Aircraft | null; // null = create mode
};

// Add / edit an external (customer) aircraft: tail, model and who to call.
// Edit mode also carries the rare "Move to own fleet" action, behind a
// confirm step, for when an aircraft becomes ours.
export default function ExternalAircraftFormDialog({
  open,
  onOpenChange,
  aircraft,
}: Props) {
  const isEdit = aircraft !== null;
  const [tailNumber, setTailNumber] = useState("");
  const [model, setModel] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmMove, setConfirmMove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTailNumber(aircraft?.tailNumber ?? "");
      setModel(aircraft?.model ?? "");
      setCustomerName(aircraft?.customer?.name ?? "");
      setPhone(aircraft?.customer?.phone ?? "");
      setEmail(aircraft?.customer?.email ?? "");
      setError(null);
      setSaving(false);
      setConfirmMove(false);
    }
  }, [open, aircraft]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const customer = { name: customerName, phone, email };
    try {
      if (isEdit) {
        await updateExternalAircraft(aircraft.tailNumber, { model, customer });
      } else {
        await createExternalAircraft({ tailNumber, model, customer });
      }
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  };

  const onMove = async () => {
    if (!aircraft) return;
    setError(null);
    setSaving(true);
    try {
      await moveToOwnFleet(aircraft.tailNumber);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to move.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit}>
          <DialogHeader>
            <DialogTitle>
              {isEdit
                ? `Edit external aircraft ${aircraft.tailNumber}`
                : "Add external aircraft"}
            </DialogTitle>
            <DialogDescription>
              {isEdit
                ? "The tail number is locked. Update the model or customer details."
                : "A customer aircraft we're working on. It gets its own card on the External tab and stays out of the own-fleet lists."}
            </DialogDescription>
          </DialogHeader>

          <div className="py-4 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="extTail">Tail number</Label>
                <Input
                  id="extTail"
                  value={tailNumber}
                  onChange={(e) =>
                    setTailNumber(normaliseTailNumber(e.target.value))
                  }
                  disabled={isEdit}
                  required
                  autoFocus={!isEdit}
                  placeholder="OY-XXX"
                  className="font-mono uppercase"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="extModel">Model</Label>
                <Input
                  id="extModel"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  required
                  placeholder="e.g. PA-28, SR22"
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-foreground/10 pt-4">
              <span className="label-eyebrow">Customer</span>
              <div className="space-y-2">
                <Label htmlFor="extCustomer">Company or person</Label>
                <Input
                  id="extCustomer"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  required
                  placeholder="e.g. Nordic Flying Club, Jens Hansen"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="extPhone">Phone</Label>
                  <Input
                    id="extPhone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="optional"
                    className="font-mono"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="extEmail">Email</Label>
                  <Input
                    id="extEmail"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="optional"
                  />
                </div>
              </div>
            </div>

            {isEdit && (
              <div className="border-t border-foreground/10 pt-4">
                {confirmMove ? (
                  <div className="space-y-2 border border-foreground/20 bg-foreground/[0.03] p-3">
                    <p className="text-xs text-foreground/85">
                      Move <b className="font-mono">{aircraft.tailNumber}</b>{" "}
                      into the own fleet? All history comes along. The customer
                      details are removed and the Flightlogger sync is switched
                      on (turn it off in Settings if its hours are kept
                      elsewhere).
                    </p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void onMove()}
                        disabled={saving}
                      >
                        {saving ? "Moving…" : "Yes, move to own fleet"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmMove(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmMove(true)}
                    className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-spec text-muted-foreground hover:text-foreground"
                  >
                    <ArrowRightLeft className="h-3 w-3" />
                    Move to own fleet…
                  </button>
                )}
              </div>
            )}

            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving
                ? "Saving…"
                : isEdit
                  ? "Save changes"
                  : "Add external aircraft"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
