"""Parse the saved mytbm.aero documentation index (centerindex.html) into JSON rows."""
import html
import json
import re
import sys

src, out = sys.argv[1], sys.argv[2]
t = open(src, encoding="utf-8", errors="replace").read()

rows = []
for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", t, flags=re.S):
    tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, flags=re.S)
    if len(tds) != 13:
        continue
    def txt(s):
        return html.unescape(re.sub(r"<[^>]+>", "", s)).strip()
    boxes = ["checked" in td for td in tds[6:11]]
    link = re.search(r'href="([^"]+)"', tds[12])
    rows.append(
        {
            "ref": txt(tds[0]),
            "ata": txt(tds[1]),
            "title": re.sub(r"\s+", " ", txt(tds[2])),
            "ad_easa_dgac": txt(tds[3]),
            "ad_faa": txt(tds[4]),
            "level": txt(tds[5]),
            "models": [m for m, b in zip(["TB 9", "TB 10", "TB 20", "TB 21", "TB 200"], boxes) if b],
            "date": txt(tds[11]),
            "link": link.group(1) if link else "",
        }
    )

json.dump(rows, open(out, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
import collections

print("rows", len(rows))
print(collections.Counter(re.match(r"[A-Z]+", r["ref"]).group(0) if re.match(r"[A-Z]+", r["ref"]) else "?" for r in rows))
print(collections.Counter(r["level"] for r in rows))
