"""Find businesses in OpenStreetMap (data © OpenStreetMap contributors, ODbL).

Nominatim turns a city name into coordinates, Overpass lists businesses
around it whose name matches the industry keywords. OSM data may be stored
and reused with attribution, unlike Google Maps content.
"""

import json
import os
import re
import threading
import time

from . import net

NOMINATIM_URL = os.environ.get("LEADFINDER_NOMINATIM_URL", "https://nominatim.openstreetmap.org/search")
OVERPASS_URL = os.environ.get("LEADFINDER_OVERPASS_URL", "https://overpass-api.de/api/interpreter")
ATTRIBUTION = "Business data © OpenStreetMap contributors (ODbL)"

_nominatim_lock = threading.Lock()
_last_nominatim = [0.0]


def geocode(city: str, state: str):
    """Return (lat, lon) of a US city, or None. Max one request per second (Nominatim policy)."""
    with _nominatim_lock:
        wait = 1.1 - (time.monotonic() - _last_nominatim[0])
        if wait > 0 and not NOMINATIM_URL.startswith("http://127.0.0.1"):
            time.sleep(wait)
        _last_nominatim[0] = time.monotonic()
        results = net.get_json(NOMINATIM_URL, params={
            "city": city, "state": state, "country": "United States",
            "format": "jsonv2", "limit": 1,
        })
    if not results:
        return None
    return float(results[0]["lat"]), float(results[0]["lon"])


def keyword_regex(keywords: list[str]) -> str:
    parts = [re.sub(r'[\\"]', "", k.strip()) for k in keywords if k.strip()]
    return "|".join(re.escape(p).replace("\\ ", " ") for p in parts)


def build_query(lat: float, lon: float, radius_m: int, keywords: list[str]) -> str:
    rx = keyword_regex(keywords)
    return (
        "[out:json][timeout:90];\n"
        f'nwr(around:{radius_m},{lat:.6f},{lon:.6f})["name"~"{rx}",i];\n'
        "out center tags;"
    )


def search(city: str, state: str, keywords: list[str], radius_km: float):
    """Return a list of businesses near the city whose name matches a keyword."""
    point = geocode(city, state)
    if point is None:
        raise LookupError(f"Could not find the city '{city}, {state}'.")
    query = build_query(point[0], point[1], int(radius_km * 1000), keywords)
    _s, _h, text, _u = net.request("POST", OVERPASS_URL, data={"data": query}, timeout=120)
    elements = json.loads(text).get("elements", [])
    found = []
    for el in elements:
        tags = el.get("tags", {})
        name = tags.get("name")
        if not name:
            continue
        website = tags.get("website") or tags.get("contact:website") or tags.get("url")
        found.append({
            "name": name,
            "website": website,
            "osm_id": f"{el.get('type')}/{el.get('id')}",
            "osm_city": tags.get("addr:city"),
        })
    return found
