"""Federal Register sweep: FAA final rules (ADs) by full-text term.

  python fr.py <out.json> term1 term2 ...
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")
OUT, TERMS = sys.argv[1], sys.argv[2:]
API = "https://www.federalregister.gov/api/v1/documents.json"
res = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
for term in TERMS:
    page, n = 1, 0
    while True:
        q = [("conditions[term]", term), ("conditions[agencies][]", "federal-aviation-administration"),
             ("conditions[type][]", "RULE"), ("per_page", "100"), ("page", str(page)), ("order", "oldest")]
        for f in ("title", "publication_date", "document_number", "docket_ids", "html_url", "abstract"):
            q.append(("fields[]", f))
        url = API + "?" + urllib.parse.urlencode(q)
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        d = json.loads(urllib.request.urlopen(req, timeout=60).read())
        for x in d.get("results", []):
            if "Airworthiness Directives" not in x["title"]:
                continue
            ad = next((i[3:] for i in x["docket_ids"] or [] if i.startswith("AD ")), None)
            key = ad or x["document_number"]
            e = res.setdefault(key, {"title": x["title"], "date": x["publication_date"], "url": x["html_url"],
                                     "abstract": x.get("abstract"), "terms": []})
            if term not in e["terms"]:
                e["terms"].append(term)
            n += 1
        if page >= (d.get("total_pages") or 1):
            break
        page += 1
        time.sleep(0.3)
    print(f"{term!r}: {n}", file=sys.stderr)
json.dump(res, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(len(res), "unique", file=sys.stderr)
