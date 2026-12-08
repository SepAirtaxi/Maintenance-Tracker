"""Explore EASA's AD tool: taxonomy tree and filtered search.

  python easa.py tree <node>                 children of a node (letter or id)
  python easa.py find <letter> <text>        TC holders under a letter containing text
  python easa.py search <basket ids,> <tree>  all result pages, one line per AD
  python easa.py kw <keyword>                keyword search, all pages
"""
import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")
UA = {"User-Agent": "Mozilla/5.0"}
ROOT = "https://ad.easa.europa.eu/"


def post(url, fields):
    data = urllib.parse.urlencode(fields, doseq=True).encode()
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def tree(node):
    return json.loads(post(ROOT + "json/", {"node": node}))


def rows(page_html):
    """(number, issue date, subject, holders/types text) per result row."""
    out = []
    for tr in re.findall(r"(?s)<tr[^>]*>(.*?)</tr>", page_html):
        m = re.search(r'href="https://ad.easa.europa.eu/ad/([^"]+)"', tr)
        if not m:
            continue
        cells = [html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", c))).strip()
                 for c in re.findall(r"(?s)<td[^>]*>(.*?)</td>", tr)]
        cells = [c for c in cells if c]
        out.append((m.group(1), cells))
    return out


def search(fields):
    seen, page, total = {}, 1, None
    while True:
        s = post(ROOT + f"search/advanced/result/page-{page}/", fields)
        t = re.search(r"of a total of (\d+)", s)
        total = int(t.group(1)) if t else 0
        new = 0
        for num, cells in rows(s):
            if num not in seen:
                seen[num] = cells
                new += 1
        if new == 0 or len(seen) >= total:
            break
        page += 1
        time.sleep(0.5)
    return total, seen


def base_fields(classes=("AD", "EAD")):
    return {"fi_action": "advanced", "fi_keyword": "", "fi_adclass[]": list(classes),
            "fi_date_start": "", "fi_date_end": "", "fi_notification": "N", "is_default": "N"}


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "tree":
        for x in tree(sys.argv[2]):
            print(x["id"], "|", x["text"], "|", x["cls"])
    elif cmd == "find":
        for x in tree(sys.argv[2]):
            if sys.argv[3].upper() in x["text"].upper():
                print(x["id"], "|", x["text"], "|", x["cls"])
    elif cmd == "search":
        f = base_fields()
        f["fi_basket[]"] = sys.argv[2].split(",")
        f["fi_tree"] = sys.argv[3]
        total, res = search(f)
        print("total", total, "got", len(res))
        for n, c in res.items():
            print(n, "|", " | ".join(c)[:300])
    elif cmd == "kw":
        f = base_fields()
        f["fi_keyword"] = sys.argv[2]
        f["fi_tree"] = ""
        total, res = search(f)
        print("total", total, "got", len(res))
        for n, c in res.items():
            print(n, "|", " | ".join(c)[:300])
