#!/usr/bin/env python3
"""Turn a LinkedIn Ad Library reach pull plus Jev labels into sheet-ready CSVs.

Usage:
  python3 reach_tables.py rows.json labels.csv OUT_DIR [--company-id 123] [--competitor NAME]

rows.json   A JSON array of records from ad_library_pull.js (LAL.rows), one per ad.
            Several files can be merged first; records are keyed by ad_id.
labels.csv  Jev's answers: ad_id, unique_id, hook, hook_confidence, style, style_confidence.
            (Expand unique-version answers to every ad_id that shares the copy first.)

Writes to OUT_DIR:
  ads.csv        one row per kept ad, in the Ads-sheet column order (reach mode)
  countries.csv  one row per ad x country, with estimated impressions
  versions.csv   one row per unique copy version, impressions summed across its ads
  dropped.csv    ads removed by the advertiser filter, with the reason

Impression ranges are converted to low / high / mid numbers:
  "< 1k" -> 0 / 1,000 / 500      "10k-20k" -> 10,000 / 20,000 / 15,000
  an open-ended top range such as "1M+" -> low = high = mid = 1,000,000, flagged open_range.
Country "less than 1%" arrives from the pull as 0.5.
"""
import csv
import json
import re
import sys
from pathlib import Path

MULT = {"": 1, "k": 1_000, "m": 1_000_000, "b": 1_000_000_000}


def num(token):
    m = re.fullmatch(r"\s*([\d.,]+)\s*([kKmMbB]?)\s*", token)
    if not m:
        raise ValueError(token)
    return float(m.group(1).replace(",", "")) * MULT[m.group(2).lower()]


def parse_range(text):
    """Return (low, high, mid, open_range) or (None, None, None, False) when absent."""
    t = (text or "").strip().replace("\u2013", "-").replace("\u2014", "-")
    if not t:
        return None, None, None, False
    try:
        if t.startswith("<"):
            hi = num(t[1:])
            return 0.0, hi, hi / 2, False
        if t.startswith(">") or t.endswith("+"):
            lo = num(t.strip(">+ "))
            return lo, lo, lo, True
        if "-" in t:
            a, b = t.split("-", 1)
            lo, hi = num(a), num(b)
            return lo, hi, (lo + hi) / 2, False
        v = num(t)
        return v, v, v, False
    except ValueError:
        return None, None, None, False


def main():
    args = sys.argv[1:]
    if len(args) < 3:
        sys.exit(__doc__)
    rows_path, labels_path, out_dir = Path(args[0]), Path(args[1]), Path(args[2])
    company_id = competitor = None
    if "--company-id" in args:
        company_id = args[args.index("--company-id") + 1]
    if "--competitor" in args:
        competitor = args[args.index("--competitor") + 1]
    out_dir.mkdir(parents=True, exist_ok=True)

    rows = {str(r["ad_id"]): r for r in json.loads(rows_path.read_text())}
    labels = {}
    with labels_path.open(newline="") as f:
        for r in csv.DictReader(f):
            labels[str(r["ad_id"]).strip()] = r

    kept, dropped = [], []
    for r in sorted(rows.values(), key=lambda r: int(r.get("list_position") or 0)):
        if not r.get("advertiser") and not r.get("linkedin_format"):
            dropped.append((r["ad_id"], "no detail page"))
            continue
        if company_id and r.get("advertiser_company_id") and r["advertiser_company_id"] != company_id:
            dropped.append((r["ad_id"], f"advertiser company {r['advertiser_company_id']}"))
            continue
        if company_id and not r.get("advertiser_company_id"):
            promoted = (r.get("promoted_by") or "").lower()
            if not competitor or competitor.lower() not in promoted:
                dropped.append((r["ad_id"], "person advertiser not promoted by the competitor"))
                continue
        kept.append(r)

    with (out_dir / "dropped.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Ad ID", "Reason"])
        w.writerows(dropped)

    ad_cols = [
        "Order", "Hook", "Hook confidence", "Style", "Style confidence", "LinkedIn format",
        "Advertiser", "Paid for by", "Ad type", "Copy", "Ads sharing this copy", "Ad Library link",
        "Ad ID", "Competitor", "Impressions", "Impr low", "Impr high", "Impr mid", "Open range",
        "Ran from", "Ran to", "Top country", "Top country share", "Countries", "Destination",
        "UTM source", "Targeting",
    ]
    copy_count = {}
    for r in kept:
        copy_count[r.get("copy", "")] = copy_count.get(r.get("copy", ""), 0) + 1

    versions = {}
    missing_labels = 0
    with (out_dir / "ads.csv").open("w", newline="") as fa, (out_dir / "countries.csv").open("w", newline="") as fc:
        wa, wc = csv.writer(fa), csv.writer(fc)
        wa.writerow(ad_cols)
        wc.writerow(["Ad ID", "Competitor", "Hook", "Style", "LinkedIn format", "Country", "Share", "Est impressions low", "Est impressions high", "Est impressions mid"])
        for order, r in enumerate(kept, 1):
            lab = labels.get(str(r["ad_id"]), {})
            if not lab:
                missing_labels += 1
            lo, hi, mid, open_range = parse_range(r.get("total_impressions"))
            countries = r.get("countries") or []
            top = max(countries, key=lambda c: c.get("share") or 0) if countries else {}
            ad_type = "company" if r.get("advertiser_company_id") else "thought_leader"
            name = competitor or r.get("advertiser", "")
            wa.writerow([
                order, lab.get("hook", ""), lab.get("hook_confidence", ""), lab.get("style", ""), lab.get("style_confidence", ""),
                r.get("linkedin_format", ""), r.get("advertiser", ""), r.get("paid_for_by", ""), ad_type,
                r.get("copy", ""), copy_count[r.get("copy", "")], f"https://www.linkedin.com/ad-library/detail/{r['ad_id']}",
                str(r["ad_id"]), name, r.get("total_impressions", ""),
                "" if lo is None else int(lo), "" if hi is None else int(hi), "" if mid is None else int(mid), "yes" if open_range else "",
                r.get("ran_from", ""), r.get("ran_to", ""), top.get("country", ""), top.get("share", ""),
                "; ".join(f"{c['country']}:{c['share']}" for c in countries),
                r.get("destination", ""), r.get("utm_source", ""), json.dumps(r.get("targeting") or {}, ensure_ascii=False),
            ])
            for c in countries:
                share = (c.get("share") or 0) / 100
                wc.writerow([
                    str(r["ad_id"]), name, lab.get("hook", ""), lab.get("style", ""), r.get("linkedin_format", ""), c.get("country", ""), c.get("share", ""),
                    "" if lo is None else round(lo * share), "" if hi is None else round(hi * share), "" if mid is None else round(mid * share),
                ])
            key = (r.get("advertiser", ""), r.get("linkedin_format", ""), r.get("copy", ""))
            v = versions.setdefault(key, {"ads": 0, "low": 0.0, "high": 0.0, "mid": 0.0, "hook": lab.get("hook", ""), "style": lab.get("style", ""), "unique_id": lab.get("unique_id", ""), "first_id": str(r["ad_id"])})
            v["ads"] += 1
            for k, x in (("low", lo), ("high", hi), ("mid", mid)):
                v[k] += x or 0

    with (out_dir / "versions.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Unique ID", "Hook", "Style", "LinkedIn format", "Advertiser", "Copy", "Ads", "Impr low", "Impr high", "Impr mid", "Example link"])
        for (adv, fmt, copy), v in sorted(versions.items(), key=lambda kv: -kv[1]["mid"]):
            w.writerow([v["unique_id"], v["hook"], v["style"], fmt, adv, copy, v["ads"], int(v["low"]), int(v["high"]), int(v["mid"]), f"https://www.linkedin.com/ad-library/detail/{v['first_id']}"])

    print(json.dumps({"kept": len(kept), "dropped": len(dropped), "versions": len(versions), "ads_missing_labels": missing_labels}))


if __name__ == "__main__":
    main()
