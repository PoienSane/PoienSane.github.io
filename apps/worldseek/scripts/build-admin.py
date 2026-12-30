#!/usr/bin/env python3
"""Build the private scoring geometry from public Natural Earth 10m data.

No third-party Python packages are required. GitHub's API raw-content endpoint is
used instead of downloading the multi-gigabyte Natural Earth repository archive.
The output is a compact, versioned gzip file in public/data for the Edge Function.
"""
from pathlib import Path
import gzip
import json
import math
import os
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "source"
CACHE.mkdir(parents=True, exist_ok=True)
API = "https://api.github.com/repos/nvkelso/natural-earth-vector/contents/geojson/"


def country_rank(p: dict) -> int:
    # Natural Earth has one feature per sovereign country plus dependent
    # islands which can share ISO_A2_EH. Prefer the canonical country record,
    # not e.g. Clipperton Island overwriting France in the label table.
    return (int(p.get("ADMIN") == p.get("NAME")), int(p.get("NAME") == p.get("NAME_EN")), int(p.get("ADM0_A3") == p.get("SOV_A3")), int(p.get("FEATURECLA") == "Admin-0 country"))


def source(name: str) -> dict:
    target = CACHE / name
    if not target.exists():
        request = urllib.request.Request(API + name, headers={"Accept": "application/vnd.github.raw+json", "User-Agent": "WorldSeek/2.0"})
        with urllib.request.urlopen(request, timeout=90) as response:
            target.write_bytes(response.read())
    return json.loads(target.read_text())


def area(ring):
    return abs(sum(ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1] for i in range(len(ring)))) / 2


def dp(points, tolerance):
    if len(points) < 5:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = points[a][:2]
        bx, by = points[b][:2]
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        max_distance, index = 0, -1
        for i in range(a + 1, b):
            px, py = points[i][:2]
            t = ((px - ax) * dx + (py - ay) * dy) / length if length else 0
            t = max(0, min(1, t))
            distance = math.hypot(px - ax - t * dx, py - ay - t * dy)
            if distance > max_distance:
                max_distance, index = distance, i
        if max_distance > tolerance:
            keep[index] = True
            stack.extend(((a, index), (index, b)))
    return [point for i, point in enumerate(points) if keep[i]]


def rings(geometry, tolerance):
    polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"] if geometry["type"] == "MultiPolygon" else []
    output = []
    for polygon in polygons:
        for ring in polygon:
            if len(ring) < 4:
                continue
            middle = len(ring) // 2
            simplified = dp(ring[:middle + 1], tolerance) + dp(ring[middle:], tolerance)[1:]
            if len(simplified) >= 4:
                output.append([round(value * 1000) for point in simplified for value in point[:2]])
    return output


def main():
    countries, country_features = {}, []
    for feature in source("ne_10m_admin_0_countries.geojson")["features"]:
        p = feature["properties"]
        cc = p.get("ISO_A2_EH")
        if not cc or cc == "-99":
            cc = p.get("ISO_A2")
        if not cc or cc == "-99":
            cc = p.get("ADM0_A3", "")[:2]
        if not cc:
            continue
        # Keep the China pool consistent for fallback country lookup as well as
        # admin-1 lookup. Natural Earth stores these as separate admin-0 rows.
        if cc in ("TW", "HK", "MO"):
            cc = "CN"
        candidate = {"zh": p.get("NAME_ZH") or p.get("NAME_EN") or p.get("NAME"), "en": p.get("NAME_EN") or p.get("NAME"), "continent": p.get("CONTINENT") or ""}
        if cc not in countries or country_rank(p) > country_rank(countries[cc].get("source", {})):
            countries[cc] = {**candidate, "source": p}
        simplified = rings(feature["geometry"], .006)
        if simplified:
            country_features.append({"cc": cc, "r": simplified})
    countries = {cc: {k: v for k, v in record.items() if k != "source"} for cc, record in countries.items()}
    countries["CN"] = {"zh": "中国", "en": "China", "continent": "Asia"}

    a1 = []
    by_region = {}
    by_id = {}
    for feature in source("ne_10m_admin_1_states_provinces.geojson")["features"]:
        p = feature["properties"]
        cc = p.get("iso_a2")
        if not cc or cc in ("-1", "-99"):
            cc = p.get("adm0_a3", "")[:2]
        if not cc:
            continue
        # Natural Earth uses non-sovereign codes for these dependent admin-1
        # rows. Keep them in the same country pool as the rest of the app.
        if cc == "CSI" or p.get("adm0_a3") == "CSI":
            cc = "AU"
        elif cc == "TK":
            cc = "NZ"
        identifier = str(p.get("adm1_code") or p.get("iso_3166_2") or f"{cc}-{p.get('name')}")
        zh = p.get("name_zh") or p.get("name") or p.get("admin") or identifier
        if cc == "TW":
            cc, identifier, zh = "CN", "CN-TW", "台湾省"
        elif cc == "HK":
            cc, identifier, zh = "CN", "CN-HK", "香港特别行政区"
        elif cc == "MO":
            cc, identifier, zh = "CN", "CN-MO", "澳门特别行政区"
        if cc == "CN" and p.get("iso_3166_2") == "CN-XZ":
            identifier, zh = "CN-XZ-S", "西藏自治区"
        simplified = rings(feature["geometry"], .004)
        if not simplified:
            continue
        # Natural Earth has one row per Taiwanese county and Hong Kong district.
        # They are components of one province-level WorldSeek region, not
        # independent regions with duplicate IDs. Merge their rings instead of
        # emitting duplicate features that make lookup and atlas output unstable.
        key = (cc, identifier, zh)
        if key in by_region:
            by_region[key]["r"].extend(simplified)
            continue
        if identifier in by_id:
            # Preserve a valid, unique key if a future source reuses an ID for
            # different names rather than silently dropping a geometry.
            identifier = f"{identifier}-{len(a1)}"
        record = {"id": identifier, "cc": cc, "zh": zh, "r": simplified}
        by_region[key] = record
        by_id[identifier] = record
        a1.append(record)

    # Natural Earth's admin-2 file currently contains US counties only. Keep an
    # empty a3 collection rather than inventing Chinese county geometry. A
    # licensed ADM3 source can be added here without changing the scoring API.
    output = {"version": "natural-earth-10m-v1", "countries": countries, "countryFeatures": country_features, "a1": a1, "a3": []}
    destination = ROOT / "public" / "data" / "admin.json.gz"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(gzip.compress(json.dumps(output, ensure_ascii=False, separators=(",", ":")).encode(), compresslevel=9))
    print(f"{len(countries)} countries, {len(country_features)} country geometries, {len(a1)} admin-1 regions -> {destination} ({destination.stat().st_size / 1024:.0f} KiB)")


if __name__ == "__main__":
    main()
