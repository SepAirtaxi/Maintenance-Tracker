import type { Aircraft } from "@/types";

// Own fleet vs external (customer) aircraft. One source of truth so every
// screen draws the line in the same place. Absent `external` = own fleet.

export function isExternal(a: Aircraft): boolean {
  return a.external === true;
}

export function isOwnFleet(a: Aircraft): boolean {
  return a.external !== true;
}

// Released external aircraft: job done, off the active External tab, history
// kept. Own-fleet aircraft are never "released".
export function isReleased(a: Aircraft): boolean {
  return a.external === true && a.released === true;
}

// External aircraft currently being worked on / tracked.
export function isActiveExternal(a: Aircraft): boolean {
  return a.external === true && a.released !== true;
}

// Aircraft that belong in "pick a tail" lists — own fleet first, then active
// external, each alphabetical. Released aircraft are left out (reactivate one
// to work on it again).
export function groupFleetForPicker(fleet: Aircraft[]): {
  own: Aircraft[];
  external: Aircraft[];
} {
  const byTail = (a: Aircraft, b: Aircraft) =>
    a.tailNumber.localeCompare(b.tailNumber);
  return {
    own: fleet.filter(isOwnFleet).sort(byTail),
    external: fleet.filter(isActiveExternal).sort(byTail),
  };
}

// "ACME Aviation · +45 12 34 56 78 · ops@acme.dk" — the one-line customer
// reference used in tooltips and picker labels.
export function describeCustomer(a: Aircraft): string {
  const c = a.customer;
  if (!c) return "";
  return [c.name, c.phone, c.email].filter((s) => s && s.trim()).join(" · ");
}
