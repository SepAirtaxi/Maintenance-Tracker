"""OY-CDJ — hangar checklist for the appliance lines on the review list.

The live review list of 08.12.2026 13:47 (26 lines) = EASA AD 2018-0030 (9,
left out on SEP's request) + 17 appliance lines with no matching appliance
registered. This sheet turns those 17 into five stops at the aircraft: what to
read off each label / data plate, where to write it, which photo to take, and
which lines each finding settles. Same look as the questions PDFs (qpdf.py).

Usage (from the repo root):
    python tools/adsb-seeding/hangar_oy_cdj_pdf.py temp/oy_cdj_hangar_checklist.pdf

Sources: the records' "Applies when" / corrective-action text (temp/
oy_cdj_equipment_import.xlsx), SEP's answers to the equipment questions
(altimeters 5934M-1 and 5934PD-1 fitted), AMS export of 07.12.2026.
"""
import os
import sys

from reportlab.lib.units import mm
from reportlab.platypus import KeepTogether, PageBreak, Spacer, Table, TableStyle

sys.dont_write_bytecode = True  # no __pycache__ next to the scripts
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from qpdf import (BOX, EB, FG, G_BG, G_EDGE, MUTED, RULE, WASH, Y_BG, Y_EDGE, P, answer_box, build, facts,  # noqa: E402
                  item, mono, table, tinted)

OUT = sys.argv[1]


def opts(*o):
    """Tick-box options in a form cell, e.g. opts("lift-lever", "rotary")."""
    return "&nbsp;&nbsp;".join(f'<font size="10">{BOX}</font>&nbsp;{x}' for x in o)


def form(header, rows, widths, row_h=13 * mm):
    """Write-in grid: small-caps header, then rows with a pre-printed first
    column (and optional pre-printed hints in other cells) and room to write."""
    data = [[EB(h, 6.2) for h in header]]
    for r in rows:
        data.append([P(c, "small") if c else "" for c in r])
    t = Table(data, colWidths=widths, rowHeights=[None] + [row_h] * len(rows), repeatRows=1)
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 1), (-1, -1), 0.4, RULE),
        ("LINEBELOW", (0, 0), (-1, 0), 0.8, FG),
        ("BACKGROUND", (0, 1), (0, -1), WASH),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
    ]))
    return t


def key(rows, widths=(70 * mm, None)):
    """'If you find … → it falls under …' table."""
    return table(["If you find", "Then"], rows, list(widths))


def photos(*shots):
    return P("<b>Photos:</b>&nbsp;&nbsp;" + "&nbsp;&nbsp;&nbsp;".join(
        f'<font size="10">{BOX}</font>&nbsp;{s}' for s in shots), "small")


# ── Cover ────────────────────────────────────────────────────────────────────
story = [
    EB("AD/SB Manager · OY-CDJ · hangar checklist", 7.5),
    P("OY-CDJ — what to look at on the aircraft", "title"),
    P(f"TB 9 Tampico Club · MSN {mono('1271')} · the 17 appliance lines on the review list of "
      f"{mono('08.12.2026 13:47')}", "meta"),
    Spacer(1, 10),
]

summary = Table([[[
    EB("How to use this sheet"),
    P("The 17 lines are all <b>appliances</b>: the app asks whether each one is fitted, because AMS doesn't list "
      "it. Every line is settled by reading a label or data plate. The sheet is in <b>five stops</b>, in "
      "walk-around order. At each stop, write what you read in the grid, tick the photos, and use the "
      "<b>“If you find → Then”</b> key to see which lines it settles."),
    Spacer(1, 4),
    P("<b>Photograph every label and plate</b>, front and back, even when nothing seems to apply. The photo is "
      "the evidence behind a “Not applicable” answer, and the answers get entered in the app afterwards."),
    Spacer(1, 4),
    P("Not on this sheet: EASA AD 2018-0030 (9 airframe lines), as agreed.", "small"),
]]], colWidths=[None])
summary.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, -1), G_BG),
    ("LINEBEFORE", (0, 0), (0, -1), 2, G_EDGE),
    ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
    ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
]))
story += [summary, Spacer(1, 12)]

overview = [
    ["1", "Cabin — all four seats", "Seat belts, harnesses and their buckles",
     "DGAC F-1984-073 · F-2002-104 (3.1)(3.2) · F-2002-105 (3.1)(3.2) · FAA 2024-26-02 · 2025-16-09 · "
     "EASA 2014-0279 · 2018-0195", "9", opts("")],
    ["2", "Instrument panel", "Altimeter nameplates (both)", "FAA 74-24-13 · 86-05-02 · 2017-04-06", "3", opts("")],
    ["3", "Behind the panel", "Rocker switches", "EASA 2006-0375 (1)(3)", "2", opts("")],
    ["4", "Cockpit · flight manual · engine bay", "Standby vacuum system (if any)", "FAA 2005-11-05 (e)(1)(e)(3)",
     "2", opts("")],
    ["5", "Engine bay (cowling off)", "Carburettor data plate", "FAA 98-01-06 (a)", "1", opts("")],
]
story += [
    EB("The five stops"),
    Spacer(1, 3),
    table(["Stop", "Where", "What you read", "Lines it settles", "Lines", "Done"], overview,
          [10 * mm, 34 * mm, 40 * mm, None, 11 * mm, 10 * mm]),
    Spacer(1, 12),
    tinted("Bring",
           "Torch · inspection mirror · phone camera · pen. The altimeter nameplates and the switch bodies are "
           "behind the panel; the carburettor plate needs the lower cowling off.", WASH, MUTED),
    PageBreak(),
]

# ── Stop 1: belts ────────────────────────────────────────────────────────────
belt_key = [
    [f"A lift-lever buckle stamped <b>343, 343M, 343AM, 343B, 343BM, 343C, 343CM or 343D</b> (Anjou Aéronautique "
     f"/ TRW Repa / L'Aiglon)",
     f"<b>F-2002-105</b> (3.1) buckle-spring check every 18 months, and (3.2) <b>life limit 120 months</b> from "
     f"the date on the belt label (60 months if operated by an air carrier). Note the date: an old belt may "
     f"already be past it."],
    ["A lift-lever buckle stamped <b>343-1</b>",
     "<b>F-2002-104</b> (3.1) and (3.2), the same 18-month check and life limit."],
    ["A <b>343, 343A, 343B or 343C</b> buckle (Securaiglon / L'Aiglon) made <b>before 1982</b> with <b>no “M”</b> "
     "punched after the model. Model and year are on the back of the buckle body.",
     "<b>F-1984-073</b>: modification per TRW SB No. 1. 343D and 343-1 are not affected."],
    [f"A <b>Pacific Scientific</b> rotary buckle P/N {mono('1111430')} or {mono('1111475')}: <b>plastic</b>, made "
     f"on or before {mono('31.05.2007')} or date unreadable, <b>no blue logo</b> on the centre button",
     "<b>FAA 2024-26-02</b>: handle crack check and vane thickness."],
    [f"A <b>Pacific Scientific</b> rotary buckle P/N {mono('1111475')} (any dash) or {mono('1111548-01')} made "
     f"<b>Jan 2012 – Apr 2013</b> or date unreadable",
     "<b>FAA 2025-16-09</b>: inspection of the four buckle screws."],
    [f"An <b>Anjou / Romtex model 358</b> torso restraint (P/N {mono('358…')}, rotary buckle)",
     f"<b>EASA 2018-0195</b> if its S/N is {mono('738 – 1619')}. <b>EASA 2014-0279</b> if the buckle "
     f"sub-assembly label's P/N and S/N are in SB 358SB-14-101 (I check the list against your photo)."],
    ["<b>None of the above</b> on any seat", "All 9 belt lines: <b>Not applicable, not fitted</b>."],
]
seats = []
for s in ["Pilot", "Co-pilot", "Rear L/H", "Rear R/H"]:
    for part in ["lap belt", "shoulder harness"]:
        seats.append([f"<b>{s}</b><br/>{part}", "", "", "", "", opts("lift-lever", "rotary"), opts("")])
seats.append(["<b>Other</b><br/>(extension …)", "", "", "", "", opts("lift-lever", "rotary"), opts("")])

rotary = [[f"<b>{s}</b>", "", "", "", opts("plastic", "metal"), opts("yes", "no"), "", opts("")]
          for s in ["", "", "", ""]]

story.append(item(1, "Seat belts, harnesses and buckles — all four seats",
                  "Stop 1 · cabin · 9 lines", [
    facts([
        ("Look for", "On each strap: the <b>label</b> (maker, P/N, S/N, date of manufacture, often week/year). On each "
                     "buckle: the <b>marking stamped on the buckle body</b>, front and back (type, model letter, "
                     "an “M” punch, year)."),
        ("AMS", "Four belt rows (pilot, co-pilot, rear L/H, rear R/H), with no make or part number."),
    ]),
    key(belt_key),
]))
story += [
    EB("Straps — one row per strap"),
    Spacer(1, 3),
    form(["Seat · strap", "Maker", "P/N", "S/N", "Made", "Buckle · stamped marking", "Photo"],
         seats, [24 * mm, 25 * mm, 28 * mm, 23 * mm, 16 * mm, None, 12 * mm], row_h=12 * mm),
    Spacer(1, 10),
    KeepTogether([
        EB("Rotary buckles only — skip if every buckle is lift-lever"),
        Spacer(1, 3),
        form(["Seat", "Buckle maker", "Buckle P/N", "Made", "Body", "Blue logo", "358 label P/N · S/N", "Photo"],
             rotary, [18 * mm, 24 * mm, 24 * mm, 16 * mm, 25 * mm, 21 * mm, None, 12 * mm], row_h=11 * mm),
        P("Blue logo = on the centre button. 358 label = the buckle sub-assembly label on a model 358 harness.",
          "small"),
        Spacer(1, 6),
        photos("each strap label", "each buckle front", "each buckle back"),
        Spacer(1, 14),
    ]),
]

# ── Stop 2: altimeters ───────────────────────────────────────────────────────
alt_key = [
    [f"P/N <b>5934…</b> with S/N <b>{mono('70000 – 102000')}</b>, <b>{mono('A1 – A9999')}</b>, "
     f"<b>{mono('B1 – B9999')}</b> or <b>{mono('C1 – C2860')}</b> (a 5932 would be {mono('47851 – 69000')})",
     "<b>FAA 74-24-13</b> applies, unless the unit was modified per United Instruments SB No. 1, which is marked by "
     "a <b>¼-inch white dot</b> by the nameplate."],
    [f"A <b>non-encoding</b> 5934-series made after {mono('01.02.1985')} with S/N <b>{mono('6C461 – 2D869')}</b>",
     "<b>FAA 86-05-02</b>: knob / pointer synchronisation test."],
    [f"A 5934-series made <b>Jan 2015 – Feb 2016</b>",
     "<b>FAA 2017-04-06</b> if its S/N is in UI SB No. 13 (I check it). Corrected units carry a <b>yellow dot</b> "
     "left of the nameplate and an <b>“M”</b> after “ALTIMETER”."],
    ["S/N outside every range above, on both", "All 3 lines: <b>Not applicable, S/N outside range</b>."],
]
alts = [
    [f"<b>Altimeter 1</b><br/>expected<br/>{mono('5934M-1')}", "", "", "", "", opts("yes", "no"),
     opts("yes", "no"), opts("yes", "no"), opts("")],
    [f"<b>Altimeter 2</b><br/>expected<br/>{mono('5934PD-1')}", "", "", "", "", opts("yes", "no"),
     opts("yes", "no"), opts("yes", "no"), opts("")],
]
story.append(item(2, "Altimeters — both nameplates", "Stop 2 · instrument panel · 3 lines", [
    facts([
        ("Look for", "The United Instruments <b>nameplate</b> on each altimeter's case (P/N, S/N, date if shown), "
                     "and any coloured dot or extra stamp next to it. You'll likely need a mirror and torch "
                     "behind the panel."),
        ("Known", f"You found <b>5934M-1</b> and <b>5934PD-1</b> fitted (equipment questions, item 6). Only the "
                  f"S/Ns are missing."),
    ]),
    key(alt_key),
    form(["Unit", "Maker", "P/N as read", "S/N", "Made", "White dot", "Yellow + M", "Encoding", "Photo"],
         alts, [24 * mm, 19 * mm, 22 * mm, None, 15 * mm, 20 * mm, 20 * mm, 20 * mm, 12 * mm], row_h=13 * mm),
    Spacer(1, 2),
    P("White dot = ¼-inch white dot by the nameplate. Yellow + M = yellow dot left of the nameplate and an “M” after "
      "“ALTIMETER”. Encoding = has an encoder output (altitude reporting).", "small"),
    P("Afterwards, register both altimeters as appliances in the app (P/N and S/N). The app then checks the S/N "
      "ranges itself and moves the lines onto each altimeter.", "small"),
]))

# ── Stop 3: rocker switches ──────────────────────────────────────────────────
story.append(item(3, "Rocker switches — Carling TA201", "Stop 3 · behind the panel · 2 lines", [
    facts([
        ("Look for", f"<b>“CARLING”</b> and P/N <b>{mono('TA201-xx-x')}</b> moulded or printed on the switch bodies. "
                     f"The same switch is also sold as Piper {mono('47664-07')}, Grumman {mono('TB201-TB-W')} / "
                     f"{mono('B206')} and Cessna {mono('S 1824-1')} / {mono('S 2160-1')}."),
        ("Don't confuse", f"The USB charging port in AMS is a True Blue Power <b>TA202</b> (P/N {mono('6430202-15')}). "
                          "That is a charger, not a Carling switch."),
    ]),
    key([
        ["Any Carling TA201 (or one of the other P/Ns)",
         "<b>EASA 2006-0375 (1)</b>: look at the rear terminals for overheating every 12 months. <b>(3)</b>: "
         "replace any switch showing overheating before the next flight. While you're behind the panel, note what "
         "you see at the terminals."],
        ["No Carling TA201 anywhere", "Both lines: <b>Not applicable, not fitted</b>."],
    ]),
    answer_box(["No Carling TA201 switches found",
                "Carling TA201 on: ______________________________ (circuits)  P/N ______________",
                "Rear terminals:  " + opts("no sign of heat", "discoloured / melted on: ______________")], lines=0),
    photos("switch bodies with markings", "rear terminals (if Carling)"),
]))

# ── Stop 4: standby vacuum ───────────────────────────────────────────────────
story.append(item(4, "Standby vacuum system — Precise Flight SVS", "Stop 4 · cockpit, flight manual, engine bay · 2 lines", [
    facts([
        ("Look for", "<b>Cockpit:</b> a standby-vacuum control knob or handle and its placard. "
                     "<b>Flight manual:</b> a Precise Flight standby vacuum supplement (“Manual Valve Standby Vacuum "
                     "System”). <b>Engine bay:</b> an extra line from the intake manifold into the instrument vacuum "
                     "system, through a valve."),
        ("AMS", "Not listed. Only the engine-driven Rapco vacuum pump is in the component list."),
    ]),
    key([
        ["A Precise Flight <b>SVS I or SVS IA</b>",
         "<b>FAA 2005-11-05 (e)(1)</b>: AFM supplement and placards. <b>(e)(3)</b>: upgrade to the Model VI."],
        ["A <b>Model VI</b> SVS", "The upgrade has been done. Check the paperwork for both lines."],
        ["No standby vacuum system", "Both lines: <b>Not applicable, not fitted</b> (the expected result)."],
    ]),
    answer_box(["No standby vacuum system", "Fitted — model ____________  AFM supplement in the manual:  "
                + opts("yes", "no")], lines=0),
    photos("cockpit control / placard (if any)", "AFM supplement (if any)"),
]))

# ── Stop 5: carburettor ──────────────────────────────────────────────────────
story.append(item(5, "Carburettor data plate", "Stop 5 · engine bay, lower cowling off · 1 line", [
    facts([
        ("Look for", "The <b>data plate</b> on the carburettor body: maker, plate colour, P/N, S/N, and whether a "
                     "<b>“V”</b> is stamped on it."),
        ("AMS", f"MA-4SPA P/N <b>{mono('10-5217')}</b> S/N <b>{mono('BL2415632')}</b>, overhauled "
                f"{mono('05.09.2025')}. AMS <b>also</b> lists a carburettor P/N {mono('10-5135')} S/N "
                f"{mono('DC32009')} (Lycoming SB 582A was signed off against that one). Write down the plate as you "
                f"find it, to settle which one is fitted."),
    ]),
    key([
        [f"A <b>“V”</b> stamped on the plate, or a <b>black, yellow or blue Precision Airmotive</b> plate, or a "
         f"<b>black Facet</b> plate with S/N starting {mono('750')}",
         "One-piece venturi: <b>FAA 98-01-06 (a)</b> needs no repeat checks (proposed in the questions PDF: "
         "Complied)."],
        ["Anything else", "Two-piece venturi: the check at every annual / 100 h applies (Active in AMP, a task to add "
                          "to AMS)."],
    ]),
    form(["Maker on plate", "Plate colour", "“V” stamped", "P/N", "S/N", "Photo"],
         [["", opts("black", "yellow", "blue") + "<br/>" + opts("other: ______"), opts("yes", "no"), "", "",
           opts("")]],
         [30 * mm, 42 * mm, 22 * mm, 30 * mm, None, 12 * mm], row_h=15 * mm),
]))

# ── While you're there ───────────────────────────────────────────────────────
story.append(item(6, "While you're there — not on the review list", "Optional · 2 answers still to redo", [
    P("Two older answers belong to units that have since been replaced (equipment questions, items 7 and 8). A quick "
      "look backs up the new answer “Not applicable, not fitted”:", "small"),
    answer_box([f"No fixed ELT. ResQLink 400 PLB P/N {mono('2921')} S/N {mono('4557962')} on board "
                f"(EASA AD 2019-0235)",
                f"Transponder is a Garmin GTX 335, P/N {mono('010-01214-01')} S/N {mono('3EE020029')} "
                f"(FAA AD 2005-01-19)"], lines=0),
]))

build(OUT, story, footer="OY-CDJ · hangar checklist · 17 appliance lines from the review list of 08.12.2026 13:47",
      title="OY-CDJ — hangar checklist (AD/SB appliances)")
print("written", OUT)
