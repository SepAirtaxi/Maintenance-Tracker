# Project guidance for Claude

## Design system (design-exp branch)

The app uses a custom design system called **"Hangar / Aviation-precision Modernism"** — Swiss-modernist editorial language applied to aviation maintenance tooling. The system was introduced in a complete visual overhaul on 2026-05-21 and merged to `main` the same day (deployed live on Vercel).

### Hard rules — do not violate

- **Zero border-radius** everywhere except severity dots / circular avatars (`rounded-full` still works). The Tailwind radius scale (`sm`/`md`/`lg`/`xl` etc.) is overridden to `0` in `tailwind.config.js`.
- **Hairline borders, not shadows.** Use `border border-foreground/15` (or /10/20/25 etc.) instead of `shadow-sm`. The only intentional elevation is `shadow-dialog` for modal content.
- **Severity colors come from `sev-*` tokens.** Never use `bg-emerald-50`, `bg-rose-100`, `text-amber-900`, `border-sky-300` etc. — use `bg-sev-green-bg`, `text-sev-red-fg`, `border-sev-yellow-edge`, etc.
- **Typography:** `font-display` (Saira) for h1's and section labels, `font-sans` (Inter Tight, the default) for UI body, `font-mono` (JetBrains Mono) for tail numbers, dates, TTAF, hours-left, any number that should read like an instrument readout.
- **Scrollbars never shift layout.** The page always reserves its scrollbar lane (`html { scrollbar-gutter: stable }`), dialogs no longer add Radix's extra body margin, and every `overflow-y-auto` box reserves its lane too (index.css). Dialogs hand the lane back from their right padding via `--sb-lane` / `--scrollbar-w` (set in `main.tsx`) — so **don't override `DialogContent` padding with `p-*`/`px-*`/`pr-*`** unless the dialog never scrolls as a whole, in which case add `scroll-lane-auto` (see `StatementViewerDialog`).
- **Small-caps eyebrows:** `.label-eyebrow` / `.label-eyebrow-strong` for zone labels; or inline `text-[10px] font-bold uppercase tracking-spec` (= 0.14em letterspacing).

### Tokens

All design tokens live in `src/index.css` as CSS variables under `:root`, and are exposed to Tailwind via `tailwind.config.js`. Base palette tokens: `--background --foreground --card --primary --secondary --muted --accent --destructive --border`. Severity tokens follow `--sev-{red|yellow|green}-{fg|bg|edge}`. Change palette by editing those tokens — do not hardcode hex/HSL elsewhere.

### AircraftCard structure

The card on this branch is three deliberate zones — masthead, conditional alerts, ledger. **Don't bolt on new top-level horizontal strips**; extend an existing zone.

1. **Masthead** — 160px tail-stamp left rail (full masthead height) + right region as one CSS grid `[1fr | 136px | 284px | 76px]`. Column 1: single-line identity row (model · status · in-maintenance · last-upd), COUNTERS strip (TTAF + LDG, each with a small-caps unit), BOOKINGS strip. Columns 2-4: action toolbar on row 1, and the **maintenance-statement block** (`StatementBlock`, a `grid-rows-subgrid`) spanning the COUNTERS + BOOKINGS rows so its inner rule continues theirs. Strip labels are 108px (just fits "BOOKINGS"); the statement columns are fixed so the block lines up across cards. Booking chips are neutral (grey wash upcoming, navy in-hangar) so they don't clash with the status chip.
2. **Alerts** (conditional) — grounding banner, note banner. Same shape: severity left-rail + small-caps kicker + content + optional click-through arrow.
3. **Ledger** — events + defects in one block, separated by `EVENTS · N ACTIVE` / `DEFECTS · N OPEN` small-caps zone labels. Columns share `EVENTS_GRID_COLS`. Due-at and Time-left are flat hairline-divided cells, not nested mini-grids.

### Gotcha: small-caps pill widths

Pills using `tracking-spec` (0.14em letterspacing) are wider than a naive char-count suggests. A small-caps "NOT ESTIMATED" pill with icon at 10px is ~160px wide. When sizing grid columns that hold such pills, measure: `chars × ~8.5px + (chars-1) × 1.4px + 2×padding + icon-width + border`.

## Flightlogger TTAF sync (shipped 2026-05-26)

TTAF for piston aircraft is auto-pulled from the Flightlogger GraphQL API; the old CSV import flow (`ImportDialog`, `services/import.ts`, `lib/csv.ts`, `papaparse`) was deleted in the same change.

### Architecture

- **`api/flightlogger-sync.ts`** — Vercel Edge serverless function. Reads `FLIGHTLOGGER_TOKEN` from `process.env` (set as a Vercel env var). Runs a fixed GraphQL query (`aircraft { callSign, totalAirborneMinutes }`) and returns the result as JSON. The token never reaches the browser; the proxy can only ever return TTAF data because the query is hardcoded.
- **`src/services/flightlogger.ts`** — browser-side sync. Fetches the proxy, maps `callSign → tailNumber` (uppercased/trimmed), applies the monotonic-increase rule (won't decrease stored TTAF), batch-writes per-aircraft TTAF + audit entries + the `meta/flightloggerSync` summary doc.
- **`tsconfig.api.json`** — typechecks the `api/` folder. Referenced from the root `tsconfig.json`.

### Sync triggers

- **Auto on app load**, gated by Europe/Copenhagen calendar day. First load of a new CPH date triggers a sync; subsequent loads same day are no-ops.
- **Manual "Sync TTAF from Flightlogger" button** on the OverviewPage header — always available, not gated.

### Indicators

- **Global header indicator** in `Layout.tsx` (right side of the masthead row; the old filing strip was removed 2026-11-12) — shows `TTAF SYNCED DD.MM.YYYY HH:mm` on every page. Red-dot failed state with hover-detail on `meta.lastError`. Falls back to "TTAF · not yet synced" on permission/network errors so the indicator never silently disappears.
- **OverviewPage SyncIndicator** — detailed inline view with the full summary string ("5 updated, 1 unchanged, 2 stale (OY-CMC, OY-XYZ), 2 excluded").
- **Per-aircraft audit log** entries are written for each TTAF change with source `flightlogger`.

### Per-aircraft opt-out

`Aircraft.syncTtafFromFlightlogger?: boolean`. Treat **absent/undefined as `true`** (the default — sync is on). Only an explicit `false` excludes a tail. Managed via Settings → Flightlogger sync tab. Turboprops (PC-12, King Air) are the typical exclusion target — their TTAF is maintained in CAMO's separate system, not Flightlogger.

### Sync result categories

- **Updated** — Flightlogger value > stored, we wrote the new value.
- **Unchanged** — Flightlogger value === stored, no write.
- **Stale (skipped)** — Flightlogger value < stored. Monotonic rule blocks the write; safe behavior for the "deleted flight in Flightlogger" edge case. Tails are inlined in the summary.
- **Excluded** — `syncTtafFromFlightlogger === false`. Skipped silently per-aircraft, counted in the summary.
- Call signs that Flightlogger reports but aren't in our fleet are silently dropped (no category).

### Token + secrets

- Token lives in Vercel env var `FLIGHTLOGGER_TOKEN`. Never put it in `.env*` files committed to the repo, never `VITE_` prefix (would bundle it).
- `flightlogger.md` at repo root is gitignored locally but the original token leaked into git history at commit `24b942d` before the gitignore — that token has been rotated.
- Firestore rules: `meta/{docId}` is readable by any signed-in user, writable by members only (required by the global indicator subscription).

## Flightlogger bookings on the calendar (step 1, read-only, built 2026-12-11)

Ops plans in Flightlogger's booking calendar; the Maintenance Calendar now shows those bookings so both sides see one picture. **Step 1 is read-only**, so CEO and ops can review it. Step 2, if they approve, makes it two-way: our hangar bookings get written into Flightlogger as maintenance bookings, with our booking id in `externalReference`. The end goal is **one row per aircraft showing all bookings**, with no clash or discrepancy warnings (SEP found them chaotic).

- **`api/flightlogger-bookings.ts`**: Edge proxy, same token-hiding pattern as the TTAF sync. `GET ?from=&to=` (ISO, window ≤ 45 days). The hardcoded query returns only tail, kind, start/end and status. **No names**: SEP's decision, "we just need to know if the plane is available". Cancelled bookings and unapproved rental requests are dropped. It's an open endpoint, like `flightlogger-sync`.
- **`src/services/flightloggerBookings.ts`**: fetches the visible window and caches it in memory for 5 min. Nothing goes to Firestore. Only works on live Vercel.
- **Views:** Day / Week / Month. Every view is one time scale (`CalendarGrid`'s axis): in Week and Month each day column covers 06–22. Timed blocks pin to the column edges outside those hours, and all-day blocks fill the column. The Day view has hour columns, 06–22 by default, widening when a booking starts or ends outside that range. Clicking a date in the week/month header opens that day. A "now" line shows in the Day and Week views.
- **Two colours only, both light** (SEP, 2026-12-11):
  - Hangar bookings are green (`hangar-*`). Flightlogger bookings are blue (`fl-*`). Once a booking is over it uses the even lighter `*-past-*` tokens.
  - There is no "in hangar now" colour; the old navy/white blocks are gone.
  - The card's booking chips stay neutral.
  - Every block shows its text and is simply cut off when short. FL blocks show the kind plus the clock time. Ours are drawn on top if the two overlap.
  - Clicking an FL block opens a small read-only `FlightloggerBookingDialog` (when, type, duration, status, fetch time). It never starts a new booking.
- **Own fleet only.** **Flightlogger's own maintenance blocks are hidden**, because our hangar booking is the record of the visit.
- **Toolbar:** a Flightlogger on/off switch, the fetch time and a refresh button.
- **Hangar bookings can be timed:** `Booking.allDay`.
  - Absent means true, and every older booking is all-day. All-day bookings keep storing midnights of the first and last day.
  - A timed booking stores exact start and end, always has an end, and can't be open-ended.
  - The booking dialog (calendar + overview) has an **All day** tick box, ticked by default, with 24-hour `TimeInput` fields behind it. Clicking an hour cell in the Day view pre-fills the times but still starts as all day.
  - **Rule:** the calendar and the overlap check use the exact span (`bookingSpanMs`, end-exclusive). Everything else (in hangar, rolled out, closeout, chips, WO reminder) reasons in whole days, via `bookingFirstDayMs`. A timed booking counts for every day it touches. Helpers are in `src/lib/bookingTime.ts`: use them, don't re-derive.

## Manpower planning (round 1 built 2026-12-14)

Multi-session project — **read `docs/manpower-planning.md` first** and keep its Status current. Replaces the maintenance department's Outlook calendar.

- **One calendar, three tabs**, not several calendars: **Week** (default, the Outlook-style glance) · **Aircraft** (the old calendar) · **People**. Same entries everywhere; you plan in the Calendar and the rest of the app only shows it.
- **People are not logins.** `staff` collection (maintenance dept incl. office staff), `aircraftTech` gates the crew picker and "Free". Temps/leavers use `firstDay`/`lastDay` — never delete a used person. Initials unique.
- **The booking is the container:** `Booking.crew` = `{ staffId, days: null | "YYYY-MM-DD"[] }` (null = whole visit). Partial allocation is a second layer ("Only some days") — keep it that way, no date fields.
- **Person entries** (`staffEntries`): whole days + optional clock on one day; away-all-day = unavailable, part-day or at-work notes = available. **Sick never carries text.** Department events in `deptEvents`.
- **No warnings, only information** (same rule as the FL calendar): away people show greyed with the reason; nothing is blocked.
- **Colours:** every block gets a light desaturated colour (SEP): aircraft green (`hangar-*`), Flightlogger blue (`fl-*`), off work mid grey (`off-*`, lighter `off-past-*` once over), other away-all-day heather (`away-*`), at work but worth knowing sand (`atwork-*`: home, late start, leaves early, birthday, notes), department slate (`dept-*`). Amber is "today". No severity colours. Birthdays repeat yearly and carry a drawn Danish flag.
- **"+ New" assumes no day** — dialogs ask for it first; the last day follows the first (`followFirstDay`).
- Logic in `src/lib/manpower.ts` + `src/lib/workdays.ts` (Mon–Fri, day keys, Danish holidays) — use them, don't re-derive. All three collections are written by members only; read by members **and the shared view-only login** (`visning@aircat.dk`, fixed in `src/lib/access.ts` + `isSharedViewer()` in `firestore.rules` — change both together). `useAuth()`: `isViewer` = the shared login (read-only everywhere); `seesPeople` = anyone signed in. **No anonymous "View only" button and no self sign-up** (2026-12-14): the login page sends people to `ACCESS_CONTACT_EMAIL`; rules' `signedIn()` refuses anonymous sessions; member logins are made in the Firebase console. Mechanics use **laptops (~1280 px ThinkPads + 1920 px external monitors), not phones**.
- **Repeats:** person entries and department events can repeat (`repeat` on the doc = the series; `lib/repeat.ts`). Grids only draw one-offs — always pass `expandSeries(...)` output for the window, never raw entries. Edit/delete "this one" = a one-off + the date in `skip`. AOG duty (`aog`) = Logistics' alternating weekend phone duty.
- **Option bookings** (`Booking.option`): planned with OPS, may still change — counts as booked, only tagged (`OptionTag` / dashed `OPTION_EDGE`). Department events also show on each involved person's row. `holiday` is labelled **"Off work"** (ferie/fri/afspadsering in one), drawn grey.
- **Outlook import** (one-time move): `temp/outlook-build.py` (gitignored) cleans the CSV export into `temp/outlook-import.json`; People manager → *Import Outlook calendar* previews and writes it (`lib/outlookImport.ts`, safe to re-run).
- **A click shows before it edits** (entries, department events, bookings): view dialog → Edit. Crew also shows (and can be changed) on the Overview's event/defect rows (`CrewMarks`, `CrewDialog`) — it still lives on the booking.

## External (customer) aircraft (built 2026-11-30)

Part-145 customer aircraft tracked alongside the own fleet. Same `aircraft` collection, flagged `external: true` (absent = own fleet, no migration) + `customer { name, phone, email }`. Lifecycle is **release, not delete**: `released: true` moves it to the folded Released list on the External tab with history intact; Reactivate brings it back. Helpers in `src/lib/fleet.ts` (`isExternal`, `isOwnFleet`, `isReleased`, `groupFleetForPicker`) — use them, don't re-derive.

- **Overview** has two tabs (`?view=external`): Own fleet / External aircraft. The old Sort bar is gone (cards are alphabetical). All external CRUD lives on the External tab (add button, Edit/Release on the card's tail stamp, Reactivate/Delete in the Released list) — never in Settings.
- **Global segregation:** external = violet `ext-*` tokens (`--ext-fill/-bg/-edge/-fg`), `.tail-stamp-external`, `<ExtMark />`. Pickers group own fleet first, then external (released left out). Calendar shows external rows in their own section; released ones only while a booking is in view.
- **Own-fleet only:** Flightlogger sync (external skipped silently, not counted as excluded), Missing, booking reminders, CAMO deferral-overdue sweep, Next Due, Settings tabs.
- **Included for active external:** closeout nudge, WOQ→WO reminder, due colouring, Statement dropdown, Calendar.
- **No grounding / out of production on external cards** — the status chip is replaced by the customer chip (user decision; may be revisited).

## Flight statistics (built 2026-12-01)

"Stats" button in the card's COUNTERS strip (own fleet only; viewers too) → `StatisticsDialog`. No new data is stored — everything is rebuilt on open from the aircraft's `ttaf` audit entries (`fetchCounterHistory` in `services/audit.ts`, landings parsed from the summary text) plus the tail's bookings and defects. Maths in `src/lib/flightStats.ts`.

- **Day crediting:** each TTAF/landings increase is credited to the day *before* the reading (Flightlogger is read at the first app load of the day), unless the previous reading was the same day. Gaps when nobody opens the app land on the day before the next reading.
- **Months:** `full` (tracked all month, ended) / `partial` (tracking started mid-month) / `in-progress` (current). Average, busiest and quietest use full months only. Landings per month are null if landings tracking began after the month's first counted day.
- **Chart:** seasonal Jan–Dec with up to 3 calendar years side by side (`--chart-y0/1/2`, one navy hue, newest darkest); part months are outlined bars. Second view: accumulated hours since tracking start. The ledger below is the table view.
- **No forecasting** — record of what happened only (hours and dates stay separate).
- **Print** (added 2026-12-01): while the dialog is open, a hidden print-only copy (`.stats-print`, a portal straight under `<body>`) renders the same `StatsBody` in the current By month / Accumulated view. On paper it's the only thing shown (index.css), so the Print button and Ctrl+P give the same report. Masthead carries a **Snapshot** date + time, set when printing starts (`beforeprint`). Landscape (global `@page`), ledger starts sheet 2 with its own tail + snapshot caption. Anything added to `StatsBody` prints automatically. Use `print` to hide on-screen-only controls.

## Compliance (08) — AMM Ch. 4 & 5 + AMP review (round 1 built 2026-12-17)

The AD/SB Manager was renamed **Compliance** (route `/compliance`, old `/adsb…` links redirect, Firestore collections keep their `adsb*` names). It is for the yearly AMP review. Multi-session — **read `docs/compliance.md` first** and keep its Status current.

- **AMM library per manual** (`ammManuals` / `ammItems`): Chapter 4 & 5 limits in the **AMM's wording**, one row per scheduled inspection (never every step), hoses one row per P/N. Rows only change by importing the next revision's workbook (built by Claude with `tools/amm-seeding/`). It's matched by P/N, rows by **Key**. Changes in substance → new row version → answers read Re-assess; removed rows are marked, never deleted.
- **AMP review tab** = one aircraft, Part A AMM + Part B AD/SB. Every line needs a stance (In AMP / N/A + reason / Open); AMM "In AMP" carries last done (date, TTAF, WO) **entered only while doing the review — never a next due, never overdue** (SEP). **Certain N/A** (MSN outside every S/N range) is pre-filled and confirmed by a person. Answers `ammAnswers`, stamped, never deleted.
- **Printed AMP review form** + review and approval page, same print set-up as the AD/SB status report (`.adsb-print`, shared `AdsbSections`). Nothing about the sign-off is stored.
- Logic `src/adsb/amm.ts`, `ammSheet.ts`; service `services/amm.ts`; UI `components/adsb/Amm*`, `AmpReview*`. STC/ICA and CS-STAN come later.

## AD/SB Manager (08, round 1 built 2026-12-07) — now the AD/SB part of Compliance

Multi-session project — **read `docs/adsb-manager.md` first** (decisions, how it works, status, next steps). Keep that file's Status section current at the end of every session that touches the module.

- **Disposition only.** Records whether each AD/SB applies to each tracked aircraft/component and how it stands (N/A + reason · Open · Active in AMP · Complied · Not adopted for SBs). **Never add next-due / repeat tracking** — AMS is the compliance truth (SEP's decision). A Complied answer does carry its proof — work order, date done, TTAF then (`wo`/`doneDate`/`doneTtaf`, decision 18) — that's evidence of a one-off, not tracking.
- **One record per action.** Initial / repetitive / terminating actions of one AD are separate records linked as "same AD/SB"; links also cover calls-up (AD → SB), supersedes and related. Logic in `src/adsb/`, services `services/adsb.ts` + `services/fleetRegister.ts`, UI `components/adsb/` + `pages/Adsb*.tsx`.
- **The system narrows, a person decides.** Matching (type-designation prefix, S/N ranges) only produces lines and suggestions; every answer is a person's, stamped with initials + date, and never deleted (old answers kept in the answer's history; a newer record revision → "Re-assess").
- **Seeding an aircraft = one import workbook** (Library → Import records: Records + Answers sheets), built by Claude from its AMS export with `tools/adsb-seeding/`. AMS is the truth unless in doubt (SEP, 2026-12-07): its history loads as answers stamped with the importer's initials; only the doubts go to SEP, as a short questions PDF — never a full sheet to review. An import never overwrites an existing answer.
- **Component ADs belong to the component** (answers keyed to the component record), so swaps carry them. The component register in this module replaces SEP's Excel fleet sheet (Download fleet sheet keeps the original columns). MSN/components live here only — the rest of the app keeps the minimal aircraft record.
- **A record is always named with its ID box** (`IdBox` / `ItemRef` in `components/adsb/IdBox.tsx`: solid AD/SB block + number + revision cell, `ad-*` emerald / `sb-*` cobalt tokens) — never as plain mono text on screen. Exceptions: the printed list and the import preview.
- **Pistons only**, switched on one tail at a time (pilot OY-CDJ). Turboprops are in CAMP: their tracking switch is disabled. External aircraft are out.

## NEW since last production meeting (built 2026-12-10)

Replaced the manual **PM tick box on notes** (removed — old notes still carry a `productionMeeting` field in Firestore, ignored). Anything **created** after the last meeting is marked NEW: events, defects and notes. Edits never count; to raise an old item, add a note to it (the note is NEW). Own fleet only — external cards get `newSinceMs: null`.

- **The mark:** one shared doc `meta/productionMeeting` (`lastAt`, `lastBy`, `undoTo`) — `services/productionMeeting.ts`. Nothing is written per item; NEW is worked out from each item's `createdAt`. Before the first press the cut-off is the switch-over, Fri 04.12.2026 00:00 Copenhagen (`SWITCHOVER_MS`). Helpers + `useMeetingMark()` in `lib/newSinceMeeting.ts` — use them, don't re-derive.
- **"Meeting done"** (members): Overview header (own-fleet tab, with a fleet NEW count) and the presenter's laptop remote — the presenter may be retired later (colleagues found it confusing), so the Overview button is the primary one. Confirm dialog `MeetingDoneDialog`. Clears the whole fleet. One-step **Undo**, offered in the Overview header line on the day of the press only.
- **Where it shows:** solid `NewTag` before the title on ledger rows; raspberry corner on line-note badges and jump-bar pills; card identity-row chip `NEW · N` (replaced the PM chip); NEW tags in the notes dialog and the card's notes strip (notes sort newest first). Presenter: row tags, `· N new` on zone labels, "Since the last meeting" notes block (replaced "For discussion"), fleet-board counts.
- **Colour:** raspberry `new-*` tokens (`--new-fill/-fill-foreground/-bg/-edge/-fg`) — never a severity, never note yellow.
