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
import type { AmpSignOff } from "./AmpReviewPrint";
import { Field, Section } from "./formKit";
import { useStoredState } from "./useStoredState";

// Opened by "Print AMP review form": the form as it stands, by default with
// the review and approval page. The AMP reviewed (reference and revision) is
// remembered per aircraft in this browser; roles and the approver's name are
// shared with the AD/SB status report's.

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tail: string;
  ammCount: number;
  adsbCount: number;
  withoutStance: number;
  prefilled: number;
  reviewer: string;
  onPrint: (signOff: AmpSignOff | null) => void;
};

export default function AmpReviewDialog({
  open,
  onOpenChange,
  tail,
  ammCount,
  adsbCount,
  withoutStance,
  prefilled,
  reviewer,
  onPrint,
}: Props) {
  const [withPage, setWithPage] = useStoredState("amp.report.approvalPage", true);
  const [ampRef, setAmpRef] = useStoredState(`amp.report.ampRef.${tail}`, "");
  const [reviewedRole, setReviewedRole] = useStoredState("adsb.report.reviewedRole", "CAMO Support Staff");
  const [approvedBy, setApprovedBy] = useStoredState("adsb.report.approvedBy", "");
  const [approvedRole, setApprovedRole] = useStoredState("adsb.report.approvedRole", "CAMO Engineer");
  const [reviewDate, setReviewDate] = useState("");
  const [reviewedBy, setReviewedBy] = useState("");

  useEffect(() => {
    if (!open) return;
    setReviewDate(format(new Date(), "yyyy-MM-dd"));
    setReviewedBy(reviewer);
  }, [open, reviewer]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    onPrint(withPage ? { ampRef, reviewDate, reviewedBy, reviewedRole, approvedBy, approvedRole } : null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={onSubmit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>AMP review form · {tail}</DialogTitle>
            <DialogDescription>
              Part A, the AMM Chapter 4 & 5 limits ({ammCount} row{ammCount === 1 ? "" : "s"}); Part B, the ADs and SBs
              ({adsbCount} line{adsbCount === 1 ? "" : "s"}) — each with its stance against the AMP.
            </DialogDescription>
          </DialogHeader>

          {(withoutStance > 0 || prefilled > 0) && (
            <p className="border border-sev-yellow-edge bg-sev-yellow-bg px-3 py-2 text-[12px] text-sev-yellow-fg">
              {withoutStance > 0 && (
                <>
                  {withoutStance} line{withoutStance === 1 ? " has" : "s have"} no stance yet and print{withoutStance === 1 ? "s" : ""}{" "}
                  with boxes to tick.{" "}
                </>
              )}
              {prefilled > 0 && (
                <>
                  {prefilled} line{prefilled === 1 ? "" : "s"} can't apply (S/N outside the range) and print
                  {prefilled === 1 ? "s" : ""} N/A pre-filled.
                </>
              )}
            </p>
          )}

          <Field label="AMP reviewed" htmlFor="ampRef" hint="Reference and revision of the programme, e.g. AMP OY-CDJ Rev 7. Left empty, it prints as a line to fill in.">
            <Input id="ampRef" value={ampRef} onChange={(e) => setAmpRef(e.target.value)} />
          </Field>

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
                A last page stating the AMP reviewed, against which manual revision, who reviewed it and who verified
                and approved it — with signature lines and room for the findings.
              </span>
            </span>
          </button>

          {withPage && (
            <div className="space-y-5">
              <Field label="Review date" htmlFor="ampDate" className="w-40">
                <DateInput id="ampDate" value={reviewDate} onChange={setReviewDate} />
              </Field>
              <div className="grid grid-cols-2 gap-5">
                <Section label="Reviewed by">
                  <Field label="Name" htmlFor="ampBy">
                    <Input id="ampBy" value={reviewedBy} onChange={(e) => setReviewedBy(e.target.value)} />
                  </Field>
                  <Field label="Role" htmlFor="ampRole">
                    <Input id="ampRole" value={reviewedRole} onChange={(e) => setReviewedRole(e.target.value)} />
                  </Field>
                </Section>
                <Section label="Verified and approved by">
                  <Field label="Name" htmlFor="ampApBy">
                    <Input id="ampApBy" value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} />
                  </Field>
                  <Field label="Role" htmlFor="ampApRole">
                    <Input id="ampApRole" value={approvedRole} onChange={(e) => setApprovedRole(e.target.value)} />
                  </Field>
                </Section>
              </div>
              <p className="-mt-2 text-[11px] text-muted-foreground">
                A name or date left empty prints as a line to fill in by hand. Signatures and their dates are always
                written by hand.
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
