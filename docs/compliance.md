# Compliance module (AD/SB → Compliance) — project log and hand-over

Living document for growing module 08 from the AD/SB Manager into
**Compliance**. **Read this first when picking the work up in a new
session.** The AD/SB part keeps its own log in `docs/adsb-manager.md`.

## Why

The CAMO's annual **AMP review** weighs the aircraft maintenance programme
against everything it must contain: AD/SBs (built, `docs/adsb-manager.md`),
**AMM Chapter 4 & 5** (round 1, built), and later STC/ICA and CS-STAN (out of
scope for now). The AMM part is a library of each airframe's Chapter 4 & 5
limits, which becomes the "AMM master". It's kept up to date per manual
revision, and the AMP is weighed against it.

## Decisions (SEP)

1. **Rename** AD/SB → Compliance, and add AMM Ch. 4 & 5 limits **on airframe
   level**. The AMM reports look like the AD/SB reports. (2026-12-17)
2. **One row per scheduled inspection, not every step of it** (answer A).
   Use the **AMM's wording, never AMS's**. (2026-12-17)
3. **Last compliance date is entered only as part of an AMP review** (answer B).
   It's not a live field that is updated as aircraft go in and out. **No
   overdue / due warnings, ever.** The fleet does all scheduled maintenance.
   The review records when each item was last done, which the team looks up
   in the historical maintenance data. (2026-12-17)
4. **Don't use the old AMS list** (answer C). SEP will extract and supply a
   new one when the comparison step comes. (2026-12-17)
5. Revision control is needed when referring to manuals. (2026-12-17)
6. **A consolidated AMP review per aircraft**, or at least the form for it,
   with every compliance entry for the airframe and its components (AMM + AD/SB)
   in one place. (2026-12-17)
7. **Every line needs a stance, N/A included.** Where the app can tell for
   certain that a line can't apply, it may pre-fill it, e.g. "N/A, outside S/N
   range". (2026-12-17)
8. **Hoses: one row per P/N.** AMS/AMP group them today. Splitting them is a
   big CAMO task, but it must be done. (2026-12-17)
9. **"After an event" items are included**, since the AMM states them.
   (2026-12-17)

## How it works (round 1, built 2026-12-17)

- **Rename:** nav "08 Compliance", page h1 "Compliance", route `/compliance`
  and `/compliance/item/:id`. The old `/adsb…` links redirect, and the query
  string is kept. The Firestore collections keep their `adsb*` names.
- **Tabs:** AD/SB library · **AMM Ch. 4 & 5** · Aircraft · AD/SB review ·
  **AMP review** (`?view=library|amm|aircraft|review|amp`).
- **AMM library** (`components/adsb/AmmLibrary.tsx`):
  - There is one manual per airframe type (`ammManuals`). It holds the title,
    P/N, the models it covers (matched like AD/SB affected types, by
    type-designation prefix), the short revision label, the Manual sheet as
    it stands, and a **revision record**: one line per import with
    added / changed / details updated / removed.
  - The manual's rows (`ammItems`) are shown grouped as in the sheet.
  - A manual can be deleted only while nobody has answered against it (for a
    wrong file).
- **Import** (`AmmImportDialog`, `adsb/ammSheet.ts`, `services/amm.ts`):
  - The workbook has a **Manual** sheet (label / value: `Manual`, `Part
    number`, `Models`, `Revision` are required) and a **Library** sheet (one
    row per inspection, with a **Key** column).
  - The manual is found by P/N, and rows are matched by Key.
  - The preview shows, before anything is saved:
    - **Changed**: in substance (item, limit, hours, months, other, tolerance,
      applies, S/N ranges). These rows get a new version, and their answers
      show **Re-assess**.
    - **Details updated**: reference, page date, remarks, group, ATA, kind,
      links. Updated quietly, with no re-assess.
    - **Added.**
    - **Removed**: kept, marked removed with the revision. Never deleted.
  - A re-import of the same revision is allowed as a correction, with a
    warning.
- **AMP review tab** (`AmpReviewPanel`):
  - The tab lists own-fleet aircraft that an AMM covers or that have AD/SB
    tracking on, with the number of lines still without a stance.
  - **Part A** has the AMM rows. Click a row (or tick several) →
    `AmmAnswerDialog`. The choices are **Active in AMP** (with last done:
    date, TTAF then, WO), **Not applicable** (reason: S/N outside range, not
    fitted, P/N not installed, model, other) or **Open** (the AMP needs
    changing; the note says what).
  - **Part B** has the AD/SB lines of the airframe and its installed
    components, with the existing answer dialog and quick N/A.
  - Answers (`ammAnswers`, id `itemId__tail`) are stamped with initials and
    date, keep the old answer in history, and are never deleted. They carry
    the row's version, so a changed row reads Re-assess.
  - **Certain N/A** means the MSN / S/N is outside every range the line
    gives (`checkSerial` "out"). Such lines show "N/A · to confirm" and print
    N/A pre-filled. One button, **Confirm N/A on N**, records them for both
    parts with the person's initials. Nothing is written without a person.
  - There is no next due and nothing turns overdue.
- **AMP review form** ("Print AMP review form" → `AmpReviewDialog` →
  `AmpReviewPrint`):
  - Same print set-up as the AD/SB status report: `.adsb-print`,
    `@page adsb-report`, headings repeat, and the footer reads "AMP review
    form · tail · MSN · snapshot" with page N of N.
  - Part A is the AMM rows per group. Part B is the AD/SB lines per target,
    on a new sheet (`AdsbSections` with `form`, shared with the status
    report).
  - A line without a stance prints boxes to tick. A certain N/A prints
    pre-filled.
  - The **review and approval page** (on by default) gives:
    - the AMP reviewed (reference + revision, remembered per aircraft in the
      browser) and the manual + revision it was weighed against;
    - the review date;
    - tallies for both parts, with lines open or without a stance counted;
    - two signature blocks;
    - a "changes the AMP needs" findings box.

  Nothing about the sign-off is stored; the signed paper is the record.
- **Firestore rules:** `ammManuals`, `ammItems` read/write members.
  `ammAnswers` read/create/update members, no delete. **They need deploying**
  (`firebase deploy --only firestore:rules`).

## Seeding a manual

- Claude builds the workbook from the AMM PDFs with `tools/amm-seeding/`
  (TB 9: `build_tb9_amm.py` → `temp/tb9_amm_library.xlsx`). SEP imports it on
  the AMM tab.
- **Keys are the rows' identity across revisions.** Once a seed is imported,
  never change a key. If a later revision rewords an item, pass `key=` with
  the old key, or the import shows it as one row removed and one added.
- **The `Revision` label** on the Manual sheet must change for each new
  revision or TR.
- **`Models`** is matched as a prefix of the register's model: "TB 20" would
  also catch "TB 200". Seed TB 20 / TB 200 with a distinct designation.
- **S/N ranges** go one per line, in the same format as the AD/SB records
  ("1 to 1648", "1657").

## Status

- **2026-12-17 — TB 9 extraction drafted.** SEP supplied
  `temp/AMM Ch 4.pdf`, `temp/AMM Ch 5.pdf` and Daher's
  `temp/Daher Technical Publication Status.xls`.
  `tools/amm-seeding/build_tb9_amm.py` holds the curated rows. Every part
  number was checked against the manual's text.
  - **Revision status (Daher list, sheet ME-MM):**
    - TB 9 English MM Z00.18010309, edition E0R19 DEC 11.
    - Ch. 04 Rev 18 (SEP 06) + TR018-04 (pages OCT 25, Daher list JAN 26).
    - Ch. 05 Rev 19 (DEC 11) + TR015-05 (FEB 15).
    - TR013-78 R1 and TR014-00 are in force on other chapters.
    - **Each TB model has its own manual** (TB 10 Z00.18010310, TB 200 …322,
      TB 20 …320, TB 21 …321), and TB 20/21 Ch. 04 is Rev 4 (APR 95), so
      each model is its own seed.
  - **Rows:**
    - 7 airworthiness limitations (Ch. 4)
    - 9 scheduled inspections
    - 15 tasks with their own interval
    - 29 equipment limits
    - 56 hoses (one per P/N)
    - 2 fatigue inspections
    - 9 "after an event" (no interval)
  - **Rule used:** a task gets its own row only when its interval isn't one
    of the scheduled inspections: a calendar limit, or hours like 300 h.
    Tasks marked only "500 hrs" / "1000 hrs" are listed in that special
    inspection's scope. 05-10-00 and 05-20-01 duplicates are merged into one
    row with both references.
  - **Rows that point to the AD/SB library:**
    - SB 10-081-57 (front wing attachments)
    - SB 10-085-57 (main gear attachment / ribs)
    - SB 10-101-55 (elevator hinge bearings)
    - SB 10-058-52 ("SB 58", AU4G door latches, 1500 h; the fleet has steel
      hooks, EASA AD 2007-0101)
    - SB 10-064-28 (cancelled venting hoses)

    They show as ID boxes when the SB is in the AD/SB library.
- **2026-12-17 — round 1 built** (see How it works).
  - `tsc` and `vite build` are clean.
  - The import was tested against the TB 9 workbook outside the browser:
    - 127 rows read.
    - Re-importing the same file has nothing to do.
    - A changed limit goes to changed / re-assess, a moved reference only to
      details updated, and a dropped row to removed.
    - OY-CDP (MSN 1868) gets exactly one certain N/A: spar flanges
      2000 h / 5 y.
  - The builder now writes a Key and an S/N ranges column, and a Revision
    line on the Manual sheet.
- **2026-12-18 — tried in the browser.** SEP imported
  `temp/tb9_amm_library.xlsx` (happy with how the library is grouped) and
  printed the AMP review form for OY-CDJ (127 AMM + 220 AD/SB lines,
  27 pages). Change after that: on Part A, the stance boxes are now stacked one
  per line (`Ticks stacked`). The column went 12% → 7%, "Applies when"
  10% → 13%, and the rest went to the note column. Part B's disposition boxes
  still flow side by side.
- **Next:**
  - SEP tries round 1 and reports what to change.
  - Seed the other types (TB 10, TB 20) when SEP supplies their Ch. 4 & 5.
  - The comparison against SEP's new AMP extract (decision 4), when supplied.
  - Possible later: storing a "review done" record per aircraft, if the signed
    paper isn't enough.

## Answered (2026-12-17)

- Hoses: one row per P/N (decision 8).
- "After an event" group kept (decision 9). These are inspections triggered
  by something happening, not by time: hard landing / overload, severe
  turbulence, limitation overshoot, lightning strike, camber / parallelism
  after a forced landing, major / minor test flight, engine first 10 / 25 h
  after a new or overhauled engine or new cylinders, and the muffler
  steel-wool check after replacement. The "1st 25 hrs A" inspection of a new
  aircraft is in the scheduled group.
- **SL 10-064 R1, ATA 04 (APR 24) "Temporary Revision of Maintenance
  Manual: Airworthiness Limitations"**: confirmed 2026-12-18 (SEP supplied
  `temp/SL 10-064-04.pdf`). It announced TR018-04 ahead of its release, all TB
  models. It merges the old "Engine service life" and "Propeller service
  life" into one section that points to the Lycoming MM and Hartzell SL 61
  (latest revisions), and drops the obsolete GSAC / AC 20-37 references. The
  published TR018-04 (EASA approval 10/09/2025, pages OCT 25) is the binding
  text and adds "Refer to Sensenich manual instructions", which the SL's
  table lacks. The seed already follows TR018-04, so **no change to the
  workbook was needed**. TR018-04 changes only Ch. 4 pages 1 and 4; page 3
  (structure, engine mount, nose gear mount) is unchanged from SEP 06.
  - The SL also says that referring to the engine and propeller makers'
    documents means taking their airworthiness limitations from them, not
    applying those documents in full.
  - It is a different document from SB 10-064-28 (the cancelled venting
    hoses): Daher numbers SBs and SLs separately.

## Notes from the manual worth knowing

- 05-00-01 §2.B: TBO and inspection time limits are counted in **block
  hours** unless the local authority agreed otherwise. The app's TTAF comes
  from Flightlogger airborne time.
- 05-00-01 §2.A NOTE: where two limits are given, **whichever comes first**.
- Ch. 4 TR018-04 changed the engine / propeller references (Lycoming MM;
  Hartzell SL 61; Sensenich manual instructions). 05-10-00 (2011) still
  cites the old GSAC / AC 20-37 references. The newer Ch. 4 wording is noted
  on those rows.
- Serial-number rows for the four TB 9s (OY-CDJ 1271, CDL 1272, CDU 1389,
  CDP 1868):
  - Spar flanges every 2000 h / 5 y applies to S/N 1–1648, 1657 and 1665
    (all but CDP).
  - Elevator hinge bearings, S/N 1–1864 and 1867–1869, applies to all four.
  - Fuel selector filter, S/N 731+, applies to all four.

## Code map

- `src/adsb/amm.ts`: types, lines per aircraft, state, certain N/A, links to
  the AD/SB library.
- `src/adsb/ammSheet.ts`: workbook reader and revision comparison.
- `src/services/amm.ts`: subscriptions, import, delete manual, answers.
- `src/components/adsb/`: `useAmmData`, `AmmLibrary`, `AmmImportDialog`,
  `AmmAnswerDialog`, `AmpReviewPanel` (+ `AmpPicker`), `AmpReviewDialog`,
  `AmpReviewPrint`. `AdsbPrint` now exports `AdsbSections`, `Ticks`,
  `SignatureBlock`, `Blank` and `cssString` for reuse.
