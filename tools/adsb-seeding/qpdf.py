"""Shared layout for the short questions PDFs sent to SEP (same look as
questions_oy_cdj_pdf.py): styles, small-caps eyebrows, fact tables, the navy
"I'll load" box and the yellow "Your answer" box. Import it from a questions
script in this folder:

    from qpdf import *          # noqa: F403
    story = [...]; build(OUT, story, footer="...", title="...")
"""
import colorsys

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.pdfmetrics import registerFontFamily
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.platypus.flowables import Flowable, HRFlowable

F = "C:/Windows/Fonts/"
pdfmetrics.registerFont(TTFont("Body", F + "segoeui.ttf"))
pdfmetrics.registerFont(TTFont("Body-Bold", F + "segoeuib.ttf"))
pdfmetrics.registerFont(TTFont("Mono", F + "consola.ttf"))
pdfmetrics.registerFont(TTFont("Mono-Bold", F + "consolab.ttf"))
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
Y_BG, Y_EDGE = hsl(45, 92, 92), hsl(38, 85, 53)
G_BG, G_EDGE = hsl(140, 52, 93), hsl(145, 50, 42)
R_BG, R_EDGE = hsl(0, 70, 95), hsl(0, 60, 48)

S = {
    "title": ParagraphStyle("title", fontName="Body-Bold", fontSize=19, leading=23, textColor=NAVY),
    "meta": ParagraphStyle("meta", fontName="Body", fontSize=8.5, leading=12, textColor=MUTED),
    "body": ParagraphStyle("body", fontName="Body", fontSize=9, leading=12.6, textColor=FG, alignment=TA_LEFT),
    "small": ParagraphStyle("small", fontName="Body", fontSize=8, leading=11, textColor=FG),
    "h": ParagraphStyle("h", fontName="Body-Bold", fontSize=11, leading=14, textColor=FG),
    "num": ParagraphStyle("num", fontName="Mono-Bold", fontSize=15, leading=17, textColor=NAVY),
    "answer": ParagraphStyle("answer", fontName="Body", fontSize=9, leading=15, textColor=FG),
}
BOX = "\u25a1"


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


def tinted(label, text, bg, edge):
    t = Table([[EB(label)], [P(text, "body")]], colWidths=[None])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), bg),
        ("LINEBEFORE", (0, 0), (0, -1), 2, edge),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, 0), 5),
        ("TOPPADDING", (0, 1), (-1, 1), 0),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 6),
    ]))
    return t


def load_box(text):
    return tinted("I'll load", text, WASH, NAVY)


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


def item(n, title, ref, parts):
    head = Table([[P(f"{n:02d}", "num"), [EB(ref, 7.5), P(title, "h")]]], colWidths=[11 * mm, None])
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


def build(out, story, footer, title):
    def on_page(c, doc):
        c.saveState()
        c.setFont("Body", 7)
        c.setFillColor(MUTED)
        c.drawString(doc.leftMargin, 10 * mm, footer)
        c.drawRightString(A4[0] - doc.rightMargin, 10 * mm, f"{doc.page}")
        c.restoreState()

    doc = SimpleDocTemplate(out, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm,
                            bottomMargin=18 * mm, title=title, author="AD/SB Manager")
    doc.build(story, onFirstPage=on_page, onLaterPages=on_page)
