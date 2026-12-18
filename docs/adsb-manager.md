# AD/SB Manager — project log and hand-over

Living document for the multi-session AD/SB Manager project (nav **08 AD/SB**,
route `/adsb`). **Read this first when picking the work up in a new session.**
Newest status at the top of "Status"; decisions are kept with their dates.

## Status

- **2026-12-17 — module renamed "08 Compliance"** (route `/compliance`;
  `/adsb…` redirects; collections unchanged). It gains an AMM Chapter 4 & 5
  library and a consolidated AMP review (AMM + AD/SB, printed form with
  approval page). That work is logged in `docs/compliance.md`.
  `AdsbPrint` now shares its AD/SB tables (`AdsbSections`) with the AMP
  review form.
- **2026-12-08 (night, part 2) — hangar checklist for OY-CDJ's appliance
  lines.** SEP's printed review list (snapshot 13:47, 26 lines) = AD
  2018-0030 (9) + the 17 appliance lines from the equipment workbook. The six
  engine / prop lines held after the first seeding (2005-0023 2.B,
  2026-04-11, SB 630, 60-11-08, 2003-13-17, 2005-14-11) are answered, and
  the altimeters aren't registered yet. `temp/oy_cdj_hangar_checklist.pdf`
  (builder `tools/adsb-seeding/hangar_oy_cdj_pdf.py`, curated) groups the 17
  into five stops at the aircraft (belts 9 · altimeters 3 · Carling switches
  2 · standby vacuum 2 · carburettor plate 1), with write-in grids, photo
  ticks and an "If you find → Then" key per stop, plus an optional look for
  the two re-answers (PLB / GTX 335). **SEP's first look (same day, no
  WO):** rear belts are Anjou Aéronautique **type 349, model 34914**, made
  week 50 / 2008, OF608885, TSO-C114; buckles carry no marking at all. None
  of the 9 belt ADs reaches a type 349; EASA's AD tool has nothing on type
  349 (keyword sweep: Anjou / Aiglon / Securaiglon / TSO-C114 / safety belt).
  The belt lines are per aircraft, so they wait for the **front** labels
  (not reachable without the WO). Everything else on the checklist goes on a
  WO (cowling, panel). Side finding: EASA PAD 26-098-CN (consultation closed
  24.09.2026) proposes cancelling AD 2013-0020R4. Mark the record Cancelled
  once the cancellation is published. **Next:** SEP's findings and photos →
  answers in the app; register both altimeters (P/N + S/N); check any model
  358 label against SB 358SB-14-101 and any altimeter made 2015–16 against
  UI SB No. 13.
- **2026-12-08 (night) — printed review list.** SEP goes through the open
  lines on paper with the CAMO engineer. Review tab → **Print list** (or
  Ctrl+P there) prints the lines shown (follows the All / Not assessed /
  Re-assess / Open filter): per aircraft (each on a new sheet), grouped per
  target like the status report. Columns: AD / SB, subject + compliance time,
  **Applies when** (the record's conditions and S/N ranges, plus the fitted
  S/N's range check), **Now** (state, current answer, by / date, link hints)
  and **Decision**: tick boxes Not applicable / Open / Active in AMP /
  Complied (+ Not adopted on SBs) and two lines to write on. Footer: review
  list · tails · snapshot · line count, Page N of N. Nothing stored; the
  decisions are entered in the app afterwards. `ReviewPrint.tsx`, same print
  set-up as the status report (`.adsb-print`, `@page adsb-report`).
  Typecheck passes; rendered with the 17 open OY-CDJ lines from the equipment
  workbook + a re-assess and an open sample, printed to PDF in headless Chrome
  (2 sheets, headings repeat, footer and page numbers OK). **Not yet clicked
  through in the app.**
- **2026-12-08 (late, part 3) — SEP answered the equipment questions; import
  workbook built.** `temp/oy_cdj_equipment_import.xlsx` (builder
  `tools/adsb-seeding/build_oy_cdj_equipment.py`, curated, no inputs):
  **36 new records, 27 reach OY-CDJ, 10 answers**, so **17 OY-CDJ lines stay
  open** for SEP to settle in the app. Checked with the app's own import planner:
  all 36 rows new with no problems, 20 links, every answer lands on its line.
  1. **SEP's answers:** 2026-22-13 piston pins N/A (overhaul 31.10.2017, pins
     before 07.01.2021; SB Lycoming 667 carries it); 98-17-11 Nelson
     crankshafts N/A. **No "per the logbook" wording**: the previous CAMO
     discarded all engine / prop logbooks, so there are no component
     logbooks. Venturi (98-01-06 (a)), belts and Carling switches: loaded open,
     SEP investigates. Altimeters **5934M-1 and 5934PD-1** are fitted (UI 5934
     series), so 74-24-13 / 86-05-02 / 2017-04-06 stay open until the S/Ns are
     known. Best to register both as appliances first, so the S/N check runs.
  2. **Fleet check (SEP: "are the left-out ADs unrelated to the entire
     fleet?" No):** 2002-12-07 reaches the TB 10s + TB 20; 2022-16-03 the
     P.68s + BN-2 (if the magneto S/N is in range); 2003-14-03 the P.68s, TB 20
     and R44 (Romec pumps); 2024-14-03 the TB 20 + F172M (if a GFC 500 is
     fitted); 2026-17-10 was added as Superseded (it covered the BN-2 / TB 20 /
     R44 engines until 24.11.2026). Appliance ADs (Kannad ELT, HAFEX, Kidde,
     Precise Flight SVS, Pacific Scientific and Anjou 358 buckles) can't be
     ruled out from the fleet sheet. They're in, and each tail settles its
     own. Left out: Brackett BA-2410 (C206 / 210 STC), Schroth 2017-0225
     (aerobatic only), Schroth 2020-0272 (Airbus airliner harness), superseded
     PacSci issues. The workbook's "Fleet check" sheet has the list.
  3. **Still for SEP in the app** (an import never overwrites an answer):
     re-answer EASA 2019-0235 → N/A not fitted (PLB since 03.08.2022) and FAA
     2005-01-19 → N/A not fitted (GTX 335 since 21.12.2018).
  4. The engine / airframe records name only the fleet models the AD lists.
     The other types still need their own sweep at enrolment: OY-CDJ's was
     model-specific. Seen in passing for them: Precision fuel-injection
     servos, Slick / Bendix impulse couplings, heaters, AWI mufflers,
     transponders, Chelton ELT antenna.
  **Next:** SEP imports the workbook (Library → Import records), settles the
  open lines; pre-1992 FAA ADs (DRS export) skipped this round.
- **2026-12-08 (late, part 2) — engine / prop / equipment sweep for OY-CDJ.**
  Searched EASA by type (O-320-D2A, Sensenich 74DM6) and by keyword for every
  item on AMS's component list, plus the Federal Register (FAA ADs from 1994)
  by maker. Method and tools: `tools/adsb-seeding/README.md` → "Completing
  the catalog". **8 new ADs that may reach OY-CDJ, all depending on what's
  fitted** → `temp/oy_cdj_equipment_questions.pdf` for SEP: FAA 2026-22-13
  (piston pins LW-13445, effective 24.11.2026 — 5 h oil/screen check if
  affected; N/A if no cylinder/piston change since 01.2021), FAA 98-17-11
  (Nelson Balancing crankshafts 1995–97), FAA 98-01-06 (MA-4SPA two-piece
  venturi), DGAC F-2002-105 R2 / F-2002-104 R2 / F-1984-073 (Anjou /
  L'Aiglon type 343 belts), EASA 2006-0375 (Carling TA201 switches), UI
  altimeter ADs 74-24-13 / 86-05-02 / 2017-04-06 (only if a UI 5932/5934 is
  fitted — AMS has no altimeter). Two existing answers belong to replaced
  units: EASA 2019-0235 (AMS "ELT" P/N 2921 = ACR ResQLink 400 PLB since
  03.08.2022) and FAA 2005-01-19 (GTX 335 since 21.12.2018) → proposed new
  answers N/A not fitted. **FAA DRS blocks scripts (403)**: SEP exports DRS
  result lists for the pre-1992 FAA ADs (O-320-D2A, Sensenich 74DM6S8,
  Slick magnetos, MA-4SPA carburettor, Socata TB 9 as airframe cross-check).
  **Next: SEP's answers + DRS exports → one import workbook** (new records +
  OY-CDJ answers), then generalise the builder.
- **2026-12-08 (late) — completing the TB 9 catalog: EASA search checked.**
  EASA's AD tool can be searched by type from a script: taxonomy via POST
  `node=<id>` to `ad.easa.europa.eu/json/` (Daher Aircraft SAS = 28344 →
  type TB = 23896 → model TB 9 = 13956), results via POST to
  `/search/advanced/result/page-N/` with `fi_basket[]=<model or type id>`,
  `fi_tree` and `fi_adclass[]=AD`/`EAD` (20 per page). Result: **21 ADs
  under TB 9, 30 under the TB type — 28 already in the library**; the other
  two aren't TB 9 (US-2024-14-03 = GFC 500 autopilot, TB 20/21 — keep for
  those tails; F-1994-067R1 = exhaust, TB 200). EASA holds only ~23 of the
  library's 72 DGAC ADs; the rest came from the Daher index. Remaining gaps:
  pre-2003 DGAC ADs that call up no Daher SB (cross-check: FAA's own ADs on
  the TB, via DRS — not tried yet), and ADs filed under fitted equipment
  (engine, prop, appliances) rather than the TB. Daher index: 84 SBs touch
  the TB 9, 43 called up by an AD, 41 not; documents need the mytbm.aero
  login (SEP downloads).
- **2026-12-08 (evening) — printed list → "AD/SB status report", with a
  review and approval page.** SEP plans to use it as the audit sheet.
  1. **Button:** "Print list" → **AD/SB status report**, the one solid navy
     button in the aircraft masthead (own divider, document-with-tick
     icon). It opens `StatusReportDialog` (dispositions tally, warning when
     lines are open / not assessed); Ctrl+P still prints the plain list.
     The document title changed the same way ("disposition list" was our
     word; auditors say "AD status").
  2. **Pages:** each section's heading (Airframe, Engine #1 …, with its line
     count) is now part of the table head, so it repeats with the column
     heads on every sheet the section runs onto. Every sheet's footer:
     "AD/SB status report · tail · MSN · snapshot · N lines" left, "Page N
     of N" right (named page `adsb-report` in index.css; the left text is
     written by `AdsbPrint`). Chrome / Edge only — Firefox leaves the footer
     out. White paper below the report's end (the app's tinted background
     printed there when background graphics were on).
  3. **Review and approval page** (tick in the dialog, decision 20): purpose
     (AMP review · Audit · Airworthiness review), review date (today),
     Reviewed by (signed-in name, role **CAMO Support Staff**), Verified and
     approved by (remembered, role **CAMO Engineer**) — "verified", not
     "inspected" (SEP agreed: desk review, not an aircraft inspection). The
     last page repeats aircraft / snapshot / line count, states the review,
     totals every disposition and says plainly how many lines are open or
     awaiting assessment; two signature blocks (name, role, signature, date
     — signature and date by hand; an empty name or date prints as a line),
     and a Remarks / findings box. For that one print only (reset after
     printing). Nothing stored — the signed paper is the record.
  4. **"Fitted?" wording gone** (SEP found it confusing): the section for
     appliance records with no matching appliance registered is headed
     **Appliances** (screen and paper), and its lines read "Appliance"
     instead of "Fitted?" everywhere a line is named.
  Typecheck + build pass; the report was rendered with sample lines and
  printed to PDF in headless Chrome (6 sheets: headings repeat, footer and
  page N of N on each, approval page last). **Not yet clicked through in
  the app.**
- **2026-12-08 (later) — document links (URLs).** SEP meant URLs by
  "links". Checked every record's Document link and looked up the missing
  public ones (`tools/adsb-seeding/build_urls.py` lists sources and why):
  **19 records get one** — the 9 pre-1990 FAA ADs (FAA DRS,
  drs.faa.gov — EASA's tool has no page for them), 8 Lycoming SBs
  (lycoming.com: 366, 388, 475, 505, 530 [Lycoming now has 530 B], 582, 632,
  634) and both Champion magneto SBs (Lycoming's public reprints SB 660 /
  SB 640 — Champion's own need a paid account). **App change:** Import
  records now fills an empty Document link on a record already in the
  library ("Adds document link"); it never replaces one (a different one
  only gets a note). **SEP: no working link → leave it blank** (decision
  19): "none" in the sheet's Document link removes a record's link
  ("Removes document link"); `build_urls.py` tests every EASA link live and
  writes "none" for the dead ones — **51 of the 74 DGAC ADs** (pre-2003;
  EASA's tool has no page for them, no public copy found). Typecheck +
  build pass; planner checked on the OY-CDJ workbook (70 rows "Already in
  library": 19 add, 51 remove; second run changes nothing). **Imported
  2026-12-08** by SEP (`temp/adsb_urls_import.xlsx`) — the library now
  holds those links. (`temp/adsb_links_import.xlsx`, the 15 cross-links,
  is optional and was not part of it.) Left blank: the 51 DGAC
  ADs · Lycoming SBs 293, 367, 381, 501, 527 (old,
  no longer published) and 630 B (not on Lycoming's site) · SLV
  2000-230-434 · Daher SBs (mytbm.aero login). Working already: all 15 EASA
  ADs, 23 DGAC ADs, 21 FAA ADs (EASA's copies). Side findings from DRS:
  FAA 55-02-02 = O-320 accessory-drive adapter gasket, engines below S/N
  612 with fixed-pitch prop (subject still "to be confirmed" in the
  library); FAA 75-08-09 = oil pump drive shaft / impeller per SB 381B or
  385C → added "calls up SB 381" to `temp/adsb_links_import.xlsx` (now 15
  links on 13 records).
- **2026-12-08 — link sweep (SEP asked: seed the links on the records so
  far, see how many Claude finds on its own).** Read EASA's AD tool page and
  English PDF for every AD in the library (56 of 116 exist there — the
  pre-2003 DGAC and pre-1990 FAA ADs don't), plus the Daher SB index and
  AMS's references. **Every "calls up" and "supersedes" these sources state
  was already linked** (135 links from the OY-CDJ builder). New: **14
  "Related" links on 12 records** — 9 written in the AD texts, 5 same-fix-
  split-by-model from the Daher index (details and evidence:
  `tools/adsb-seeding/README.md` → "Link sweep", `build_links.py`).
  **SEP imports `temp/adsb_links_import.xlsx`** (Library → Import records):
  all 12 rows should read "Already in library" with "Adds related …", none
  New, no affected types added — checked against the app's import planner
  on the OY-CDJ workbook; a second run adds nothing. No status changes (no
  supersedes among them). Side findings: EASA lists both SB 10-013 and SB
  10-010 under DGAC F-1981-202 and the AD text is about flap travel, so the
  "looks odd" review note on that record can go; F-1996-142 / 143 carry
  S/N ranges and an upholstering condition the records don't have yet.
  Tools for the next tails: `easa_xref.py` (sweep) and `build_links.py`.
- **2026-12-07 (end of day) — SEP: "the UI looks good for now."** Rounds
  1–3 below are accepted as the current format. **Next session (SEP opens
  it with further work):** check SEP re-imported the rebuilt
  `temp/oy_cdj_import.xlsx` (40 "Adds details" rows → TTAF on engine /
  appliance answers), then SEP's new points; after that the seeding
  follow-ups (15 lines under investigation, generalise the builder).
- **2026-12-07 (round 3, SEP's notes after the first print) — built,
  typecheck + production build pass, not yet clicked through.**
  1. **Work order / date / TTAF on Complied answers** (decision 18): Answer
     dialog fields (TTAF with "use current" and the 30-day history picker,
     as the close-event dialog; only when the lines are on one aircraft),
     shown under the note on screen and as three columns on the printed
     list. OY-CDJ's imported answers already had AMS's date (+ TTAF on
     airframe records) as reference text "AMS dd.mm.yyyy · TTAF n" — they
     are **read as details** with reference "AMS" (`adsb/compliance.ts`,
     like the bookings' legacy eventId), so the 119 airframe ones show date
     + TTAF straight away. The 40 engine/appliance ones lacked TTAF:
     **`temp/oy_cdj_import.xlsx` was rebuilt** with Work order / Done date /
     Done TTAF columns (TTAF now on every record — it is the aircraft's);
     records and every answer's status/reason/note are unchanged. **SEP
     re-imports it** → those rows show "Adds details" (TTAF), the rest
     "Already answered". AMS has no WO numbers — entered by hand.
  2. **Print list sheet 1 empty — fixed** (sections were held whole; see
     "Print").
  3. **Library → "Linked groups"** switch (right of the toolbar): records
     joined by any link (`linkFamilies` in `links.ts`) sit together in a
     frame named after its AD (88 families on OY-CDJ's library: 75 pairs,
     AD 2018-0030's 11), frames packed side by side; members outside the
     current Show/filters fold into "+N more" per frame; unlinked records
     follow. Tiles moved to `RecordTile.tsx`.
- **2026-12-07 (UI rounds 1–2, SEP's first UI notes) — built, typecheck +
  production build pass, not yet clicked through in a browser.**
  - **ID box** — `IdBox` (solid AD/SB block · number · revision cell) in
    `components/adsb/IdBox.tsx`, with `ActionTag`, `CategoryMark`,
    `ItemRef`. Colours `--ad-*` (emerald) / `--sb-*` (cobalt) in
    `index.css`, clear of the complied mint and the navy tail stamp. Used
    everywhere a record is named on screen; **not** in the printed list
    (colours don't reliably print) or the import preview (sheet names).
  - **Library = tile grid** — one tile per record (ID box, issuer,
    written-against, subject ×2 lines, action type, a chip per line),
    sections ADs / SBs, parts of one AD side by side. Click → quick look
    (`RecordPeekDialog`: action, applicability, links — click to hop —,
    fleet lines with Answer, "Open record").
  - **Library header = one slim toolbar** (round 2, SEP found round 1's four
    filter blocks + two check boxes messy): **Show** menu (Applicable
    [default] · Needs an answer · Done or not applicable · Not on a tracked
    aircraft · All in force · Superseded/cancelled, each with its count),
    **+ Filter** adding one filter at a time as a removable chip (AD/SB ·
    Against · Action · Authority/maker; counts per value), and search. A
    search that also matches outside the current Show choice says where
    ("Also matching in …", click to go). Kept for the tab's session.
  - **"Done" rule** (`isSettled` in `matching.ts`): a line is done when
    N/A, Not adopted, or Complied — except Complied on a *repetitive*
    record (a repeat can't be finished once; stays in view as a safety
    net). **Applicable** = in force with at least one line not done. SEP
    asked for this first view: "all applicable and not-once entries" — I
    also counted complied initial / terminating / on-findings as done
    (only ~5 records); say so to SEP if questioned.
  - **Aircraft view** has the same rule as a "Hide done & N/A" switch
    (`useHideSettled`, on by default, remembered per browser). Still a
    table — tiles there only if SEP asks. Printed list always complete.
  - **Page header**: the six number tiles are gone — one line of figures
    beside the tabs; the Review tab count turns yellow (red if any line is
    Open). Count chips (`StateTally`) use one font so number and label
    line up.
  **Next session:** SEP's feedback on this, then the seeding follow-ups
  below.
- **2026-12-07 (seeding session, part 3) — SEP answered the questions;
  `temp/oy_cdj_import.xlsx` is ready to import.** 303 records + 183 answers
  for OY-CDJ (159 Complied · 13 Active in AMP · 11 N/A). SEP's replies: 1
  as proposed (gimbal-joint AD N/A, SB 10-140 embodied) · 2 leave 2026-04-11
  / SB 630 B for review against rev B · 3 don't know · 4 AMS dates are
  unreliable, always (decision 17) · 5 use the CMP rows (installed
  components): magnetos L/H 4373 S/N 08062761, R/H 66GP-0SANN S/N 21061045 →
  Champion SB 2-19 B and 1-24 A **N/A, S/N outside range** (rev B range
  confirmed from Lycoming's reprint SB 640: S/N 15021147–19020180); AMS's
  400 h SB2-19A task is against S/N 15050310, no longer installed · 6 too
  technical — left for investigation · 7 OK · 8 SEP to investigate · 9 fill
  in later. **15 lines wait in the Review list** for SEP's investigation:
  EASA AD 2018-0030 (9 steps — were the wing-side and fuselage-side
  reinforcements fitted, and when?), EASA AD 2005-0023 2.B (Hi-Chrome exhaust
  valve guides?), FAA AD 2026-04-11 + Lycoming SB 630 B (assess rev B), FAA
  ADs 2003-13-17 / 2005-14-11 / 60-11-08 (prop A55854: overhauled by T and W
  or Southern California Propeller Service? bolts retorqued when fitted?).
  **Next session starts with SEP's questions/corrections** from importing
  and working through the 15 lines (plus the still-unraised minor UI
  comments); then generalise the builder before the next tail.
- **2026-12-07 (seeding session, part 2) — OY-CDJ answers worked out from
  AMS; waiting for SEP's answers to the questions PDF. Nothing imported yet.**
  SEP found reviewing the 303-row sheet too cumbersome and decided the AMS
  export is the truth unless there's ambiguity or doubt (decision 16). So:
  the import now also loads **answers** (an "Answers" sheet in the same
  workbook — see "Import"); the builder (`tools/adsb-seeding/`) works out an
  answer for all 198 lines that reach OY-CDJ (165 Complied · 19 Active in AMP
  · 12 N/A · 2 left for Review); the doubts went to SEP as
  `temp/oy_cdj_questions.pdf` (9 items: gimbal-joint AD missing from AMS · FAA
  AD 2026-04-11 / SB 630B missing · 2005-0023 440 h vs 1000 h (Hi-Chrome?) ·
  AMS dates after AD deadlines · which magnetos are fitted · prop/carb S/Ns ·
  the 2010 take-on "accomplished" + 6 N/A exceptions · 2018-0030 step
  reading · 3 unidentified ADs). 15 answers are held until SEP replies
  (items 2, 3, 6, 8). **Next: apply SEP's replies in
  `tools/adsb-seeding/build_oy_cdj.py` (OVERRIDES / R18 / holds), build
  `temp/oy_cdj_import.xlsx`, SEP imports it.** `temp/oy_cdj_records.xlsx`
  (part 1's review sheet) is superseded. Then generalise the builder for the
  next tail (see "Next").
- **2026-12-07 (seeding session, part 1) — naming policy agreed, import
  built.** SEP supplied the AMS export `temp/oy_cdj_compliance_record.xlsx`
  and the Daher/Socata TB SB index (`temp/Documentation.html`, saved from
  mytbm.aero). Decisions 10–15 below. Built **Import records** (Library tab).
  Library for OY-CDJ: 303 records (153 Daher SBs = the whole TB index, 94
  airframe ADs, 26 engine ADs, 14 Lycoming SBs, 11 appliance ADs, 3 prop ADs,
  2 Champion SBs), 134 links; 198 reach OY-CDJ.
- **2026-12-07 (later) — Round 1 approved by SEP.** Rules deployed, fleet
  sheet loaded into the register, tracking switched on for OY-CDJ. SEP is
  entering a few simple ADs to get a feel for it. SEP has some **minor UI
  comments** still to raise (not yet specified) — ask for them at the start
  of the next session. **Next session focus: seeding the known AD/SBs for
  OY-CDJ** (see "Next: seeding phase"; step 1 is done).
- **2026-12-07 — Round 1 built.** Typecheck and
  production build pass; S/N-range logic and the fleet-sheet read/write were
  tested against the real `fleet_sheet.xlsx` (all 19 tails read; export →
  re-import identical). **Not yet clicked through in a browser.** Before it
  works live: deploy the Firestore rules (`firebase deploy --only
  firestore:rules`), then load the fleet sheet (Aircraft tab → Load fleet
  sheet) and switch tracking on for OY-CDJ.
- **Next session: seeding OY-CDJ** — see "Next: seeding phase" below.

## Why this module exists

The CAMO today only acts on ADs/SBs it already knows apply. Done properly,
every AD issued against the fleet's types gets a recorded disposition —
including the ones that do **not** apply ("10 read, 3 applicable" must show
all 10). That shows the authority nothing slipped past the CAMO. The AMC to
M.A.305 asks for exactly this: where an AD applies to the type but not to the
particular aircraft/component, the AD status should say so.

The goal is overview and a library, **not automation**. The system narrows
down (which aircraft/components a record reaches, S/N in or out of range);
a person always makes the call, stamped with initials + date.

## Decisions (SEP, 2026-12-07)

1. **No "last complied" / next-due tracking.** AMS is the compliance truth for
   done/due dates and hours. The manager states the *disposition* only. SEP
   will not update anything when a 50 h inspection closes. *Amended by
   decision 18:* a Complied answer now carries its work order, date done and
   TTAF as proof — still no next-due or repeat tracking.
2. **Pistons only.** PC-12s (OY-GSB, OY-TWM) and the King Air (OY-CVW) are in
   CAMP aviation software — out of scope. They stay in the component register
   (the fleet sheet covers them) but their tracking switch is disabled.
3. **The Corridor/ERP "Aircraft Status" reports are not used** (they reverted
   to AMS). Ignore them as a source.
4. **SBs carry no manufacturer category label** (Mandatory/Recommended…). SBs
   are never legally mandatory unless an AD calls them up. SBs are rarely done
   unless AD-called, but some recurring Lycoming SBs (e.g. every 50 h) are
   adopted into the AMP.
5. **Access stays open** — 4 users, 2 of them CAMO; every answer is stamped.
6. **Pilot = OY-CDJ** (TB-9 Tampico Club), under an AMP review now. Tails are
   switched on one at a time ("AD/SB tracking" switch per aircraft).
7. **The maintenance tracker replaces the Excel fleet sheet.** Components are
   maintained in the app (configuration board per tail); **Download fleet
   sheet (.xlsx)** produces the sheet in the original column layout for other
   uses. `fleet_sheet.xlsx` in the repo root is only the one-time import source
   (untracked — SEP decides whether to keep it; it holds MSNs/S/Ns, not secrets).
8. **Linking:** an AD with initial / repetitive / terminating actions is
   entered as **separate records** (one per action, each with its own answer
   per aircraft), linked as parts of the same AD. Links also cover AD → SB
   ("calls up"), supersession, and a generic "related".
9. SEP does **not** receive EASA's fortnightly AD publication email (the boss
   does). Setting that up + a "library check log" is wanted later, out of
   scope for now.

### Seeding decisions (SEP, 2026-12-07)

10. **Naming policy — the number exactly as the issuer prints it.** Kind (AD/SB),
    authority (ADs) or issuer (SBs), revision and part each in their own field;
    the app puts them together ("AD 2018-0030 R1"). No prefixes in the number
    (EAD, EASA AD, FAA, LYC), no bracketed notes (PAD 17-029, Lyc.), no
    revision in the number, never "Last rev.". Revisions: R1, R2 … for
    authorities and Daher; letters for Lycoming and Champion (SB 388 C).
    One issuer name per maker, the current holder: **Daher** (Socata / EADS
    Socata / Daher-Socata), **Lycoming**, **Champion** (Slick magnetos),
    Marvel-Schebler, Sensenich. Part = the AD's own paragraph ("(3)",
    "(g)(1)", "3.2"). DGAC France numbers keep "F-" (EASA's form:
    `F-1994-265` + R4). EASA emergency ADs keep "-E". ATA = 2-digit chapter.
    In link cells / search a record is "AD EASA 2018-0030 (1)",
    "SB Daher 10-081-57".
11. **Daher SB numbers in full, with the ATA ending** — `10-152-55`, as the
    Daher index lists them (search for "10-152" still finds them).
12. **SBs called up by an AD get their own record**, linked "calls up" —
    double entry on purpose, so an audit sees both were considered. Applied
    to Daher, Lycoming and Champion SBs. Third-party SBs called up by
    appliance/part ADs (ECi, Superior, Garmin, ACR, FFE, McCauley,
    Marvel-Schebler) are only named in the AD's corrective action so far —
    Claude's call, not yet confirmed by SEP; add records if SEP wants them.
13. **Not in the library:** proposed ADs (PAD — noted on the AD), EASA SIBs,
    FAA SAIBs, Lycoming SLs/SIs (AMS keeps any adopted ones as AMP tasks).
    FAA ADs on the Socata airframe are not entered either (France is the
    State of Design; DGAC/EASA ADs apply) — the FAA number is in the Daher
    SB's remarks. (Claude's call, not yet confirmed by SEP.)
14. **Danish pre-EASA ADs** ("LDD", luftdygtighedsdirektiv) → authority
    **SLV Denmark (pre-2003)**, added to the list.
15. **Seeding = one import per aircraft**, run as each tail is enrolled; the
    library grows with each. **AMS data quality is poor** (no QC since ~2010,
    many hands): expect the same AD/SB spelt, numbered and revised
    differently between aircraft — map to the policy, never trust AMS
    names, revisions or "performed" dates as they stand.
16. **AMS is the truth for an aircraft's answers** (SEP, later the same day):
    unless there's ambiguity or doubt, an aircraft's answers are loaded from
    its AMS export through the import — repeat task → Active in AMP, done once
    → Complied (AMS date as the reference), carried across AD ↔ SB links. The
    person importing gives them (their initials). **SEP doesn't review a
    full sheet:** only the doubts go to SEP, as a short questions PDF with a
    proposed answer per point. Where AMS's own component list shows an item
    isn't fitted (e.g. FFE extinguisher ADs with an H3R fitted), the answer is
    N/A even though AMS says "accomplished" — listed in the PDF for SEP to
    veto.
17. **AMS data is poor — always assume it** (SEP): dates in AMS can be
    wrong; the paper work pack holds the true compliance date. Don't raise
    date mismatches — the AMS date loads as the reference. The **CMP rows**
    (column A) of the AMS export are the installed-component list: use them to
    settle what's fitted. Fleet fact: all the TBs have the steel cabin-door
    hooks (EASA AD 2007-0101 (3)). Questions to SEP go in everyday words —
    what the AD is about and one thing to look up — not references; when SEP
    doesn't know, the line is left for the Review list and the rest loads.
18. **Complied answers carry their proof** (SEP, 2026-12-07, after seeing
    the printed list): **work order, date done and the aircraft's TTAF
    then** — for every Complied answer (one-time, initial, terminating …),
    shown in their own columns on the printed list. AMS's export has the
    date ("Perf. Date") and TTAF ("Perf. TTAF") but **no work order
    numbers** — those are entered by hand per answer (Answer dialog), or
    later through an import sheet (the import adds missing details to an
    existing Complied answer, never changes one). Stored as `wo`,
    `doneDate`, `doneTtaf` (minutes) on the answer; AMS values load as they
    are (decision 17). Repetitive items stay "Active in AMP", timing in AMS.
19. **Document link = a working public copy, or blank** (SEP, 2026-12-08):
    no working link → leave it blank. Sources: EASA's AD tool (EASA / DGAC
    ADs, and its copies of FAA ADs), FAA DRS for FAA ADs EASA doesn't hold,
    lycoming.com for Lycoming SBs (and its reprints of Champion SBs). Daher
    SBs keep their mytbm.aero link (works with the company login).

20. **Review and approval page** (SEP, 2026-12-08): the status report is
    the audit sheet. For an audit / AMP review it ends on a page stating the
    list was reviewed on a date by **CAMO Support Staff** and **verified and
    approved** by the **CAMO Engineer** (the technical director, the
    accountable signee), with two signature lines signed on paper. Open and
    not-assessed lines are stated, never hidden. The signed paper is the
    record; the app stores nothing about the sign-off.

## How it works (as built in round 1)

**Library record** = one action of one AD/SB: number, revision, part /
paragraph (e.g. "(g)(1)"), action type (one-time / initial / repetitive /
terminating / on findings / other), compliance time as written, short
corrective action, authority (EASA, FAA, Transport Canada, pre-2003 DGAC /
ENAC / LBA, UK CAA, other) or issuer (SB), issue/effective dates, ATA, status
in force / superseded / cancelled, link to the official document, remarks.

**Applicability** on each record:
- *Written against*: airframe / engine / propeller / rotor / appliance.
- *Affected type designations*: prefix match with spaces, dots, hyphens and
  slashes ignored ("TB 9" covers "TB-9 Tampico Club"; "O-320" covers every
  O-320 model but not IO-320; "P.68" covers P.68B/C/Observer); `*` = anything.
  Components answer to their model, blade model and as-marked P/N. The form
  shows the designations present in the fleet as tick-chips and a live
  "Reaches now" preview (tracked vs not tracked).
- *S/N ranges*, one per line: `1271`, `1000 to 1500`, `1600-1700`,
  `2000 and subsequent` / `2000+`, `up to 999`. Only the numbers that differ
  between the two ends are compared; prefix and series suffix must match
  exactly (so L-15000-51A is *outside* L-10000-39A to L-20000-39A). Different
  notation → "can't check". Outside range → one-click "Set N/A".
- *Other conditions*: free text, one per line — shown as a checklist when
  answering (overhaul dates, mods embodied, equipment fitted…).
- *Applicability as written*: pasted/summarised paragraph.

**Lines**: every *tracked* aircraft (airframe records) or installed
component (engine/prop/rotor/appliance records) a record matches. Appliance
records also put a "Fitted?" line on every tracked aircraft with no matching
appliance registered (empty affected types = ask every tracked aircraft).

**Answer per line** (no answer = *Not assessed*): Not applicable (reason from
a list: S/N outside range, P/N not installed, model not affected, mod/SB
already embodied, not fitted, other — "other" needs text) · Open (applies,
neither in AMP nor complied) · Active in AMP · Complied (work order, date
done, TTAF then — decision 18 — plus an optional other reference; optional WO/date
ref) · Not adopted (SBs only, reason required). Each answer stores the
record's revision; a later revision makes the line **Re-assess**. Changing an
answer keeps the old one in the answer's history. Answers are never deleted.
Many lines can be ticked and answered at once; an N/A answer can be applied to
the linked parts of the same AD in one go.

**Component ADs belong to the component** (answers are keyed to the component
record), so an engine swap carries its answers. Removing a component =
"Not installed" (kept, listed in the Aircraft tab); delete only works for a
component with no answers. Answers whose line disappears (tracking off,
component moved, types changed) are kept and shown on the record page under
"Answers no longer on a line".

**Links** (stored on the record they start from, shown on both ends): same
AD/SB · terminates / terminated by · calls up / called up by · supersedes /
superseded by · related. Linking "supersedes" marks the older record
superseded. Lines show hints: "Terminated by … — complied", "Called up by AD …
— active in AMP here". The record page offers "Add another part", "Add an SB
this AD calls up", "Add the record that supersedes this one" (prefilled from
the current record) and "Link existing". Editing a record can copy the shared
details (number, revision, dates, subject, status, applicability) to its
linked parts.

**Screens**: Library (tile grid, one tile per action, ADs / SBs sections,
tail chips coloured by answer; opens on "Applicable"; click → quick-look
dialog — see Status, UI rounds) · Aircraft (picker: tracked /
not tracked / not installed; masthead with tracking switch and AD/SB status report;
configuration board — plan-view drawing with numbered markers, engine /
propeller / rotor tiles at #1 LH / #2 RH, appliance tiles; the aircraft's
lines grouped per target) · Review (not assessed / re-assess / open, per tail)
· Record page (details, links, fleet lines, orphaned answers).

**Print**: Aircraft tab → **AD/SB status report** (dialog; or Ctrl+P there
for the plain list): the in-force records reaching that aircraft with their
dispositions, grouped airframe / each component / appliances not registered, with snapshot
time and the issuer's display name. Landscape. Complied lines show Work
order · Done · TTAF columns (decision 18). Sections run across sheets (rows
never split; the section heading and column heads repeat on every sheet) —
before 2026-12-07 each section was held whole, which left sheet 1 empty when
the airframe list ran past a page. Footer on every sheet: report · tail ·
MSN · snapshot · line count, and Page N of N (Chrome / Edge). Optional last
page for an audit / AMP review: review statement, disposition totals, two
signature blocks, remarks box (decision 20).

**Print (Review tab)**: **Print list** — the lines shown, per aircraft, with
what makes each record apply and a Decision column to mark on paper
(`ReviewPrint.tsx`). A worksheet, not a record: the answers go into the app.

**Fleet sheet**: Load (preview per tail before saving; tails already in the
register stay unticked; components matched on kind + position so answers stay
attached) and Download (same columns as SEP's sheet; TC holder goes back into
Remarks; appliances and rotors go in the "AD-relevant components" column as
`ELT: Kannad 406 AF-Compact · P/N … · S/N …`; rebuilt engines keep the
`Lycoming RENPL-… (rebuilt O-320-D2A)` notation).

**History**: register and component changes (and the tracking switch) are
written to the aircraft's existing history log as "Components".

**Import** (Library tab → Import records, added in the seeding session):
reads a record sheet — one row per record (one action of an AD/SB), columns
as `RECORD_COLUMNS` in `src/adsb/recordSheet.ts` (Record · Kind · Authority ·
Issuer · Number · Revision · Part · Action type · Compliance time ·
Corrective action · Subject · ATA · Issue/Effective date · Status · Written
against · Affected types · S/N ranges · Other conditions · Applicability as
written · Document link · Remarks · Same AD/SB as · Calls up · Terminates ·
Supersedes · Related to · Notes for review). "Record" and "Notes for review"
are for reading only. Links name the other record the way "Record" does;
they resolve against the sheet and the library. Preview per row: **New**
(ticked) / **Already in library** (matched on kind + authority/issuer +
number + part; never created twice — it may only *gain* missing links and
affected types, so enrolling the next aircraft widens what a record reaches,
and a document link where it has none — never replacing one; "none" in
Document link removes the record's link, for one that no longer opens)
/ **Problem** (missing subject, unknown authority, unresolved link, bad date…
— can't be imported until the sheet is fixed). A revision difference with
the library is shown, not applied (change it on the record page so its lines
go Re-assess). Records are stamped with the importer's initials; a
"supersedes" link marks the older record superseded.

The same workbook may carry an **Answers** sheet (`ANSWER_COLUMNS`: Record ·
Aircraft · S/N · Answer · Reason · Note · Work order · Done date · Done TTAF ·
Reference · Source — Source for reading only; Done TTAF in decimal hours as
AMS gives it, or HH:MM): one answer per line. Each answer finds its record (sheet or
library) and its line on the aircraft — the S/N picks the component when the
record reaches more than one line there, and is checked when given. Preview
(Records | Answers switch): **New** (ticked) / **Adds details** (ticked —
already answered Complied, and the sheet brings a work order / date / TTAF
the answer lacks; only empty fields are filled, the old version goes into
the answer's history) / **Already answered** (the line keeps its answer —
an import never overwrites one) / **Problem** (no such
record, aircraft not tracked, doesn't reach it, wrong S/N, Not adopted on an
AD, N/A without a reason…). An answer on a new record goes in with its record
only. Answers are stamped with the importer's initials and the record's
revision; the import is safe to run again (records matched, answered lines
kept). A record whose number is already in the library under another part
label gets a warning (e.g. one entered by hand). Also in this session: `*` on its own in Affected types now
matches any designation (it matched nothing before), and the Library groups
by kind + issuer/authority + number (two makers' SBs can share a number).

## Where things live (code)

- `src/adsb/` — pure logic: `types.ts`, `matching.ts` (designations, S/N
  ranges, lines, line state), `links.ts`, `labels.ts`, `hints.ts`,
  `fleetSheet.ts` (Excel read/write via `exceljs`, loaded only on demand),
  `recordSheet.ts` (import workbook: Records + Answers sheets — read, match,
  plan).
- `src/services/adsb.ts` — records, links, answers.
  `src/services/fleetRegister.ts` — airframe details, components, import.
- `src/pages/AdsbPage.tsx`, `src/pages/AdsbItemPage.tsx` (`/adsb/item/:id`),
  `src/components/adsb/*` (`useAdsbData` loads everything and derives lines;
  `RecordImportDialog.tsx` is the import preview).
- `tools/adsb-seeding/` — Claude's seeding scripts (Python, outside the app;
  README there): Daher index parser + `socata_index.json`, the OY-CDJ
  workbook builder (records, answers from AMS, holds), the questions PDF, and
  the link sweep (`easa_xref.py` → `build_links.py` → a links-only workbook)
  and `build_urls.py` (official document URLs for records with none).
- Seeding material (untracked, `temp/`): `oy_cdj_compliance_record.xlsx`
  (AMS export), `Documentation.html` + `Documentation_files/` (Daher TB SB
  index), `oy_cdj_questions.pdf` (SEP's questions), `oy_cdj_import.xlsx`
  (the workbook to import, once built).
- Firestore (members only, see `firestore.rules`): `adsbItems`,
  `adsbAssessments` (no delete), `fleetRegister/{tail}`, `fleetComponents`.

## Next: seeding phase (OY-CDJ)

1. ~~Deploy the rules, load the fleet sheet, switch tracking on for OY-CDJ.~~
2. ~~Turn the AMS extract into records and answers.~~ Done —
   `temp/oy_cdj_import.xlsx`. **SEP imports it** (Library → Import records);
   the 15 lines under investigation wait in the Review list (see Status) —
   answer them in the app, or tell Claude and it makes a small answers-only
   workbook.
3. Register OY-CDJ's appliances when convenient (GNS 430, magnetos,
   carburettor, ELT P/N 2921, transponder, extinguisher). Equipment answers
   load on the aircraft's "Fitted?" lines; once an appliance is registered,
   its line moves to the component and the Fitted? answer shows under
   "Answers no longer on a line" — answer the component line again (or
   register them before importing, and the answers land on them directly).
4. **Streamline before the next tail** (SEP asked, 2026-12-07): generalise
   the builder — aircraft register as input instead of OY-CDJ's fixed
   values, the curated AD details as a shared source, AMS-name matching for
   AMS's spellings; consider a **Download library** button (same columns as
   the import) so the builder starts from what's in the app. Target flow per
   tail: SEP exports AMS → Claude builds the workbook + a 1–2 page questions
   PDF → SEP answers → SEP imports. An in-app "load AMS export" without
   Claude isn't worth it yet — the judgement calls are the work.
5. Next tails: OY-CDL, CDP, CDU (same TB 9 records; mostly S/N checks and
   their own answers), then the TB 10s (O-360) / TB 20s (IO-540) — engine
   ADs were entered with "O-320" only and get widened by those workbooks.
6. Complete the library beyond what AMS knows (EASA AD tool for TB 9 — ~50
   old DGAC ADs couldn't be opened, subject/models from their SB; FAA for
   Lycoming O-320 / Sensenich; appliance ADs) and refine the printed list.

## Open items / later

- SB refinements once ADs feel right (round 1 already supports SB records).
- EASA AD notification subscription for SEP + a library check log.
- Printed list contents — refine after the OY-CDJ review.
- OY-CAT model conflict (fleet list BN2B-26 vs oy-reg.dk BN-2A-26) — check the
  data plate before its ADs are assessed.
- Manual "add line" for an aircraft/component the matching misses (not built;
  for now widen the record's affected types).
- ~~Bulk entry / import of records for seeding~~ — built (Import records).
- Type matching is a prefix match, so "TB 20" also reaches a "TB 200". No TB
  200 in the fleet today; fix before one arrives (only over-reaches — extra
  lines to answer N/A, never a missed one).
- Third-party SBs called up by appliance ADs — own records if SEP wants them
  (decision 12).
