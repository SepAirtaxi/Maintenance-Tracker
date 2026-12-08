"""Build the import workbook for the engine / propeller / equipment ADs found
in the OY-CDJ catalog sweep of 2026-12-08 (Records + Answers + Fleet check).

Usage (from the repo root):
    python tools/adsb-seeding/build_oy_cdj_equipment.py temp/oy_cdj_equipment_import.xlsx

Sources (read 2026-12-08): EASA's AD tool (AD pages + PDFs, via
easa_adtext.py), the Federal Register for FAA ADs EASA has no page for
(98-01-06, 98-17-11, 2024-26-02), and the fleet sheet for which aircraft
each AD can reach. SEP's answers to temp/oy_cdj_equipment_questions.pdf
(chat, 2026-12-08) decide OY-CDJ's answers; lines SEP still investigates
are left without an answer (open). Everything is curated below — the script
reads no input files. See README.md → "Completing the catalog beyond AMS".

Affected types: for an engine or airframe AD that names models one by one,
only the fleet's models it names are entered (the full list is under
"Applicability as written"), so it reaches exactly the right tails when they
are enrolled. Appliance records mostly leave Affected types empty: then every
tracked aircraft gets an "Appliance" line to settle, which is the point.
"""
import datetime
import re
import sys

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]

COLS = [
    ("record", "Record", 30), ("kind", "Kind", 6), ("authority", "Authority", 10),
    ("issuer", "Issuer", 12), ("number", "Number", 15), ("revision", "Revision", 9),
    ("part", "Part", 8), ("actionType", "Action type", 12), ("timing", "Compliance time", 30),
    ("summary", "Corrective action", 44), ("subject", "Subject", 44), ("ata", "ATA", 5),
    ("issueDate", "Issue date", 11), ("effectiveDate", "Effective date", 11),
    ("status", "Status", 10), ("category", "Written against", 11),
    ("affectedTypes", "Affected types", 22), ("serialRanges", "S/N ranges", 18),
    ("conditions", "Other conditions", 34), ("applicabilityText", "Applicability as written", 40),
    ("url", "Document link", 30), ("remarks", "Remarks", 40),
    ("part_of", "Same AD/SB as", 22), ("callsUp", "Calls up", 22), ("terminates", "Terminates", 22),
    ("supersedes", "Supersedes", 22), ("related", "Related to", 18), ("review", "Notes for review", 60),
]
LISTS = ("affectedTypes", "serialRanges", "part_of", "callsUp", "terminates", "supersedes", "related")

EASA = "https://ad.easa.europa.eu/ad/"
FR = "https://www.federalregister.gov/documents/"
TAIL = "OY-CDJ"
ENGINE_SN = "L-14697-39A"
NOT_AMS = "Not an AMS row — found in the catalog sweep of 2026-12-08."

records = []


def rec(**kw):
    r = {k: "" for k, _, _ in COLS}
    r.update(kw)
    for k in LISTS:
        if isinstance(r[k], list):
            r[k] = "\n".join(r[k])
    src = r["authority"] or r["issuer"]
    r["record"] = " ".join(x for x in (r["kind"], src, r["number"], r["part"]) if x)
    records.append(r)
    return r


def ad(authority, number, **kw):
    return rec(kind="AD", authority=authority, number=number, status=kw.pop("status", "In force"), **kw)


def sb(issuer, number, **kw):
    return rec(kind="SB", issuer=issuer, number=number, status=kw.pop("status", "In force"), **kw)


# ── Engine ───────────────────────────────────────────────────────────────
PIN_COND = ("Piston pin P/N LW-13445 made 07 Jan 2021 – 15 Dec 2025, or of unknown date, installed "
            "(pins installed before 07 Jan 2021 are outside the AD)")
ad("FAA", "2026-22-13", actionType="One-time",
   timing="Within 5 h TIS after 24 Nov 2026: oil change + oil filter / screens checked for metal (group 2 engines "
          "with 150 h or more on the pins: replace them before further flight); affected pins replaced at the next "
          "cylinder removal or overhaul at the latest",
   summary="Per Lycoming MSB 667A (metal check guidance: Lycoming MSB 480F). No affected pin may be installed after "
           "24 Nov 2026.",
   subject="Reciprocating engine – piston pins P/N LW-13445 – inspection / replacement", ata="85",
   issueDate="2026-11-13", effectiveDate="2026-11-24", category="Engine",
   affectedTypes=["O-320-D2A", "O-320-E2D"], conditions=PIN_COND,
   applicabilityText="Lycoming engines in the AD's Table 1 — O-235 (most models), O-320 (-A1A … -E3H, incl. -D2A and "
                     "-E2D), IO-320, AIO-320, LIO-320, AEIO-320, VO-435, TVO-435, O-540-J1A5D … -L3C5D, IO-540-AB1A5 / "
                     "-J4A5 / -W1A5 / -W1A5D / -W3A5D — with an installed piston pin P/N LW-13445 manufactured "
                     "07 Jan 2021 – 15 Dec 2025. Unknown date of manufacture: the AD applies. Pins installed before "
                     "07 Jan 2021: the AD doesn't apply.",
   url=EASA + "US-2026-22-13",
   remarks="Replaces FAA AD 2026-17-10, which didn't cover the O-320 (it covered O-235 / O-540 / IO-540 engines "
           "listed by S/N).",
   supersedes="AD FAA 2026-17-10", callsUp="SB Lycoming 667",
   review="Affected types: the fleet's engine models the AD's Table 1 names — O-320-D2A (TB 9s) and O-320-E2D "
          "(OY-BUF). " + NOT_AMS)
sb("Lycoming", "667", revision="A", actionType="One-time",
   subject="Piston pins P/N LW-13445 – replacement", ata="85", issueDate="2026-03-12", category="Engine",
   affectedTypes=["O-320-D2A", "O-320-E2D"], conditions=PIN_COND,
   review="Called up by FAA ADs 2026-22-13 and 2026-17-10 (revision A, 12 Mar 2026). Affected types as the AD's; "
          "the SB itself wasn't read. " + NOT_AMS)
ad("FAA", "2026-17-10", status="Superseded", actionType="One-time",
   timing="Superseded by FAA AD 2026-22-13 (effective 24 Nov 2026)",
   summary="Per Lycoming MSB 667A.",
   subject="Reciprocating engine – piston pins P/N LW-13445 – inspection / replacement", ata="85",
   issueDate="2026-08-31", effectiveDate="2026-09-14", category="Engine",
   affectedTypes=["O-540-E4C5", "IO-540-C4D5D", "IO-540-AE1A5"],
   conditions="Engine S/N listed in Lycoming MSB 667A Table 2 or 3, with a piston pin P/N LW-13445 whose FAA Form "
              "8130-3 production date is 07 Jan 2021 – 15 Dec 2025 (no or unreadable 8130-3: applies)",
   applicabilityText="Lycoming O-235, O-540 and IO-540 models (listed one by one in the AD, incl. O-540-E4C5, "
                     "IO-540-C4D5D and IO-540-AE1A5) with an engine S/N in Table 2 or 3 of Lycoming MSB 667A and an "
                     "installed piston pin P/N LW-13445 with an FAA Form 8130-3 production date 07 Jan 2021 – "
                     "15 Dec 2025. If the date can't be determined or there's no 8130-3, the AD applies.",
   url=EASA + "US-2026-17-10", callsUp="SB Lycoming 667",
   review="Kept for the record: from 14 Sep to 24 Nov 2026 it covered the fleet's O-540-E4C5 (OY-CAT), IO-540-C4D5D "
          "(OY-CDT) and IO-540-AE1A5 (OY-HHG) — if their engine S/N was in MSB 667A. Its replacement 2026-22-13 "
          "dropped those models. Reaches no OY-CDJ line (no O-320). " + NOT_AMS)

ad("FAA", "2002-12-07", actionType="One-time",
   timing="Engines over 50 h since new / overhaul / last gasket change: before further flight. Under 50 h: inspect "
          "within 10 h TIS or 3 days",
   summary="Replace the oil filter converter plate gasket P/N LW-13388 or the converter plate kit P/N LW-13904 per "
           "Lycoming MSB 543A (+ Supplement No. 1, SI 1453); the improved gasket / kit ends the repeat replacements.",
   subject="Reciprocating engine – oil filter converter plate gasket – replacement", ata="79",
   issueDate="2002-06-18", effectiveDate="2002-07-03", category="Engine",
   affectedTypes=["O-360-A1AD", "IO-540-C4D5D"],
   conditions="Engine shipped new 01 Apr 1999 – 04 Oct 2000, or rebuilt / overhauled, or converter plate kit "
              "LW-13904 / gasket LW-13388 replaced",
   applicabilityText="Engine models in the AD's table — O-320-H…D, (L)O-360-A1AD / -A1F6D / -A1G6D / -A1LD / -A3AD / "
                     "-A4AD / -A5AD / -E1A6D, IO-360-A1B6D / -A1D6D / -A3B6D / -A3D6D / -C1E6D / -J1AD / -J1A6D, "
                     "(L)TO-360, TIO-360-C1A6D, (L)HIO-360, O-540-H…D / -J…D / -L3C5D, IO-540-C4D5D / -K1…D / -L1…D "
                     "/ -M…D / -T4…D / -U1…D / -V4A5D / -W…D, (L)TIO-540, AEIO-540-L1B5D, TIO-541-E, TIGO-541, "
                     "IO-720 — shipped from the factory 01 Apr 1999 – 04 Oct 2000, or rebuilt, or overhauled, or "
                     "with the converter plate kit LW-13904 or gasket LW-13388 replaced.",
   url=EASA + "US-2002-12-07", remarks="Supersedes FAA emergency AD 2000-18-53.", callsUp="SB Lycoming 543",
   review="Affected types: the fleet's models the AD names — O-360-A1AD (OY-CAH, OY-CDR) and IO-540-C4D5D (OY-CDT); "
          "the P.68s' IO-360-A1B6 isn't listed (only -A1B6D). Not split into its actions yet — do that when the TB 10s "
          "/ TB 20 are enrolled. Reaches no OY-CDJ line. " + NOT_AMS)
sb("Lycoming", "543", revision="A", actionType="One-time",
   subject="Oil filter converter plate gasket – inspection / replacement", ata="79", issueDate="2000-08-30",
   category="Engine", affectedTypes=["O-360-A1AD", "IO-540-C4D5D"],
   review="Called up by FAA AD 2002-12-07 (revision A, 30 Aug 2000, with Supplement No. 1 of 04 Oct 2000). Affected "
          "types as the AD's. " + NOT_AMS)

ad("FAA", "2022-16-03", actionType="One-time",
   timing="Within 25 h TIS after 15 Aug 2022 (before further flight if the magneto already had more than 25 h)",
   summary="Replace the magneto, or disassemble and inspect it, per Continental Critical Service Bulletin CSB673 "
           "Rev C.",
   subject="Reciprocating engine – Continental S-1200 magneto bearings – replacement / inspection", ata="85",
   issueDate="2022-08-01", effectiveDate="2022-08-15", category="Engine",
   affectedTypes=["IO-360-A1B6", "O-540-E4C5"],
   conditions="Continental S-1200 series magneto (incl. PMA) with S/N F21EA057 – F21KA009R (made and sold May – "
              "Nov 2021) fitted",
   applicabilityText="Continental engines in Table 1 and Lycoming engines in Table 2 (159 models, incl. IO-360-A1B6 "
                     "and O-540-E4C5) equipped with an S-1200 series magneto (Continental PMA supplements 1–54) "
                     "with S/N F21EA057 to F21KA009R inclusive, made and sold May – November 2021.",
   url=EASA + "US-2022-16-03",
   review="Affected types: the fleet's models the AD's Table 2 names — IO-360-A1B6 (P.68s) and O-540-E4C5 (OY-CAT). "
          "O-320-D2A isn't listed — no OY-CDJ line. " + NOT_AMS)

ROMEC = ("Lear Romec rotary fuel pump series RG9080, RG9570 or RG17980 without '/M' after the part number fitted "
         "(Lycoming P/Ns in the AD's Table 1)")
ROMEC_APPL = ("Textron Lycoming fuel-injected engines (IO-320, LIO-320, IO-360, HIO-360, TIO-360, LTIO-360, GO-435, "
              "GO-480, IGO-480-A1B6, IO-540, IGO-540, AEIO-540, HIO-540, TIO-540, LTIO-540, TIGO-541, IO-720, TIO-720 "
              "series) with Lear Romec rotary fuel pumps series RG9080, RG9570 or RG17980. Pumps with '/M' after the "
              "P/N are modified: no action.")
ROMEC_REVIEW = ("Affected types: the fleet's fuel-injected families — IO-360 (P.68s) and IO-540 (OY-CDT, OY-HHG). "
                "Reaches no OY-CDJ line (carburetted O-320). " + NOT_AMS)
common = dict(authority="FAA", number="2003-14-03", subject="Reciprocating engine – rotary fuel pump relief valve "
              "screws – torque check", ata="73", issueDate="2003-07-10", effectiveDate="2003-08-14",
              category="Engine", affectedTypes=["IO-360", "IO-540"], conditions=ROMEC, applicabilityText=ROMEC_APPL,
              url=EASA + "US-2003-14-03", review=ROMEC_REVIEW)
ad(part="(b)(1)", actionType="Initial", timing="Within 10 h TIS or 30 days after 14 Aug 2003, whichever first",
   summary="Torque check of the pump relief-valve attaching screws per Lycoming SB 529B; tighten to the SB's torque "
       "if low.", callsUp="SB Lycoming 529", **common)
ad(part="(b)(2)", actionType="Repetitive",
   timing="Every 50 h TIS or 6 months since the previous check, whichever first",
   summary="Repeat the torque check per Lycoming SB 529B. Fitting an unmodified pump restarts (b)(1).",
   part_of="AD FAA 2003-14-03 (b)(1)", callsUp="SB Lycoming 529", **common)
ad(part="(d)", actionType="Terminating", timing="Optional",
   summary="Replace the pump with a modified one ('/M' after the P/N) — ends the torque checks.",
   part_of="AD FAA 2003-14-03 (b)(1)", terminates=["AD FAA 2003-14-03 (b)(1)", "AD FAA 2003-14-03 (b)(2)"], **common)
sb("Lycoming", "529", revision="B", actionType="Repetitive",
   subject="Rotary fuel pump relief valve attaching screws – torque check", ata="73", issueDate="2002-06-10",
   category="Engine", affectedTypes=["IO-360", "IO-540"], conditions=ROMEC,
   review="Called up by FAA AD 2003-14-03 (revision B, 10 Jun 2002). Affected types as the AD's. " + NOT_AMS)

ad("FAA", "98-17-11", actionType="One-time", timing="Within 10 h TIS after 19 Oct 1998",
   summary="Find out whether the crankshaft was repaired by Nelson Balancing Service in 1995–97 (records / yellow "
           "return-to-service tag, or the work order number etched on the propeller flange — AD Table 1). If so, or "
           "if the repairer can't be determined: visual + magnetic-particle inspection and dimensional check of the "
           "crankshaft journals, or replace the crankshaft.",
   subject="Reciprocating engine – crankshafts repaired by Nelson Balancing Service – inspection / replacement",
   ata="85", issueDate="1998-08-20", effectiveDate="1998-10-19", category="Engine", affectedTypes=["*"],
   conditions="Crankshaft removed and repaired 01 Feb 1995 – 31 Dec 1997 by Nelson Balancing Service (Bedford, MA, "
              "USA; repair station NB7R820J) — or the repairer can't be determined",
   applicabilityText="Textron Lycoming and Teledyne Continental Motors reciprocating engines whose crankshaft was "
                     "repaired by Nelson Balancing Service, Repair Station Certificate No. NB7R820J, Bedford, "
                     "Massachusetts, from 01 Feb 1995 to 31 Dec 1997. If it cannot be determined who repaired the "
                     "crankshaft, compliance with the AD is required.",
   url=FR + "1998/08/20/98-22240/airworthiness-directives-textron-lycoming-and-teledyne-continental-motors-"
            "reciprocating-engines",
   review="EASA's AD tool has no page for it — text and link from the Federal Register. " + NOT_AMS)

# ── Appliances: carburettor ──────────────────────────────────────────────
VENTURI_APPL = ("Precision Airmotive (ex Facet / Marvel-Schebler) MA-3, MA-3A, MA-3PA, MA-3SPA and MA-4SPA "
                "carburettors, installed on but not limited to Lycoming O-235, O-290, O-320 and Continental A-65 … "
                "O-300 engines.")
VENTURI_URL = FR + "1998/01/09/98-70/airworthiness-directives-precision-airmotive-corporation-carburetors"
ad("FAA", "98-01-06", part="(a)", actionType="Repetitive",
   timing="Next annual, 100 h or progressive inspection after 13 Feb 1998, then at each one while a two-piece venturi "
          "is fitted",
   summary="Find out whether a two-piece venturi is fitted (one-piece: 'V' stamped on the data plate, a black / "
           "yellow / blue Precision Airmotive plate, or a black Facet plate with S/N starting 750). Two-piece: inspect "
           "the primary venturi; loose or missing → before further flight fit a one-piece venturi (Precision SB "
           "MSA-2) or replace the carburettor. A one-piece venturi ends the repeats.",
   subject="Carburettor – two-piece primary venturi – inspection / replacement", ata="73",
   issueDate="1998-01-09", effectiveDate="1998-02-13", category="Appliance", affectedTypes=["MA-4SPA"],
   conditions="Precision MA-4SPA carburettor with a two-piece venturi fitted",
   applicabilityText=VENTURI_APPL, url=VENTURI_URL,
   remarks="Paragraphs (c)–(e) (new fuel nozzle when converting MA-3SPA carburettors on Continental O-200 / O-300 / "
           "C-145) aren't entered — no such engine in the fleet.",
   review="EASA's AD tool has no page for it — text and link from the Federal Register. OY-CDJ: open — SEP is "
          "checking the venturi (question 3). " + NOT_AMS)
ad("FAA", "98-01-06", part="(b)", actionType="Repetitive",
   timing="Next annual, 100 h or progressive inspection after 13 Feb 1998, then at each one",
   summary="Inspect for a loose or missing primary venturi; if found, before further flight fit a serviceable "
           "two-piece venturi or replace the carburettor.",
   subject="Carburettor – primary venturi – inspection", ata="73", issueDate="1998-01-09",
   effectiveDate="1998-02-13", category="Appliance", affectedTypes=["MA-3"],
   conditions="Precision MA-3 series carburettor fitted", applicabilityText=VENTURI_APPL, url=VENTURI_URL,
   part_of="AD FAA 98-01-06 (a)", review="MA-3 series only. " + NOT_AMS)

# ── Appliances: seat belts ───────────────────────────────────────────────
for number, btype, sbref, markings in (
        ("F-2002-105", "343", "343-25-02", "343, 343M, 343AM, 343B, 343BM, 343C, 343CM, 343D"),
        ("F-2002-104", "343-1", "343-1-25-01", "343-1")):
    first = f"AD DGAC {number} (3.1)"
    common = dict(revision="R2", subject=f"Safety belts with type {btype} buckles – inspection / life limit",
                  ata="25", issueDate="2003-04-30", effectiveDate="2002-03-02", category="Appliance",
                  conditions=f"Anjou Aéronautique (ex TRW Repa / L'Aiglon) lap belt, belt extension or torso "
                             f"restraint with a type {btype} buckle (marking stamped on the buckle: {markings})",
                  applicabilityText=f"All part numbers of type {btype} safety lap belts, belt extensions and torso "
                                    f"restraint systems with a type {btype} buckle, made by Anjou Aéronautique "
                                    f"(formerly TRW Repa SA, formerly L'Aiglon). No individual S/Ns; date of "
                                    f"manufacture (WW/YY) on each belt's label.",
                  url=EASA + number + "R2",
                  review="OY-CDJ: open — SEP is checking the belts (question 4). " + NOT_AMS)
    ad("DGAC", number, part="(3.1)", actionType="Repetitive",
       timing="Within 6 months after 02 Mar 2002 (original issue), then every 18 months",
       summary=f"Visual check of the buckle spring (all 3 blades visible, no defect) per Anjou Aéronautique SB {sbref} "
               f"para B.", **common)
    ad("DGAC", number, part="(3.2)", actionType="Other",
       timing="Discard 120 months after manufacture — 60 months if the aircraft is operated by an air carrier or is "
              "over 5.7 t (12-month grace for belts already near the limit when the AD came out); storage time "
              "counts",
       summary=f"Life limit — replace the belt per Anjou Aéronautique SB {sbref}.", part_of=first, **common)
ad("DGAC", "F-1984-073", actionType="One-time", timing="Within 6 months after 16 May 1984",
   summary="Modify the buckle per TRW SB No. 1 and punch 'M' after the model (343M, 343AM, 343BM, 343CM).",
   subject="Safety belt buckles – modification", ata="25", issueDate="1984-05-09", effectiveDate="1984-05-16",
   category="Appliance",
   conditions="Securaiglon (ex L'Aiglon) belt with an L'Aiglon buckle 343, 343A, 343B or 343C made before 1982 and "
              "not marked 'M' (343D and 343-1 not affected)",
   applicabilityText="SECURAIGLON (formerly L'AIGLON) safety belts with L'AIGLON buckles models 343, 343A, 343B and "
                     "343C manufactured before 1982 and not bearing the 'M' punch mark. Model and year of manufacture "
                     "on the back of the buckle body. Buckles 343D and 343-1 are not affected.",
   url=EASA + "F-1984-073", related="AD DGAC F-2002-105 (3.1)",
   review="OY-CDJ: open — SEP is checking the belts (question 4). " + NOT_AMS)

BUCKLE_URL_REVIEW = "OY-CDJ: open — settled by the same belt check (question 4). " + NOT_AMS
ad("FAA", "2024-26-02", actionType="One-time",
   timing="Within 6 months after 07 Mar 2025 (handle crack check); within 12 months (handle vane thickness)",
   summary="Inspect the buckle handle for cracks and measure the handle vane thickness per Parker Meggitt SB "
           "25-1111432 Rev 002; replace the buckle (or the restraint) as the AD says.",
   subject="Restraint systems – Pacific Scientific plastic rotary buckles – inspection / replacement", ata="25",
   issueDate="2025-02-04", effectiveDate="2025-03-07", category="Appliance",
   conditions="Pacific Scientific plastic rotary buckle P/N 1111430 or 1111475 made on or before 31 May 2007 (or of "
              "unknown date) — not metal buckles, not ones with a blue logo on the centre button",
   applicabilityText="All airplanes and helicopters with a restraint system with a Pacific Scientific plastic rotary "
                     "buckle assembly P/N 1111430 or 1111475 (all dash numbers) with a date of manufacture on or "
                     "before 31 May 2007, or unknown — except buckles repaired with an airworthy handle after that "
                     "date and marked with a blue logo on the centre button.",
   url=EASA + "US-2024-26-02", remarks="Supersedes FAA AD 2021-07-13.", review=BUCKLE_URL_REVIEW)
PACSCI = ("Pacific Scientific rotary buckle P/N 1111475 (all dash numbers) or 1111548-01 made Jan 2012 – Apr 2013 "
          "(or of unknown date)")
ad("FAA", "2024-20-04", actionType="One-time", timing="Within 3 months after 12 Nov 2024",
   summary="Inspect the four buckle screws (cracked / loose / missing heads, Torx heads) per Parker Meggitt SB "
           "1111475-25-001-2023 Rev 002; replace the buckle as the AD says.",
   subject="Restraint systems – Pacific Scientific rotary buckles – inspection / replacement (helicopters)",
   ata="25", issueDate="2024-10-29", effectiveDate="2024-11-12", category="Appliance",
   conditions="Helicopters only. " + PACSCI,
   applicabilityText="All helicopters with a restraint system with a Pacific Scientific rotary buckle assembly P/N "
                     "1111475 (all dash numbers) or P/N 1111548-01 having a date of manufacture January 2012 – April "
                     "2013 inclusive, or unknown. Installed on, but not limited to, Airbus Helicopters models.",
   url=EASA + "US-2024-20-04", remarks="Supersedes FAA AD 2024-01-11. Aeroplanes: FAA AD 2025-16-09.",
   related="AD FAA 2025-16-09",
   review="Helicopters only — the fleet's R44 (OY-HHG) if it has such a buckle. OY-CDJ: not applicable (aeroplane). "
          + NOT_AMS)
ad("FAA", "2025-16-09", actionType="One-time", timing="Within 12 months after 22 Sep 2025",
   summary="Inspect the four buckle screws (cracked / loose / missing heads, Torx heads) per Parker Meggitt SB "
           "1111475-25-001-2023 Rev 002; replace the buckle as the AD says.",
   subject="Restraint systems – Pacific Scientific rotary buckles – inspection / replacement (aeroplanes)",
   ata="25", issueDate="2025-09-10", effectiveDate="2025-09-22", category="Appliance", conditions=PACSCI,
   applicabilityText="All airplanes with a restraint system with a Pacific Scientific rotary buckle assembly P/N "
                     "1111475 (all dash numbers) or P/N 1111548-01 having a date of manufacture January 2012 – April "
                     "2013 inclusive, or unknown. Installed on, but not limited to, Boeing models.",
   url=EASA + "US-2025-16-09", review=BUCKLE_URL_REVIEW)
ad("EASA", "2014-0279", actionType="One-time", timing="Within 30 days after 02 Jan 2015",
   summary="Read the rotary buckle sub-assembly label (P/N, S/N); if listed in Romtex Anjou SB 358SB-14-101, operate "
           "the buckle before next flight and, if the straps don't release, replace the sub-assembly per the SB (or "
           "as the AD allows).",
   subject="Torso restraint systems model 358 – rotary buckle – identification / replacement", ata="25",
   issueDate="2014-12-19", effectiveDate="2015-01-02", category="Appliance",
   conditions="Romtex Anjou Aéronautique model 358 torso restraint (rotary buckle) fitted, sub-assembly P/N and S/N "
              "listed in SB 358SB-14-101",
   applicabilityText="Romtex Anjou Aéronautique model 358 torso restraint systems. Known to be installed on, but not "
                     "limited to, Airbus Helicopters EC130 T2, AS 350 B2 and B3.",
   url=EASA + "2014-0279", related="AD EASA 2018-0195", review=BUCKLE_URL_REVIEW)
ad("EASA", "2018-0195", actionType="One-time", timing="Within 6 months after 18 Sep 2018",
   summary="Replace the torso restraint system with an unaffected one (or mark the seat inoperative and keep it "
           "unoccupied).",
   subject="Torso restraint systems model 358 – rotary buckle – removal from service", ata="25",
   issueDate="2018-09-04", effectiveDate="2018-09-18", category="Appliance", serialRanges=["738 to 1619"],
   conditions="Anjou Aéronautique model 358 torso restraint, P/N 358XX XXX-XX-XXX, S/N 738 – 1619",
   applicabilityText="Model 358 torso restraint systems P/N 358XX XXX-XX-XXX (any combination), S/N 738 to 1619 "
                     "inclusive. Known to be installed on, but not limited to, Airbus Helicopters AS 350 B2, AS 350 "
                     "B3 and EC130 T2.",
   url=EASA + "2018-0195", review=BUCKLE_URL_REVIEW)

# ── Appliances: switches, instruments, ELT, extinguishers, vacuum ────────
CARLING = dict(authority="EASA", number="2006-0375",
               subject="Carling rocker switches – inspection / replacement", ata="24", issueDate="2006-12-15",
               effectiveDate="2006-12-29", category="Appliance",
               affectedTypes=["TA201", "47664-07", "TB201-TB-W", "B206", "S1824-1", "S2160-1"],
               conditions="Carling rocker switch P/N TA201-(XX)-(X) fitted (also sold as Piper 47664-07, Grumman "
                          "TB201-TB-W / B206, Cessna S 1824-1 / S 2160-1)",
               applicabilityText="Rocker-type switches Carling P/N TA201-(XX)-(X), all versions; also identified by, "
                                 "but not limited to, Piper P/N 47664-07, Grumman P/N TB201-TB-W or B206 and Cessna "
                                 "P/N S 1824-1 or S 2160-1. Known to be installed on Piper, Cessna and Grumman "
                                 "American aircraft (FAR Part 23), not limited to them.",
               url=EASA + "2006-0375",
               remarks="Supersedes EASA AD 2006-0274 (and CAA UK Additional AD 001-09-96).",
               review="Reaches any aircraft with these switches — likely the Cessna (OY-BUF). OY-CDJ: open — SEP is "
                      "checking (question 5). " + NOT_AMS)
ad(part="(1)", actionType="Repetitive",
   timing="Next annual inspection after 15 Sep 2006, or 12 months after the last inspection under CAA UK AD 001-09-96 "
          "/ EASA AD 2006-0274 (whichever later); then every 12 months",
   summary="Visually inspect the switches for signs of overheating at the rear terminals.", **CARLING)
ad(part="(3)", actionType="On findings", timing="Before next flight",
   summary="Replace a switch showing overheating (an identical switch doesn't end the repeat inspections).",
   part_of="AD EASA 2006-0375 (1)", **CARLING)

UI_REVIEW = ("OY-CDJ: open — 5934M-1 and 5934PD-1 fitted (SEP, question 6); the S/Ns settle it. Register both "
             "altimeters as appliances (P/N + S/N) so the S/N check works. " + NOT_AMS)
ad("FAA", "74-24-13", actionType="One-time",
   timing="Check within 10 h TIS after 05 Dec 1974; affected altimeter: day-VFR placard before further flight, "
          "replaced or modified by 30 Nov 1976",
   summary="Check the altimeter P/N and S/N. If affected: placard 'AIRCRAFT APPROVED FOR DAY VFR FLIGHT ONLY', then "
           "replace it or modify it per United Instruments SB No. 1 (modified units carry a 1/4-inch white dot by the "
           "nameplate).",
   subject="Altimeters – placard / replacement / modification", ata="34", issueDate="1974-11-20",
   effectiveDate="1974-12-05", category="Appliance", affectedTypes=["5932", "5934"],
   serialRanges=["47851 to 69000", "70000 to 102000", "A1 to A9999", "B1 to B9999", "C1 to C2860"],
   conditions="United Instruments altimeter P/N 5932 S/N 47851 – 69000, or P/N 5934 S/N 70000 – 102000, A1 – A9999, "
              "B1 – B9999 or C1 – C2860",
   applicabilityText="United Instruments altimeters P/N 5932, S/N 47851 through 69000, and P/N 5934, S/N 70000 "
                     "through 102000, A1 through A9999, B1 through B9999 and C1 through C2860.",
   url=EASA + "US-74-24-13",
   review="The S/N ranges are per P/N (the first for the 5932, the rest for the 5934) — the app checks them all "
          "against either. " + UI_REVIEW)
ad("FAA", "86-05-02", actionType="One-time", timing="Before further flight after 01 Mar 1986",
   summary="Check the S/N; if affected, pull the setting knob slightly while turning it and check the pointers and "
           "the baro dial stay synchronised — if not, remove the altimeter and return it to United Instruments.",
   subject="Altimeters – test / replacement", ata="34", issueDate="1986-05-28", effectiveDate="1986-03-01",
   category="Appliance",
   affectedTypes=["5934", "5934A", "5934M", "5934AM", "5934P", "5934PA", "5934PM", "5934PAM", "5934D", "5934PD",
                  "5934AD", "5934PAD"],
   serialRanges=["6C461 to 6C999", "7C000 to 7C999", "8C000 to 8C999", "9C000 to 9C999", "0D000 to 0D999",
                 "1D000 to 1D999", "2D000 to 2D869"],
   conditions="Non-encoding United Instruments 5934-series altimeter made after 01 Feb 1985, S/N 6C461 – 2D869",
   applicabilityText="United Instruments non-encoding altimeters P/N 5934, 5934A, 5934M, 5934AM, 5934P, 5934PA, "
                     "5934PM, 5934PAM, 5934D, 5934PD, 5934AD, 5934PAD, S/N 6C461 – 6C999, 7C000 – 7C999, 8C000 – "
                     "8C999, 9C000 – 9C999, 0D000 – 0D999, 1D000 – 1D999 and 2D000 – 2D869, made after 01 Feb 1985.",
   url=EASA + "US-86-05-02",
   review="Effective date before the issue date as EASA's tool gives them (an emergency AD sent to owners first). "
          + UI_REVIEW)
ad("FAA", "2017-04-06", actionType="One-time", timing="Within 12 months after 07 Apr 2017",
   summary="Replace an affected altimeter with a serviceable one per United Instruments SB No. 13 (corrected units: "
           "yellow dot left of the nameplate and an 'M' stamped after 'ALTIMETER').",
   subject="Altimeters – replacement", ata="34", issueDate="2017-03-06", effectiveDate="2017-04-07",
   category="Appliance", affectedTypes=["5934"],
   conditions="United Instruments 5934-series altimeter made Jan 2015 – Feb 2016 with a S/N listed in United "
              "Instruments SB No. 13 (25 Mar 2016), not corrected",
   applicabilityText="United Instruments 5934 series altimeters manufactured January 2015 – February 2016, installed "
                     "in airplanes and helicopters; the affected S/Ns are in United Instruments SB No. 13 of "
                     "25 Mar 2016. Altimeters corrected per the SB are not affected.",
   url=EASA + "US-2017-04-06", review=UI_REVIEW)

ad("EASA", "2026-0044", actionType="One-time", timing="Group 1 ELT: within 12 months after 25 Feb 2026",
   summary="Modify the ELT installation — replace or remove the programming dongle connector P/N S1820514-01 / "
           "dongle assembly P/N S1820514-06 — per Safran SB S1840501-25-01. Afterwards (group 2: from 25 Feb 2026) "
           "no affected part may be installed.",
   subject="Emergency locator transmitter – modification", ata="25", issueDate="2026-03-04",
   effectiveDate="2026-02-25", category="Appliance", affectedTypes=["S1840501-01", "S1840501-04"],
   conditions="Kannad 406 AF-Compact ELT P/N S1840501-01 or S1840501-04 fitted",
   applicabilityText="Kannad 406 AF-Compact ELT, P/N S1840501-01 or S1840501-04, all S/Ns; eligible for any "
                     "aircraft.",
   url=EASA + "2026-0044", review=NOT_AMS)

HAFEX = dict(authority="EASA", number="2021-0185", revision="R2",
             subject="Hand-operated fire extinguishers (HAFEX) – inspection / replacement", ata="26",
             issueDate="2022-09-07", effectiveDate="2022-09-14", category="Appliance",
             affectedTypes=["P3APP003010A", "P3APP003010B", "P3APP003010C"],
             conditions="HAFEX (halon-free) hand-held extinguisher P/N P3APP003010A, B or C fitted",
             applicabilityText="HAFEX (Halon-free) hand-held fire extinguishers P/N P3APP003010A, P3APP003010B or "
                               "P3APP003010C, all S/Ns; eligible for any aircraft.",
             url=EASA + "2021-0185R2", review=NOT_AMS)
ad(part="(1)", actionType="Repetitive",
   timing="Within 30 days after 14 Sep 2022, or 12 months after the last inspection; then every 12 months",
   summary="Inspect each extinguisher per the umlaut VSB para 3.2.C (the safety pin must touch the valve head).",
   **HAFEX)
ad(part="(2)", actionType="Other",
   timing="Before release to service after 30 days or more out of operation",
   summary="Inspect each extinguisher per the VSB para 3.2.C.", part_of="AD EASA 2021-0185 (1)", **HAFEX)
ad(part="(3)", actionType="On findings", timing="Before next flight (or as the MEL allows)",
   summary="Replace an extinguisher whose safety pin doesn't touch the valve head.",
   part_of="AD EASA 2021-0185 (1)", **HAFEX)
ad("FAA", "2003-26-14", actionType="One-time", timing="Within 12 months after 20 Feb 2004",
   summary="Remove the affected extinguisher from service (identify per Kidde SB 898052-26-449).",
   subject="Hand-held halon fire extinguishers – removal from service", ata="26", issueDate="2004-01-07",
   effectiveDate="2004-02-20", category="Appliance", affectedTypes=["898052"],
   conditions="Kidde hand-held halon extinguisher P/N 898052 with UL number V-432001 – W-389653 (made 1995–2002)",
   applicabilityText="Aircraft with hand-held halon fire extinguishers P/N 898052, S/N (UL number on the label) "
                     "V-432001 through W-389653, made 1995–2002. UL numbers with other prefixes are not affected.",
   url=EASA + "US-2003-26-14",
   review="S/N range given under Other conditions (V… to W… doesn't compare as one range). " + NOT_AMS)

SVS = dict(authority="FAA", number="2005-11-05", subject="Precise Flight standby vacuum system – AFM supplement / "
           "upgrade", ata="37", issueDate="2005-06-07", effectiveDate="2005-07-18", category="Appliance",
           conditions="Precise Flight SVS I or SVS IA standby vacuum system installed (STC SA2160NM, SA2161NM, "
                      "SA2162NM, SA2164NM, SA2167NM, SA2168NM, SA2683NM, SE1779NM, SE1780NM, or field approval)",
           applicabilityText="All airplanes equipped with Precise Flight Models SVS I and SVS IA standby vacuum "
                             "systems installed under the STCs listed in the AD or through field approval.",
           url=EASA + "US-2005-11-05",
           review="OY-CDJ: open — not on AMS's component list; settle when you know whether one is fitted. " + NOT_AMS)
ad(part="(e)(1)", actionType="One-time", timing="Within 30 days after 18 Jul 2005",
   summary="Insert the AFM supplement (Manual Valve Standby Vacuum System, 04 Feb 2000) and install its placards.",
   **SVS)
ad(part="(e)(3)", actionType="One-time", timing="Within 1 year after 18 Jul 2005",
   summary="Upgrade the SVS I / IA to the Model VI SVS, install its placards and add its instructions for continued "
           "airworthiness to the maintenance programme.", part_of="AD FAA 2005-11-05 (e)(1)", **SVS)

# ── Airframe ─────────────────────────────────────────────────────────────
ad("FAA", "2024-14-03", actionType="One-time", timing="Within 12 months after 20 Aug 2024",
   summary="Update the GFC 500 software (G5 above 8.01, G3X Touch above 9.01, GI 275 above 2.59) — Garmin mandatory "
           "STC SB 22123 Rev A; the affected versions may not be installed afterwards.",
   subject="Autopilot – Garmin GFC 500 pitch trim – software update", ata="22", issueDate="2024-07-22",
   effectiveDate="2024-08-20", category="Airframe", affectedTypes=["TB 20", "F172M"],
   conditions="Garmin GFC 500 autopilot with the optional GSA 28 pitch-trim servo installed per STC SA01866WI "
              "(MDL 005-01264-00 Rev 1 – 76)",
   applicabilityText="Airplane models in the AD's Table 1 (Commander 112/114, Daher TB 20 / TB 21, Mooney M20, Piper "
                     "PA-24 … PA-39, Textron / Cessna 172 … 210 incl. Reims F172M, Beech 19 … 36, and others) with a "
                     "GFC 500 autopilot including the optional GSA 28 pitch trim servo installed per STC SA01866WI, "
                     "MDL 005-01264-00 Rev 1 – 76.",
   url=EASA + "US-2024-14-03",
   review="Affected types: the fleet's models the AD names — TB 20 (OY-CDT) and F172M (OY-BUF). Listed under the TB "
          "type on EASA's tool but not the TB 9: reaches no OY-CDJ line. " + NOT_AMS)

# ── Answers for OY-CDJ (SEP's answers of 2026-12-08 + what AMS proves) ──
H3R = "H3R A344T Halon 1211 extinguisher fitted (AMS component list) — "
ANSWERS = [
    # record, line S/N, answer, reason, note, source
    ("AD FAA 2026-22-13", ENGINE_SN, "Not applicable", "Other",
     "Piston pins installed at the engine overhaul of 31.10.2017 — before 07.01.2021, so outside the AD (its "
     "paragraph (c)). Checked 07.12.2026.", "Decided in the seeding review (question 1)"),
    ("SB Lycoming 667", ENGINE_SN, "Not applicable", "Other",
     "Piston pins installed at the engine overhaul of 31.10.2017 — before 07.01.2021, so outside FAA AD 2026-22-13 "
     "which calls this SB up.", "Carried across the AD–SB link"),
    ("AD FAA 98-17-11", ENGINE_SN, "Not applicable", "Other",
     "Crankshaft not repaired by Nelson Balancing Service (Bedford, MA) in 1995–97.",
     "Decided in the seeding review (question 2)"),
    ("AD FAA 98-01-06 (b)", "", "Not applicable", "P/N not installed",
     "Carburettor is a Precision MA-4SPA (P/N 10-5217, S/N BL2415632, per AMS) — not an MA-3.", "AMS component list"),
    ("AD EASA 2026-0044", "", "Not applicable", "Not fitted",
     "No fixed ELT — ACR ResQLink 400 personal locator beacon (P/N 2921) carried since 03.08.2022 (AMS).",
     "Decided in the seeding review (question 7)"),
    ("AD EASA 2021-0185 (1)", "", "Not applicable", "Not fitted", H3R + "not a HAFEX.", "AMS component list"),
    ("AD EASA 2021-0185 (2)", "", "Not applicable", "Not fitted", H3R + "not a HAFEX.", "AMS component list"),
    ("AD EASA 2021-0185 (3)", "", "Not applicable", "Not fitted", H3R + "not a HAFEX.", "AMS component list"),
    ("AD FAA 2003-26-14", "", "Not applicable", "Not fitted", H3R + "not a Kidde P/N 898052.", "AMS component list"),
    ("AD FAA 2024-20-04", "", "Not applicable", "Model not affected",
     "Helicopters only — OY-CDJ is an aeroplane (aeroplanes: FAA AD 2025-16-09).", "The AD's applicability"),
]

# ── Fleet check: SEP's question 9 (were the left-out ADs unrelated to the whole fleet?) ──
FLEET = [
    ("FAA 2002-12-07", "Oil filter converter plate gasket",
     "Yes — TB 10s (O-360-A1AD: OY-CAH, OY-CDR) and TB 20 (IO-540-C4D5D: OY-CDT)", "Added (+ SB Lycoming 543)"),
    ("FAA 2022-16-03", "Continental S-1200 magneto bearings",
     "Yes, if such a magneto (S/N F21EA057 – F21KA009R) is fitted — P.68s (IO-360-A1B6) and OY-CAT (O-540-E4C5)",
     "Added"),
    ("FAA 2003-14-03", "Lear Romec rotary fuel pumps",
     "Yes, if an unmodified Romec pump is fitted — P.68s (IO-360), OY-CDT and OY-HHG (IO-540)",
     "Added, 3 actions (+ SB Lycoming 529)"),
    ("FAA 2026-17-10", "Piston pins (first issue)",
     "Did, 14 Sep – 24 Nov 2026: OY-CAT, OY-CDT, OY-HHG (by engine S/N). Its replacement 2026-22-13 dropped them "
     "and added the O-320 (TB 9s, OY-BUF)", "Added as Superseded"),
    ("FAA 2002-26-03", "Brackett air filter BA-2410", "No — STC for Cessna 206 / 210 only", "Left out"),
    ("EASA 2026-0044", "Kannad 406 AF-Compact ELT", "Any aircraft with that ELT", "Added; OY-CDJ N/A"),
    ("EASA 2021-0185 R2", "HAFEX extinguishers", "Any aircraft with one", "Added, 3 actions; OY-CDJ N/A"),
    ("FAA 2003-26-14", "Kidde halon extinguishers", "Any aircraft with one", "Added; OY-CDJ N/A"),
    ("FAA 2005-11-05", "Precise Flight standby vacuum", "Any aeroplane with one", "Added, 2 actions; OY-CDJ open"),
    ("FAA 2024-14-03", "Garmin GFC 500 autopilot",
     "Yes, if a GFC 500 with GSA 28 trim servo is fitted — OY-CDT (TB 20) and OY-BUF (F172M)", "Added"),
    ("FAA 2024-26-02", "Pacific Scientific plastic rotary buckles (to 2007)", "Any aircraft with one",
     "Added; OY-CDJ open (belts)"),
    ("FAA 2024-20-04", "Pacific Scientific rotary buckles 2012–13 (helicopters)", "OY-HHG, if it has one",
     "Added; OY-CDJ N/A"),
    ("FAA 2025-16-09", "Pacific Scientific rotary buckles 2012–13 (aeroplanes)", "Any aeroplane with one",
     "Added; OY-CDJ open (belts)"),
    ("EASA 2014-0279 · 2018-0195", "Anjou model 358 torso restraints",
     "Any aircraft with one (known on Airbus helicopters)", "Added; OY-CDJ open (belts)"),
    ("EASA 2017-0225", "Schroth buckles", "No — only aircraft certificated in the aerobatic category", "Left out"),
    ("EASA 2020-0272", "Schroth 4-point harness P/N 18-( )-( )", "No — Airbus A330 / A340 / A350 crew seats",
     "Left out"),
    ("FAA 2021-07-13 · 2024-01-11", "Pacific Scientific buckles (earlier issues)",
     "Superseded by 2024-26-02 / 2024-20-04", "Left out"),
]

# ── Write the workbook ───────────────────────────────────────────────────
keys = [r["record"] for r in records]
dupes = {k for k in keys if keys.count(k) > 1}
assert not dupes, dupes
known = set(keys)
for r in records:
    for k in LISTS[2:]:
        for name in filter(None, r[k].split("\n")):
            assert name in known, (r["record"], k, name)
for a in ANSWERS:
    assert a[0] in known, a[0]



def norm(s):
    return re.sub(r"[\s.\-/_]", "", s).upper()


CDJ = {"Airframe": "TB 9", "Engine": "O-320-D2A", "Propeller": "74DM6S8-0-54"}


def reaches_cdj(r):
    """The app's rule (src/adsb/matching.ts): an appliance record reaches every
    tracked aircraft; others reach a model their affected types start."""
    if r["category"] == "Appliance":
        return True
    model = norm(CDJ[r["category"]])
    return any(t == "*" or model.startswith(norm(t)) for t in r["affectedTypes"].split("\n") if t)


by_name = {r["record"]: r for r in records}
for a in ANSWERS:
    assert reaches_cdj(by_name[a[0]]), a[0]
hdr = PatternFill("solid", fgColor="1F2A44")


def head(ws, widths):
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = hdr
        c.alignment = Alignment(vertical="top", wrap_text=True)
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(vertical="top", wrap_text=True)
    ws.freeze_panes = "B2"
    ws.auto_filter.ref = ws.dimensions


wb = openpyxl.Workbook()
ws = wb.active
ws.title = "Records"
ws.append([h for _, h, _ in COLS])
for r in records:
    ws.append([r[k] for k, _, _ in COLS])
head(ws, [w for _, _, w in COLS])
grey = Font(color="7A7A7A")
for row in ws.iter_rows(min_row=2):
    row[0].font = Font(bold=True)
    if not reaches_cdj(by_name[row[0].value]):
        for c in row[1:-1]:
            c.font = grey

an = wb.create_sheet("Answers")
A_COLS = [("Record", 32), ("Aircraft", 10), ("S/N", 14), ("Answer", 15), ("Reason", 22), ("Note", 70),
          ("Work order", 12), ("Done date", 12), ("Done TTAF", 11), ("Reference", 16), ("Source", 34)]
an.append([h for h, _ in A_COLS])
for rec_, sn, answer, reason, note, source in ANSWERS:
    an.append([rec_, TAIL, sn, answer, reason, note, "", None, None, "", source])
head(an, [w for _, w in A_COLS])

fc = wb.create_sheet("Fleet check")
fc.append(["AD", "Subject", "Reaches the fleet?", "In this workbook"])
for row in FLEET:
    fc.append(list(row))
head(fc, [26, 40, 70, 30])

wb.save(OUT)
reach = sum(1 for r in records if reaches_cdj(r))
print(f"records: {len(records)} ({reach} reach OY-CDJ) · answers: {len(ANSWERS)} · written {OUT}")
print("generated", datetime.date.today().isoformat())
