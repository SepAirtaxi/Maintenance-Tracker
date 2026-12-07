"""Build OY-CDJ's AD/SB import workbook (Records + Answers + AMS rows).

Usage (from the repo root):
    python tools/adsb-seeding/build_oy_cdj.py temp/oy_cdj_compliance_record.xlsx
        tools/adsb-seeding/socata_index.json temp/oy_cdj_import.xlsx [--include-held]

Sources: the AMS export (what AMS tracks for OY-CDJ — taken as the truth,
SEP 2026-12-07), the Daher/Socata TB service-bulletin index (mytbm.aero,
parsed by parse_socata.py), and AD details read from EASA's AD tool / AD PDFs
/ secondary sources (curated below). Answers SEP still has to confirm carry a
`hold` (the question number in the questions PDF) and are left out unless
--include-held is given. See README.md.
"""
import datetime
import json
import re
import sys
sys.stdout.reconfigure(encoding="utf-8")

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

AMS, INDEX, OUT = sys.argv[1], sys.argv[2], sys.argv[3]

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

LYC5 = ["O-320", "O-360", "IO-360", "O-540", "IO-540"]  # fleet Lycoming families
O320_NOTE = "Affected types: only O-320 entered (OY-CDJ's engine). The AD covers more Lycoming models — the import widens it when the next aircraft's sheet names them."

records = []


def rec(**kw):
    r = {k: "" for k, _, _ in COLS}
    r.update(kw)
    for k in ("affectedTypes", "conditions", "serialRanges", "part_of", "callsUp", "terminates", "supersedes", "related"):
        if isinstance(r[k], list):
            r[k] = "\n".join(r[k])
    r.setdefault("status", "")
    records.append(r)
    return r


def key(kind, source, number, part=""):
    return " ".join(x for x in (kind, source, number, part) if x)


def sbkey(issuer, number):
    return key("SB", issuer, number)


# ── AMS export ───────────────────────────────────────────────────────────
ws = openpyxl.load_workbook(AMS).worksheets[0]
ams = []
for i, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
    if not str(r[0]).startswith("AD/SB"):
        continue
    clean = lambda v: re.sub(r'^="(.*)"$', r"\1", str(v)).strip() if v is not None else ""
    ams.append({"row": i, "name": clean(r[1]), "type": r[0], "sn": clean(r[9]), "wr": clean(r[44]),
                "h": clean(r[11]), "m": clean(r[17]), "c": clean(r[25]),
                "date": clean(r[18])[:10], "ttaf": clean(r[12])})
ams_used = set()


def ams_note(*rows):
    hits = [a for a in ams if a["row"] in rows]
    for a in hits:
        ams_used.add(a["row"])
    return "; ".join(f"AMS row {a['row']}: '{a['name']}'" for a in hits)


def ams_find(pattern):
    return [a["row"] for a in ams if re.search(pattern, a["name"])]


# ── Daher SB index ───────────────────────────────────────────────────────
idx = [r for r in json.load(open(INDEX, encoding="utf-8")) if r["ref"].startswith("BS")]


def tidy_title(t):
    t = t.strip()
    if t.isupper():
        t = t.capitalize()
    t = re.sub(r"\btb ?(\d+)", lambda m: "TB " + m.group(1), t, flags=re.I)
    t = t.replace("Fronts seats", "Front seats").replace("actuatorcheck", "actuator check")
    return t[0].upper() + t[1:]


sb_by_core = {}
for r in idx:
    m = re.fullmatch(r"BS(10-\d{3}-\d{2})(?:-R(\d+))?", r["ref"])
    num, rev = m.group(1), (f"R{int(m.group(2))}" if m.group(2) else "")
    core = num[:6]  # 10-081
    sb_by_core[core] = {**r, "number": num, "rev": rev, "core": core, "title": tidy_title(r["title"])}

# AMS Daher SB rows by core number
ams_sb = {}
for a in ams:
    m = re.match(r"SB (10-\d{3})(?:-\d{2})?(?:\s*(?:R|rev\s*)(\d+))?", a["name"])
    if m:
        ams_sb.setdefault(m.group(1), []).append(a)

SB_RECUR = {"10-058", "10-081", "10-142", "10-152"}
TERMINATES = {"10-140": ["AD DGAC F-2003-368 (3.1)", "AD DGAC F-2003-368 (3.2)"]}

for core, s in sorted(sb_by_core.items()):
    notes = []
    hits = ams_sb.get(core, [])
    if hits:
        notes.append(ams_note(*[h["row"] for h in hits]))
        for h in hits:
            m = re.search(r"(?:R|rev\s*)(\d+)", h["name"][9:])
            ams_rev = f"R{int(m.group(1))}" if m else ""
            if "Last rev" in h["name"]:
                notes.append(f"AMS names no revision; the Daher index lists {s['rev'] or 'the original issue'}.")
            elif ams_rev != s["rev"]:
                notes.append(f"AMS has {ams_rev or 'no revision'}, the Daher index {s['rev'] or 'the original issue'}.")
        if any(h["type"].endswith("Recur") for h in hits):
            ivs = sorted({" / ".join(x for x in (h['h'] and h['h'] + ' h', h['m'] and h['m'] != '0' and h['m'] + ' mth', h['c'] and h['c'] + ' ldg') if x) for h in hits if h["type"].endswith("Recur")})
            notes.append("AMS runs it as a repeat task: " + "; ".join(ivs) + ".")
    else:
        notes.append("Not in the AMS list.")
    if "TB 9" not in s["models"]:
        notes.append("Not for the TB 9 — reaches no OY-CDJ line.")
    remarks = [f"Issued {s['date']} (Daher SB index)."]
    faa = s["ad_faa"].strip()
    if faa and faa.upper() not in ("N/A", "NA"):
        remarks.append(f"FAA counterpart: AD {faa}.")
    rec(kind="SB", issuer="Daher", number=s["number"], revision=s["rev"],
        actionType="repetitive" if core in SB_RECUR else "one-time",
        subject=s["title"], ata=s["number"][-2:], status="In force", category="Airframe",
        affectedTypes=s["models"], url=s["link"], remarks=" ".join(remarks),
        terminates=TERMINATES.get(core, []),
        review=" ".join(notes) + (" Action type from AMS (repeat / once), not from the SB." if hits else ""))
    s["key"] = sbkey("Daher", s["number"])

SB = {c: s["key"] for c, s in sb_by_core.items()}

# ── EASA AD details read from the AD tool / PDFs (2026-12-07) ────────────
EA = "https://ad.easa.europa.eu/ad/"

# 2018-0030R1 — wing front attachments (supersedes DGAC 94-264(A) R1)
g18 = dict(kind="AD", authority="EASA", number="2018-0030", revision="R1",
           subject="Wings – wing front attachments – inspection / modification / replacement",
           ata="57", issueDate="2018-06-04", effectiveDate="2018-06-04", status="In force",
           category="Airframe", affectedTypes=["TB 9", "TB 10", "TB 200"], url=EA + "2018-0030R1",
           applicabilityText="SOCATA TB 9, TB 10 and TB 200 aeroplanes, all MSN. Group 1: TB 9 all MSN; TB 10 MSN 001–803, 805, 806, 809–815, 820–822. Group 2: other TB 10 MSN up to 2229, and TB 200 all MSN.")
K18 = lambda p: key("AD", "EASA", "2018-0030", p)
rev18 = ams_note(84) + "; also " + ams_note(218, 219) + " (SB 10-081 repeat tasks, 4000 h/6000 ldg and 8000 h/12000 ldg)."
parts18 = [
    ("(1)", "repetitive", "Initial per the AD's Table 1; then every 2 000 FH or 3 000 LDG, whichever first",
     "Inspect the wing front attachments on wing side (aircraft without kit OPT109110XX) per SB 10-081-57 rev. 3.",
     ["Kit OPT109110XX not embodied (wing side)"]),
    ("(2)", "on-findings", "Before next flight", "Crack found in (1): reinforce the wing-side front attachment (kit OPT10911002) per the SB at rev. 3.", []),
    ("(3)", "terminating", "Before 8 000 FH or 12 000 LDG since first flight, or within 50 FH / 75 LDG after 14 Feb 2018, whichever later",
     "Reinforce the wing-side front attachment (kit OPT10911002) per the SB at rev. 3 — ends (1).", ["Kit OPT109110XX not embodied (wing side)"]),
    ("(4)", "repetitive", "Within 4 000 FH or 6 000 LDG after kit embodiment (or 50 FH / 75 LDG after 14 Feb 2018, whichever later); then every 2 000 FH or 3 000 LDG",
     "Inspect the reinforced wing-side front attachment (kit OPT109110XX embodied) per the SB at rev. 3. (5): replacing the kit with OPT10911002 every 4 000 FH / 6 000 LDG is an accepted alternative.",
     ["Kit OPT109110XX embodied (wing side)"]),
    ("(6)", "on-findings", "Before next flight", "Crack found in (4): replace the reinforced wing-side front attachment per the SB at rev. 3.", []),
    ("(9)", "repetitive", "Initial per the AD's Table 4; then every 2 000 FH or 3 000 LDG",
     "Group 1: inspect the wing front attachments on fuselage side per the SB.", ["Group 1 aeroplane (TB 9 all MSN; TB 10 MSN as listed)"]),
    ("(10)", "on-findings", "Before next flight", "Crack found in (9): corrective action per the SB.", ["Group 1 aeroplane"]),
    ("(11)", "one-time", "TB 9 MSN 400–412 and 414–2229: before 8 000 FH or 12 000 LDG since first flight (MSN 1–399 and 413 without kit OPT10908100: 4 000 FH / 6 000 LDG)",
     "Group 1: reinforce the fuselage-side front attachment per the SB (unless done under (10)).", ["Group 1 aeroplane"]),
    ("(12)", "repetitive", "Within 8 000 FH or 12 000 LDG after (10)/(11); then every 8 000 FH or 12 000 LDG",
     "Group 1: replace the reinforced fuselage-side front attachment per the SB.", ["Group 1 aeroplane"]),
]
for p, at, tm, sm, cond in parts18:
    rec(**g18, part=p, actionType=at, timing=tm, summary=sm, conditions=cond,
        callsUp=[SB["10-081"]], part_of=[] if p == "(1)" else [K18("(1)")],
        terminates=[K18("(1)")] if p == "(3)" else [],
        supersedes=["AD DGAC F-1994-264"] if p == "(1)" else [],
        review=(rev18 if p == "(1)" else "Part of EASA AD 2018-0030 R1 (read from the AD PDF)."))

# F-1994-264 R1 — superseded by 2018-0030
rec(kind="AD", authority="DGAC", number="F-1994-264", revision="R1", actionType="repetitive",
    subject="Wing front attachments", ata="57", effectiveDate="1994-12-17", issueDate="1996-10-09",
    status="Superseded", category="Airframe", affectedTypes=["TB 9", "TB 10"], url=EA + "F-1994-264R1",
    remarks="Superseded by EASA AD 2018-0030.", callsUp=[SB["10-081"]],
    review=ams_note(112) + " AMS's reference 'AD 20018-0030' is a typo for 2018-0030. Subject from the SB title (EASA's page shows none).")

# 2015-0130 — horizontal stabilizer spar
g15 = dict(kind="AD", authority="EASA", number="2015-0130", subject="Stabilizers – horizontal stabilizer spar – inspection",
           ata="55", issueDate="2015-07-07", effectiveDate="2015-07-21", status="In force", category="Airframe",
           affectedTypes=["TB 9", "TB 10", "TB 20", "TB 21", "TB 200"], url=EA + "2015-0130",
           applicabilityText="SOCATA TB 9, TB 10, TB 20, TB 21 and TB 200 aeroplanes, all manufacturer serial numbers.")
K15 = lambda p: key("AD", "EASA", "2015-0130", p)
rec(**g15, part="(1)", actionType="repetitive", timing="Within 13 months after 21 Jul 2015; then every 72 months",
    summary="Special detailed inspection of the HS spar per SOCATA SB 10-152-55 Rev 1.",
    remarks="Posted for consultation as PAD 15-068.", callsUp=[SB["10-152"]],
    review=ams_note(109) + "; " + ams_note(276) + " (72-month repeat); " + ams_note(137) + " — PAD dropped (it is this AD's proposal).")
rec(**g15, part="(2)", actionType="on-findings", timing="After each inspection under (1)",
    summary="No discrepancy found in (1): protect the HS spar per SB 10-152-55 Rev 1.", part_of=[K15("(1)")], callsUp=[SB["10-152"]],
    review="Part of EASA AD 2015-0130 (read from the AD PDF).")
rec(**g15, part="(3)", actionType="on-findings", timing="Before next flight",
    summary="Discrepancy found in (1): corrective action per SB 10-152-55 Rev 1. Does not end the repeat inspections.",
    part_of=[K15("(1)")], callsUp=[SB["10-152"]], review="Part of EASA AD 2015-0130 (read from the AD PDF).")

# 2007-0101 — cabin door hooks
g07 = dict(kind="AD", authority="EASA", number="2007-0101", subject="Doors – cabin access door hooks – inspection / replacement",
           ata="52", issueDate="2007-04-13", effectiveDate="2007-04-27", status="In force", category="Airframe",
           affectedTypes=["TB 9", "TB 10", "TB 20", "TB 21"], url=EA + "2007-0101",
           conditions=["Aluminium-alloy (AU4G) cabin access door hooks fitted"],
           applicabilityText="TB 9, TB 10, TB 20 and TB 21 aircraft, all serial numbers equipped with aluminium alloy made cabin access door hooks.")
K07 = lambda p: key("AD", "EASA", "2007-0101", p)
rec(**g07, part="(1)", actionType="initial", timing="Next scheduled 100 h or annual inspection, whichever first",
    summary="Check the aluminium-alloy cabin access door hooks for cracks per SB 10-058.", callsUp=[SB["10-058"]],
    remarks="Supersedes DGAC France AD F-1991-143 R1 (not in the library).", review=ams_note(102))
rec(**g07, part="(2)", actionType="repetitive", timing="Every 110 FH", summary="Repeat the inspection of (1).",
    part_of=[K07("(1)")], callsUp=[SB["10-058"]], review="Part of EASA AD 2007-0101 (read from the AD PDF).")
rec(**g07, part="(3)", actionType="terminating", timing="Hooks over 1 500 h TIS: discard; all AU4G hooks replaced by 31 Dec 2011 at the latest",
    summary="Replace AU4G aluminium-alloy hooks with steel hooks P/N TB 10 250 72 101 — ends this AD.",
    part_of=[K07("(1)")], terminates=[K07("(1)"), K07("(2)")], callsUp=[SB["10-058"]],
    review=ams_note(103) + " — AMS dates it 10 Feb 2015 (after the AD's 31 Dec 2011 deadline) and still runs SB 10-058 every 100 h / 12 mth. Worth checking the records.")

# 2025-0160 — lower rudder hinge fitting (supersedes F-2001-002)
g25 = dict(kind="AD", authority="EASA", number="2025-0160", subject="Flight controls – lower rudder hinge fitting – inspection",
           ata="55", issueDate="2025-07-25", effectiveDate="2025-08-08", status="In force", category="Airframe",
           affectedTypes=["TB 9", "TB 10", "TB 20", "TB 21", "TB 200"], url=EA + "2025-0160",
           applicabilityText="DAHER Aerospace TB 9, TB 10, TB 200, TB 20 and TB 21 aeroplanes, all manufacturer serial numbers.")
K25 = lambda p: key("AD", "EASA", "2025-0160", p)
rec(**g25, part="(1)", actionType="repetitive",
    timing="Within 3 months after 8 Aug 2025, or within 12 months since the last AMM 05-20-01 task, whichever later; then every 12 months (60-day tolerance)",
    summary="Visual inspection of the lower rudder hinge fitting per SB 10-114-55.", callsUp=[SB["10-114"]],
    supersedes=["AD DGAC F-2001-002"], review=ams_note(86))
rec(**g25, part="(2)", actionType="on-findings", timing="Before next flight",
    summary="Discrepancy found in (1): contact DAHER for approved repair instructions and do them.",
    part_of=[K25("(1)")], review="Part of EASA AD 2025-0160 (read from the AD PDF).")

# F-2001-002 — superseded by 2025-0160
rec(kind="AD", authority="DGAC", number="F-2001-002", actionType="one-time", subject="Rudder bearing",
    ata="55", issueDate="2001-01-10", effectiveDate="2001-01-20", status="Superseded", category="Airframe",
    affectedTypes=["TB 9", "TB 10", "TB 20", "TB 21", "TB 200"], url=EA + "F-2001-002", callsUp=[SB["10-114"]],
    remarks="Superseded by EASA AD 2025-0160.",
    review="Not an AMS row (named in row 86's reference). Subject from the SB title (EASA's page shows none).")

# F-2003-368 R2 — gimbal joints (NOT in AMS)
g68 = dict(kind="AD", authority="DGAC", number="F-2003-368", revision="R2",
           subject="Flight controls – gimbal joint aileron and elevator control – inspection", ata="27",
           issueDate="2004-03-03", effectiveDate="2004-03-13", status="In force", category="Airframe",
           affectedTypes=["TB 9", "TB 10", "TB 20", "TB 21", "TB 200"], url=EA + "F-2003-368R2",
           conditions=["Not modified per MOD 10-0209-27 or SB 10-140 (R2 excludes those aircraft)"])
K68 = lambda p: key("AD", "DGAC", "F-2003-368", p)
rec(**g68, part="(3.1)", actionType="initial",
    timing="Within 300 FH or 12 months after delivery / last replacement of the 3 gimbal joints, or within 50 FH after 13 Mar 2004 (original issue: 11 Oct 2003), whichever later",
    summary="Inspect the aileron and elevator control gimbal joints per SB 10-130.", callsUp=[SB["10-130"]],
    review="NOT IN THE AMS LIST. Applies to all TB models; R2 excludes aircraft with SB 10-140 embodied (AMS: SB 10-140 done 11 Jul 2023).")
rec(**g68, part="(3.2)", actionType="repetitive", timing="Every 110 FH or 14 months, whichever first",
    summary="Repeat the inspection of (3.1).", part_of=[K68("(3.1)")], callsUp=[SB["10-130"]],
    review="Part of DGAC AD F-2003-368 R2 (read from the AD PDF). Not in the AMS list.")

# F-1999-319 — vertical stabilizer forward junction doubler
g19 = dict(kind="AD", authority="DGAC", number="F-1999-319",
           subject="Verification of the presence of the vertical stabilizer forward junction doubler", ata="55",
           issueDate="1999-08-11", effectiveDate="1999-07-22", status="In force", category="Airframe",
           affectedTypes=["TB 9", "TB 10", "TB 20", "TB 21", "TB 200"], url=EA + "F-1999-319")
K19 = lambda p: key("AD", "DGAC", "F-1999-319", p)
rec(**g19, part="A", actionType="repetitive", timing="Before every flight, until B is done",
    summary="Pre-flight: check there is no gap between the vertical stabilizer leading edge and the fuselage; gap found → contact the manufacturer before next flight.",
    review=ams_note(117) + " (AMS: 'See attach doc.').")
rec(**g19, part="B", actionType="terminating", timing="Within 50 h TIS or the next periodic inspection, whichever first",
    summary="Check through the cooling hole for the vertical stabilizer forward junction doubler; missing → contact the manufacturer before next flight. Ends A.",
    part_of=[K19("A")], terminates=[K19("A")], review="Part of DGAC AD F-1999-319 (read from the AD PDF).")

# 2007-0034 — life limit engine & NLG mounts
rec(kind="AD", authority="EASA", number="2007-0034", actionType="one-time", timing="From 8 Mar 2007",
    summary="Insert AMM Chapter 4 Revision 18 and bring the maintenance programme in line with the ALS (new 10 000 FH life limit for engine mount and NLG mount).",
    subject="Time limits – airworthiness limitations – new life limit for engine and nose landing gear mounts", ata="05",
    issueDate="2007-02-22", effectiveDate="2007-03-08", status="In force", category="Airframe",
    affectedTypes=["TB 9", "TB 10", "TB 200"], url=EA + "2007-0034", remarks="Posted for consultation as PAD 06-260.",
    review=ams_note(101))

# Other DGAC/EASA ADs named in the Daher index → one record each
EASA_PAGE = {  # from EASA's AD tool (page fields), 2026-12-07
    "2006-0123": ("Wings – wing spar lower boom – inspection / repair", ["TB 20", "TB 21"], "2006-05-16", "2006-05-30", "EASA"),
    "2019-0274": ("Landing gear – main landing gear leg – inspection", ["TB 20", "TB 21"], "2019-11-06", "2019-11-20", "EASA"),
    "F-1981-202": ("Forward centering limit", ["TB 9", "TB 10"], "1981-12-02", "1981-12-09", "DGAC"),
    "F-1992-152": ("Exhaust system", ["TB 20", "TB 9"], "1996-10-09", "1992-08-01", "DGAC"),
    "F-1992-206": ("Exhaust system", ["TB 10"], "1996-10-09", "1992-10-10", "DGAC"),
    "F-1994-249": ("Wing rear attachment fittings", ["TB 10", "TB 200"], "1996-06-19", "1994-12-03", "DGAC"),
    "F-1994-265": ("Main landing gear", ["TB 9", "TB 10", "TB 200"], "1996-06-19", "1994-12-17", "DGAC"),
    "F-1996-142": ("Upper attachment of front belts", ["TB 9"], "1996-07-17", "1996-07-27", "DGAC"),
    "F-1996-143": ("Upper attachment of front belts", ["TB 9", "TB 10", "TB 20", "TB 200", "TB 21"], "1996-07-17", "1996-07-27", "DGAC"),
    "F-1999-061": ("Fuel system", ["TB 200"], "1999-05-05", "1999-05-15", "DGAC"),
    "F-1999-062": ("Fuel system", ["TB 9", "TB 10", "TB 20", "TB 21"], "1999-02-24", "1999-03-06", "DGAC"),
    "F-2001-005": ("Seat unlocking", ["TB 9", "TB 10", "TB 20", "TB 200", "TB 21"], "2001-01-10", "2001-01-20", "DGAC"),
    "F-2001-305": ("Nose gear fork", ["TB 9", "TB 10", "TB 200"], "2001-07-25", "2001-08-04", "DGAC"),
    "F-2001-306": ("Wings front attaching bolts", ["TB 9", "TB 10", "TB 20", "TB 200", "TB 21"], "2001-07-25", "2001-08-04", "DGAC"),
    "F-2001-307": ("Door hinge attachment on upper fuselage", ["TB 9", "TB 10", "TB 20", "TB 200", "TB 21"], "2001-07-25", "2001-08-04", "DGAC"),
    "F-2001-446": ("Ammeter circuit modification", ["TB 9", "TB 10", "TB 20", "TB 200", "TB 21"], "2002-01-23", "2002-02-02", "DGAC"),
    "F-2003-285": ("Nose gear fork", ["TB 9", "TB 10", "TB 200"], "2003-08-06", "2003-08-16", "DGAC"),
    "F-2003-286": ("Pitch trim actuator inspection and repair", ["TB 20", "TB 21"], "2003-08-06", "2003-08-16", "DGAC"),
    "F-2004-148": ("Windows – windshield – inspection / repair / replacement", ["TB 21"], "2004-09-01", "2004-09-11", "DGAC"),
}
HANDLED = {"2007-0101", "2015-0130", "2018-0030", "F-2003-368", "F-2001-002"}
index_ads = {}
for s in sb_by_core.values():
    v = s["ad_easa_dgac"].strip()
    if not v or v.upper() in ("NA", "N/A"):
        continue
    m = re.match(r"^F-(\d{4})-(\d+)\s*(?:\(A\))?\s*(?:R(\d+))?$", v)
    if m:
        num, rev, auth = f"F-{m.group(1)}-{m.group(2)}", int(m.group(3) or 0), "DGAC"
    else:
        m = re.search(r"(\d{4}-\d{4})(?:\s*R(\d+))?", v)
        num, rev, auth = m.group(1), int(m.group(2) or 0), "EASA"
    a = index_ads.setdefault(num, {"rev": 0, "sbs": [], "auth": auth})
    a["rev"] = max(a["rev"], rev)
    a["sbs"].append(s)

# AMS AD rows that name these ADs
def ams_rows_for(num):
    if num.startswith("F-"):
        return ams_find(r"^" + re.escape(num) + r"(R\d+)?$")
    return ams_find(r"(EAD|EASA AD|AD) " + re.escape(num))

for num, a in sorted(index_ads.items()):
    if num in HANDLED:
        continue
    sbs = sorted(a["sbs"], key=lambda s: s["number"])
    page = EASA_PAGE.get(num)
    rev = f"R{a['rev']}" if a["rev"] else ""
    models = page[1] if page else sorted({m for s in sbs for m in s["models"]}, key=lambda m: int(m.split()[1]))
    rows = ams_rows_for(num)
    notes = [ams_note(*rows) if rows else "Not an AMS row — AMS tracks it through " + ", ".join(f"SB {s['core']}" for s in sbs) + (" (if at all)." if not any(s['core'] in ams_sb for s in sbs) else ".")]
    if not page:
        notes.append("Subject and models taken from the Daher SB it calls up — EASA's AD tool didn't open for this AD; check against the AD.")
    if num == "F-1981-202":
        notes.append("The Daher index ties this AD to both SB 10-013 (TB 9) and SB 10-010 (TB 10, wing flaps) — the second looks odd; check.")
    if "TB 9" not in models:
        notes.append("Not for the TB 9 — reaches no OY-CDJ line.")
    ata = sbs[-1]["number"][-2:]
    rec(kind="AD", authority=a["auth"], number=num, revision=rev, actionType="one-time",
        subject=page[0] if page else sbs[-1]["title"], ata=ata,
        issueDate=page[2] if page else "", effectiveDate=page[3] if page else "", status="In force",
        category="Airframe", affectedTypes=models, url=EA + num + rev,
        callsUp=[s["key"] for s in sbs],
        review=" ".join(notes) + " Action type not checked (entered as one-time).")

# ── Engine / propeller / appliance ADs (AMS rows), details from EASA's AD tool ─
def faa(number, subject, cat, types, issue, eff, ams_rows, summary="", rev="", timing="", conditions=(), calls=(),
        supersedes=(), status="In force", url=True, remarks="", ata="", note="", applic=""):
    rec(kind="AD", authority="FAA", number=number, revision=rev, actionType="one-time", timing=timing,
        summary=summary, subject=subject, ata=ata, issueDate=issue, effectiveDate=eff, status=status,
        category=cat, affectedTypes=list(types), conditions=list(conditions), applicabilityText=applic,
        url=(EA + "US-" + number + rev) if url else "", remarks=remarks, callsUp=list(calls),
        supersedes=list(supersedes),
        review=" ".join(x for x in ((ams_note(*ams_rows) if ams_rows else "Not in the AMS list."), note) if x))


LYC = lambda n: sbkey("Lycoming", n)
faa("2001-23-17", "Garmin GNS 430 units – modification", "Appliance", ["GNS 430"], "2001-12-03", "2001-12-28", [74],
    summary="Modify per Garmin SB 9905 Rev A.", ata="34",
    note="OY-CDJ has a GNS 430 (AMS component list) — register it as an appliance so the line lands on it.")
faa("2003-13-17", "Propellers returned to service by T and W Propellers, Inc. (USA) – inspection / overhaul", "Propeller", ["*"],
    "2003-07-10", "2003-07-18", [75], conditions=["Propeller returned to service by T and W Propellers, Inc. (USA)"],
    summary="Inspect / overhaul per the propeller manufacturer's service documents.", ata="61",
    note="AMS recorded it against prop S/N A54380 — not the fitted prop (A55854).")
faa("2004-10-14", "Crankshaft gear – inspection / rework / replacement", "Engine", ["O-320"], "2004-06-28", "2004-06-25", [76],
    summary="Per Lycoming MSB 475C.", calls=[LYC("475")], ata="72", remarks="Supersedes FAA AD 91-14-22.", note=O320_NOTE)
faa("2005-01-19", "Garmin Mode S transponders – software upgrade", "Appliance", [], "2005-01-19", "2005-02-23", [77],
    conditions=["Garmin Mode S transponder of the models in the AD fitted"], ata="34",
    summary="Software upgrade per Garmin Mandatory Software SB 0304 Rev B, or SB 0409.", remarks="Supersedes FAA AD 2004-10-15.",
    note="Models not read from the AD — every tracked aircraft gets a 'Fitted?' line.")
faa("2005-14-11", "Propellers returned to service by Southern California Propeller Service (USA) – inspection", "Propeller", ["*"],
    "2005-08-01", "2005-08-17", [78], conditions=["Propeller returned to service by Southern California Propeller Service (USA)"], ata="61",
    note="AMS recorded it against prop S/N A54345 — not the fitted prop (A55854).")
faa("2005-26-10", "Engine Components Inc. (ECi) cylinder assemblies", "Engine", ["O-320"], "2005-12-27", "2006-01-31", [124],
    status="Superseded", conditions=["ECi cylinder assemblies installed"], ata="72", remarks="Superseded by FAA AD 2006-12-07.",
    note="Subject from the superseding AD (EASA's page shows none). " + O320_NOTE)
faa("2006-12-07", "Engine Components Inc. (ECi) reciprocating engine cylinder assemblies – replacement", "Engine", ["O-320"],
    "2006-06-06", "2006-07-11", [79], conditions=["ECi cylinder assemblies installed (P/N and S/N per the AD)"],
    summary="Per ECi SB 05-08 Rev 2.", supersedes=["AD FAA 2005-26-10"], ata="72", note=O320_NOTE)
faa("2007-04-19", "Superior Air Parts cylinder assemblies – identification / removal from service", "Engine", ["O-320"],
    "2007-04-10", "2007-05-07", [80], rev="R1", conditions=["Superior Air Parts cast cylinder assemblies installed (P/Ns in the AD)"],
    summary="Per Superior Air Parts MSB B06-01 Rev E.", ata="72", note=O320_NOTE,
    applic="AMS: SAP cast cylinder assemblies P/Ns SL32000W-A1, -A20P, -A21P, SL32000WH-A1, -A20P, SL32006W-A1, -A20P, -A21P, SL36000TW-A1, -A20P, -A21P, -A22P, SL36000W-A1, -A20P, -A21P, SL36006W-A1, -A20P, -A21P.")
faa("2008-19-05", "Engine Components Inc. (ECi) cylinder assemblies – inspection / replacement", "Engine", ["O-320"],
    "2008-09-17", "2008-10-20", [81], status="Superseded", conditions=["ECi cylinder assemblies installed"], ata="72",
    remarks="Superseded by FAA AD 2009-26-12.", note="Subject from the superseding AD (EASA's page shows none). " + O320_NOTE)
faa("2009-26-12", "Engine Components Inc. (ECi) cylinder assemblies – inspection / replacement", "Engine", ["O-320"],
    "2010-01-05", "2010-02-04", [82], conditions=["ECi cylinder assemblies installed (P/N per the AD)"],
    summary="Per ECi MSB 08-1 Rev 3.", supersedes=["AD FAA 2008-19-05"], ata="72", note=O320_NOTE)
faa("2012-03-07", "Engines – carburettor – inspection / replacement", "Engine", ["O-320"], "2012-02-22", "2012-03-27", [83],
    conditions=["Carburettor with a P/N in the AD's Table 1 fitted"], summary="Per Marvel-Schebler SB-18 (or Rev A).", ata="73",
    note=O320_NOTE + " OY-CDJ's carburettor P/N is unclear in AMS (10-5217 or 10-5135).")
faa("2015-02-07", "Powerplant – propeller governor shaft / set screw – installation", "Engine", LYC5, "2015-03-11", "2015-03-11", [125, 131],
    conditions=["Propeller governor installed"], summary="Per Lycoming SI 1343B.", ata="61",
    note="AMS has it twice (rows 125 and 131) — merged. OY-CDJ has a fixed-pitch prop.")
faa("2017-16-11", "Engine – connecting rods – inspection / replacement", "Engine", LYC5, "2017-08-15", "2017-08-15", [126, 127],
    summary="Per Lycoming MSB 632B.", calls=[LYC("632")], ata="85", note="AMS has it twice (rows 126 and 127) — merged.")
faa("2020-19-06", "McCauley propeller governors – governor idler gear bearings – replacement", "Appliance", [], "2020-10-01", "2020-11-03", [128],
    conditions=["McCauley propeller governor fitted"], summary="Per McCauley ASB273C.", ata="61",
    note="OY-CDJ has a fixed-pitch prop — no governor.")
faa("2022-03-15", "Fuel – resistive fuel probe interface – modification", "Appliance", [], "2022-02-24", "2022-03-21", [129],
    conditions=["Garmin STC installed: EASA STC 10073816 / 10075142, FAA STC SA01899WI / SA02658SE"],
    summary="Per Garmin Mandatory STC SB 2134 Rev A / 2135 Rev A.", ata="28")
faa("2024-21-02", "Reciprocating engine – connecting rod bushing", "Engine", LYC5, "2024-11-04", "2024-12-05", [130],
    status="Superseded", summary="Per Lycoming MSB 630A.", calls=[LYC("630")], ata="85", remarks="Superseded by FAA AD 2026-04-11.",
    note="Subject from the superseding AD (EASA's page shows none).")
faa("2026-04-11", "Reciprocating engine – connecting rod bushing – inspections / replacement", "Engine", LYC5, "2026-03-10", "2026-04-08", [],
    summary="Per Lycoming MSB 630B.", calls=[LYC("630")], supersedes=["AD FAA 2024-21-02"], ata="85",
    note="NOT IN THE AMS LIST — supersedes 2024-21-02 (AMS row 130).")
faa("92-12-05", "Engine – piston pin P/N LW-14077 – replacement", "Engine", ["O-320"], "1992-06-05", "1992-07-10", [96],
    conditions=["Engine S/N listed in Lycoming SB 501B, or P/N LW-14077 piston pins bought 18 Jun – 5 Aug 1991"],
    summary="Per Textron Lycoming SB 501B.", calls=[LYC("501")], ata="72", note=O320_NOTE)
faa("96-09-10", "Engine oil – oil pump impellers – replacement", "Engine", ["O-320"], "1996-06-10", "1996-07-15", [97],
    summary="Per Avco Lycoming SB 381C and the other documents named in the AD.", calls=[LYC("381")], ata="72",
    remarks="Supersedes FAA AD 81-18-04.", note=O320_NOTE)
faa("97-15-11", "Engine – pistons – identification / replacement", "Engine", ["O-320"], "1997-07-28", "1997-08-12", [98],
    conditions=["Engine S/N listed in Lycoming SB 527C, or piston P/N LW-14077 code 17328 installed (AMS note)"],
    summary="Per Textron Lycoming MSB 527C.", calls=[LYC("527")], ata="72", remarks="Supersedes FAA AD 97-01-03.", note=O320_NOTE)
faa("98-02-08", "Engine – crankshaft – inspection", "Engine", ["O-320"], "1998-01-28", "1998-03-30", [99],
    summary="Per Textron Lycoming MSB 505B and MSB 530.", calls=[LYC("505"), LYC("530")], ata="72", note=O320_NOTE)
# Old FAA ADs — not on EASA's tool; subjects from NZ CAA AD schedules (secondary) where found
OLD = "Subject from a New Zealand CAA AD schedule (secondary source) — check against the AD. "
faa("55-02-02", "(subject to be confirmed)", "Engine", ["O-320"], "", "", [87], url=False, ata="72",
    note="SUBJECT UNKNOWN — not on EASA's AD tool and not found elsewhere; fill in from the AD before importing.")
faa("59-10-07", "Cylinder baffle clamps", "Engine", ["O-320", "O-360", "O-540"], "", "", [88], url=False, ata="72",
    timing="Within the next 100 h TIS or annual inspection, whichever first", note=OLD)
faa("60-11-08", "Propeller retaining bolts – retorque after reinstallation", "Propeller", ["74DM6S8"], "", "", [89], url=False, ata="61",
    note=OLD + "Affected types: only OY-CDJ's Sensenich model entered. AMS recorded it against prop S/N A54380 — not the fitted prop (A55854).")
faa("63-23-02", "Exhaust valve guides and camshafts – inspection", "Engine", ["O-320"], "", "", [90], url=False, ata="72",
    conditions=["Engine S/N listed in Lycoming SB 293B"], summary="Per Lycoming SB 293B.", calls=[LYC("293")], note=OLD)
faa("64-16-05", "Fuel and oil vent restriction – modification", "Engine", ["O-320", "O-360", "O-540"], "", "", [91], url=False, ata="73",
    conditions=["AC fuel pump of the types in the AD fitted"], note=OLD)
faa("66-20-04", "AC oil filter adaptor gasket", "Engine", LYC5, "", "", [92], url=False, ata="79",
    conditions=["AC oil filter fitted"], timing="Within the next 100 h TIS or annual inspection, whichever first", note=OLD)
faa("73-23-01", "Piston pins – inspection", "Engine", ["O-320"], "", "", [93], url=False, ata="72",
    timing="Within the next 50 h TIS", summary="Per Lycoming SB 367F.", calls=[LYC("367")], note=OLD)
faa("75-08-09", "(subject to be confirmed)", "Engine", ["O-320"], "", "", [94], url=False, ata="72", summary="Per Lycoming SI 1272 (O-320 S/N ranges listed there).",
    note="SUBJECT UNKNOWN — the Federal Register copy ties it to Lycoming SI 1272; fill in from the AD before importing.")
faa("87-10-06", "Rocker arm assembly – inspection", "Engine", ["O-320"], "", "", [95], rev="R1", url=False, ata="72", note=OLD)

# EASA engine / appliance ADs
def easa(number, subject, cat, types, issue, eff, ams_rows, rev="", part="", action="one-time", timing="", summary="",
         conditions=(), calls=(), part_of=(), remarks="", ata="", note="", applic=""):
    rec(kind="AD", authority="EASA", number=number, revision=rev, part=part, actionType=action, timing=timing,
        summary=summary, subject=subject, ata=ata, issueDate=issue, effectiveDate=eff, status="In force", category=cat,
        affectedTypes=list(types), conditions=list(conditions), applicabilityText=applic, url=EA + number + rev,
        remarks=remarks, callsUp=list(calls), part_of=list(part_of),
        review=" ".join(x for x in ((ams_note(*ams_rows) if ams_rows else ""), note) if x))


K05 = lambda p: key("AD", "EASA", "2005-0023", p)
easa("2005-0023", "Exhaust valve and guide – inspection", "Engine", ["O-320"], "2006-05-29", "2005-11-01", [100], rev="R3", part="2.A",
     action="one-time", timing="Before 20 Jun 2006 (or within 440 h of a previous SB 388 inspection, whichever later)",
     summary="Establish whether the engine has 'Hi-Chrome' exhaust valve guides (Lycoming SI 1485A). Fitted → no further action under this AD.",
     calls=[LYC("388")], ata="85",
     note="AMS runs Lyc SB 388C every 1000 h (row 134). The AD asks 440 h for aeroplane engines WITHOUT Hi-Chrome guides — check which applies. Rotorcraft part (1) not entered. " + O320_NOTE)
easa("2005-0023", "Exhaust valve and guide – inspection", "Engine", ["O-320"], "2006-05-29", "2005-11-01", [], rev="R3", part="2.B",
     action="repetitive", timing="Before 100 h after the AD's effective date or 440 h since new/overhaul, whichever later; then every 440 h",
     summary="Engines without Hi-Chrome guides: inspect exhaust valves and guides per Lycoming SB 388C (Part 1 or Part 2-A); out of limits → rectify per the SB.",
     conditions=["No 'Hi-Chrome' exhaust valve guides fitted"], calls=[LYC("388")], part_of=[K05("2.A")], ata="85",
     note="Part of EASA AD 2005-0023 R3 (read from the AD PDF).")
easa("2024-0111", "Reciprocating engine – inspection", "Engine", ["O-320"], "2024-06-12", "2024-06-26", [85],
     summary="Do the corrective actions of TCCA AD CF-2005-40 within its compliance time (FAA SAIB NE-06-28 accepted). Engines in compliance with the TCCA AD need nothing more.",
     conditions=["Engine manufactured, or overhauled to TC-holder instructions, on or before 18 Jul 2004"], ata="72",
     note=O320_NOTE + " Covers Continental engines too.")
easa("2009-0251-E", "Fire Fighting Enterprises Ltd – portable fire extinguishers – identification / replacement", "Appliance", [],
     "2009-11-25", "2009-11-26", [104], conditions=["Fire Fighting Enterprises portable extinguisher fitted"], ata="26",
     note="OY-CDJ's extinguisher is H3R A344T (AMS component list).")
easa("2009-0262", "Fire Fighting Enterprises Ltd – Halon 1211 fire extinguishers – identification / replacement", "Appliance", [],
     "2010-01-27", "2010-02-10", [105], rev="R1", conditions=["Fire Fighting Enterprises Halon 1211 extinguisher fitted"],
     summary="Per FFE ASB 26-115 Issue C.", ata="26")
easa("2009-0278", "SICLI – portable Halon 1211 fire extinguishers – identification / replacement", "Appliance", [],
     "2009-12-22", "2010-01-05", [106], conditions=["SICLI portable Halon 1211 extinguisher fitted"], ata="26")
easa("2010-0062", "Fire Fighting Enterprises Ltd – Halon 1211 fire extinguishers – identification / replacement", "Appliance", [],
     "2010-05-17", "2010-05-31", [107], rev="R1", conditions=["Fire Fighting Enterprises Halon 1211 extinguisher fitted"],
     summary="Per FFE ASB 26-116 Issue B.", ata="26")
easa("2013-0020", "AmSafe / Davis / Pacific Scientific / Romtex Anjou / Schroth – safety belts / torso restraint systems – inspection / replacement",
     "Appliance", [], "2014-09-05", "2014-07-11", [108], rev="R4",
     conditions=["Safety belts / harnesses from the makers named in the AD fitted (P/Ns per the AD)"], ata="25")
easa("2019-0235", "ACR Electronics – emergency locator transmitter – inspection / modification / replacement", "Appliance", [],
     "2019-09-24", "2019-10-04", [110], conditions=["ACR Electronics ELT fitted (models per the AD)"],
     summary="Per ACR SB1000 Rev A or B, and SIL4001 Rev C.", ata="25",
     note="OY-CDJ's ELT is P/N 2921, S/N 4557962 (AMS component list) — maker not stated.")

# Danish national AD
rec(kind="AD", authority="SLV", number="2000-230-434", revision="R1", actionType="one-time", subject="(subject to be confirmed)", ata="34",
    status="In force", category="Appliance", conditions=["Unit S/N 19297 (per AMS) — what unit?"],
    review=ams_note(132) + " SUBJECT UNKNOWN — Danish LDD; fill in subject and what it applies to before importing. S/N 19297 isn't on the AMS component list.")

# ── Lycoming SBs ─────────────────────────────────────────────────────────
def lyc(number, rev, subject, ams_rows, action="one-time", conditions=(), types=("O-320",), note="", ata="72", remarks=""):
    rec(kind="SB", issuer="Lycoming", number=number, revision=rev, actionType=action, subject=subject, ata=ata,
        status="In force", category="Engine", affectedTypes=list(types), conditions=list(conditions), remarks=remarks,
        review=" ".join(x for x in ((ams_note(*ams_rows) if ams_rows else "Not an AMS row — called up by an AD."), note) if x))


lyc("366", "C", "Carburettor throttle body screw inspection", [133], action="repetitive", ata="73",
    conditions=["Carburettor (Marvel-Schebler / Facet / Precision) fitted"],
    note="Title from Lycoming's site (issued 2 Jun 2016). AMS runs it every 50 h against S/N 75007602 — not on the AMS component list.")
lyc("388", "C", "Procedure to determine exhaust valve and guide condition", [134], action="repetitive", ata="85",
    note="Called up by EASA AD 2005-0023 R3. AMS runs it every 1000 h.")
lyc("475", "C", "Crankshaft gear – inspection / rework / replacement", [], note="Subject from FAA AD 2004-10-14, which calls it up (AMS reference 'LYC. SB475').")
lyc("501", "B", "Piston pin P/N LW-14077 – replacement", [], note="Subject from FAA AD 92-12-05.")
lyc("505", "B", "Crankshaft – inspection", [], note="Subject from FAA AD 98-02-08.")
lyc("527", "C", "Pistons – identification / replacement", [], note="Subject from FAA AD 97-15-11.")
lyc("530", "", "Crankshaft – inspection", [], note="Subject from FAA AD 98-02-08.")
lyc("582", "A", "Carburettor float – check that the improved float is fitted", [135], ata="73",
    conditions=["Marvel-Schebler carburettor without the improved float (I.C. 15 or higher / 'FF' on the nameplate)"],
    note="Subject from AMS's text. AMS reference MSA-13 (Marvel-Schebler). Done against carb S/N DC32009 — AMS lists two carburettors.")
lyc("630", "B", "Connecting rod bushing – inspection / replacement", [280], ata="85",
    note="AMS names no revision; FAA AD 2026-04-11 calls up 630B (2024-21-02 called up 630A). Subject from the AD.")
lyc("632", "B", "Connecting rods – inspection / replacement", [], ata="85", note="Subject from FAA AD 2017-16-11 (AMS reference 'SB 632').")
lyc("634", "", "Parallel valve cylinder and head assemblies shipped 1 Sep 2013 – 30 Apr 2015", [136],
    conditions=["Parallel valve cylinder / head assemblies shipped by Lycoming 1 Sep 2013 – 30 Apr 2015 installed"],
    note="Subject from AMS's text — check against the SB.")
lyc("293", "B", "Exhaust valve guides and camshafts – inspection", [], note="Subject from FAA AD 63-23-02 (secondary source).")
lyc("367", "F", "Piston pins – inspection", [], note="Subject from FAA AD 73-23-01 (secondary source).")
lyc("381", "C", "Oil pump impellers", [], note="Subject from FAA AD 96-09-10.")

# ── Champion (Slick) magneto SBs ─────────────────────────────────────────
rec(kind="SB", issuer="Champion", number="1-24", revision="A", actionType="one-time", ata="74", status="In force",
    subject="Slick 4300 / 6300 series impulse-coupled magnetos – cam grease and wear inspection", category="Appliance",
    affectedTypes=["43", "63"], serialRanges="23030001 to 23100414",
    remarks="Dated 17 May 2024. Reprinted by Lycoming as mandatory SB 660.",
    review=ams_note(281) + " AMS reference 'LYC SB 660'. Magnetos aren't registered as appliances yet — register them so the line lands on them. Details from Lycoming's reprint (secondary).")
rec(kind="SB", issuer="Champion", number="2-19", revision="B", actionType="repetitive", ata="74", status="In force",
    subject="Slick 4200 / 4300 / 4700 and 6200 / 6300 / 6700 series magnetos – impulse coupling inspection", category="Appliance",
    affectedTypes=["42", "43", "47", "62", "63", "67"], serialRanges="15021147 to 19020180",
    applicabilityText="Rev B: Slick 4200, 4300, 4700 (LASAR) and 6200, 6300, 6700 (LASAR) magnetos with S/N 15021147 to 19020180 (made Feb 2015 – Feb 2019), installed or spare. Rev A (AMS) also named 4200/6200 magnetos whose impulse coupling was replaced by one made Feb 2015 – Feb 2019.",
    remarks="Rev B dated 28 May 2024; reprinted by Lycoming as mandatory SB 640 (21 Apr 2026).",
    review=ams_note(282) + " AMS has rev A — rev B is current (secondary source). AMS runs it every 400 h against S/N 15050310; neither magneto on the AMS component list (08062761, 21061045) is in rev A's S/N range.")

# ── OY-CDJ answers from AMS ──────────────────────────────────────────────
# SEP 2026-12-07: the AMS export is the truth unless there is ambiguity or
# doubt. Repeat task → Active in AMP; done once → Complied (AMS date as the
# reference). Questions SEP still has to answer are marked with `hold`
# (the PDF item number) and left out of the Answers sheet until answered.
TAIL = "OY-CDJ"
CDJ_DESIG = {"Airframe": ["TB-9 Tampico Club"], "Engine": ["O-320-D2A"], "Propeller": ["74DM6S8-0-54"]}
CDJ_SN = {"Engine": "L-14697-39A", "Propeller": "A55854"}
TAKE_ON = {"2010-04-19", "2010-05-10", "2010-05-11"}
AMS_BY_ROW = {a["row"]: a for a in ams}
NA = "Not applicable"
AMP = "Active in AMP"
DONE = "Complied"


def nd(s):
    return re.sub(r"[\s.\-/_]", "", s.upper())


def pmatch(patterns, desigs):
    vals = [nd(d) for d in desigs]
    for p in patterns:
        parts = [nd(x) for x in p.split("*")]
        if all(x == "" for x in parts):
            if "*" in p:
                return True
            continue
        rx = re.compile("^" + ".*".join(re.escape(x) for x in parts))
        if any(rx.match(v) for v in vals):
            return True
    return False


def lst(v):
    return [x for x in v.split("\n") if x.strip()] if isinstance(v, str) else list(v)


def rkey(r):
    return key(r["kind"], r["authority"] or r["issuer"], r["number"], r["part"])


def line_on(r):
    if r["category"] == "Appliance":
        return "Fitted?"  # no appliances registered on OY-CDJ yet
    return r["category"] if pmatch(lst(r["affectedTypes"]), CDJ_DESIG[r["category"]]) else None


def dmy(iso):
    return f"{iso[8:10]}.{iso[5:7]}.{iso[0:4]}" if iso else ""


def interval(a):
    return " / ".join(x for x in (a["h"] and a["h"] + " h", a["m"] and a["m"] != "0" and a["m"] + " mth",
                                  a["c"] and a["c"] + " ldg") if x)


def from_ams(rows, cat):
    """Answer from the AMS rows that are this record's own evidence."""
    rows = [AMS_BY_ROW[n] for n in rows]
    recur = [a for a in rows if a["type"].endswith("Recur")]
    if recur:
        return dict(answer=AMP, note="AMS repeat task " + "; ".join(f"'{a['name']}' every {interval(a)}" for a in recur) + ".")
    done = sorted((a for a in rows if a["date"]), key=lambda a: a["date"])
    if not done:
        return None
    last = done[-1]
    ref = f"AMS {dmy(last['date'])}"
    # Perf. TTAF is the aircraft's TTAF, so it goes with engine / prop /
    # appliance answers too (SEP 2026-12-07: WO, date and TTAF on the list).
    if last["ttaf"]:
        ref += f" · TTAF {last['ttaf']}"
    note = f"AMS: '{last['name']}' accomplished" + (" (2010 AMS take-on entry)" if last["date"] in TAKE_ON else "") + "."
    if len(done) > 1:
        note += " Also in AMS as " + ", ".join(f"'{a['name']}' {dmy(a['date'])}" for a in done[:-1]) + "."
    return dict(answer=DONE, ref=ref, note=note)


def k(*a):
    return key(*a)


H3R = "AMS component list: H3R A344T Halon 1211 extinguisher fitted (since 12.09.2018)."
FIXED = "Fixed-pitch propeller (Sensenich 74DM6S8) — no governor."
OVERRIDES = {
    # Gimbal joints: R2 excludes aircraft with SB 10-140 embodied.
    k("AD", "DGAC", "F-2003-368", "(3.1)"): dict(answer=NA, reason="Mod / SB already embodied",
        note="SB 10-140 (new gimbal joints) embodied 11.07.2023 per AMS — R2 doesn't apply to aircraft with SB 10-140 / MOD 10-0209-27. Not in AMS."),
    k("AD", "DGAC", "F-2003-368", "(3.2)"): dict(answer=NA, reason="Mod / SB already embodied",
        note="SB 10-140 (new gimbal joints) embodied 11.07.2023 per AMS — R2 doesn't apply to aircraft with SB 10-140 / MOD 10-0209-27. Not in AMS."),
    k("SB", "Daher", "10-130-27"): dict(answer=NA, reason="Mod / SB already embodied",
        note="Gimbal joints replaced under SB 10-140, 11.07.2023 per AMS. Not in AMS."),
    # Door hooks
    k("AD", "EASA", "2007-0101", "(2)"): dict(answer=DONE, ref="AMS 10.02.2015 · TTAF 7540",
        note="Ended by (3): steel hooks P/N TB 10 250 72 101 fitted — AMS 'EAD 2007-0101 P3' accomplished."),
    # HS spar — on-findings steps happen at each AMP inspection
    k("AD", "EASA", "2015-0130", "(1)"): dict(answer=AMP,
        note="AMS repeat task 'SB 10-152' every 72 mth; initial inspection 'EAD 2015-0130' accomplished 12.08.2015."),
    k("AD", "EASA", "2015-0130", "(2)"): dict(answer=AMP, note="Done at each inspection under (1), which is in the AMP."),
    k("AD", "EASA", "2015-0130", "(3)"): dict(answer=AMP, note="Acted on at each inspection under (1), which is in the AMP."),
    k("AD", "EASA", "2025-0160", "(2)"): dict(answer=AMP, note="Acted on at each inspection under (1), which is in the AMP."),
    # Vertical stabilizer doubler
    k("AD", "DGAC", "F-1999-319", "A"): dict(answer=DONE, ref="AMS 21.06.2024 · TTAF 9554.4",
        note="Ended by B (doubler presence checked) — AMS 'F-1999-319' accomplished."),
    # Equipment that AMS itself shows isn't fitted
    k("AD", "EASA", "2009-0251-E"): dict(answer=NA, reason="Not fitted", note=H3R + " AMS: 'EAD 2009-0251-E' accomplished 11.05.2010 (2010 take-on).", deviates=True),
    k("AD", "EASA", "2009-0262"): dict(answer=NA, reason="Not fitted", note=H3R + " AMS: 'EAD 2009-0262 rev 1' accomplished 11.05.2010 (2010 take-on).", deviates=True),
    k("AD", "EASA", "2010-0062"): dict(answer=NA, reason="Not fitted", note=H3R + " AMS: 'EAD 2010-0062 Rev 1' accomplished 11.05.2010 (2010 take-on).", deviates=True),
    k("AD", "EASA", "2009-0278"): dict(answer=NA, reason="Not fitted", note=H3R + " AMS: 'EAD 2009-0278' accomplished 11.05.2010 (2010 take-on).", deviates=True),
    k("AD", "FAA", "2020-19-06"): dict(answer=NA, reason="Not fitted", note=FIXED + " AMS: 'FAA AD 2020-19-06' accomplished 05.10.2020.", deviates=True),
    k("AD", "FAA", "2015-02-07"): dict(answer=NA, reason="Not fitted", note=FIXED + " AMS: 'FAA AD 2015-02-07' accomplished 03.08.2022 (listed twice).", deviates=True),
    # ── Held until SEP answers the PDF ──
    # 3 — exhaust valve guides (SEP: to investigate)
    k("AD", "EASA", "2005-0023", "2.B"): dict(hold=3, answer=NA, reason="Other",
        note="Hi-Chrome exhaust valve guides fitted (established under 2.A) — the 440 h inspection doesn't apply. AMS runs Lyc SB 388C every 1000 h."),
    # 2 — connecting rod bushings (SEP: review rev B before answering)
    k("AD", "FAA", "2026-04-11"): dict(hold=2, answer=None, note="Not in AMS — to be assessed."),
    k("SB", "Lycoming", "630"): dict(hold=2, answer=None,
        note="AMS: 'SB 630 (Lyc.)' accomplished 25.04.2022 — before rev B (2025)."),
    # 5 — fitted magnetos per the AMS component list (CMP rows 39/40): both
    # outside the affected S/N ranges (SEP 2026-12-07: "check and confirm").
    k("SB", "Champion", "2-19"): dict(answer=NA, reason="S/N outside affected range",
        note="Fitted magnetos per the AMS component list: L/H 4373 S/N 08062761 (made 2008), R/H 66GP-0SANN S/N 21061045 "
             "(made 2021) — both outside S/N 15021147–19020180. AMS's 400 h task 'SB2-19A' is against S/N 15050310, a "
             "magneto no longer listed as installed."),
    k("SB", "Champion", "1-24"): dict(answer=NA, reason="S/N outside affected range",
        note="Fitted magnetos per the AMS component list: L/H S/N 08062761 (made 2008), R/H S/N 21061045 (made 2021) — "
             "both outside S/N 23030001–23100414. AMS: 'SB1-24A' (Lycoming SB 660) accomplished 19.11.2024."),
    # 6 — props recorded against earlier propellers (SEP: to investigate)
    k("AD", "FAA", "2003-13-17"): dict(hold=6, answer=NA, reason="Other",
        note="Propeller A55854 not returned to service by T and W Propellers (USA). AMS entry 10.02.2010 was for prop A54380."),
    k("AD", "FAA", "2005-14-11"): dict(hold=6, answer=NA, reason="Other",
        note="Propeller A55854 not returned to service by Southern California Propeller Service (USA). AMS entry 11.05.2010 was for prop A54345."),
    k("AD", "FAA", "60-11-08"): dict(hold=6, answer=DONE, ref="",
        note="Retaining bolts retorqued at installation of prop A55854. AMS entry 10.02.2010 was for prop A54380."),
}
# 8 — EASA AD 2018-0030: AMS tracks the AD as three repeat tasks; proposed
# reading (Group 1, MSN 1271, well past 12 000 landings): wing-side kit and
# fuselage-side reinforcement embodied, so the remaining steps are in the AMP.
R18 = {
    "(1)": dict(answer=DONE, ref="", note="Ended by (3): wing-side front attachment reinforced (kit OPT10911002)."),
    "(2)": dict(answer=DONE, ref="", note="Ended by (3): wing-side front attachment reinforced."),
    "(3)": dict(answer=DONE, ref="", note="Wing-side reinforcement embodied — date not in AMS (AMS 'F-1994-264R1' 26.01.2018 points to AD 2018-0030)."),
    "(4)": dict(answer=AMP, note="AMS repeat tasks 'AD 2018-0030' every 2000 h / 3000 ldg and 'SB 10-081' every 4000 h / 6000 ldg."),
    "(6)": dict(answer=AMP, note="Acted on at each inspection under (4), which is in the AMP."),
    "(9)": dict(answer=AMP, note="AMS repeat task 'AD 2018-0030' every 2000 h / 3000 ldg."),
    "(10)": dict(answer=AMP, note="Acted on at each inspection under (9), which is in the AMP."),
    "(11)": dict(answer=DONE, ref="", note="Fuselage-side front attachment reinforced — date not in AMS."),
    "(12)": dict(answer=AMP, note="AMS repeat task 'SB 10-081' every 8000 h / 12000 ldg (TB 9 note in AMS)."),
}
for p, v in R18.items():
    OVERRIDES[k("AD", "EASA", "2018-0030", p)] = dict(hold=8, **v)

# Own AMS evidence per record (multi-part ADs: only the part the row is for)
EVIDENCE_FIX = {
    k("AD", "EASA", "2018-0030", "(1)"): [],
    k("AD", "EASA", "2015-0130", "(1)"): [],
    k("AD", "EASA", "2007-0101", "(1)"): [102],
    k("AD", "EASA", "2007-0101", "(3)"): [103],
    k("AD", "DGAC", "F-1999-319", "A"): [],
    k("AD", "DGAC", "F-1999-319", "B"): [117],
    k("AD", "EASA", "2005-0023", "2.A"): [100],
}

by_key = {rkey(r): r for r in records}
answers = {}
for r in records:
    kk = rkey(r)
    r["_key"] = kk
    r["_line"] = line_on(r)
    r["_evid"] = EVIDENCE_FIX.get(kk, [int(n) for n in re.findall(r"AMS row (\d+):", r["review"])])

for r in records:
    if not r["_line"]:
        continue
    kk = r["_key"]
    if kk in OVERRIDES:
        answers[kk] = dict(OVERRIDES[kk], via="override")
        continue
    a = from_ams(r["_evid"], r["category"]) if r["_evid"] else None
    if a:
        answers[kk] = dict(a, via="ams")

# Carry across "calls up" links: an SB done under its AD (AMS names the SB in
# the AD's correction column) and an AD done through its SB.
changed = True
while changed:
    changed = False
    for r in records:
        kk = r["_key"]
        if not r["_line"] or kk in answers or kk in OVERRIDES:
            continue
        partners = []
        for t in lst(r["callsUp"]):  # AD → the SBs it calls up
            partners.append((t, "through"))
        for o in records:  # SB ← the ADs that call it up
            if kk in lst(o["callsUp"]):
                partners.append((o["_key"], "under"))
        for t, how in partners:
            pa = answers.get(t)
            if not pa or pa.get("hold") or pa["answer"] not in (DONE, AMP):
                continue
            o = by_key[t]
            name = itemname = f"{o['kind']} {o['number']}" + (f" {o['part']}" if o["part"] else "")
            if pa["answer"] == AMP:
                answers[kk] = dict(answer=AMP, note=f"In the AMP {how} {name}, per AMS.", via="link")
            else:
                answers[kk] = dict(answer=DONE, ref=pa.get("ref", ""), note=f"Done {how} {name}, per AMS.", via="link")
            changed = True
            break

reach = [r for r in records if r["_line"]]
unresolved = [r for r in reach if r["_key"] not in answers and r["status"] == "In force"]
print("lines on OY-CDJ:", len(reach), "answered:", len(answers),
      "held:", sum(1 for a in answers.values() if a.get("hold")), "unresolved:", len(unresolved))
import collections as _c
print(_c.Counter((a["answer"], a["via"]) for a in answers.values()))
for r in unresolved:
    print("  UNRESOLVED", r["_key"], "|", r["subject"][:60], "|", r["review"][:90])


# ── Write ────────────────────────────────────────────────────────────────
CAT_ORDER = {"Airframe": 0, "Engine": 1, "Propeller": 2, "Appliance": 3}


def sort_key(r):
    num = r["number"]
    return (CAT_ORDER.get(r["category"], 9), 0 if r["kind"] == "AD" else 1, r["authority"] or r["issuer"],
            [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", num)],
            [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", r["part"])])


for r in records:
    r["review"] = re.sub(r"'\s+(?=[A-Z(])", "'. ", r["review"]).strip()
    r["record"] = key(r["kind"], r["authority"] or r["issuer"], r["number"], r["part"])
    r["actionType"] = {"one-time": "One-time", "initial": "Initial", "repetitive": "Repetitive", "terminating": "Terminating",
                       "on-findings": "On findings", "other": "Other"}[r["actionType"]]
records.sort(key=sort_key)

wb = openpyxl.Workbook()
ws = wb.active
ws.title = "Records"
ws.append([h for _, h, _ in COLS])
for r in records:
    ws.append([r[k] for k, _, _ in COLS])
hdr = PatternFill("solid", fgColor="1F2A44")
for c in ws[1]:
    c.font = Font(bold=True, color="FFFFFF")
    c.fill = hdr
    c.alignment = Alignment(vertical="top", wrap_text=True)
for i, (_, _, w) in enumerate(COLS, start=1):
    ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w
flag = PatternFill("solid", fgColor="FBE3E3")
warn = PatternFill("solid", fgColor="FFF4D6")
grey = Font(color="7A7A7A")
for row in ws.iter_rows(min_row=2):
    for c in row:
        c.alignment = Alignment(vertical="top", wrap_text=True)
    review = row[-1].value or ""
    if "UNKNOWN" in review or "NOT IN THE AMS LIST" in review:
        row[-1].fill = flag
    elif any(w in review for w in ("check", "Check", "AMS has", "AMS names no")):
        row[-1].fill = warn
    row[0].font = Font(bold=True)
    if "reaches no OY-CDJ line" in review:
        for c in row[:-1]:
            c.font = grey
ws.freeze_panes = "B2"
ws.auto_filter.ref = ws.dimensions

# Second sheet: every AMS row and where it went
m = wb.create_sheet("AMS rows")
m.append(["AMS row", "AMS name", "Where it went"])
for a in ams:
    where = [r["record"] for r in records if f"AMS row {a['row']}:" in r["review"]]
    if a["row"] in (137,):
        where = ["Dropped — PAD 15-068 is the proposal of EASA AD 2015-0130 (noted there)"]
    elif a["row"] in (138, 283):
        where = ["Left out — information bulletin (SAIB / SIB), not an AD or SB (decision 4)"]
    m.append([a["row"], a["name"], "\n".join(where) or "?? NOT PLACED"])
for c in m[1]:
    c.font = Font(bold=True, color="FFFFFF")
    c.fill = hdr
m.column_dimensions["A"].width = 9
m.column_dimensions["B"].width = 30
m.column_dimensions["C"].width = 60
for row in m.iter_rows(min_row=2):
    for c in row:
        c.alignment = Alignment(vertical="top", wrap_text=True)
m.freeze_panes = "A2"
# Answers for OY-CDJ (held items left out until SEP has answered them)
INCLUDE_HELD = "--include-held" in sys.argv
an = wb.create_sheet("Answers", 1)
A_COLS = [("Record", 32), ("Aircraft", 10), ("S/N", 14), ("Answer", 15), ("Reason", 22), ("Note", 70),
          ("Work order", 12), ("Done date", 12), ("Done TTAF", 11), ("Reference", 16), ("Source", 34)]
AMS_REF = re.compile(r"^AMS (\d{2})\.(\d{2})\.(\d{4})(?: · TTAF (\d+(?:\.\d+)?))?$")


def compliance_cells(a):
    """Work order, done date, done TTAF, reference for a Complied answer.
    The internal "AMS dd.mm.yyyy · TTAF n" text is split into its own
    columns (AMS has no work order numbers)."""
    if a["answer"] != DONE:
        return ["", None, None, ""]
    ref = a.get("ref", "")
    m = AMS_REF.match(ref)
    if not m:
        return ["", None, None, ref]
    done = datetime.date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    ttaf = float(m.group(4)) if m.group(4) else None
    return ["", done, ttaf, "AMS"]
an.append([h for h, _ in A_COLS])
written = held = 0
for r in records:
    a = answers.get(r.get("_key"))
    if not a or not a.get("answer"):
        continue
    if a.get("hold") and not INCLUDE_HELD:
        held += 1
        continue
    line = r["_line"]
    source = {"ams": "AMS " + ", ".join(f"row {n}" for n in r["_evid"]),
              "link": "Carried across the AD–SB link",
              "override": "Decided in the seeding review" + (f" (question {a['hold']})" if a.get("hold") else "")}[a["via"]]
    an.append([r["record"], TAIL, CDJ_SN.get(line, ""), a["answer"], a.get("reason", ""), a["note"],
               *compliance_cells(a), source])
    written += 1
for c in an[1]:
    c.font = Font(bold=True, color="FFFFFF")
    c.fill = hdr
for i, (_, w) in enumerate(A_COLS, start=1):
    an.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w
done_col = [h for h, _ in A_COLS].index("Done date") + 1
for row in an.iter_rows(min_row=2, min_col=done_col, max_col=done_col):
    for c in row:
        c.number_format = "DD.MM.YYYY"
for row in an.iter_rows(min_row=2):
    for c in row:
        c.alignment = Alignment(vertical="top", wrap_text=True)
an.freeze_panes = "B2"
an.auto_filter.ref = an.dimensions
print("answers written:", written, "held back:", held)
wb.save(OUT)

import collections
print("records", len(records))
print(collections.Counter((r["kind"], r["category"]) for r in records))
unplaced = [a for a in ams if not any(f"AMS row {a['row']}:" in r["review"] for r in records) and a["row"] not in (137, 138, 283)]
print("AMS rows not placed:", [(a["row"], a["name"]) for a in unplaced])
tb9 = [r for r in records if "TB 9" in r["affectedTypes"] or r["category"] != "Airframe"]
print("records that can reach OY-CDJ:", len(tb9))
print("subject missing:", [r["record"] for r in records if not r["subject"]])

if "--dump" in sys.argv:
    for r in records:
        a = answers.get(r.get("_key"))
        if a and a["via"] in ("link",):
            print(a["via"], r["_key"], "|", r["subject"][:38], "→", a["answer"], "|", a.get("ref", ""), "|", a["note"])
