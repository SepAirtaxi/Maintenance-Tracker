import { useEffect, useState } from "react";
import { subscribeStaff } from "@/services/staff";
import { subscribeStaffEntries } from "@/services/staffEntries";
import { subscribeDeptEvents } from "@/services/deptEvents";
import type { DeptEvent, Staff, StaffEntry } from "@/types";

export type ManpowerData = {
  staff: Staff[];
  entries: StaffEntry[];
  deptEvents: DeptEvent[];
  // False until the people list has arrived once.
  loaded: boolean;
};

const EMPTY: ManpowerData = { staff: [], entries: [], deptEvents: [], loaded: false };

// Live people list, person entries and department events. Every signed-in
// account may read them (members + the shared view-only login); pass
// `enabled: false` to skip the subscriptions.
export function useManpower(enabled: boolean): ManpowerData {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [entries, setEntries] = useState<StaffEntry[]>([]);
  const [deptEvents, setDeptEvents] = useState<DeptEvent[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!enabled) return undefined;
    const quiet = (what: string) => (err: Error) =>
      console.warn(`Manpower: could not read ${what}`, err);
    const unsubs = [
      subscribeStaff((s) => {
        setStaff(s);
        setLoaded(true);
      }, quiet("people")),
      subscribeStaffEntries(setEntries, quiet("person entries")),
      subscribeDeptEvents(setDeptEvents, quiet("department events")),
    ];
    return () => unsubs.forEach((u) => u());
  }, [enabled]);

  return enabled ? { staff, entries, deptEvents, loaded } : EMPTY;
}
