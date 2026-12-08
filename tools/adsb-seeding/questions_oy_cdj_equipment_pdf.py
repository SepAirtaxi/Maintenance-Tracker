"""OY-CDJ — equipment sweep (engine, prop, appliances): the points SEP has to
settle before the new records and answers are loaded.

Usage (from the repo root):
    python tools/adsb-seeding/questions_oy_cdj_equipment_pdf.py temp/oy_cdj_equipment_questions.pdf

Sources (looked up 2026-12-08): EASA AD tool — searched by type (Lycoming
O-320-D2A, Sensenich 74DM6, Daher TB) and by keyword for every item on AMS's
component list; Federal Register (FAA ADs from 1994) by maker; AMS export of
07.12.2026 for what's fitted. FAA ADs before ~1992 aren't on either: those
come from SEP's DRS export (next step).
"""
import os
import sys

from reportlab.lib.units import mm
from reportlab.platypus import Spacer, Table, TableStyle

sys.dont_write_bytecode = True  # no __pycache__ next to the scripts
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from qpdf import (EB, G_BG, G_EDGE, R_BG, R_EDGE, P, answer_box, build, facts, item, load_box, mono,  # noqa: E402
                  table, tinted)

OUT = sys.argv[1]
story = [
    EB("AD/SB Manager · OY-CDJ · engine, propeller and equipment", 7.5),
    P("OY-CDJ — equipment ADs: questions before loading", "title"),
    P(f"TB 9 Tampico Club · MSN {mono('1271')} · engine O-320-D2A S/N {mono('L-14697-39A')} · prop Sensenich "
      f"74DM6S8-0-54 S/N {mono('A55854')} · fitted equipment from the AMS export of {mono('07.12.2026')}", "meta"),
    Spacer(1, 10),
]

summary = Table([[[
    EB("What I checked"),
    P("Every AD EASA lists against the O-320-D2A, the Sensenich 74DM6 and the TB, plus a search by maker and by kind "
      "of part for everything on OY-CDJ's AMS component list (carburettor, magnetos, pumps, alternator, starter, "
      "filters, avionics, instruments, ELT, extinguisher, belts, life vests, battery, lights, brakes). FAA ADs from "
      "1994 on were cross-checked in the Federal Register."),
    Spacer(1, 4),
    P("<b>Result:</b> the airframe holds everything EASA lists for the TB, and every FAA TB AD since 1994. For the "
      "engine and equipment, <b>8 ADs</b> are new; whether they apply "
      "depends on what's fitted, and AMS doesn't say. Two answers already in the library (items 7 and 8) belong to "
      "units that have since been replaced. Items left out after checking are listed on the last page."),
    Spacer(1, 4),
    P("Tick and write on the sheet, or reply in chat with item numbers — e.g. "
      "<i>“1: no cylinders changed · 3: black Precision plate · rest OK”</i>. <b>Nothing goes into the app until "
      "you've answered.</b>", "small"),
]]], colWidths=[None])
summary.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, -1), G_BG),
    ("LINEBEFORE", (0, 0), (0, -1), 2, G_EDGE),
    ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
    ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
]))
story += [summary, Spacer(1, 12)]

story.append(item(1, "New piston-pin AD — check this one first", "FAA AD 2026-22-13 · Lycoming MSB 667A", [
    tinted("Time-critical if it applies",
           f"Effective <b>{mono('24.11.2026')}</b>. Engines with affected pins need an oil change and a filter / screen "
           "check for metal <b>within 5 hours</b> after that date (unless the pins already have 150 h or more — "
           "different steps then), and the pins replaced at the next cylinder removal or overhaul.", R_BG, R_EDGE),
    facts([
        ("The AD", f"O-320-D2A (and most other Lycomings) with piston pins P/N {mono('LW-13445')} made between "
                   f"{mono('07.01.2021')} and {mono('15.12.2025')}, or of unknown date. Pins fitted before "
                   f"{mono('07.01.2021')} are outside it. It replaces FAA AD 2026-17-10, which didn't cover the O-320."),
        ("AMS", f"Engine overhauled {mono('31.10.2017')} (TTAF {mono('7967')}), {mono('2073')} h since. AMS doesn't "
                "show cylinder or piston changes."),
    ]),
    load_box(f"<b>Not applicable</b> — pins fitted at the {mono('2017')} overhaul, before {mono('07.01.2021')} — "
             "provided no piston or cylinder has been changed since January 2021."),
    answer_box(["No piston / cylinder changed since 07.01.2021 → Not applicable",
                "Changed on ____________ (cyl. no. ____) — pin P/N ____________ made ____________"], lines=0),
]))

story.append(item(2, "Crankshafts repaired by one US shop in 1995–97", "FAA AD 98-17-11", [
    facts([
        ("The AD", f"Lycoming and Continental engines whose crankshaft was removed and repaired between "
                   f"{mono('01.02.1995')} and {mono('31.12.1997')} by Nelson Balancing Service (Bedford, MA, USA): "
                   "inspect or replace the crankshaft. If the shop can't be determined, the AD applies."),
        ("AMS", f"Not listed. Engine S/N {mono('L-14697-39A')}, {mono('10 399')} h since new — overhauls before "
                f"{mono('2017')} aren't in the export."),
    ]),
    load_box("<b>Not applicable</b> — crankshaft not repaired by Nelson Balancing Service, per the engine logbook."),
    answer_box(["Logbook confirms: no crankshaft repair 1995–97, or not by Nelson → Not applicable",
                "Crankshaft repaired 1995–97 by: ____________"], lines=0),
]))

story.append(item(3, "Carburettor venturi", "FAA AD 98-01-06 · Precision SB MSA-2", [
    facts([
        ("The AD", "MA-4SPA (and MA-3) carburettors: find out whether a two-piece venturi is fitted. If it is, check it "
                   "at every annual / 100 h; a one-piece venturi ends that. One-piece is shown by a <b>“V”</b> stamped "
                   "on the data plate, a <b>black, yellow or blue Precision Airmotive</b> plate, or a black Facet plate "
                   f"with S/N starting {mono('750')}."),
        ("AMS", f"Not listed. Fitted: MA-4SPA P/N {mono('10-5217')} S/N {mono('BL2415632')}, overhauled "
                f"{mono('05.09.2025')}."),
    ]),
    load_box("One-piece → <b>Complied</b> (nothing more to do). Two-piece → <b>Active in AMP</b> — a check at each "
             "annual / 100 h needs adding to AMS."),
    answer_box(["One-piece venturi — data plate: ____________", "Two-piece venturi"], lines=0),
]))

story.append(item(4, "Seat belts — French type 343 buckles", "DGAC ADs F-2002-105 R2 · F-2002-104 R2 · F-1984-073", [
    facts([
        ("The ADs", "All type <b>343</b> and <b>343-1</b> lap belts, extensions and harness buckles made by Anjou "
                    "Aéronautique (earlier TRW Repa, L'Aiglon / Securaiglon): check the buckle spring every 18 months, "
                    "and a life of 120 months from manufacture (60 months if the aircraft is operated by an air "
                    "carrier). F-1984-073: a modification of Securaiglon type 343 buckles. The marking is stamped "
                    "on the buckle (“TYPE 343”, 343M, 343B …, or “TYPE 343-1”)."),
        ("AMS", "Four belt rows (pilot, co-pilot, rear L/R), no make or part number."),
    ]),
    load_box("The three ADs as new records for all TBs. OY-CDJ's answers as you find them — Not applicable if no "
             "buckle says type 343; otherwise Active in AMP (18-month check + life limit)."),
    answer_box(["No type 343 / 343-1 — belt make: ____________",
                "Type 343 / 343-1 on seats: ____________  (date on label: ________)"], lines=0),
]))

story.append(item(5, "Carling rocker switches", "EASA AD 2006-0375", [
    facts([
        ("The AD", f"Carling rocker switches P/N {mono('TA201-xx-x')} (all versions; also sold as Piper 47664-07, "
                   "Grumman TB201-TB-W / B206, Cessna S 1824-1 / S 2160-1), on any aircraft: repeated inspection, "
                   "and replacement where they carry heavy loads (strobe, pitot heat)."),
        ("AMS", "Not listed; the switch panel isn't in the component list."),
    ]),
    load_box("A new record for all aircraft; OY-CDJ's answer as you find it."),
    answer_box(["No Carling TA201 switches → Not applicable",
                "Fitted on circuits: ____________"], lines=0),
]))

story.append(item(6, "Which altimeter is fitted?", "FAA ADs 74-24-13 · 86-05-02 · 2017-04-06", [
    facts([
        ("The ADs", "United Instruments altimeters P/N 5932 / 5934 in certain S/N ranges (1974 and 1986), and 5934s "
                    f"made {mono('01.2015')}–{mono('02.2016')} (2017)."),
        ("AMS", "No altimeter in the component list (the airspeed indicator is United Instruments 8100)."),
    ]),
    load_box("Only if a United Instruments 5932 / 5934 is fitted: the ADs it falls under, with OY-CDJ's answers. "
             "Otherwise nothing."),
    answer_box(["Altimeter make ____________  P/N ____________  S/N ____________"], lines=0),
]))

story.append(item(7, "ELT replaced by a personal locator beacon?", "EASA AD 2019-0235 (ACR C406 / G406 ELTs)", [
    facts([
        ("AMS", f"“ELT” P/N {mono('2921')} S/N {mono('4557962')}, fitted {mono('03.08.2022')}. P/N 2921 is the "
                "<b>ACR ResQLink 400 personal locator beacon</b> (PLB-400), not a fixed ELT. The AD is recorded as "
                f"accomplished {mono('29.10.2019')} — on the unit fitted then."),
        ("Library", f"OY-CDJ: Complied {mono('29.10.2019')} (from AMS)."),
    ]),
    load_box("If the fixed ELT is gone: a new answer <b>Not applicable — not fitted</b> (PLB since "
             f"{mono('03.08.2022')}); the 2019 answer stays in its history. AMS's ELT row could be renamed."),
    answer_box(["Fixed ELT removed, PLB carried instead", "Fixed ELT still fitted — make / model: ____________"],
               lines=0),
]))

story.append(item(8, "Transponder changed in 2018", "FAA AD 2005-01-19 (Garmin GTX 33 / 330 software)", [
    facts([
        ("AMS", f"Garmin kit {mono('010-01214-01')} = <b>GTX 335</b>, fitted {mono('21.12.2018')}. The AD is recorded "
                f"as accomplished {mono('11.05.2010')} (2010 take-on) — on the earlier transponder. No AD covers the "
                "GTX 335."),
    ]),
    load_box(f"A new answer <b>Not applicable — not fitted</b> (GTX 335 since {mono('21.12.2018')}); the 2010 answer "
             "stays in its history."),
    answer_box(["OK", "Instead:"], lines=0),
]))

left_out = [
    ["FAA 2002-12-07", "Oil filter converter plate", "O-320-H engines only"],
    ["FAA 2022-16-03", "Continental S-1200 magneto bearings", "O-320-D2A not listed; Slick magnetos fitted"],
    ["FAA 2003-14-03", "Romec rotary fuel pumps", "Fuel-injected engines only"],
    ["FAA 2026-17-10", "Piston pins (first issue)", "Didn't cover the O-320; replaced by item 1"],
    ["FAA 2002-26-03", "Brackett air filter", f"P/N BA-2410 only — {mono('BA-6108')} fitted"],
    ["EASA 2026-0044", "Kannad 406 AF-Compact ELT", "Not fitted"],
    ["EASA 2021-0185 R2 · FAA 2003-26-14", "HAFEX / Kidde extinguishers", "H3R A344T (Halon 1211) fitted"],
    ["FAA 2005-11-05", "Precise Flight standby vacuum", "Not in AMS — tell me if one is fitted"],
    ["FAA 2024-14-03", "Garmin GFC 500 autopilot", "TB 20 / 21 — for those tails"],
    ["Other belt makers", "Schroth, Pacific Scientific, Romtex 358 …", "Depends on item 4"],
]
story.append(item(9, "Checked and left out", "For the record — nothing to answer", [
    table(["AD", "Subject", "Why not OY-CDJ"], left_out, [44 * mm, 52 * mm, None]),
    P("Nothing new from about 1992 on for the Sensenich prop, magnetos, GNS 430, GTX 335, KN 62A, instruments, "
      "alternator, starter, vacuum pump, battery, strobe, brakes, tyres or life vests beyond what's already in the "
      "library. Older FAA ADs aren't on EASA's site — they come from the FAA list you're exporting.", "small"),
]))

build(OUT, story, footer="OY-CDJ · equipment ADs — questions before loading · prepared 08.12.2026",
      title="OY-CDJ — equipment ADs: questions before loading")
print("written", OUT)
