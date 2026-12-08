import { FormEvent, useEffect, useState } from "react";
import { Check, Printer } from "lucide-react";
import { format } from "date-fns";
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
import { needsAttention, type LineState } from "@/adsb/matching";
import { REVIEW_PURPOSES, type ReviewPurpose, type SignOff } from "./AdsbPrint";
import { Field, Section, Segmented } from "./formKit";
import { StateTally } from "./StatusChip";
import { useStoredState } from "./useStoredState";

// Opened by the "AD/SB status report" button: print the report as it
// stands, or — for an audit / AMP review — with a last page carrying the
// review statement and two signature lines (SEP, 2026-12-08). The tick,
// purpose, roles and the approver's name are remembered in this browser;
// the reviewer defaults to whoever is signed in.

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tail: string;
  states: LineState[];
  reviewer: string;
  onPrint: (signOff: SignOff | null) => void;
};

const isPurpose = (v: unknown) => REVIEW_PURPOSES.some((p) => p.value === v);

export default function StatusReportDialog({ open, onOpenChange, tail, states, reviewer, onPrint }: Props) {
  const [withPage, setWithPage] = useStoredState("adsb.report.approvalPage", false);
  const [purpose, setPurpose] = useStoredState<ReviewPurpose>("adsb.report.purpose", "amp", "local", isPurpose);
  const [reviewedRole, setReviewedRole] = useStoredState("adsb.report.reviewedRole", "CAMO Support Staff");
  const [approvedBy, setApprovedBy] = useStoredState("adsb.report.approvedBy", "");
  const [approvedRole, setApprovedRole] = useStoredState("adsb.report.approvedRole", "CAMO Engineer");
  const [reviewDate, setReviewDate] = useState("");
  const [reviewedBy, setReviewedBy] = useState("");

  // Each opening starts from today and the signed-in person.
  useEffect(() => {
    if (!open) return;
    setReviewDate(format(new Date(), "yyyy-MM-dd"));
    setReviewedBy(reviewer);
  }, [open, reviewer]);

  const unsettled = states.filter(needsAttention).length;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    onPrint(
      withPage
        ? { purpose, reviewDate, reviewedBy, reviewedRole, approvedBy, approvedRole }
        : null,
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={onSubmit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>AD/SB status report · {tail}</DialogTitle>
            <DialogDescription>
              Every AD/SB in force that reaches {tail} or one of its installed components, with its disposition —
              {" "}{states.length} line{states.length === 1 ? "" : "s"}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <StateTally states={states} />
            {unsettled > 0 && (
              <p className="border border-sev-yellow-edge bg-sev-yellow-bg px-3 py-2 text-[12px] text-sev-yellow-fg">
                {unsettled} line{unsettled === 1 ? " is" : "s are"} not assessed, to re-assess or open. The report
                prints {unsettled === 1 ? "it" : "them"} as they stand, and the approval page counts them.
              </p>
            )}
          </div>

          <button
            type="button"
            role="checkbox"
            aria-checked={withPage}
            onClick={() => setWithPage((v) => !v)}
            className={cn(
              "flex w-full items-start gap-3 border px-3 py-2.5 text-left transition-colors",
              withPage ? "border-foreground bg-foreground/[0.03]" : "border-foreground/25 hover:border-foreground/60",
            )}
          >
            <span
              className={cn(
                "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border",
                withPage ? "border-foreground bg-foreground text-background" : "border-foreground/40",
              )}
            >
              {withPage && <Check className="h-3 w-3" />}
            </span>
            <span className="space-y-0.5">
              <span className="block text-sm font-semibold">Add review and approval page</span>
              <span className="block text-[12px] text-muted-foreground">
                For an audit or AMP review — a last page stating who reviewed the list and who verified and
                approved it, with two signature lines to sign on paper.
              </span>
            </span>
          </button>

          {withPage && (
            <div className="space-y-5">
              <div className="grid grid-cols-[minmax(0,1fr)_9.5rem] items-start gap-4">
                <Field label="Purpose">
                  <Segmented
                    value={purpose}
                    options={REVIEW_PURPOSES.map((p) => ({ value: p.value, label: p.label }))}
                    onChange={setPurpose}
                  />
                </Field>
                <Field label="Review date" htmlFor="rDate">
                  <DateInput id="rDate" value={reviewDate} onChange={setReviewDate} />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-5">
                <Section label="Reviewed by">
                  <Field label="Name" htmlFor="rBy">
                    <Input id="rBy" value={reviewedBy} onChange={(e) => setReviewedBy(e.target.value)} />
                  </Field>
                  <Field label="Role" htmlFor="rRole">
                    <Input id="rRole" value={reviewedRole} onChange={(e) => setReviewedRole(e.target.value)} />
                  </Field>
                </Section>
                <Section label="Verified and approved by">
                  <Field label="Name" htmlFor="aBy">
                    <Input id="aBy" value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} />
                  </Field>
                  <Field label="Role" htmlFor="aRole">
                    <Input id="aRole" value={approvedRole} onChange={(e) => setApprovedRole(e.target.value)} />
                  </Field>
                </Section>
              </div>
              <p className="-mt-2 text-[11px] text-muted-foreground">
                A name or date left empty prints as a line to fill in by hand. Signatures and their dates are
                always written by hand.
              </p>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">
              <Printer className="h-4 w-4" />
              Print
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
