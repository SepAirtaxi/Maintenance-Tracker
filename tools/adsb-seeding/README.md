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
