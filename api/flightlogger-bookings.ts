// Serverless proxy for the ops side's Flightlogger bookings (calendar).
//
// Same pattern as `flightlogger-sync.ts`: runs on Vercel's Edge runtime, reads
// the API token from `FLIGHTLOGGER_TOKEN` and never lets it reach the browser.
// The GraphQL query is hardcoded, so this endpoint can only ever return, per
// aircraft booking: which tail, what kind of booking, when, and its status.
// No names (pilot, student, customer, crew) are asked for, so none can leak.
//
// GET /api/flightlogger-bookings?from=<ISO>&to=<ISO>
//   The window is capped at MAX_WINDOW_DAYS so the calendar's month view fits
//   but nobody can pull a year of schedule in one go.

export const config = { runtime: "edge" };

const FLIGHTLOGGER_GRAPHQL_URL = "https://api.flightlogger.net/graphql";
const MAX_WINDOW_DAYS = 45;
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

// `overlap: true` also returns bookings that straddle the window edges.
// `all: true` returns bookings the token's own user isn't part of (if the
// token is allowed to see them). Cancelled bookings are left out here.
const QUERY = `
  query CalendarBookings($from: DateTime!, $to: DateTime!, $after: String) {
    bookings(
      from: $from
      to: $to
      overlap: true
      all: true
      first: ${PAGE_SIZE}
      after: $after
      statuses: [OPEN, COMPLETED, PARTIALLY_COMPLETED]
      subtypes: [OPERATION, SINGLE_STUDENT, MULTI_STUDENT, RENTAL, MAINTENANCE]
    ) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        __typename
        ... on Booking {
          id
          startsAt
          endsAt
          status
        }
        ... on AircraftBooking {
          aircraft {
            callSign
          }
        }
        ... on RentalBooking {
          approved
        }
      }
    }
  }
`;

type FlightloggerNode = {
  __typename?: string;
  id?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  status?: string | null;
  aircraft?: { callSign?: string | null } | null;
  approved?: boolean | null;
};

type FlightloggerResponse = {
  data?: {
    bookings?: {
      pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
      nodes?: (FlightloggerNode | null)[];
    };
  };
  errors?: unknown;
};

type BookingKind ="operation" | "training" | "rental" | "maintenance";

const KIND_BY_TYPENAME: Record<string, BookingKind> = {
  OperationBooking: "operation",
  SingleStudentBooking: "training",
  MultiStudentBooking: "training",
  RentalBooking: "rental",
  MaintenanceBooking: "maintenance",
};

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function parseIso(value: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export default async function handler(request: Request): Promise<Response> {
  const token = process.env.FLIGHTLOGGER_TOKEN;
  if (!token) {
    return jsonResponse(
      { error: "FLIGHTLOGGER_TOKEN env var is not configured on the server." },
      500,
    );
  }

  const url = new URL(request.url);
  const from = parseIso(url.searchParams.get("from"));
  const to = parseIso(url.searchParams.get("to"));
  if (!from || !to || to.getTime() <= from.getTime()) {
    return jsonResponse(
      { error: "Give `from` and `to` as ISO date-times, with `to` after `from`." },
      400,
    );
  }
  if (to.getTime() - from.getTime() > MAX_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
    return jsonResponse(
      { error: `The window can be at most ${MAX_WINDOW_DAYS} days.` },
      400,
    );
  }

  const bookings: Array<{
    id: string;
    kind: BookingKind;
    callSign: string;
    startsAt: string;
    endsAt: string;
    status: string;
  }> = [];

  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    let upstream: Response;
    try {
      upstream = await fetch(FLIGHTLOGGER_GRAPHQL_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          query: QUERY,
          variables: { from: from.toISOString(), to: to.toISOString(), after },
        }),
      });
    } catch (err) {
      return jsonResponse(
        {
          error: "Network error contacting Flightlogger",
          details: err instanceof Error ? err.message : String(err),
        },
        502,
      );
    }

    if (!upstream.ok) {
      const text = await upstream.text().catch(() => "");
      return jsonResponse(
        {
          error: `Flightlogger returned HTTP ${upstream.status}`,
          details: text.slice(0, 500),
        },
        502,
      );
    }

    let payload: FlightloggerResponse;
    try {
      payload = (await upstream.json()) as FlightloggerResponse;
    } catch (err) {
      return jsonResponse(
        {
          error: "Flightlogger returned non-JSON response",
          details: err instanceof Error ? err.message : String(err),
        },
        502,
      );
    }

    if (payload.errors) {
      return jsonResponse(
        { error: "Flightlogger GraphQL error", details: payload.errors },
        502,
      );
    }

    const conn = payload.data?.bookings;
    for (const n of conn?.nodes ?? []) {
      if (!n) continue;
      const kind = n.__typename ? KIND_BY_TYPENAME[n.__typename] : undefined;
      const callSign = n.aircraft?.callSign?.trim();
      if (!kind || !callSign || !n.id || !n.startsAt || !n.endsAt) continue;
      // A rental that hasn't been approved yet is only a request.
      if (kind === "rental" && n.approved === false) continue;
      bookings.push({
        id: n.id,
        kind,
        callSign,
        startsAt: n.startsAt,
        endsAt: n.endsAt,
        status: n.status ?? "OPEN",
      });
    }

    const next = conn?.pageInfo;
    if (!next?.hasNextPage || !next.endCursor) break;
    after = next.endCursor;
  }

  return jsonResponse({ bookings, fetchedAt: new Date().toISOString() }, 200);
}
