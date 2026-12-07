import { formatMinutesAsDuration } from "@/lib/time";
import type { ComplianceDetails } from "./types";

// Work order, date done and TTAF on a Complied answer.
//
// The OY-CDJ seeding import (2026-12-07) stored AMS's date and TTAF as text
// in the answer's reference: "AMS 10.05.2010 · TTAF 6380" (TTAF only on
// airframe records). Those answers are read as if the details had been given
// (date, TTAF) with "AMS" left as the reference — the same read-time
// normalising the bookings use for their legacy eventId. Saving the answer
// again stores the details properly.

const LEGACY_AMS_REF = /^AMS (\d{2})\.(\d{2})\.(\d{4})(?: · TTAF (\d+(?:\.\d+)?))?$/;

export function fromLegacyRef(ref: string): (ComplianceDetails & { ref: string }) | null {
  const m = ref.trim().match(LEGACY_AMS_REF);
  if (!m) return null;
  return {
    ref: "AMS",
    wo: "",
    doneDate: `${m[3]}-${m[2]}-${m[1]}`,
    // AMS gives decimal hours (6382, 9457.4).
    doneTtaf: m[4] ? Math.round(parseFloat(m[4]) * 60) : null,
  };
}

export function hasCompliance(d: Partial<ComplianceDetails>): boolean {
  return !!(d.wo || d.doneDate || d.doneTtaf != null);
}

// "10.05.2010"
export function formatDoneDate(iso: string | undefined): string {
  const m = (iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}

export function formatDoneTtaf(minutes: number | null | undefined): string {
  return minutes == null ? "" : formatMinutesAsDuration(minutes);
}

// "WO 24-0153 · done 10.05.2010 · TTAF 6380:00" — the parts that are given.
export function complianceText(d: Partial<ComplianceDetails>): string {
  return [
    d.wo && `WO ${d.wo}`,
    d.doneDate && `done ${formatDoneDate(d.doneDate)}`,
    d.doneTtaf != null && `TTAF ${formatDoneTtaf(d.doneTtaf)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
