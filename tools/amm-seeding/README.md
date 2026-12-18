# AMM Chapter 4 & 5 seeding tools

Scripts Claude uses to turn an airframe's Maintenance Manual Chapter 4
(airworthiness limitations) and Chapter 5 (time limits / maintenance checks)
into library rows for the Compliance module. Background, decisions and
status: `docs/compliance.md`.

| File | What it is |
| --- | --- |
| `build_tb9_amm.py` | Curated rows from the TB 9 MM (Z00.18010309, Ch. 04 Rev 18 + TR018-04, Ch. 05 Rev 19 + TR015-05) → `temp/tb9_amm_library.xlsx` (Library · Manual · Left out). AMM wording throughout. |

How a manual was read (TB 9, 2026-12-17): text pulled with PyMuPDF. The
tables (05-10-00, 05-20-00, and the 05-20-01 pages carrying an "Other"
interval) were read from page images, because the text order in tables
is jumbled. Part numbers were then checked back against the text. The
revision status was checked against Daher's Technical Publication Status
list.

## What the app's import expects (round 1, 2026-12-17)

- **Manual** sheet, label / value lines. `Manual`, `Part number`, `Models`
  and `Revision` are required; every other line is kept with the manual.
  `Revision` is the short label the library shows and compares. Change it
  for every new revision or TR seeded.
- **Library** sheet: `Key`, `Group`, `Ch`, `AMM reference`, `ATA`, `Item
  (AMM wording)`, `Limit as written`, `Hours`, `Months`, `Other`,
  `Tolerance`, `Applies when`, `S/N ranges`, `Kind`, `Page date / TR`,
  `AD/SB link`, `Remarks`. Only `Key` and `Item` are required.
- **Keys** are the rows' identity across revisions. `assign_keys()` makes
  one from chapter + ATA + the item's first words (hoses: their P/N). Once a
  seed is imported, keep the keys: when a revision rewords an item, pass
  `key=` with the old key.
- **S/N ranges** go one per line, in the AD/SB format (`1 to 1648`, `1657`).
  The app checks the aircraft's MSN against them and pre-fills N/A where the
  MSN is outside.
