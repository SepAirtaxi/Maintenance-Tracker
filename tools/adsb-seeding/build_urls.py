"""Build a document-links import workbook: official public URLs for records that have none.

Usage (from the repo root):
    python tools/adsb-seeding/build_urls.py temp/oy_cdj_import.xlsx temp/adsb_urls_import.xlsx

The first workbook is the library as imported (its Records sheet is the
snapshot). The output holds one row per record that gets a document link: the
record's row copied as it is (so the import finds it — "Already in library"),
the URL in "Document link", no link columns, and the source in "Notes for
review". The import fills a document link only where the record has none; it
never replaces one.

Every EASA AD-tool link already on a record is tested live; one that doesn't
open (EASA has no page for that AD) gets "none" in Document link, which the
import reads as "remove this record's link" (SEP, 2026-12-08: no working
link → leave it blank).

Sources (looked up 2026-12-08):
  * EASA AD tool (ad.easa.europa.eu/ad/<number>) — what the OY-CDJ builder
    already used for EASA / DGAC ADs and for FAA ADs EASA holds a copy of.
    Not on it: 51 of the 74 DGAC ADs (pre-2003; their current links open an
    error page) and the 9 pre-1990 FAA ADs.
  * FAA Dynamic Regulatory System (drs.faa.gov) — every FAA AD, readable
    without an account; share address /browse/excelExternalWindow/<doc id>,
    doc id from DRS's own search.
  * Lycoming's knowledge base (lycoming.com) — current revision of each SB
    that's still published; older ones (293, 367, 381, 501, 527) and SB 630
    aren't. Champion's own SBs need a paid account: Lycoming's public reprints
    (SB 660 = Champion 1-24 A, SB 640 = Champion 2-19 B) are used instead.
  * Daher SBs: mytbm.aero needs a login — they keep their mytbm link.
"""
import sys
import time
import urllib.request

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

sys.stdout.reconfigure(encoding="utf-8")
SRC, OUT = sys.argv[1], sys.argv[2]

DRS = "https://drs.faa.gov/browse/excelExternalWindow/"
LYC = "https://www.lycoming.com"
FAA_NOTE = "FAA DRS (the FAA's own copy; EASA's AD tool has no page for this AD)."

URLS = {
    # ── FAA ADs not on EASA's tool ───────────────────────────────────────
    "AD FAA 55-02-02": (DRS + "23A2DF4B752AE3D7862568270070A26A.0001",
                        FAA_NOTE + " Subject per the AD: accessory drive adapter gasket (oil loss) — O-320 below S/N 612 with a fixed-pitch prop; Lycoming SB 176."),
    "AD FAA 59-10-07": (DRS + "8A95DA2CA656BA5A862568270071A53D.0001", FAA_NOTE),
    "AD FAA 60-11-08": (DRS + "E48465E076AA83BB862569B3006C3ADE.0001", FAA_NOTE),
    "AD FAA 63-23-02": (DRS + "9BF77A24A3036B0F86256CE50070CC0B.0001", FAA_NOTE),
    "AD FAA 64-16-05": (DRS + "9FA1A81B298E50938625682A004CFDC9.0001", FAA_NOTE),
    "AD FAA 66-20-04": (DRS + "1B9F32C6553252058625682A004F57DD.0001", FAA_NOTE),
    "AD FAA 73-23-01": (DRS + "534E4B43F97807DB86256E12004775A2.0001", FAA_NOTE),
    "AD FAA 75-08-09": (DRS + "AE90399AB5340ABE86256E1200477661.0001",
                        FAA_NOTE + " Subject per the AD: oil pump drive shaft and impeller — inspection / replacement per Lycoming SB 381B or 385C (S/N ranges per model in the AD)."),
    "AD FAA 87-10-06": (DRS + "2345033EEBFB865986256842006B4839.0001", FAA_NOTE + " DRS holds it as 87-10-06 R1."),
    # ── Lycoming SBs (Lycoming's knowledge base, current revision) ───────
    "SB Lycoming 366": (LYC + "/publications/service-bulletin-no-366-c", "Lycoming: SB 366 C."),
    "SB Lycoming 388": (LYC + "/content/service-bulletin-no-388c", "Lycoming: SB 388 C."),
    "SB Lycoming 475": (LYC + "/content/service-bulletin-no-475c", "Lycoming: SB 475 C (Lycoming also has its Supplement No. 1)."),
    "SB Lycoming 505": (LYC + "/content/service-bulletin-no-505b", "Lycoming: SB 505 B."),
    "SB Lycoming 530": (LYC + "/content/service-bulletin-no-530b",
                        "Lycoming: SB 530 B (Nov 2004) is what Lycoming publishes now; the library has the original issue (as FAA AD 98-02-08 calls it up)."),
    "SB Lycoming 582": (LYC + "/content/service-bulletin-no-582a", "Lycoming: SB 582 A (reprint of Precision Airmotive MSB MSA-13)."),
    "SB Lycoming 632": (LYC + "/content/service-bulletin-no-632-b", "Lycoming: SB 632 B."),
    "SB Lycoming 634": (LYC + "/SERVICE_BULLETIN_NO_634", "Lycoming: SB 634, 'Cylinder and Head Assembly Serviceable Life' (11 Oct 2018)."),
    # ── Champion (Slick) magneto SBs — Lycoming's public reprints ────────
    "SB Champion 1-24": (LYC + "/publications/service-bulletin-no-660",
                         "Lycoming SB 660 = reprint of Champion SB 1-24 A (Champion's own copy needs a paid account)."),
    "SB Champion 2-19": (LYC + "/publications/service-bulletin-no-640",
                         "Lycoming SB 640 = reprint of Champion SB 2-19 B, 21 Apr 2026 (Lycoming's page title wrongly reads 'Starter Wire Contact with Fuel Servo'; the document is the reprint). Champion's own copy needs a paid account."),
}

wb = openpyxl.load_workbook(SRC)
ws = wb["Records"]
hdr = [c.value for c in ws[1]]
col = {h: i for i, h in enumerate(hdr)}
rows = {r[0]: list(r) for r in ws.iter_rows(min_row=2, values_only=True) if r[0]}
LINK_COLS = ["Same AD/SB as", "Calls up", "Terminates", "Supersedes", "Related to"]

nwb = openpyxl.Workbook()
nws = nwb.active
nws.title = "Records"
nws.append(hdr)
n = 0
for rec, (url, why) in URLS.items():
    assert rec in rows, f"no record {rec}"
    r = list(rows[rec])
    if r[col["Document link"]]:
        print(f"has a link already, skipped: {rec} ({r[col['Document link']]})")
        continue
    for k in LINK_COLS:
        r[col[k]] = ""
    r[col["Document link"]] = url
    r[col["Notes for review"]] = why
    nws.append(r)
    n += 1

# Existing EASA AD-tool links that don't open → "none" (remove).
def opens(url):
    try:
        b = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read()
        return b"Supersedure" in b  # a real AD page, not the empty search page
    except Exception:
        return False


checked, dead = {}, 0
for rec, row in rows.items():
    url = (row[col["Document link"]] or "").strip()
    if not url.startswith("https://ad.easa.europa.eu/ad/"):
        continue
    if url not in checked:
        checked[url] = opens(url)
        time.sleep(0.3)
    if checked[url]:
        continue
    r = list(row)
    for k in LINK_COLS:
        r[col[k]] = ""
    r[col["Document link"]] = "none"
    r[col["Notes for review"]] = f"Remove the link: {url} opens an error page — EASA's AD tool has no page for this AD (pre-2003 DGAC / pre-1990 FAA ADs mostly aren't on it). No public copy found."
    nws.append(r)
    dead += 1
print(f"checked {len(checked)} EASA links: {sum(checked.values())} open, {dead} records get 'none'")

head = PatternFill("solid", fgColor="1F2A44")
for cell in nws[1]:
    cell.font = Font(bold=True, color="FFFFFF")
    cell.fill = head
for row in nws.iter_rows():
    for cell in row:
        cell.alignment = Alignment(vertical="top", wrap_text=True)
for i, h in enumerate(hdr, start=1):
    letter = openpyxl.utils.get_column_letter(i)
    nws.column_dimensions[letter].width = {"Notes for review": 70, "Document link": 60}.get(h, ws.column_dimensions[letter].width or 14)
nws.freeze_panes = "B2"
nwb.save(OUT)
print(f"{OUT}: {n} records get a document link, {dead} lose a dead one")
