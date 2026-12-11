import { normaliseTailNumber } from "@/lib/tails";

// Browser side of the ops-calendar link (read-only, step 1).
//
// The Flightlogger call lives behind `/api/flightlogger-bookings` (a Vercel
// Edge function) so the API token never reaches the browser. Nothing is
// stored in Firestore: the calendar fetches the window it is showing each
// time, because ops change their bookings all day long. A short in-memory
// cache stops paging back and forth from refetching every time.
//
// Like the TTAF sync, this only works on the live Vercel site — under
// `npm run dev` the /api path serves the raw TypeScript file, not JSON.

export type FlightloggerBookingKind =
  | "operation"
  | "training"
  | "rental"
  | "maintenance";

export type FlightloggerBooking = {
  id: string;
  kind: FlightloggerBookingKind;
  tailNumber: string;
  start: Date;
  end: Date;
  // OPEN | COMPLETED | PARTIALLY_COMPLETED (cancelled ones never arrive).
  status: string;
};

export type FlightloggerBookingsResult = {
  bookings: FlightloggerBooking[];
  fetchedAt: Date;
};

type ProxyResponse = {
  bookings: Array<{
    id: string;
    kind: FlightloggerBookingKind;
    callSign: string;
    startsAt: string;
    endsAt: string;
    status: string;
  }>;
  fetchedAt: string;
};

export const FLIGHTLOGGER_KIND_LABEL: Record<FlightloggerBookingKind, string> = {
  operation: "Operation",
  training: "Training",
  rental: "Rental",
  maintenance: "Maintenance",
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, FlightloggerBookingsResult>();

export async function fetchFlightloggerBookings(
  from: Date,
  to: Date,
  { force = false }: { force?: boolean } = {},
): Promise<FlightloggerBookingsResult> {
  const key = `${from.toISOString()}|${to.toISOString()}`;
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.fetchedAt.getTime() < CACHE_TTL_MS) {
    return hit;
  }

  const params = new URLSearchParams({
    from: from.toISOString(),
    to: to.toISOString(),
  });
  const response = await fetch(`/api/flightlogger-bookings?${params}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(
      "Flightlogger bookings only load on the live site (the local dev server can't run the connection).",
    );
  }

  if (!response.ok) {
    const detail =
      body && typeof body === "object" && "error" in body
        ? String((body as { error: unknown }).error)
        : "";
    throw new Error(
      `Flightlogger bookings: HTTP ${response.status}${detail ? ` — ${detail}` : ""}`,
    );
  }

  const data = body as ProxyResponse;
  const bookings: FlightloggerBooking[] = [];
  for (const b of data.bookings ?? []) {
    const start = new Date(b.startsAt);
    const end = new Date(b.endsAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;
    bookings.push({
      id: b.id,
      kind: b.kind,
      tailNumber: normaliseTailNumber(b.callSign),
      start,
      end,
      status: b.status,
    });
  }
  const result = { bookings, fetchedAt: new Date(data.fetchedAt ?? Date.now()) };
  cache.set(key, result);
  return result;
}
