"""Find businesses in OpenStreetMap (data © OpenStreetMap contributors, ODbL).

Nominatim turns a city name into coordinates, Overpass lists businesses
around it whose name matches the industry keywords. OSM data may be stored
and reused with attribution, unlike Google Maps content.
"""

import json
import math
import os
import re
import threading
import time

from . import net

NOMINATIM_URL = os.environ.get("LEADFINDER_NOMINATIM_URL", "https://nominatim.openstreetmap.org/search")
OVERPASS_URLS = [u for u in os.environ.get("LEADFINDER_OVERPASS_URL", "").split(",") if u] or [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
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
    """Only businesses with a website (needed for the email lookup). Filtering on the
    website tag first keeps the query fast on the public Overpass servers."""
    rx = keyword_regex(keywords)
    dlat = radius_m / 111_000
    dlon = radius_m / (111_000 * max(0.2, math.cos(math.radians(lat))))
    bbox = f"{lat - dlat:.5f},{lon - dlon:.5f},{lat + dlat:.5f},{lon + dlon:.5f}"
    lines = "".join(f'  {kind}["{key}"]["name"~"{rx}",i]({bbox});\n'
                    for kind in ("node", "way") for key in ("website", "contact:website"))
    return f"[out:json][timeout:150];\n(\n{lines});\nout center tags;"


def _overpass(query: str) -> dict:
    problems = []
    local = OVERPASS_URLS[0].startswith("http://127.0.0.1")
    for attempt, url in enumerate(OVERPASS_URLS + OVERPASS_URLS[:1]):
        if attempt == len(OVERPASS_URLS) and not local:
            time.sleep(15)  # all busy: wait a moment, then try the main server once more
        host = url.split("/")[2]
        try:
            _s, _h, text, _u = net.request("POST", url, data={"data": query}, timeout=170,
                                           headers={"Accept": "application/json"})
        except net.HttpError as exc:
            problems.append(f"{host}: HTTP {exc.status} {_short(exc.body)}")
            continue
        except OSError as exc:  # busy or down: try the next server
            problems.append(f"{host}: {type(exc).__name__}")
            continue
        try:
            return json.loads(text)
        except ValueError:
            problems.append(f"{host}: unexpected answer {_short(text)}")
    raise ConnectionError("OpenStreetMap search servers are busy right now, try again later. "
                          + "; ".join(problems))


def _short(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", text or "")).strip()[:160]


def search(city: str, state: str, keywords: list[str], radius_km: float):
    """Return a list of businesses near the city whose name matches a keyword."""
    point = geocode(city, state)
    if point is None:
        raise LookupError(f"Could not find the city '{city}, {state}'.")
    query = build_query(point[0], point[1], int(radius_km * 1000), keywords)
    elements = _overpass(query).get("elements", [])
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
