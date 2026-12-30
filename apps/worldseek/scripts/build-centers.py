#!/usr/bin/env python3
"""Build deterministic, approximate demo centres from Natural Earth admin data.

These are UI training centres, not camera coordinates or a production question
bank. The source GeoJSON files are intentionally ignored by git; the generated
JSON is committed so the offline adapter remains reproducible without a download.
"""
from __future__ import annotations

import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ADMIN0 = ROOT / "data/source/ne_10m_admin_0_countries.geojson"
ADMIN1 = ROOT / "data/source/ne_10m_admin_1_states_provinces.geojson"
OLD = ROOT / "src/lib/demo-centers.json"
OUT = ROOT / "src/lib/demo-centers.json"
CONTINENTS = {"Europe", "Asia", "North America", "South America", "Africa", "Oceania"}
CHINA_EXCLUDED = {"CN", "TW", "HK", "MO"}


def load(path: Path):
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)["features"]


def point(value, minimum=-180, maximum=180):
    return isinstance(value, (int, float)) and math.isfinite(value) and minimum <= value <= maximum


def continent(properties):
    value = properties.get("CONTINENT")
    if value in CONTINENTS:
        return value
    region = properties.get("REGION_UN")
    if region in CONTINENTS:
        return region
    if region == "Americas":
        subregion = properties.get("SUBREGION") or ""
        return "South America" if "South" in subregion else "North America"
    return None


def country_centres(features):
    # ISO_A2_EH is preferable: Natural Earth uses -99 for a few countries in
    # ISO_A2 even though the extended code is available (for example France).
    candidates = {}
    for feature in features:
        p = feature["properties"]
        cc = p.get("ISO_A2_EH") if re.fullmatch(r"[A-Z]{2}", p.get("ISO_A2_EH") or "") else p.get("ISO_A2")
        if not re.fullmatch(r"[A-Z]{2}", cc or "") or cc in CHINA_EXCLUDED:
            continue
        region = continent(p)
        lat, lon = p.get("LABEL_Y"), p.get("LABEL_X")
        if not region or not point(lat, -90, 90) or not point(lon):
            continue
        row = {
            "cc": cc,
            "country": p.get("NAME_ZH") or p.get("NAME_EN") or cc,
            "continent": region,
            "lat": round(float(lat), 6),
            "lon": round(float(lon), 6),
        }
        # Prefer a sovereign/country representation over a dependency with the
        # same ISO code. This prevents duplicate and mislabeled demo centres.
        rank = {"Sovereign country": 0, "Country": 1, "Disputed": 2, "Dependency": 3}.get(p.get("TYPE"), 4)
        population = p.get("POP_EST") if isinstance(p.get("POP_EST"), (int, float)) else 0
        previous = candidates.get(cc)
        if previous is None or (rank, -population) < (previous[0], -previous[1]):
            candidates[cc] = (rank, population, row)
    return [candidates[cc][2] for cc in sorted(candidates)]


def china_centres(admin0, admin1, previous):
    aliases = {"内蒙": ["内蒙古"], "黑龙": ["黑龙江"]}
    result = []
    for old in previous:
        key = old["key"]
        # The Paracel feature is not a province in the knowledge catalogue and
        # was already excluded by demo-bank.ts; do not carry it into new data.
        if key == "西沙群岛":
            continue
        if key == "台湾":
            matches = [f for f in admin0 if f["properties"].get("ADM0_A3") == "TWN"]
        elif key == "香港":
            matches = [f for f in admin0 if f["properties"].get("ADM0_A3") == "HKG"]
        else:
            names = [key, *aliases.get(key, [])]
            allowed = {"CHN", "MAC"} if key == "澳门" else {"CHN"}
            matches = [
                f for f in admin1
                if f["properties"].get("adm0_a3") in allowed
                and any((f["properties"].get("name_zh") or "").startswith(name) for name in names)
            ]
        if not matches:
            raise RuntimeError(f"No admin geometry centre found for {key}")
        p = matches[0]["properties"]
        lat = p.get("latitude", p.get("LABEL_Y"))
        lon = p.get("longitude", p.get("LABEL_X"))
        if not point(lat, -90, 90) or not point(lon):
            raise RuntimeError(f"Invalid centre coordinates for {key}")
        result.append({"key": key, "name": old["name"], "lat": round(float(lat), 6), "lon": round(float(lon), 6)})
    return result


def main():
    admin0 = load(ADMIN0)
    admin1 = load(ADMIN1)
    previous = json.loads(OLD.read_text(encoding="utf-8"))["cn"]
    output = {"world": country_centres(admin0), "cn": china_centres(admin0, admin1, previous)}
    OUT.write_text(json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {len(output['world'])} unique world centres and {len(output['cn'])} China centres")


if __name__ == "__main__":
    main()
