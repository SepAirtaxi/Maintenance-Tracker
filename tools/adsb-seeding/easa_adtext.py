"""Fetch EASA AD-tool page + English PDF text for AD numbers (cached).

  python adtext.py <cache dir> <out dir> NUM [NUM ...]
Writes <out dir>/<NUM>.txt: page summary + PDF text.
"""
import html
import os
import re
import sys
import time
import urllib.request

import fitz  # PyMuPDF

sys.stdout.reconfigure(encoding="utf-8")
CACHE, OUT, NUMS = sys.argv[1], sys.argv[2], sys.argv[3:]
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT, exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0"}


def fetch(url, path):
    if os.path.exists(path):
        return open(path, "rb").read()
    req = urllib.request.Request(url, headers=UA)
    b = urllib.request.urlopen(req, timeout=90).read()
    open(path, "wb").write(b)
    time.sleep(0.3)
    return b


for n in NUMS:
    try:
        page = fetch(f"https://ad.easa.europa.eu/ad/{n}", os.path.join(CACHE, n + ".html")).decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        print(n, "page failed", e)
        continue
    t = re.sub(r"(?s)<script.*?</script>|<style.*?</style>", "", page)
    t = html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t)))
    i = t.find("Issued by")
    summary = t[max(0, i - 200): t.find("For help on using")] if i >= 0 else t[:2000]
    pdfs = re.findall(r'href="(https://ad\.easa\.europa\.eu/blob/[^"]+\.pdf/[^"]*)"', page)
    pdfs = [p for p in pdfs if not re.search(r"_(fr|de|es|it)\.pdf", p, re.I)] or pdfs
    text = ""
    for k, p in enumerate(pdfs[:2]):
        try:
            b = fetch(p, os.path.join(CACHE, f"{n}_{k}.pdf"))
            with fitz.open(stream=b, filetype="pdf") as doc:
                text += "\n".join(pg.get_text() for pg in doc)
        except Exception as e:  # noqa: BLE001
            text += f"\n[pdf failed {p}: {e}]"
    open(os.path.join(OUT, n + ".txt"), "w", encoding="utf-8").write(summary + "\n\n=== PDF ===\n" + text)
    print(n, len(pdfs), "pdf,", len(text), "chars")
