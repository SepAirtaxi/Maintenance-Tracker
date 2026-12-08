# AD/SB seeding tools

Scripts Claude uses to enrol an aircraft in the AD/SB Manager (module 08) from
its AMS compliance export. They run outside the app (Python 3 + `openpyxl`;
the PDF needs `reportlab`) and produce one workbook that SEP loads through
**AD/SB → Library → Import records** — records and that aircraft's answers in
one go. Background and decisions: `docs/adsb-manager.md`.

| File | What it is |
| --- | --- |
| `parse_socata.py` | Reads the saved Daher/Socata TB documentation index (`temp/Documentation_files/centerindex.html`, saved from mytbm.aero) into `socata_index.json`. |
| `socata_index.json` | Every Daher TB service bulletin: number, revision, title, models, the DGAC/EASA and FAA ADs that call it up, date, link. |
| `build_oy_cdj.py` | Builds `temp/oy_cdj_import.xlsx` for OY-CDJ: sheet **Records** (the library records), **Answers** (OY-CDJ's answers worked out from AMS), **AMS rows** (where every AMS row went). |
| `questions_oy_cdj_pdf.py` | Builds the short PDF of the points SEP has to settle before the answers load. |
| `easa_xref.py` | Link sweep: reads every AD of a Records workbook on EASA's AD tool (page + English PDF, cached outside the repo; needs PyMuPDF) and lists supersedures and mentions of other library records not yet linked, with the sentence around each — for a person to judge. |
| `build_urls.py` | Builds `temp/adsb_urls_import.xlsx`: official public document URLs (EASA AD tool, FAA DRS, Lycoming knowledge base) for records that have none — the import fills an empty Document link, never replaces one — and tests every EASA link already on a record live, writing "none" (= remove the link) for the ones that don't open (SEP: no working link → blank). Sources and gaps in its header. |
| `easa_search.py` | EASA AD tool from a script: `tree <node>` / `find <letter> <text>` walk the type tree (TC holder → type → model ids), `search <ids> <tree>` lists every AD filed under a type or model. Appliances (magnetos, ELTs, belts …) aren't in the tree — use the keyword sweep. |
| `easa_sweep.py` | Keyword sweep of EASA's simple search (fast; the advanced search takes ~90 s a page), all pages, cached: `easa_sweep.py <cache dir> <out.json> kw1 kw2 …`. Searches the AD text, so expect noise — filter on the holder column (APPLIANCES / the engine / prop / TB). |
| `fr_sweep.py` | Federal Register search (FAA final-rule ADs, 1994 on) by full-text term: `fr_sweep.py <out.json> '"Sensenich"' …`. |
| `easa_adtext.py` | Fetches an AD's EASA page + English PDF text (cached) to read applicability: `easa_adtext.py <cache dir> <out dir> NUM …`. |
| `qpdf.py` | Shared layout for the short questions PDFs (styles, "I'll load" / "Your answer" boxes). |
| `questions_oy_cdj_equipment_pdf.py` | OY-CDJ equipment sweep: the 8 points SEP settles before the new engine / equipment records load (`temp/oy_cdj_equipment_questions.pdf`). |
| `build_oy_cdj_equipment.py` | Builds `temp/oy_cdj_equipment_import.xlsx` from SEP's answers to that PDF: **Records** (36 engine / equipment records, curated in the script), **Answers** (OY-CDJ's 10 settled lines; the rest stay open), **Fleet check** (each AD first left out, and which tails it can reach). |
| `build_links.py` | Builds a links-only import workbook (`temp/adsb_links_import.xlsx`): records already in the library, each with only its new links and the evidence in "Notes for review". The judged ties are listed in it. |

## Link sweep (2026-12-08)

Every AD → SB "calls up" and AD → AD "supersedes" that EASA's AD pages, the AD
texts and AMS's references state was already in the library (the OY-CDJ
builder took them from the same sources). The sweep added 14 **Related**
links: 9 written in an AD's own text (the Halon-extinguisher ADs of one
contamination campaign, FAA 2026-04-11 crediting 2017-16-11, 96-09-10
requiring 75-08-09 first, the either/or front-belt pair F-1996-142 / 143, the
1996 exhaust SBs that work from whether the 1992 ones were done) and 5 where
the Daher index shows one fix split by model (exhaust 1992/1996, fuel-tank air
vents 1992, nose-gear fork 2001). Topic-only matches (e.g. the TB 9/10
horizontal-stabilizer SB series) were left out. The import applies links on
existing rows without a tick box, so a links workbook should hold only links
a person would accept as they stand.

Limits: EASA's tool has no page for most pre-2003 DGAC ADs and pre-1990 FAA
ADs (60 of OY-CDJ's 116) — for those the Daher index is the only source; the
Daher SB documents on mytbm.aero need a login.

## Completing the catalog beyond AMS (OY-CDJ, 2026-12-08)

What reaches an aircraft but isn't in its AMS export. Sources, in order:

1. **EASA type tree** (`easa_search.py`) — Daher Aircraft SAS `28344` → TB
   `23896` → TB 9 `13956`; Lycoming `10797` → O-320 `14619` → O-320-D2A
   `26169`; Sensenich `22302` → 74D `24678` → 74DM6 `25171`. Search both the
   model and the type: some ADs are filed only at type level.
2. **EASA keyword sweep** (`easa_sweep.py`) for every maker and kind of part
   on the AMS component list; keep rows whose holder is APPLIANCES, the
   engine, the prop or the TB.
3. **Federal Register** (`fr_sweep.py`) by maker, for FAA ADs from 1994 that
   EASA's tool lacks (e.g. 98-01-06, 98-17-11 have no EASA page).
4. **FAA DRS** for FAA ADs before ~1992 — DRS refuses scripted access (HTTP
   403), so SEP runs the searches in a browser and exports the result list.

Then read each candidate's applicability (`easa_adtext.py`) against what's
fitted; what depends on the aircraft goes to SEP as a short questions PDF.
TB 9 result: the airframe needed nothing new; 8 engine / equipment ADs are
new (see `questions_oy_cdj_equipment_pdf.py`, which also lists what was
checked and left out).

**Check the whole fleet, not just the pilot tail** (SEP, 2026-12-08). An AD
that misses OY-CDJ can still reach another tail: check each candidate's model
list against every engine / airframe on `fleet_sheet.xlsx` (exact model
designations; "IO-360-A1B6" is not "IO-360-A1B6D"). For engine and airframe
ADs that list models one by one, enter only the fleet's models the AD names
in Affected types (full list under Applicability as written). Appliance ADs
(belts, ELTs, extinguishers, switches, instruments) can't be ruled out from
the fleet sheet — they go in, and each tracked aircraft settles its own line.
Leave out only what the AD's own scope excludes (aerobatic category only,
airliner parts, an STC for a type we don't fly, superseded issues). The
result goes into the workbook's **Fleet check** sheet. The OY-CDJ sweep was
model-specific, so each other type still needs its own sweep at enrolment.

Before handing a workbook over, run it through the app's own import planner
(`planRecordImport` / `planAnswerImport` in `src/adsb/recordSheet.ts`, e.g.
with `npx tsx` and a stand-in fleet context): every row should come out
"new" with no problems, and every answer should land on a line.

## How answers are worked out (SEP, 2026-12-07: AMS is the truth unless in doubt)

- AMS repeat task → **Active in AMP** (note names the AMS task and interval).
- AMS done once → **Complied**, with AMS's date and TTAF ("Perf. Date",
  "Perf. TTAF" — the aircraft's TTAF, so on component records too) in the
  Answers sheet's **Done date** / **Done TTAF** columns and Reference "AMS".
  **Work order** stays empty: AMS's export has no WO numbers (decision 18).
- Not in AMS, but the AD that calls the SB up (or the SB an AD calls up) is →
  the same answer, "done under / through" that record.
- Steps of a multi-step AD: on-findings steps follow the inspection they belong
  to (Active in AMP); steps ended by a complied terminating step → Complied.
- Where AMS's own component list shows the item isn't fitted → Not applicable.
- Anything still in doubt goes into the questions PDF and is held back
  (`hold`) until SEP has answered.

## Next aircraft

`build_oy_cdj.py` is written for OY-CDJ (tail, components and S/Ns are fixed
in it). Before the next enrolment, generalise it: the aircraft's register as
input, the curated AD details as a shared source, and AMS-name matching that
copes with AMS's spelling (EAD / EASA AD / AD prefixes, "rev 1" vs "R1",
"Last rev.", "P3" for paragraph 3, typos such as "20018-0030"). Records
already in the app are matched by the import, so the next workbook only adds
what's new and that aircraft's answers.
