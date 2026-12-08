"""Keyword sweep of EASA's AD tool (simple search, all pages, cached).

  python sweep.py <cache dir> <out.json> kw1 kw2 ...
Writes {number: {"cells": [...], "kw": [keywords that found it]}}.
"""
import hashlib
import importlib.util
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("easa", os.path.join(here, "easa_search.py"))
easa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(easa)

CACHE, OUT, KWS = sys.argv[1], sys.argv[2], sys.argv[3:]
os.makedirs(CACHE, exist_ok=True)


def get(url):
    f = os.path.join(CACHE, hashlib.md5(url.encode()).hexdigest() + ".html")
    if os.path.exists(f):
        return open(f, encoding="utf-8").read()
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers=easa.UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                s = r.read().decode("utf-8", "replace")
            open(f, "w", encoding="utf-8").write(s)
            time.sleep(0.3)
            return s
        except Exception as e:  # noqa: BLE001
            print("retry", url, e, file=sys.stderr)
            time.sleep(3)
    return ""


res = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
for kw in KWS:
    page, total, got = 1, None, 0
    while True:
        q = urllib.parse.urlencode({"fi_keyword": kw})
        s = get(f"{easa.ROOT}search/simple/result/page-{page}/?{q}")
        t = re.search(r"of a total of (\d+)", s)
        total = int(t.group(1)) if t else 0
        rows = easa.rows(s)
        for num, cells in rows:
            e = res.setdefault(num, {"cells": cells, "kw": []})
            if kw not in e["kw"]:
                e["kw"].append(kw)
        got += len(rows)
        if not rows or got >= total:
            break
        page += 1
    print(f"{kw!r}: {total}", file=sys.stderr)
    json.dump(res, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(len(res), "unique", file=sys.stderr)
