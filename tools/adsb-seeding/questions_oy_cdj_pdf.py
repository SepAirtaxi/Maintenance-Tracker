"""OY-CDJ — the questions to settle before its AD/SB answers are loaded."""
import colorsys
import sys

from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus.flowables import Flowable, HRFlowable
from reportlab.platypus import (KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle)

OUT = sys.argv[1]
F = "C:/Windows/Fonts/"
pdfmetrics.registerFont(TTFont("Body", F + "segoeui.ttf"))
pdfmetrics.registerFont(TTFont("Body-Bold", F + "segoeuib.ttf"))
pdfmetrics.registerFont(TTFont("Body-Light", F + "segoeuil.ttf"))
pdfmetrics.registerFont(TTFont("Mono", F + "consola.ttf"))
pdfmetrics.registerFont(TTFont("Mono-Bold", F + "consolab.ttf"))
from reportlab.pdfbase.pdfmetrics import registerFontFamily
registerFontFamily("Body", normal="Body", bold="Body-Bold", italic="Body", boldItalic="Body-Bold")
registerFontFamily("Mono", normal="Mono", bold="Mono-Bold", italic="Mono", boldItalic="Mono-Bold")


def hsl(h, s, l):
    r, g, b = colorsys.hls_to_rgb(h / 360, l / 100, s / 100)
    return colors.Color(r, g, b)


FG = hsl(220, 24, 14)
NAVY = hsl(218, 45, 24)
MUTED = hsl(220, 9, 42)
RULE = colors.Color(FG.red, FG.green, FG.blue, alpha=0.18)
WASH = hsl(220, 14, 95)
Y_BG, Y_EDGE, Y_FG = hsl(45, 92, 92), hsl(38, 85, 53), hsl(32, 78, 30)
G_BG, G_EDGE = hsl(140, 52, 93), hsl(145, 50, 42)

S = {
    "eyebrow": ParagraphStyle("eyebrow", fontName="Body-Bold", fontSize=7.5, leading=10, textColor=MUTED),
    "title": ParagraphStyle("title", fontName="Body-Bold", fontSize=19, leading=23, textColor=NAVY),
    "meta": ParagraphStyle("meta", fontName="Body", fontSize=8.5, leading=12, textColor=MUTED),
    "body": ParagraphStyle("body", fontName="Body", fontSize=9, leading=12.6, textColor=FG, alignment=TA_LEFT),
    "small": ParagraphStyle("small", fontName="Body", fontSize=8, leading=11, textColor=FG),
    "label": ParagraphStyle("label", fontName="Body-Bold", fontSize=6.8, leading=9, textColor=MUTED),
    "h": ParagraphStyle("h", fontName="Body-Bold", fontSize=11, leading=14, textColor=FG),
    "num": ParagraphStyle("num", fontName="Mono-Bold", fontSize=15, leading=17, textColor=NAVY),
    "answer": ParagraphStyle("answer", fontName="Body", fontSize=9, leading=15, textColor=FG),
}


def eb(text):
    """Small-caps style eyebrow: upper case, letter-spaced."""
    # Letter-spaced capitals: hair spaces between letters, a wider gap between words.
    return " ".join(" ".join(w) for w in text.upper().split(" "))


class Eyebrow(Flowable):
    """Small-caps label: bold capitals with real letter spacing (tracking)."""

    def __init__(self, text, size=6.8, color=None):
        super().__init__()
        self.text, self.size, self.color = text.upper(), size, color or MUTED

    def wrap(self, aw, ah):
        return aw, self.size * 1.45

    def draw(self):
        t = self.canv.beginText(0, self.size * 0.3)
        t.setFont("Body-Bold", self.size)
        t.setCharSpace(self.size * 0.14)
        t.setFillColor(self.color)
        t.textOut(self.text)
        self.canv.drawText(t)


def EB(text, size=6.8):
    return Eyebrow(text, size)


def P(text, style="body"):
    return Paragraph(text, S[style])


def mono(t):
    return f'<font name="Mono">{t}</font>'


BOX = "\u25a1"


def facts(rows):
    """Two-column fact table: small-caps label | text."""
    t = Table([[EB(k), P(v, "body")] for k, v in rows], colWidths=[27 * mm, None])
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (0, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 1.6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1.6),
        ("TOPPADDING", (0, 0), (0, -1), 3.2),
    ]))
    return t


def load_box(text):
    t = Table([[EB("I'll load")], [P(text, "body")]], colWidths=[None])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), WASH),
        ("LINEBEFORE", (0, 0), (0, -1), 2, NAVY),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, 0), 5),
        ("TOPPADDING", (0, 1), (-1, 1), 0),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 6),
    ]))
    return t


def answer_box(options, lines=1):
    rows = [[EB("Your answer")]]
    for o in options:
        rows.append([P(f'<font name="Body" size="11">{BOX}</font>&nbsp;&nbsp;{o}', "answer")])
    for _ in range(lines):
        rows.append([P("&nbsp;", "answer")])
    t = Table(rows, colWidths=[None])
    st = [
        ("BOX", (0, 0), (-1, -1), 0.6, Y_EDGE),
        ("BACKGROUND", (0, 0), (-1, -1), Y_BG),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, 0), 5),
        ("TOPPADDING", (0, 1), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 6),
    ]
    for i in range(len(rows) - lines, len(rows)):
        st.append(("LINEBELOW", (0, i), (-1, i), 0.4, Y_EDGE))
    t.setStyle(TableStyle(st))
    return t


def item(n, title, ad, parts):
    head = Table([[P(f"{n:02d}", "num"), [EB(ad, 7.5), P(title, "h")]]], colWidths=[11 * mm, None])
    head.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    rule = HRFlowable(width="100%", thickness=0.6, color=RULE, spaceBefore=0, spaceAfter=0)
    body = [rule, Spacer(1, 6), head, Spacer(1, 3)]
    for p in parts:
        body += [p, Spacer(1, 4)]
    return KeepTogether(body + [Spacer(1, 8)])


def table(header, rows, widths):
    data = [[EB(h) for h in header]] + [[P(c, "small") for c in r] for r in rows]
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, 0), 0.6, RULE),
        ("LINEBELOW", (0, 1), (-1, -1), 0.3, RULE),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
    ]))
    return t


story = []
story += [
    EB("AD/SB Manager · seeding", 7.5),
    P("OY-CDJ — questions before loading", "title"),
    P(f"TB 9 Tampico Club · MSN {mono('1271')} · engine O-320-D2A S/N {mono('L-14697-39A')} · prop Sensenich 74DM6S8 S/N {mono('A55854')} · "
      f"from the AMS export of {mono('07.12.2026')}", "meta"),
    Spacer(1, 10),
]

summary = Table([[
    [EB("What's ready"),
     P("I've worked out an answer for all <b>198</b> AD/SB lines that reach OY-CDJ, treating the AMS export as correct: "
       f"repeat task in AMS → <b>Active in AMP</b>; done once → <b>Complied</b> with the AMS date as the reference. "
       f"Result: {mono('165')} Complied · {mono('19')} Active in AMP · {mono('12')} Not applicable · {mono('2')} left for Review. "
       "Every note says it came from AMS, and each answer is stamped with your initials when you import it."),
     Spacer(1, 4),
     P("Below are the points where AMS is missing something, disagrees with itself or with the AD. Items 1–7 are from my "
       "review; 8 and 9 came up while working out the answers. The answers in items 2, 3, 6 and 8 wait for you; "
       "the rest load as described unless you say otherwise. <b>Nothing goes into the app until you've answered.</b>"),
     Spacer(1, 4),
     P("Tick and write on the sheet, or reply in chat with item numbers — e.g. "
       "<i>“3: Hi-Chrome fitted · 5: L/H 08062761, R/H 21061045 · rest OK”</i>.", "small")],
]], colWidths=[None])
summary.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, -1), G_BG),
    ("LINEBEFORE", (0, 0), (0, -1), 2, G_EDGE),
    ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
    ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
]))
story += [summary, Spacer(1, 12)]

story.append(item(1, "Gimbal joints AD not in AMS", "DGAC AD F-2003-368 R2 · SB 10-130 R2", [
    facts([
        ("The AD", "All TB models. Inspect the aileron and elevator control gimbal joints within 300 FH / 12 months "
                   "(or 50 FH), then every 110 FH or 14 months. R2 leaves out aircraft modified per "
                   "SB 10-140 / MOD 10-0209-27."),
        ("AMS", f"Neither the AD nor SB 10-130 is listed. SB 10-140 (new gimbal joints) accomplished {mono('11.07.2023')}."),
    ]),
    load_box("AD steps (3.1) and (3.2) and SB 10-130 → <b>Not applicable</b> — SB 10-140 embodied. "
             "Worth a look for the other TBs: any without SB 10-140 need this AD in AMS."),
    answer_box(["OK", "Instead:"]),
]))

story.append(item(2, "Newer connecting-rod AD not in AMS", "FAA AD 2026-04-11 · Lycoming SB 630 B", [
    facts([
        ("The AD", f"Connecting rod bushing inspection / replacement per Lycoming MSB 630B. Effective {mono('08.04.2026')}; "
                   "supersedes FAA AD 2024-21-02 (MSB 630A)."),
        ("AMS", f"AD 2024-21-02 accomplished {mono('19.11.2024')}; 'SB 630 (Lyc.)' accomplished {mono('25.04.2022')}. "
                "AD 2026-04-11 is not listed."),
    ]),
    load_box("AD 2024-21-02 → Complied (it's superseded, so it stays out of sight). "
             "<b>AD 2026-04-11 and SB 630 B → no answer</b>: they'll sit in the Review list as Not assessed, unless you tell me now."),
    answer_box(["Leave both for Review — I'll assess them in the app", "Complied on (date):", "Not applicable because:"]),
]))

story.append(item(3, "Exhaust valve guides — 440 h or 1000 h?", "EASA AD 2005-0023 R3 · Lycoming SB 388 C", [
    facts([
        ("The AD", "Find out whether the engine has 'Hi-Chrome' exhaust valve guides (Lycoming SI 1485A). If it has, nothing "
                   "more. If not: inspect per SB 388C and repeat <b>every 440 h</b>."),
        ("AMS", f"AD accomplished {mono('19.04.2010')}; SB 388C as a repeat task <b>every 1000 h</b>."),
    ]),
    load_box(f"Step 2.A (find out) → Complied, AMS {mono('19.04.2010')}. SB 388C → Active in AMP. "
             "<b>Step 2.B (the 440 h inspection) waits for your answer.</b>"),
    answer_box(["Hi-Chrome guides fitted → 2.B Not applicable (the 1000 h task is the AMP's own choice)",
                "Not fitted → 2.B Active in AMP, and the AMS interval needs to come down to 440 h",
                "Don't know — leave 2.B for Review"], lines=0),
]))

story.append(item(4, "AMS dates that don't fit the AD", "No change to what loads", [
    table(["AD", "Required", "AMS says"], [
        ["EASA AD 2007-0101 (3) — steel door hooks P/N TB 10 250 72 101", f"by {mono('31.12.2011')}",
         f"{mono('10.02.2015')}. AMS also still repeats SB 10-058 R2 every 100 h / 12 mth — the AD's repeat inspection ended "
         "with the steel hooks; is the task still wanted (it may cover the rest of the SB)?"],
        ["DGAC AD F-1999-319 B — fin junction doubler check", f"within 50 h of {mono('22.07.1999')}",
         f"{mono('21.06.2024')} ('See attach doc.')"],
        ["FAA AD 2006-12-07 — ECi cylinders", f"effective {mono('11.07.2006')}", f"{mono('31.08.2005')} — before the AD existed"],
    ], [58 * mm, 30 * mm, None]),
    load_box("Complied with the AMS dates as they are. The repeat steps these ADs end (2007-0101 (2), F-1999-319 A) → "
             "Complied, “ended by” the final step. SB 10-058 R2 → Active in AMP. Fix the dates in AMS if you want them right."),
    answer_box(["OK", "Instead:"]),
]))

story.append(item(5, "Which magnetos are fitted?", "Champion (Slick) SB 2-19 B · SB 1-24 A (= Lycoming SB 660)", [
    facts([
        ("AMS", f"Four magneto S/Ns: component list L/H 4373 {mono('08062761')}, R/H 66GP-0SANN {mono('21061045')}; "
                f"500 h tasks L/H 4373 {mono('11091843')}, R/H 4370 {mono('07031787')}. SB 2-19A runs every 400 h against "
                f"{mono('15050310')}; SB 1-24A accomplished {mono('19.11.2024')}."),
        ("The SBs", f"SB 2-19: AMS has rev A ({mono('15021147')}–{mono('19020180')}); rev B is current and I couldn't read its range. "
                    f"SB 1-24 A: {mono('23030001')}–{mono('23100414')}. None of the four S/Ns falls in either range."),
    ]),
    load_box("As AMS has it: SB 2-19 B → Active in AMP; SB 1-24 A → Complied. If the fitted magnetos are outside both ranges, "
             "both become Not applicable (S/N outside range) — and the 400 h task could come out of AMS."),
    answer_box(["Load as AMS", "Both Not applicable — fitted magnetos: L/H S/N ____________  R/H S/N ____________"], lines=0),
]))

story.append(item(6, "Serial numbers that don't match the fitted parts", "Propeller · carburettor · unknown units", [
    facts([
        ("Propeller", f"AMS recorded FAA ADs 2003-13-17 (T and W Propellers) and 60-11-08 against prop {mono('A54380')}, and "
                      f"2005-14-11 (Southern California Propeller Service) against {mono('A54345')}. Fitted: {mono('A55854')}. "
                      "Answers belong to the prop, so the old entries can't be used for A55854."),
        ("Carburettor", f"Two in AMS: MA-4SPA P/N 10-5217 S/N {mono('BL2415632')} ({mono('05.09.2025')}) and P/N 10-5135 "
                        f"S/N {mono('DC32009')}. Lyc SB 366C (50 h task) runs against S/N {mono('75007602')}, SB 582A was "
                        f"done on {mono('DC32009')}. No change to what loads — tidy-up for AMS."),
        ("Unknown", f"S/N {mono('19297')} (Danish LDD 2000-230-434 R1) and {mono('43813')} (EASA SIB 2011-15R3, left out) — "
                    "which units are they?"),
    ]),
    load_box("For prop A55854: 2003-13-17 and 2005-14-11 → <b>Not applicable</b> — not returned to service by those shops; "
             "60-11-08 → <b>Complied</b> — retaining bolts retorqued when A55854 was fitted."),
    answer_box(["OK", "Instead (who last overhauled A55854?):"]),
]))

story.append(item(7, "“Accomplished” in AMS often means “looked at”", "131 rows from the 2010 take-on", [
    facts([
        ("AMS", f"131 rows carry the take-on dates ({mono('19.04.2010')}, {mono('10.05.2010')}, {mono('11.05.2010')}) — "
                "including Daher SBs for the TB 10 / TB 20 only. So the take-on meant “reviewed”, not always “done”."),
    ]),
    load_box("As AMS says: <b>Complied</b> with the AMS date and the note “2010 AMS take-on entry”, for every one that reaches "
             "OY-CDJ (TB 10 / 20-only SBs give OY-CDJ no line at all). <b>Six exceptions</b>, where AMS's own component list "
             "shows the item isn't there, load as <b>Not applicable — not fitted</b>: EASA ADs 2009-0251-E, 2009-0262 R1, "
             "2010-0062 R1 (FFE extinguishers) and 2009-0278 (SICLI) — H3R A344T fitted; FAA ADs 2020-19-06 and 2015-02-07 "
             "(propeller governor) — fixed-pitch prop."),
    answer_box(["OK", "Load the six exceptions exactly as AMS (Complied)"], lines=0),
]))

story.append(item(8, "Wing front attachments — which steps are done?", "EASA AD 2018-0030 R1 · Daher SB 10-081-57", [
    P("I split the AD into its steps. AMS tracks it as three repeat tasks: AD 2018-0030 every 2000 h / 3000 ldg, "
      "SB 10-081 every 4000 h / 6000 ldg and every 8000 h / 12000 ldg (last ones in 2021 at ~36 000 landings). "
      f"For a Group 1 TB 9 (MSN {mono('1271')}) that only adds up if both reinforcements are embodied — so I read it as:"),
    table(["Step", "What the AD asks", "I'll load"], [
        ["(1) (2)", "Repeat inspection, wing side, without the kit — and repair on findings", "Complied — ended by (3)"],
        ["(3)", "Reinforce the wing-side attachment (kit OPT10911002)", "Complied — date not in AMS"],
        ["(4) (6)", "Inspect the reinforced wing side every 2000 h / 3000 ldg — and act on findings", "Active in AMP"],
        ["(9) (10)", "Inspect the fuselage side every 2000 h / 3000 ldg — and act on findings", "Active in AMP"],
        ["(11)", "Reinforce the fuselage-side attachment", "Complied — date not in AMS"],
        ["(12)", "Replace the reinforced fuselage-side attachment every 8000 h / 12000 ldg", "Active in AMP"],
    ], [16 * mm, None, 46 * mm]),
    answer_box(["Both reinforcements embodied — wing side on ____________  fuselage side on ____________ (dates if known)",
                "Not like that:"]),
]))

story.append(item(9, "Three ADs I couldn't identify", "FAA 55-02-02 · FAA 75-08-09 · LDD 2000-230-434", [
    P(f"FAA AD {mono('55-02-02')} (engine) · FAA AD {mono('75-08-09')} (engine — tied to Lycoming SI 1272) · "
      f"Danish LDD {mono('2000-230-434 R1')} (S/N {mono('19297')}). Not on EASA's AD site and not found elsewhere. "
      "They load as Complied per AMS, with the subject “(subject to be confirmed)” — fill it in on the record page later, "
      "or write it here."),
    answer_box([f"55-02-02:", f"75-08-09:", "LDD 2000-230-434 R1:"], lines=0),
]))


def on_page(c, doc):
    c.saveState()
    c.setFont("Body", 7)
    c.setFillColor(MUTED)
    c.drawString(doc.leftMargin, 10 * mm, "OY-CDJ · AD/SB questions before loading · prepared 07.12.2026")
    c.drawRightString(A4[0] - doc.rightMargin, 10 * mm, f"{doc.page}")
    c.restoreState()


doc = SimpleDocTemplate(OUT, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=18 * mm,
                        title="OY-CDJ — AD/SB questions before loading", author="AD/SB Manager")
doc.build(story, onFirstPage=on_page, onLaterPages=on_page)
print("written", OUT)
