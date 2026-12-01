import {
  getEventDueView,
  type BookingPhases,
  type Severity,
} from "@/lib/eventStatus";
import type { MaintenanceEvent } from "@/types";

// Shared by the Overview cards and the production-meeting presenter so both
// list an aircraft's events in the same order.

const EVENT_SEVERITY_ORDER: Record<Severity, number> = {
  red: 0,
  yellow: 1,
  green: 2,
  unknown: 3,
};

// Sorts events with WO-grouping: events sharing a workOrderNumber sit
// adjacent to each other. Events with no WO# are each their own group, so
// they slot in by severity/expiry as before. Groups sort by their worst
// event first; within a group, severity then expiry.
export function sortEvents(
  events: MaintenanceEvent[],
  currentTtafMinutes: number | null,
  phases: BookingPhases,
): MaintenanceEvent[] {
  // Sort on what the row actually shows: an event in the hangar on time, or
  // rolled out awaiting closeout, no longer ranks as overdue.
  const severityOf = (e: MaintenanceEvent) =>
    getEventDueView(
      e,
      currentTtafMinutes,
      phases.events.get(e.id),
      phases.eventHangarEntry.get(e.id),
    ).severity;
  type GroupKey = string;
  type Group = {
    key: GroupKey;
    events: MaintenanceEvent[];
    worstRank: number;
    earliestExpiry: number;
  };

  const groups = new Map<GroupKey, Group>();
  let singletonCounter = 0;
  for (const e of events) {
    const wo = e.workOrderNumber?.trim();
    // Blank/null WO# → unique key per event so each becomes its own group.
    const key = wo ? `wo:${wo}` : `solo:${singletonCounter++}`;
    const rank = EVENT_SEVERITY_ORDER[severityOf(e)];
    const expiry = e.expiryDate?.toMillis() ?? Number.POSITIVE_INFINITY;
    const existing = groups.get(key);
    if (existing) {
      existing.events.push(e);
      if (rank < existing.worstRank) existing.worstRank = rank;
      if (expiry < existing.earliestExpiry) existing.earliestExpiry = expiry;
    } else {
      groups.set(key, {
        key,
        events: [e],
        worstRank: rank,
        earliestExpiry: expiry,
      });
    }
  }

  const sortedGroups = [...groups.values()].sort((a, b) => {
    if (a.worstRank !== b.worstRank) return a.worstRank - b.worstRank;
    return a.earliestExpiry - b.earliestExpiry;
  });

  const result: MaintenanceEvent[] = [];
  for (const g of sortedGroups) {
    g.events.sort((a, b) => {
      const sa = EVENT_SEVERITY_ORDER[severityOf(a)];
      const sb = EVENT_SEVERITY_ORDER[severityOf(b)];
      if (sa !== sb) return sa - sb;
      const da = a.expiryDate?.toMillis() ?? Number.POSITIVE_INFINITY;
      const db = b.expiryDate?.toMillis() ?? Number.POSITIVE_INFINITY;
      return da - db;
    });
    result.push(...g.events);
  }
  return result;
}
