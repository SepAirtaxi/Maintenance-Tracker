"""TB 9 AMM Chapter 4 & 5 limits -> draft library workbook.

Curated by Claude from the Daher/Socata TB 9 Maintenance Manual (English,
P/N Z00.18010309) that SEP supplied on 2026-12-17:

  * Chapter 04, Revision 18 (SEP 06, EASA approval EASA.A.A.01246 of
    6 JUL 2006), with Temporary Revision TR018-04 (pages dated OCT 25,
    EASA approval EASA.215.013.25312 of 10.09.2025; Daher's status list
    shows it as JAN 26).
  * Chapter 05, Revision 19 (DEC 11, accepted 06 JUN 2012), with Temporary
    Revision TR015-05 (FEB 15, AIR TOTAL extinguisher option OPT F823-40).

Revision status checked against Daher's "Technical Publication Status"
list (sheet ME-MM). TRs in force on the TB 9 English manual: TR013-78 R1
(MAR 15), TR014-00 (FEB 15), TR015-05 (FEB 15), TR018-04 (JAN 26). Only the
04 and 05 ones touch these chapters.

Wording is the AMM's own (SEP, 2026-12-17: not the AMS list's wording).
One row per scheduled inspection, never every step of it (SEP). A task gets
its own row only when it carries an interval that isn't one of the scheduled
inspections (a calendar limit, or hours such as 300 h); tasks marked only
"500 hrs" / "1000 hrs" are listed in the scope of that special inspection.
Rows that 05-10-00 and 05-20-01 both give are merged, with both references.

Usage:  python -I tools/amm-seeding/build_tb9_amm.py temp/tb9_amm_library.xlsx
"""

import re
import sys

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

# The app reads "Manual", "Part number", "Models" and "Revision"; every other
# line is kept with the manual as it stands. "Revision" is the short label the
# library shows and compares — change it whenever a new revision or TR is
# seeded.
MANUAL = {
    "Manual": "TB 9 Maintenance Manual (English)",
    "Holder": "Daher (Socata)",
    "Part number": "Z00.18010309",
    "Models": "TB 9",
    "Revision": "Ch 04 R18 + TR018-04 · Ch 05 R19 + TR015-05",
    "Validity": "S/N 1 - 9999",
    "Edition": "E0R19, DEC 11",
    "Chapter 04": "Revision 18, SEP 06 (EASA.A.A.01246, 6 JUL 2006) + TR018-04 (OCT 25; Daher list: JAN 26)",
    "Chapter 05": "Revision 19, DEC 11 (accepted 06 JUN 2012) + TR015-05 (FEB 15)",
    "Other TRs in force": "TR013-78 R1 (MAR 15), TR014-00 (FEB 15) - other chapters",
    "Status checked": "Daher Technical Publication Status list, sheet ME-MM (supplied 17.12.2026)",
}

# Groups, in print order.
G_AL = "Airworthiness limitations (Ch. 4)"
G_SCHED = "Scheduled inspections"
G_TASK = "Tasks with their own interval"
G_EQ = "Component time and operating limits - equipment"
G_HOSE = "Component time limits - hoses"
G_FAT = "Special inspections due to fatigue"
G_EVENT = "After an event (no interval)"

# Each row: group, ch, ref, ata, item, limit (as written), hours, months,
# other, tolerance, applies, kind, page date, links, remarks
ROWS = []


def row(group, ref, ata, item, limit, hours=None, months=None, other="",
        tolerance="", applies="", kind="", date="", links="", remarks="", ch=5, sn="", key=""):
    ROWS.append(dict(group=group, ch=ch, ref=ref, ata=ata, item=item, limit=limit,
                     hours=hours, months=months, other=other, tolerance=tolerance,
                     applies=applies, sn=sn, kind=kind, date=date, links=links, remarks=remarks,
                     key=key))


# ── Chapter 4 ──────────────────────────────────────────────────────────────
WING_PN = ("Pre-MOD.152: TB09 11000XXX or TB09 11006XXX; Post-MOD.152: TB09 11040XXX "
           "(XXX corresponds to the different changes of wing structures)")
row(G_AL, "04-00-00 p.3 §2", "57", "L.H. wing structure assembly - structure service life",
    "14600 flight hours", hours=14600, applies=WING_PN, kind="Life limit", date="SEP 06", ch=4)
row(G_AL, "04-00-00 p.3 §2", "57", "R.H. wing structure assembly - structure service life",
    "14600 flight hours", hours=14600, applies=WING_PN, kind="Life limit", date="SEP 06", ch=4,
    remarks="05-50-05 §3.A: wing service life, conditioned by the wing spar service life, increased "
            "from 9000 to 14600 hours.")
row(G_AL, "04-00-00 p.3 §2; 05-50-05 §3.D, §3.E", "57",
    "Front wing attaching parts on wing and fuselage side - specific limited lives",
    "Per SB 10-081-57 at the latest revision", kind="Life limit (by reference)",
    date="SEP 06", ch=4, links="SB Daher 10-081-57",
    remarks="The SB deals with the front wing attaching parts on wing and fuselage side, which have "
            "specific limited lives, either since the original aircraft type certification, or following "
            "the in-service experience. The lives themselves are in the SB (AD/SB library).")
row(G_AL, "04-00-00 p.3 §3", "71", "Engine mount - service life", "10000 flight hours", hours=10000,
    applies="P/N TB10 51000000, TB10 51001000, TB10 51002000, T200 51001000, T200 51000000 or "
            "T200 5100000000", kind="Life limit", date="SEP 06", ch=4)
row(G_AL, "04-00-00 p.3 §3", "32", "Nose landing gear mount - service life", "10000 flight hours",
    hours=10000, applies="P/N TB10 42010001, TB10 42010003, TB10 42010005 or TB10 4201000549",
    kind="Life limit", date="SEP 06", ch=4)
row(G_AL, "04-00-00 p.4 §4 (TR018-04)", "72", "Life limits of engine",
    "As defined in the Maintenance Manual LYCOMING (at the latest revision)", kind="Reference",
    date="OCT 25 (TR018-04)", ch=4,
    remarks="TR018-04 replaced the old §4 (AVCO LYCOMING Operator's Manual or GSAC fascicle P-41-40). "
            "05-10-00 (DEC 11) still cites LYCOMING SL 213 / SI 1009 or GSAC P41-40.")
row(G_AL, "04-00-00 p.4 §4 (TR018-04)", "61", "Life limits of propeller",
    "Hartzell: Service Letter Hartzell No. 61 (at the latest revision). Sensenich: refer to Sensenich "
    "manual instructions", kind="Reference", date="OCT 25 (TR018-04)", ch=4,
    remarks="TR018-04 replaced the old §5 (Hartzell SL 61 or AC 20-37 or GSAC P-41-45; Sensenich AC "
            "20-37 or GSAC P-41-45). 05-10-00 (DEC 11) still cites GSAC / AC 20-37 for Sensenich.")

# ── Scheduled inspections (05-20-00 inspection calendar) ───────────────────
row(G_SCHED, "05-20-00 §2; 05-20-02 §3", "05", '1st 25 hrs "A" inspection',
    "After the first 25 hours (of aircraft operation)", hours=25, tolerance="5 hrs",
    kind="Inspection (once)", date="JUN 01",
    remarks="One-time, new aircraft: after the first 25 hours of aircraft operation, carry out all the "
            "operations of the inspection.")
row(G_SCHED, "05-20-00 §2 NOTE; 05-20-02 §2", "12",
    "25-hours or four-months inspection (engines equipped with strainer on rear table)",
    "Every 25 hours or four months", hours=25, months=4, kind="Inspection", date="DEC 11",
    applies="Engine equipped with strainer (on rear table)",
    remarks="Drain the oil system, clean the strainer and the strainer of crankcase; before cleaning the "
            "strainers, check that there are no metal particles; close the drain cock and fill the oil "
            "tank (LYCOMING SB 480). 05-20-00: for the TB9 aircraft which oil system is equipped with a "
            "strainer, add a special inspection every 25 flight hours.")
row(G_SCHED, "05-20-00 §2; 05-20-03", "05", 'VP50 "2A" inspection - 50 hours',
    "Every 50 hours (or 6 months)", hours=50, months=6, tolerance="5 hrs or 15 days",
    kind="Inspection", date="JUN 01",
    remarks="Between VP50 / VP100 maxi = 55 hrs (or 6 months 1/2).")
row(G_SCHED, "05-20-00 §2; 05-20-04", "05", 'VP100 "4A" inspection - 100 hours', "Every 100 hours",
    hours=100, tolerance="10 hrs", kind="Inspection", date="JUN 01",
    remarks="Between two VP100 maxi = 110 hrs.")
row(G_SCHED, "05-20-00 §2", "72", "Engine special inspection", "Every 400 hours", hours=400,
    tolerance="10 hrs", kind="Inspection", date="JUN 01",
    remarks="No task is marked 400 hrs in the summary of inspections (05-20-01); the engine inspections "
            "are to be programmed on the same basis as the airframe inspections (05-20-00 Figure 1 NOTE).")
row(G_SCHED, "05-20-00 §2; 05-20-01", "05", "500 hrs special inspection", "Every 500 hours", hours=500,
    tolerance="50 hrs", kind="Inspection", date="JUN 01",
    remarks="Between two 500 hrs special inspections maxi = 550 hrs. Tasks marked 500 hrs in 05-20-01: "
            "27-50 (2) visually inspect the flap actuator, the supports and attach fittings under the floor "
            "for loose rivets and cracks; 53-00 (6) visually inspect the flight control supports between "
            "frames C3 and C4, and at frames C7 (front) and C9 (front); 37-00 (4) replace the vacuum system "
            "filter located on the engine mount (if installed); 74-10 (7) check the TCM magnetos, the "
            "attach fittings and the grounding (LYCOMING SB 515 / SB 643 TCM, paragraphs 2A and 3); "
            "74-10 (6) SLICK magnetos (also 100 hrs or 1 year - own row).")
row(G_SCHED, "05-20-00 §2; 05-20-01", "05", "1000 hrs special inspection", "Every 1000 hours",
    hours=1000, tolerance="50 hrs", kind="Inspection", date="JUN 01",
    remarks="Between two 1000 hrs special inspections maxi = 1050 hrs. Tasks marked 1000 hrs in "
            "05-20-01: 27-50 (5) visually inspect (do not remove) the flap control linkage for security of "
            "attach fittings, play, evidence of wear, interference and corrosion; 74-10 (4) replace the "
            "bearing of SLICK Series 4200 magnetos (SLICK L-1037); 55-20 (2) elevator hinge bearings "
            "(also 2 years - own row).")
row(G_SCHED, "05-20-00 §2; 05-20-06", "05", "Annual inspection (AI)", "Every 12 months", months=12,
    tolerance="2 months (NOTE 1 & 2)", kind="Inspection", date="JUN 01",
    remarks="NOTE 1: the annual inspection (AI) can be reduced if the aircraft operating hours exceed "
            "100 hrs per year. NOTE 2: for US registered aircraft, complete inspection regardless of hours; "
            "no tolerance allowed. 05-20-01 NOTE 1: if a 100-hr inspection has been carried out during the "
            "last 3 months, do not perform the operations identified with a \"0\" unless the annual "
            "inspection replaces a 100-hr inspection.")
row(G_SCHED, "05-20-00 §2; 05-20-05", "05", 'Major inspection "80A"', "Every 2000 hours", hours=2000,
    tolerance="None", kind="Inspection", date="JUN 01",
    remarks="A major test flight shall be performed after each major inspection (05-30-00 §2.A).")

# ── Tasks with their own interval (05-20-00 §4, 05-20-01 "Other") ───────────
row(G_TASK, "05-20-00 §4.B; 05-20-01 p.203 08-10 (2)", "08",
    "Weigh the aircraft for weight and balance computations",
    "At least every 5 years; and after each modification, major repair or change of the internal "
    "equipment, and whenever the aircraft is completely repainted", months=60, kind="Check",
    date="DEC 11", remarks="Refer to 08-00-00 and the weighing report in 08-20-00.")
row(G_TASK, "05-20-00 §4.C; 05-20-01 p.222 34-20 (1)", "34", "Perform a compensation of the compass(es)",
    "Every 3 years and whenever new electrical or radio equipment is installed", months=36,
    kind="Check", date="DEC 11", remarks="Refer to 34-23-00.")
row(G_TASK, "05-20-01 p.204 12-10 (1)", "12",
    "Drain the oil system, replace the filtering cartridge and clean the strainer of crankcase "
    "(engine equipped with filtering cartridge on rear table)",
    "1st 25 hrs or engine 4-month insp., then every 50 hrs or 4 months", hours=50, months=4,
    applies="Engine equipped with filtering cartridge (on rear table)", kind="Servicing", date="DEC 11",
    remarks="Before discarding the filter and cleaning the strainer, check that there are no metal "
            "particles in the folds. LYCOMING SB 480.")
row(G_TASK, "05-20-01 p.210 25-60 (1)", "25",
    "Visually inspect emergency locator transmitter, check validity date of the battery(ies), "
    "attaching hardware, antenna, connector, and surface condition",
    "100 hrs or 6 months", hours=100, months=6, applies="If installed", kind="Inspection",
    date="DEC 11", remarks="Refer to 05-10-00 and 25-61-00 601.")
row(G_TASK, "05-20-01 p.210 25-60 (3)", "25", "Perform a test of the emergency locator transmitter",
    "100 hrs or 6 months", hours=100, months=6, applies="If installed", kind="Test", date="DEC 11",
    remarks="Refer to 25-61-01 201. ELT 96/97: operation tests must be performed simultaneously with "
            "tests of VFR or IFR communication and radionavigation equipment or as per manufacturer "
            "specifications if they are more restrictive; three consecutive AUTO TEST sequences "
            "(User's Manual and SB ELT-001-25).")
row(G_TASK, "05-20-01 p.220 32-40 (15)", "32", "Change the brake hydraulic fluid", "3 years", months=36,
    kind="Replacement", date="DEC 11", remarks="Refer to 12-13-01 301, 12-13-02 301.")
row(G_TASK, "05-20-01 p.222 34-10 (4)", "34",
    "Perform a tightness test on air data systems and check the associated instruments",
    "300 hrs or 3 years", hours=300, months=36, kind="Test", date="DEC 11",
    remarks="Refer to 34-11-00 501.")
row(G_TASK, "05-20-01 p.226 55-20 (2)", "55", "Visually inspect the elevator hinge bearings",
    "1000 hrs or 2 years", hours=1000, months=24, sn="1 to 1864\n1867 to 1869",
    kind="Inspection", date="DEC 11", links="SB Daher 10-101-55",
    remarks="Refer to the latest issue of SB 10-101-55.")
row(G_TASK, "05-20-01 p.227 57-00 (1)", "57", "Visually inspect the wing structure",
    "2000 hrs or 5 years (highly salty or highly humid operating atmospheres: every 2000 hours or 3 years)",
    hours=2000, months=60, kind="Inspection", date="DEC 11",
    remarks="Refer to 57-00-00 601 Paragraph 1.")
row(G_TASK, "05-20-01 p.228 57-00 (2)", "57",
    "Thoroughly examine the spar flanges/skin junction from root to N4 rib for corrosion",
    "2000 hrs or 5 years", hours=2000, months=60, sn="1 to 1648\n1657\n1665",
    kind="Inspection", date="DEC 11",
    remarks="Refer to 57-00-00 601 Paragraph 2. NOTE: if PR is applied between (upper and lower "
            "surface) skins and spar for repair or, if wings have been replaced by kit OPT10 9248, 9249, "
            "9250, 9251, 9252, 9253, 9254, 9255 or 9256 do the inspection at 10000 hrs.")
row(G_TASK, "05-20-01 p.228 57-00 (3)", "57",
    "Thoroughly examine the spar flanges/skin junction from root to N4 rib for corrosion",
    "10000 hrs", hours=10000, sn="1 to 9999", kind="Inspection", date="DEC 11",
    remarks="Refer to 57-00-00 601 Paragraph 2.")
row(G_TASK, "05-20-01 p.232 71-60 (4)", "71", "Replace the air filter(s)", "1 year", months=12,
    kind="Replacement", date="DEC 11")
row(G_TASK, "05-20-01 p.235 74-10 (5)", "74",
    "Check the TCM magnetos, the attach fittings and the grounding", "100 hrs or 1 year", hours=100,
    months=12, applies="TCM magnetos", kind="Check", date="DEC 11",
    remarks="Refer to the latest issue of LYCOMING Service Bulletin No. 515 (SB 643 Teledyne Continental, "
            "Paragraphs 1 and 2B) and to any other publication in force issued from equipment and engine "
            "manufacturers.")
row(G_TASK, "05-20-01 p.235 74-10 (6)", "74",
    "Check the SLICK magnetos, the attach fittings and the grounding", "100 hrs or 1 year and 500 hrs",
    hours=100, months=12, other="and 500 hrs", applies="SLICK magnetos", kind="Check", date="DEC 11",
    remarks="Refer to the latest issue of SLICK L-1037 or L-1363 Maintenance & Overhaul Manual and to any "
            "other publication in force issued from equipment and engine manufacturers.")
row(G_TASK, "05-20-01 p.211 26-20 (1)", "26", "Check fire extinguisher, for weight and pressure",
    "1 year", months=12, applies="L'HOTELLIER fire extinguisher (if installed)", kind="Check",
    date="DEC 11 / FEB 15 (TR015-05)", remarks="Refer to 26-20-01 601.")

# ── Component time and operating limits: equipment (05-10-00 A) ────────────
row(G_EQ, "05-10-00 p.1", "24", "Alternator ALY 8420 - LW 14308", "Operating limit: engine overhaul",
    other="Engine overhaul", applies="SOCATA P/N Z00.N6069557220", kind="Overhaul", date="JUN 01",
    links="", remarks="05-20-01 24-30 (5): perform an overhaul of the alternator - with engine overhaul.")
row(G_EQ, "05-10-00 p.1", "24", "Alternator ALU8421 LS - LW14326, ALX 8521, ALU 8421",
    "Operating limit: engine overhaul", other="Engine overhaul",
    applies="SOCATA P/N Z00.N6069557222, Z00.N6069557223", kind="Overhaul", date="JUN 01")
row(G_EQ, "05-10-00 p.1", "25",
    "Battery assembly for ELT 90, 91, 96 or 97 emergency locator transmitter",
    "Every 4 years or whatever event occurs first: if ELT has been used for an unknown period or by "
    "mistake; if battery assembly has been used for more than 7 cumulative hours; before life limit date "
    "indicated on ELT; after 48 hours of continuous operation", months=48,
    applies="ELT90A2560102001 (if installed)", kind="Replacement", date="JUN 01")
row(G_EQ, "05-10-00 p.1; 05-20-01 p.211 25-60 (4)", "25",
    "Seals for ELT 90, 91, 96 or 97 emergency locator transmitter (replace upper and lower seals)",
    "12 years", months=144, applies="ELT90A2560009100, ELT90A2560010001 (if installed)",
    kind="Replacement", date="JUN 01")
row(G_EQ, "05-10-00 p.2", "25", "JOLLIET JE2-1978-3 battery for JOLLIET JE2-1978-1 emergency locator transmitter",
    "Whatever event occurs first: if ELT has been used for an unknown period or by mistake; if battery has "
    "been used for more than 1 cumulative hour; before life limit date indicated on battery",
    applies="Z00.N6022977222 (if installed)", kind="Replacement", date="DEC 11")
row(G_EQ, "05-10-00 p.2", "25", "NARCO 57674-1 battery for NARCO ELT10 emergency locator transmitter",
    "Whatever event occurs first: if ELT has been used for an unknown period or by mistake; if ELT has been "
    "used in an emergency; if battery has been used for more than 1 cumulative hour; before life limit "
    "date indicated on battery", applies="Z00.N6055637225 (if installed)", kind="Replacement",
    date="DEC 11")
row(G_EQ, "05-10-00 p.2", "25", "P/N 452-3063 battery for ARTEX ELT 200 transmitter",
    "Whatever event occurs first: if ELT has been used for an unknown period or by mistake; if ELT has been "
    "used in an emergency; if battery has been used for more than 2 cumulative hours; before life limit "
    "date indicated on battery", applies="If installed", kind="Replacement", date="DEC 11")
row(G_EQ, "05-10-00 p.3", "25", "Battery P/N S1820506-99 for KANNAD121AF emergency locator transmitter",
    "Every 6 years and whatever event occurs first: if ELT has been used for an unknown period or by "
    "mistake; if ELT has been used in an emergency; if battery has been used for more than 2 cumulative "
    "hours; before life limit date indicated on battery", months=72, applies="If installed",
    kind="Replacement", date="DEC 11")
row(G_EQ, "05-10-00 p.3 (TR015-05); 05-20-01 p.211 26-20 (2)", "26",
    "Extinguisher MAIP H1 10AIR, RC INDUST. 210R-205U, AREOFEU AFT15, AREOFEU FH15 (replace the fire "
    "extinguisher)", "10 years", months=120,
    applies="Z00.N6049857220, Z00.N7257640001, Z00.N7257182214, Z00.N7257182215 (if installed)",
    kind="Replacement", date="FEB 15 (TR015-05)",
    remarks="05-20-01 26-20 (1): check the expiry date of the fire extinguisher, visually inspect it and "
            "its anchor points, check nozzle for obstruction - at 50 hrs, 100 hrs, major and annual.")
row(G_EQ, "05-10-00 p.3 (TR015-05); 05-20-01 p.211 26-20 (2)", "26",
    "Extinguisher L'HOTELLIER 863520-00 (replace the fire extinguisher)", "5 years", months=60,
    applies="Z00.N6048507221 (if installed)", kind="Replacement", date="FEB 15 (TR015-05)")
row(G_EQ, "05-10-00 p.3 (TR015-05); 05-20-01 p.211 26-20 (TR015-05)", "26",
    "Extinguisher AIR TOTAL 74-00 (check for weight and pressure; overhaul)",
    "Time limit, operating limit and remarks: refer to 00-00-00", applies="Z00.N6003787220 (if installed)",
    kind="Reference", date="FEB 15 (TR015-05)", remarks="Option OPT F823-40, created by TR015-05.")
row(G_EQ, "05-10-00 p.3; 05-20-01 p.215 28-20 (3)", "28",
    "LE BOZEC 402A12-5 filter for fuel selector / filter assembly (replace the filtering element of the "
    "fuel selector, check the support)", "300 hrs / 1 year", hours=300, months=12,
    applies="Z00.N7284526357", sn="731 to 9999", kind="Replacement", date="DEC 11",
    remarks="Refer to 28-20-02 401.")
row(G_EQ, "05-10-00 p.3; 05-20-01 p.221 34-00 (4)", "34", "VFR equipment",
    "Operating limit: calibration - refer to remarks", other="Calibration per regulation",
    applies="If installed", kind="Calibration", date="DEC 11",
    remarks="Must be performed by an approved radio center in compliance with the regulation in force in "
            "the country of use. (Examples: FAR Part 91.411 and 91.413: 24 months; GSAC Instruction "
            "bulletin P-41-15, Ed. 1 dated September 2000: operational test plus flight check every 4 years "
            "maximum, check on test bench every 6 years for equipment with French type approval prior to "
            "January 1, 1980 - refer to GSAC Instruction bulletin P-04-30.)")
row(G_EQ, "05-10-00 p.4; 05-20-01 p.222 34-00 (5)", "34", "IFR equipment",
    "Operating limit: calibration - refer to remarks", other="Calibration per regulation",
    applies="If installed", kind="Calibration", date="DEC 11",
    remarks="Must be performed by an approved radio center in compliance with the regulation in force in "
            "the country of use. (Examples: FAR Part 91.411 and 91.413: 24 months; GSAC Instruction "
            "bulletin P-41-15, Ed. 1 dated September 2000: operational test plus flight check every 18 months "
            "maximum, check on test bench every 3 years for equipment with French type approval prior to "
            "January 1, 1980 - refer to GSAC Instruction bulletin P-04-30.)")
row(G_EQ, "05-10-00 p.4; 05-20-01 p.222 34-10 (7)", "34", "Altimeter, encoding altimeter, altitude encoder",
    "Operating limit: calibration - refer to remarks", other="Calibration per regulation",
    kind="Calibration", date="DEC 11",
    remarks="Must be performed by an approved radio center in compliance with the regulation in force in "
            "the country of use. Example: FAR Part 91.411 and 91.413 = 24 months.")
row(G_EQ, "05-10-00 p.4; 05-20-01 p.223 34-50 (1)", "34", "Transponder",
    "Operating limit: calibration - refer to remarks", other="Calibration per regulation",
    kind="Calibration", date="DEC 11",
    remarks="Must be performed by an approved radio center in compliance with the regulation in force in "
            "the country of use. Example: FAR Part 91.411 and 91.413 = 24 months.")
row(G_EQ, "05-10-00 p.4; 05-20-01 p.223 37-00 (1)", "37",
    "AIRBORNE filter 1J4-7 for vacuum system (replace the vacuum system paper filter)",
    "Replacement of filter 1 year / 500 hrs", hours=500, months=12,
    applies="Z00.N6018157232, OPT10 A90401, OPT10 A90402 (if installed)", kind="Replacement",
    date="DEC 11", remarks="05-20-01 gives \"500 hrs or 1 year\".")
row(G_EQ, "05-10-00 p.4; 05-20-01 p.223 37-00 (5)", "37",
    "AIRBORNE 211 CC (mechanical) vacuum pump drive (replace)",
    "Replacement recommended every 6 years in accordance with AIRBORNE SL 17 at the latest revision",
    months=72, applies="Z00.N6018157222, OPT8098 09604 (if installed)", kind="Replacement (recommended)",
    date="DEC 11")
row(G_EQ, "05-10-00 p.4", "52", "Access door latches in AU4G", "1500 hrs", hours=1500,
    applies="TB10 25012102", kind="Replacement", date="DEC 11", links="SB Daher 10-058-52",
    remarks="SOCATA SB 58 at the latest revision (= SB 10-058-52 Cabin access doors hooks, called up by "
            "EASA AD 2007-0101). Only for the AU4G (aluminium) latches; the steel latches are the next row.")
row(G_EQ, "05-10-00 p.5; 05-20-01 p.224 52-10 (3)", "52", "Access door steel latches",
    "Operating limit: 2000 hrs - dye penetrant inspection", hours=2000,
    applies="TB10 25072100, TB10 25072101, TB10 25073000", kind="Inspection", date="DEC 11",
    remarks="05-20-01: thoroughly examine and dye penetrant or fluorescent inspect the steel latches for "
            "cracks, check for distortion and interference.")
row(G_EQ, "05-10-00 p.5; 05-20-01 p.231 61-10 (2)", "61",
    "Propeller SENSENICH 74.DM6.S8.061, SENSENICH 74.DM6.S8.054", "Operating limit: overhaul",
    other="Overhaul - see remarks", applies="Z00.N6081027221, Z00.N6081027231", kind="Overhaul",
    date="DEC 11",
    remarks="Ref. GSAC P41-45 fascicle at the latest revision or Advisory circular 20-37 at the latest "
            "revision. Ch. 4 TR018-04 (OCT 25) now says: refer to Sensenich manual instructions.")
row(G_EQ, "05-10-00 p.5; 05-20-01 p.231 61-10 (2)", "61", "HARTZELL propeller HC-C2YL-1BF/F7663A-4",
    "Operating limit: overhaul", other="Overhaul - see remarks", applies="Z00.N6036387231 (if installed)",
    kind="Overhaul", date="DEC 11",
    remarks="Ref. GSAC P41-45 fascicle or HARTZELL SL 61-61 or Advisory circular 20-37 at the latest "
            "revision.")
row(G_EQ, "05-10-00 p.5; 05-20-01 p.231 61-10 (3)", "61",
    "HARTZELL propeller governor (constant speed propeller) F4-27", "Operating limit: refer to remarks",
    other="See remarks", applies="Z00.N6036387230 (if installed)", kind="Overhaul", date="DEC 11",
    remarks="HARTZELL SL 61-61 at the latest revision.")
row(G_EQ, "05-10-00 p.5; 05-20-01 p.233 72-00 (1)", "72",
    "LYCOMING engine and equipment O320-D2A (14V fixed pitch propeller), O320-D1A (14V constant speed "
    "propeller), O320-D2A (28V fixed pitch propeller, strainer), O320-D2A (28V fixed pitch propeller, "
    "disposable filter)", "Operating limit: overhaul", other="Overhaul - see remarks",
    applies="Z00.N6092557276, Z00.N6092557264, Z00.N6092557299", kind="Overhaul", date="DEC 11",
    remarks="LYCOMING SL 213 and SI 1009 or Ref. GSAC P41-40 fascicle at the latest revision. Ch. 4 "
            "TR018-04 (OCT 25): Maintenance Manual LYCOMING (at the latest revision).")
row(G_EQ, "05-10-00 p.5; 05-20-01 p.234 73-20 (1)", "73", "MARVEL carburettor 72394 MA-4SPA",
    "Operating limit: engine overhaul", other="Engine overhaul", kind="Overhaul", date="DEC 11")
row(G_EQ, "05-10-00 p.5; 05-20-01 p.235 74-10 (3)", "74",
    "Magnetos TCM 66HC25SFNN, TCM 66HP-OSANN, TCM S4LN20, TCM S4LN21",
    "Operating limit: engine overhaul or 4 years", months=48, other="Engine overhaul",
    applies="Z00.N6092557291, Z00.N6092557290, Z00.N6007107223, Z00.N6007107224 (if installed)",
    kind="Overhaul", date="DEC 11",
    remarks="LYCOMING SB 515 (SB 643 TCM) at the latest revision.")
row(G_EQ, "05-10-00 p.5; 05-20-01 p.235 74-10 (2)", "74", "Magnetos SLICK 4270, SLICK 4273",
    "Operating limit: engine overhaul", other="Engine overhaul", applies="If installed",
    kind="Overhaul", date="DEC 11",
    remarks="Maintenance & Overhaul Manual SLICK L-1037 at the latest revision.")
row(G_EQ, "05-10-00 p.6; 05-20-01 p.235 74-10 (2)", "74", "Magnetos SLICK 4370, SLICK 4373",
    "Operating limit: engine overhaul", other="Engine overhaul", applies="Z00.N6092567224 (if installed)",
    kind="Overhaul", date="DEC 11",
    remarks="Maintenance & Overhaul Manual SLICK L-1363 at the latest revision.")
row(G_EQ, "05-10-00 p.6; 05-20-01 p.239 80-00 (1)", "80",
    "PRESTOLITE starter ELECTROSYSTEMS MZ 4222 - LW15571 (14V), LW15572 (28V), MHB 4016 (28V); "
    "LYCOMING 31B21064 (28V), 05K21302 (28V kit)", "Operating limit: engine overhaul",
    other="Engine overhaul",
    applies="Z00.N6069557224, Z00.N6069557225, Z00.N6069557226, Z00.N6092557294, Z00.N6092557296",
    kind="Overhaul", date="DEC 11")

# ── Hoses (05-10-00 C) ─────────────────────────────────────────────────────
HOSE_NOTE = ("Ref. fascicle GSAC P-61-15 at the latest revision. Refer to Figure 1 to determine the "
             "service life according to storage time.")
row(G_HOSE, "05-10-00 p.6 §C NOTE", "71",
    "LYCOMING hoses (ATA 71, 73, 76, 77 and 78)",
    "Service Instruction TEXTRON LYCOMING No. 1274: teflon hoses or teflon hoses with silicone coated-fire "
    "sleeves: unlimited life limit. All the other LYCOMING hoses (elastomer) have a 10-year time limit.",
    months=120, kind="Replacement", date="DEC 11", remarks=HOSE_NOTE)

HOSES = [
    # (P/N, ATA, location, material -> limit, page, date)
    ("TB09 53016100", "79", "Oil cooler supply",
     "Elastomer HB 6110: 10 years; Elastomer ESPA 351: 10 years; Teflon HB-F8118F: unlimited; Teflon "
     "TECHFLEX 124.8: unlimited; Teflon TITEFLEX R101.8 (Range 130): unlimited; Teflon AEROQUIP AE466-8: "
     "unlimited", "6"),
    ("TB10 45017000", "32", "Brake on landing gear leg; Master cylinder brake at R.H. and L.H. stations",
     "Teflon: unlimited", "6"),
    ("TB10 45052000", "32", "Brake on landing gear leg", "Teflon TITEFLEX: unlimited", "6"),
    ("TB10 50002130", "21", "Air regulation in power plant", "SPIRAGAINE 2013: 10 years", "6"),
    ("TB10 50002131", "21", "Air regulation in power plant", "SPIRAGAINE 2013: 10 years", "6"),
    ("TB10 50002132", "21", "Air regulation in power plant", "SPIRAGAINE 2013: 10 years", "6"),
    ("TB10 50002134", "21", "Air regulation in power plant", "SPIRAGAINE 2001-U: 10 years", "6"),
    ("TB10 50002135", "21", "Air regulation in power plant", "SPIRAGAINE 2013: 10 years", "6"),
    ("TB10 50002136", "21", "Carburettor heating", "SPIRAGAINE 2013: 10 years", "7"),
    ("TB10 50002157", "21", "Air regulation in power plant", "SPIRAGAINE 2013: 10 years", "7"),
    ("TB10 50002158", "21", "Air regulation in power plant", "SPIRAGAINE 2013: 10 years", "7"),
    ("TB10 50002159", "21", "Air regulation in power plant", "SPIRAGAINE 2013: 10 years", "7"),
    ("TB10 50002161", "21", "Air regulation in power plant", "SPIRAGAINE 2060: 10 years", "7"),
    ("TB10 50002166", "21", "Carburettor heating", "SPIRAGAINE 2060: 10 years", "7"),
    ("TB10 52029000", "28 / 79", "Engine pump / carburettor; Oil transmitter supply",
     "Elastomer HB 6110: 10 years; Elastomer ESPA 351: 10 years; Teflon HB-F8118F: unlimited; Teflon "
     "TECHFLEX 124.4: unlimited; Teflon TITEFLEX A.71520122 R101.4 (Range 130): unlimited", "7"),
    ("TB10 52029001", "73", "Fuel pressure transmitter",
     "Elastomer HB 6110: 10 years; Elastomer ESPA 351: 10 years; Teflon HB-F8118F: unlimited; Teflon "
     "TECHFLEX 124.4: unlimited; Teflon TITEFLEX A.71520217 R101.4 (Range 130): unlimited", "7"),
    ("TB10 52030000", "28", "Booster pump / engine pump",
     "Elastomer HB 5170: 10 years; Teflon HB-F8118F: unlimited", "7"),
    ("TB10 52035114", "28", "Fuel selector - filter / drain",
     "Elastomer HB 5180 dia. 0.24 in (6 mm): 2000 hrs or 10 years", "7"),
    ("TB10 53013100", "79", "Oil breather",
     "Elastomer HB 5110 dia. 0.71 in (18 mm): 10 years; ESPA 18 LP: 10 years", "7"),
    ("TB10 53016100", "79", "Oil cooler supply",
     "Elastomer HB 6110: 10 years; Elastomer ESPA 351: 10 years; Teflon HB-F8118F: unlimited; Teflon "
     "TECHFLEX 124.8: unlimited; Teflon TITEFLEX R101.8 (Range 130): unlimited", "7"),
    ("TB10 53016103", "79", "Oil transmitter supply",
     "Elastomer HB 6110: 10 years; Elastomer ESPA 351: 10 years; Teflon HB 5022-2 F8118F: unlimited; "
     "Teflon TECHFLEX 124.4: unlimited; Teflon TITEFLEX A.71550276 R101.4 (Range 130): unlimited", "7"),
    ("TB10 53016106", "79", "Oil cooler supply",
     "Elastomer HB 6110: 10 years; Elastomer ESPA 351: 10 years; Teflon HB-F8118F: unlimited; Teflon "
     "TECHFLEX 124.8: unlimited; Teflon TITEFLEX A.71540197 R101.8 (Range 130): unlimited", "8"),
    ("TB10 65914106", "21", "Radio ventilation", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB10 73005109", "21", "Air regulation in fuselage", "SPIRAGAINE 2001-U: 10 years", "8"),
    ("TB10 73005111", "21", "Air regulation in fuselage", "SPIRAGAINE 2001-U: 10 years", "8"),
    ("TB10 73006106", "21", "Air regulation in fuselage", "SPIRAGAINE 2001-U: 10 years", "8"),
    ("TB10 73006107", "21", "Air regulation in fuselage", "SPIRAGAINE 2001-U: 10 years", "8"),
    ("TB10 73009120", "21", "Air regulation in fuselage", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB10 73009122", "21", "Air regulation in fuselage", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB10 73009124", "21", "Air regulation in fuselage", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB10 73009125", "21", "Air regulation in fuselage", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB10 73009126", "21", "Air regulation in fuselage; Radio ventilation", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB20 50000119", "24", "Alternator ventilation", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB20 73006106", "21", "Air regulation in fuselage", "SPIRAGAINE 2001: 10 years", "8"),
    ("TB20 73006107", "21", "Air regulation in fuselage", "SPIRAGAINE 2001: 10 years", "8"),
    ("TB20 73010108", "21", "Air regulation in fuselage", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB20 73015130", "21", "Air regulation in fuselage", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB20 73015131", "21", "Air regulation in fuselage", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB20 73015133", "21", "Air regulation in fuselage", "SPIRAGAINE 2013: 10 years", "8"),
    ("TB20 73015135", "21", "Air regulation in fuselage", "SPIRAGAINE 3080-K: 10 years", "8"),
    ("TB20 73900102", "21", "Radio ventilation", "SPIRAGAINE 2013: 10 years", "8"),
    ("Z00.N4085881010", "34", "Static and dynamic systems",
     "PLASTELEC PUI 0.25 x 0.37 in (6.3 x 9.3 mm) PUR: 8 years", "8"),
    ("Z00.N4281471428", "71", "Vacuum system", "BADIN 0.31 x 0.55 in (8 x 14 mm): 10 years", "8"),
    ("Z00.N4281621006", "34 / 37 / 73 / 77",
     "Dynamic and static pressure systems; Vacuum system (vacuum gage supply); Fuel pump venting; Manifold "
     "pressure indicator supply",
     "Elastomer HB 5101 0.24 x 0.39 in (6 x 10 mm): 10 years; ESPA 122: 10 years", "8"),
    ("Z00.N4281861528 or Z00.N4281862381", "71", "Vacuum system",
     "Elastomer HB 5110 dia. 0.63 in (16 mm) int.: 10 years; ESPA 16 LP: 10 years", "9"),
    ("Z00.N4281862540", "79", "Oil breather",
     "Elastomer HB 5110 dia. 0.71 in (18 mm): 10 years; ESPA 18 LP: 10 years", "9"),
    ("Z00.N4281865106", "32", "Brake system, tank / master cylinders (std or opt at R.H. station)",
     "Elastomer HB 5110 0.24 x 0.47 in (6 x 12 mm): 10 years", "9"),
    ("Z00.N4283590082", "28", "Fuel tank venting", "VITONSHORE 67 - 90 0.31 x 0.47 in (8 x 12 mm): 10 years", "9"),
    ("Z00.N4340150580", "32", "Brake system protective sleeve", "Colourless vinyl dia. 0.2 in (5 mm): 10 years", "9"),
    ("Z00.N4380150422", "53", "NACA air intakes drain; Door locking mechanism compartment drain",
     "Vinyl 0.31 x 0.08 in (8 x 2 mm): 10 years", "9"),
    ("Z00.N4381430576", "28 / 34",
     "Fuel tank venting (CANCELLED by SB 10-064/1-28); Dynamic and static systems",
     "Vinyl GOSSON 577 0.24 x 0.35 in (6 x 9 mm): 10 years", "9"),
    ("Z00.N4381430577", "24 / 28 / 53",
     "Battery venting; Fuel tank venting (CANCELLED by SB 10-064/1-28); NACA air intakes drain; Door "
     "locking mechanism compartment drain",
     "Vinyl GOSSON 577 0.27 x 0.39 in (7 x 10 mm): 10 years; Vinyl RAUCLAIR 0.27 x 0.39 in (7 x 10 mm): "
     "10 years", "9"),
    ("Z00.N4386494710", "34", "Dynamic system", "BAUDON 200 0.24 x 0.35 in (6 x 9 mm): 10 years", "9"),
    ("Z00.N7850091700", "32", "Master cylinder brakes at R.H. and L.H. stations; Brake on landing gear leg",
     "SATMO K2 F1 1700: 10 years", "9"),
    ("Z00.N7850091701", "32", "Master cylinder brakes at R.H. and L.H. stations; Brake on landing gear leg",
     "SATMO F1 K2 1700 P: 5 years", "9"),
]


def hose_months(limit):
    """Shortest calendar limit among the materials listed (None = all unlimited)."""
    import re
    yrs = [int(y) for y in re.findall(r"(\d+) years", limit)]
    return min(yrs) * 12 if yrs else None


for pn, ata, loc, limit, page in HOSES:
    months = hose_months(limit)
    hours = 2000 if "2000 hrs" in limit else None
    links = "SB Daher 10-064-28" if "10-064" in loc else ""
    row(G_HOSE, f"05-10-00 p.{page} §C", ata, f"Hose {pn} - {loc}", limit, hours=hours, months=months,
        applies=f"P/N {pn}", kind="Replacement" if months else "No limit (teflon)",
        date="DEC 11", links=links, remarks=HOSE_NOTE, key="05-HOSE-" + re.sub(r"[^A-Za-z0-9.]+", "-", pn).strip("-"))

# ── Special inspections due to fatigue (05-50-05) ──────────────────────────
row(G_FAT, "05-50-05 p.601 §3.C", "53", "Wing / fuselage passage duct - detailed visual inspection",
    "Every 2000 hrs", hours=2000, kind="Inspection", date="JUN 01",
    remarks="Perform detailed visual inspection of wing / fuselage passage duct ends - see figure 601, "
            "Detail A. If a crack less than 1.18 in (30 mm) is found, drill crack stop hole and continue "
            "inspection cycle. If a crack larger than 1.18 in (30 mm) is found, contact manufacturer for "
            "further instructions before continuing flights.")
row(G_FAT, "05-50-05 p.601 §3.B, p.602 §3.F; 05-20-01 p.228 57-20 (2)", "57",
    "Attachment of main gear; Ribs on main landing gear support",
    "Refer to Service Bulletin No. SB 10-085-57 at the latest revision", kind="Reference",
    date="JUN 01", links="SB Daher 10-085-57",
    remarks="The applicability and intervals are in the SB (AD/SB library). 05-20-01 57-20 (2): inspect "
            "L.H./R.H. main landing gear support ribs for cracks - at the major inspection.")

# ── After an event (no interval) ───────────────────────────────────────────
row(G_EVENT, "05-20-02 p.201 §1", "72",
    "Engine first hours inspections: engine first 10-hours (check the tension of the alternator belt) "
    "and engine first 25-hours (drain the oil system, clean the strainer / replace the filtering cartridge, "
    "check the tension of the alternator belt)",
    "After the first 10 / 25 hours of an engine new, remanufactured, reconditioned or after installing "
    "new cylinders", kind="After an event", date="DEC 11")
row(G_EVENT, "05-30-00 §2.A", "05", "Major test flight",
    "After each major inspection; after a significant repair following an incident; after aircraft "
    "disassembly and assembly", kind="After an event", date="JUN 01",
    remarks="Refer to 05-30-03. The Airworthiness Authorities shall be given prior notice of any test "
            "flight to allow them to be present if required.")
row(G_EVENT, "05-30-00 §2.B", "05", "Minor test flight",
    "When the origin of a defect has not been detected or when the correct operation of a system has not "
    "been confirmed during ground tests; after wing or control surface replacement; after engine or "
    "propeller replacement; after modification of radionavigation or radiocommunication system, "
    "particularly after new antenna installation", kind="After an event", date="JUN 01",
    remarks="A minor test flight is limited to aircraft component(s) modified.")
row(G_EVENT, "05-50-00 §2.A; 05-50-01", "05", "Inspection after hard landing or overload",
    "After a hard landing (incl. skid landing or landing with tyre blowout, leaving an outfitted landing "
    "surface for a bare surface, landing on a bare surface) or an overload landing", kind="After an event",
    date="DEC 11")
row(G_EVENT, "05-50-00 §2.B; 05-50-02", "05",
    "Inspection after flight in severe air turbulence or with severe maneuvers",
    "After flight in severe turbulence or in-flight maneuvers beyond the limitations of the Pilot's "
    "Operating Handbook", kind="After an event", date="DEC 11")
row(G_EVENT, "05-50-00 §2.C; 05-50-03", "05", "Inspection after limitation overshoots",
    "When a pilot statement indicates a temperature, power plant or propeller RPM or flight speed "
    "overshoot, or when workshop findings suggest one", kind="After an event", date="DEC 11")
row(G_EVENT, "05-50-00 §2.D; 05-50-04", "05", "Inspection after lightning strike",
    "After a lightning strike", kind="After an event", date="DEC 11")
row(G_EVENT, "05-50-00 §2.F; 05-50-06", "32", "Check of camber and parallelism",
    "After a forced landing in a field or a hard landing on runway", kind="After an event", date="DEC 11")
row(G_EVENT, "05-20-01 p.238 78-20 (1)", "78", "Check the steel wool in the muffler for condition",
    "After replacement of the steel wool: at 300 hrs, then every 100 hrs until next replacement",
    applies="Muffler (if installed)", kind="After an event", date="DEC 11",
    remarks="Refer to 78-20-00 301. Otherwise part of the 100 hrs, major and annual inspections.")

LEFT_OUT = [
    ("05-00-02 to 05-00-11", "Lists of SOCATA SBs, SLs, SILs, technical instructions, ADs and "
     "modifications in force", "Frozen at 2011 (JUN 01 / DEC 11). The AD/SB module is the record of these."),
    ("05-20-01 (all other lines)", "Steps of the 1st 25 h, 50 h, 100 h, major and annual inspections",
     "One row per scheduled inspection, not every step (SEP). Only steps with their own interval are rows."),
    ("05-20-03 to 05-20-06", "Inspection worksheets (\"2A\", \"4A\", \"80A\", AI)",
     "Same steps as 05-20-01, laid out to sign off."),
    ("05-20-00 §4.A; 05-30-01 / 02 / 03", "Test run-up, maintenance run-up, typical test flight",
     "Procedures. The test run-up is part of each inspection; maintenance run-ups belong to storage."),
    ("05-50-05 §3.A, §3.G", "Wing service life; parts with limited service life",
     "Same as Chapter 4 (rows there)."),
]

COLUMNS = [
    ("Key", "key", 30), ("Group", "group", 26), ("Ch", "ch", 5), ("AMM reference", "ref", 28), ("ATA", "ata", 7),
    ("Item (AMM wording)", "item", 60), ("Limit as written", "limit", 48), ("Hours", "hours", 8),
    ("Months", "months", 8), ("Other", "other", 16), ("Tolerance", "tolerance", 14),
    ("Applies when", "applies", 34), ("S/N ranges", "sn", 14), ("Kind", "kind", 16), ("Page date / TR", "date", 16),
    ("AD/SB link", "links", 18), ("Remarks", "remarks", 70),
]


def assign_keys():
    """Every row's identity across revisions. Rows without a given key get one
    from chapter + ATA + the first words of the item. Once a seed is imported
    the keys must stay as they are: when a later revision rewords an item,
    pass key= with the old key so the row keeps its answers (else the import
    shows it as one row removed and one added)."""
    import re
    seen = set()
    for r in ROWS:
        k = r["key"]
        if not k:
            words = re.sub(r"[^A-Za-z0-9]+", " ", r["item"]).upper().split()
            k = f"{int(r['ch']):02d}-{r['ata']}-" + "-".join(words[:4])
        base, n = k, 2
        while k in seen:
            k, n = f"{base}-{n}", n + 1
        seen.add(k)
        r["key"] = k


def build(path):
    assign_keys()
    wb = openpyxl.Workbook()
    head = Font(bold=True, color="FFFFFF")
    fill = PatternFill("solid", fgColor="1F2A44")
    wrap = Alignment(wrap_text=True, vertical="top")

    ws = wb.active
    ws.title = "Library"
    ws.append([c[0] for c in COLUMNS])
    for r in ROWS:
        ws.append([r[k] for _, k, _ in COLUMNS])
    for i, (_, _, w) in enumerate(COLUMNS, 1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w
    for cell in ws[1]:
        cell.font, cell.fill = head, fill
    for line in ws.iter_rows(min_row=2):
        for cell in line:
            cell.alignment = wrap
    ws.freeze_panes = "F2"
    ws.auto_filter.ref = ws.dimensions

    wm = wb.create_sheet("Manual")
    for k, v in MANUAL.items():
        wm.append([k, v])
    wm.column_dimensions["A"].width = 20
    wm.column_dimensions["B"].width = 100
    for cell in wm["A"]:
        cell.font = Font(bold=True)

    wl = wb.create_sheet("Left out")
    wl.append(["AMM reference", "What", "Why"])
    for r in LEFT_OUT:
        wl.append(list(r))
    for col, w in zip("ABC", (26, 60, 80)):
        wl.column_dimensions[col].width = w
    for cell in wl[1]:
        cell.font, cell.fill = head, fill
    for line in wl.iter_rows(min_row=2):
        for cell in line:
            cell.alignment = wrap

    wb.save(path)


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "temp/tb9_amm_library.xlsx"
    build(out)
    from collections import Counter
    c = Counter(r["group"] for r in ROWS)
    print(out, len(ROWS), "rows")
    for g, n in c.items():
        print(f"  {n:3d}  {g}")
