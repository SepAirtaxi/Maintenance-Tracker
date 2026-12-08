"""Link sweep: read every AD in a Records workbook on EASA's AD tool and list the
ties to other library records that aren't linked yet.

Usage (from the repo root):
    python tools/adsb-seeding/easa_xref.py temp/oy_cdj_import.xlsx <cache dir>

Keep the cache outside the repo (pages + PDFs, ~10 MB). Needs openpyxl and
PyMuPDF (`fitz`). For each AD (EASA, DGAC France, and FAA ADs as EASA's
"US-" copies) it fetches the AD tool page and its English PDF(s), then prints:
  * the page's Supersedure line and which of the named ADs are in the library;
  * every mention, in the AD's text, of another library record that isn't
    linked to it yet — with the sentence around it, for a person to judge.
Mentions are found by number only, so expect noise (Federal Register page
numbers, FAA amendment numbers such as 39-10085 matching "10-085"). The
judged ties go into build_links.py.

EASA's tool has no page for most pre-2003 DGAC ADs or pre-1990 FAA ADs (HTTP
500): those are listed at the end; the Daher SB index is the only source for
them. mytbm.aero's SB documents need a login.
"""
import html
import json
import os
import re
import sys
import time
import urllib.request

import fitz  # PyMuPDF
import openpyxl

sys.stdout.reconfigure(encoding="utf-8")
SRC, CACHE = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(CACHE, "pages"), exist_ok=True)
os.makedirs(os.path.join(CACHE, "pdf"), exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0"}
LINK_COLS = ["Same AD/SB as", "Calls up", "Terminates", "Supersedes", "Related to"]

ws = openpyxl.load_workbook(SRC)["Records"]
hdr = [c.value for c in ws[1]]
lib = [dict(zip(hdr, r)) for r in ws.iter_rows(min_row=2, values_only=True) if r[0]]
src = lambda r: r["Authority"] or r["Issuer"]

linked = set()
for r in lib:
    for c in LINK_COLS:
        for x in str(r[c] or "").split("\n"):
            if x.strip():
                linked.add((r["Record"], x.strip()))
                linked.add((x.strip(), r["Record"]))

# Records by AD/SB (all parts), and a number pattern for each.
groups = {}
for r in lib:
    groups.setdefault((r["Kind"], src(r), r["Number"]), []).append(r["Record"])


def pattern(kind, source, n):
    if kind == "AD" and source == "DGAC":
        y, s = re.match(r"F-(\d{4})-(\d+)", n).groups()
        return rf"(?<![\d-])(?:F-?)?(?:{y}|{y[2:]})-0*{int(s)}(?!\d)"
    if kind == "AD":
        return rf"(?<![\d-]){re.escape(n)}(?!\d)"
    if source == "Daher":
        return rf"(?<!\d)10[-. ]?{n[3:6]}(?!\d)"
    return rf"(?:SB|MSB|Bulletin)(?: \((?:M?SB)\))?(?: No\.?)? ?{re.escape(n)}[A-Z]?(?!\d)"


pats = {g: re.compile(pattern(*g)) for g in groups}


def get(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return open(path, "rb").read()
    try:
        b = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
    except Exception:
        return b""  # not cached, so a passing network failure is retried next run
    open(path, "wb").write(b)
    time.sleep(0.3)
    return b


def field(lines, label, labels):
    if label not in lines:
        return ""
    out = []
    for l in lines[lines.index(label) + 1:]:
        if l in labels or l.startswith("For help on using"):
            break
        out.append(l)
    return " ".join(out)


LABELS = ["Number", "Issued by", "Issue date", "Effective date", "EASA approval number", "ATA Chapter",
          "Approval Holder / Type Designation", "Revision", "Correction", "Supersedure",
          "Publication(s) and related information", "Remarks", "Download attachments:"]
missing = []
for r in lib:
    if r["Kind"] != "AD" or r["Authority"] not in ("EASA", "DGAC", "FAA"):
        continue
    if r["Record"] != groups[(r["Kind"], src(r), r["Number"])][0]:
        continue  # one look per AD, not per part
    pid = ("US-" if r["Authority"] == "FAA" else "") + r["Number"] + (r["Revision"] or "")
    page = get("https://ad.easa.europa.eu/ad/" + pid, os.path.join(CACHE, "pages", pid + ".html")).decode("utf-8", "replace")
    if "Supersedure" not in page:
        missing.append(pid)
        continue
    body = re.sub(r"<(script|style).*?</\1>", " ", page[page.find("<body"):], flags=re.S)
    lines = [re.sub(r"\s+", " ", l).strip() for l in html.unescape(re.sub(r"<[^>]+>", "\n", body)).split("\n")]
    lines = [l for l in lines if l]
    own_key = (r["Kind"], src(r), r["Number"])
    own = groups[own_key]
    report = []
    sup = field(lines, "Supersedure", LABELS)
    if sup and sup != "None":
        report.append(f"  Supersedure: {sup}")
    text = " ".join(field(lines, l, LABELS) for l in ("Supersedure", "Revision", "Publication(s) and related information"))
    for href in re.findall(r'href="(https://ad\.easa\.europa\.eu/blob/[^"]+)"', page):
        name = urllib.request.unquote(html.unescape(href).split("/blob/")[1].split("/")[0])
        if name.lower().endswith("_fr.pdf"):
            continue
        b = get(html.unescape(href), os.path.join(CACHE, "pdf", pid + "__" + re.sub(r"[^\w.\-()]", "_", name)))
        if b[:4] == b"%PDF":
            with fitz.open(stream=b, filetype="pdf") as doc:
                text += " " + " ".join(p.get_text() for p in doc)
    text = re.sub(r"\s+", " ", text)
    for g, p in pats.items():
        if g == own_key:
            continue
        hits = [m for m in p.finditer(text)]
        if not hits or any((o, x) in linked for o in own for x in groups[g]):
            continue
        m = hits[0]
        report.append(f"  -> {' '.join(g)} (x{len(hits)}): …{text[max(0, m.start() - 160):m.end() + 100]}…")
    if report:
        print(f"\n## {r['Record']}  [{pid}]")
        print("\n".join(report))

print(f"\nNot on EASA's AD tool ({len(missing)}): {', '.join(missing)}")
