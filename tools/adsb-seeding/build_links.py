"""Build a links-only import workbook: new links between records already in the library.

Usage (from the repo root):
    python tools/adsb-seeding/build_links.py temp/oy_cdj_import.xlsx temp/adsb_links_import.xlsx

The first workbook is the library as imported (its Records sheet is read as the
snapshot). The output holds one row per record that gains a link: the record's
row copied as it is (so the import finds it — "Already in library") with only
the NEW links in the link columns and the evidence in "Notes for review". The
import never removes a link, so rows only ever add.

Link sweep 2026-12-08 (see README "Link sweep"): EASA's AD tool pages and AD
PDFs for every AD in the library were read for supersedure, the publications
called up and cross-references to other library records (easa_xref.py); the
Daher SB index for same-subject SBs split by model. Every AD -> SB "calls up"
and AD -> AD "supersedes" those sources state was already in the library, so
what's new here is "related" — plus one "calls up" read later from FAA DRS
(AD 75-08-09 → SB 381; EASA's tool has no page for that AD):
  * DOC  — the tie is written in an AD's own text (quoted in the note);
  * TWIN — the Daher index shows the same fix issued in the same campaign as
           separate SBs/ADs for different models (no document text read for
           both ends).
"""
import sys

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

sys.stdout.reconfigure(encoding="utf-8")
SRC, OUT = sys.argv[1], sys.argv[2]

# (from record, relation column, to record, tier, evidence)
LINKS = [
    # ── Halon 1211 contamination (LyonTech, EASA SIB 2009-39) ────────────
    ("AD EASA 2009-0262", "Related to", "AD EASA 2009-0251-E", "DOC",
     "EASA AD 2009-0262 R1 background: 'EASA Emergency AD 2009-0251E was published to address an earlier batch of extinguishers with contaminated Halon 1211' — same LyonTech Halon investigation, a later batch."),
    ("AD EASA 2010-0062", "Related to", "AD EASA 2009-0251-E", "DOC",
     "EASA AD 2010-0062 R1 background: 'two ADs (2009-0251-E and 2009-0262R1) have already been published by EASA' for contaminated Halon; this AD removes a further batch."),
    ("AD EASA 2010-0062", "Related to", "AD EASA 2009-0262", "DOC",
     "EASA AD 2010-0062 R1 background names 2009-0262R1 (same contaminated-Halon campaign, FFE extinguishers)."),
    ("AD EASA 2009-0278", "Related to", "AD EASA 2009-0251-E", "DOC",
     "EASA AD 2009-0278 background: same LyonTech Halon 1211 investigation (EASA SIB 2009-39), here the consignments supplied to SICLI."),
    # ── Lycoming connecting rods ─────────────────────────────────────────
    ("AD FAA 2026-04-11", "Related to", "AD FAA 2017-16-11", "DOC",
     "FAA AD 2026-04-11 (i)(3): credit for (g) if AD 2017-16-11 was accomplished — not if replacement bushings received under 2017-16-11 missed the press-out check of Lycoming MSB 632B."),
    # ── Lycoming oil pump ────────────────────────────────────────────────
    ("AD FAA 96-09-10", "Related to", "AD FAA 75-08-09", "DOC",
     "FAA AD 96-09-10 (d): 'Engines that are subject to AD 75-08-09 must have incorporated AD 75-08-09 before this AD can be accomplished.' (A prerequisite — the app has no such link type, so Related.)"),
    ("AD FAA 75-08-09", "Calls up", "SB Lycoming 381", "DOC",
     "FAA AD 75-08-09 (text on FAA DRS): 'To prevent oil pump failures, inspect, replace and assemble the oil pump drive shaft and drive impeller in accordance with … Lycoming Service Bulletin No. 381B or No. 385C or later revision'. (SB 385C isn't in the library.)"),
    # ── Front belts: either / or by upholstering ─────────────────────────
    ("AD DGAC F-1996-142", "Related to", "AD DGAC F-1996-143", "DOC",
     "Same issue (upper attachment of front belts, both effective 27 Jul 1996): F-1996-142 = TB 9 WITHOUT upholstering on the upper duct posts (SB 10-104-25); F-1996-143 = all TB models WITH upholstering (SB 10-103-25). S/N 1–1701, 1707–1750, 1758–1763 and 1768 / 1767–1769. An aircraft falls under one or the other."),
    # ── Exhaust follow-up SBs ────────────────────────────────────────────
    ("SB Daher 10-072-78", "Related to", "SB Daher 10-062-78", "DOC",
     "DGAC AD F-1992-152 R4 works through SB 10-072-78 Rev 2 according to whether 'SB 10-062-78 has been applied (installation of KIT OPT 10-9183)' or not."),
    ("SB Daher 10-073-78", "Related to", "SB Daher 10-063-78", "DOC",
     "DGAC AD F-1992-206 R3 works through SB 10-073-78 Rev 2 according to whether SB 10-063-78 has not been applied / applied in its mandatory part / applied in its entirety."),
    # ── Same fix, split by model (Daher SB index) ────────────────────────
    ("AD DGAC F-1992-206", "Related to", "AD DGAC F-1992-152", "TWIN",
     "Exhaust system: F-1992-152 = TB 9 / TB 20 (SB 10-062, then 10-072); F-1992-206 = TB 10 (SB 10-063, then 10-073). Same 1992 campaign, same follow-up in Aug 1996 (Daher SB index)."),
    ("AD DGAC F-1996-067", "Related to", "AD DGAC F-1992-152", "TWIN",
     "Exhaust system: F-1996-067 = TB 200 (SB 10-074-78, Aug 1996), issued with SB 10-072-78 for TB 9 / TB 20 (Daher SB index)."),
    ("AD DGAC F-1996-067", "Related to", "AD DGAC F-1992-206", "TWIN",
     "Exhaust system: F-1996-067 = TB 200 (SB 10-074-78, Aug 1996), issued with SB 10-073-78 for TB 10 (Daher SB index)."),
    ("AD DGAC F-1992-225", "Related to", "AD DGAC F-1992-155", "TWIN",
     "Fuel tank air vent system: F-1992-155 = TB 9 / TB 10 / TB 200 (SB 10-064-28); F-1992-225 = TB 20 / TB 21 (SB 10-067-28). Same 1992 issue (Daher SB index)."),
    ("AD DGAC F-2001-304", "Related to", "AD DGAC F-2001-305", "TWIN",
     "Nose gear fork: F-2001-304 = TB 20 / TB 21 (SB 10-119-32); F-2001-305 = TB 9 / TB 10 / TB 200 (SB 10-120-32), both June 2001. F-2001-305's text: spare forks delivered 1 Jan 1999 – 28 Feb 2001 (a batch with cracks)."),
]

wb = openpyxl.load_workbook(SRC)
ws = wb["Records"]
hdr = [c.value for c in ws[1]]
rows = {r[0]: list(r) for r in ws.iter_rows(min_row=2, values_only=True) if r[0]}
col = {h: i for i, h in enumerate(hdr)}
LINK_COLS = ["Same AD/SB as", "Calls up", "Terminates", "Supersedes", "Related to"]


def stored(row, c):
    return [x.strip() for x in str(row[col[c]] or "").split("\n") if x.strip()]


out = {}
for frm, c, to, tier, why in LINKS:
    assert frm in rows, f"no record {frm}"
    assert to in rows, f"no record {to}"
    back = stored(rows[to], c) if c in ("Related to", "Same AD/SB as") else []
    if to in stored(rows[frm], c) or frm in back:
        print(f"already linked: {frm} — {c} — {to}")
        continue
    o = out.setdefault(frm, {"links": {k: [] for k in LINK_COLS}, "notes": []})
    o["links"][c].append(to)
    o["notes"].append(f"[{tier}] {c} {to}: {why}")

nwb = openpyxl.Workbook()
nws = nwb.active
nws.title = "Records"
nws.append(hdr)
for frm, o in out.items():
    r = list(rows[frm])
    for k in LINK_COLS:
        r[col[k]] = "\n".join(o["links"][k])
    r[col["Notes for review"]] = "\n".join(o["notes"])
    nws.append(r)

head = PatternFill("solid", fgColor="1F2A44")
for cell in nws[1]:
    cell.font = Font(bold=True, color="FFFFFF")
    cell.fill = head
    cell.alignment = Alignment(vertical="top", wrap_text=True)
for row in nws.iter_rows(min_row=2):
    for cell in row:
        cell.alignment = Alignment(vertical="top", wrap_text=True)
for i, h in enumerate(hdr, start=1):
    src_w = ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width
    nws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = 70 if h == "Notes for review" else (src_w or 14)
nws.freeze_panes = "B2"
nwb.save(OUT)

n = sum(len(v) for o in out.values() for v in o["links"].values())
doc = sum(1 for o in out.values() for x in o["notes"] if x.startswith("[DOC]"))
print(f"{OUT}: {len(out)} records gain {n} links ({doc} from AD text, {n - doc} same fix split by model)")
