"""Scraper tests against a local copy of the Google Maps page structure (made-up businesses).
Needs Playwright and a Chrome/Chromium (LEADFINDER_CHROME_PATH, or installed Google Chrome)."""

import csv
import html
import json
import os
import re
import shutil
import sys
import tempfile
import threading
import time
import unittest
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("LEADFINDER_DATA_DIR", tempfile.mkdtemp())
os.environ["LEADFINDER_HEADLESS"] = "1"
os.environ["LEADFINDER_FAST"] = "1"
os.environ["NO_PROXY"] = os.environ["no_proxy"] = "127.0.0.1,localhost"

from leadfinder import maps_scraper as ms  # noqa: E402


def businesses(city):
    """25 made-up businesses per city; Fairhope and Daphne share three."""
    out = []
    for i in range(25):
        shared = i < 3  # the same three businesses show up for both cities
        bid = i if shared else (hash(city) % 1000) * 100 + i
        name = f"Patio Builder {i}" if shared else f"{city.split(',')[0]} Patio Co {i}"
        out.append({
            "id": f"0x88{bid:06x}:0x{bid:08x}", "name": name,
            "phone": "" if i % 7 == 3 else f"(251) 555-{1000 + i:04d}",
            "website": "" if i % 5 == 4 else
            (f"/url?q=https://site{bid}.test/&opi=1" if i % 4 == 0 else f"https://site{bid}.test/"),
            "address": f"{100 + i} Main St, {city.split(',')[0].strip()}, AL 36532",
        })
    return out


PAGE = """<!doctype html><html><body>
<div role="main" id="list"><div role="feed" id="feed" style="height:400px;overflow:auto"></div></div>
<div role="main" id="detail"></div>
<script>
const ALL = %s; let shown = 0;
const feed = document.getElementById('feed');
function more() {
  const next = ALL.slice(shown, shown + 8); shown += next.length;
  for (const b of next) {
    const a = document.createElement('a');
    a.href = '/maps/place/' + encodeURIComponent(b.name) + '/data=!4m2!3m1!1s' + b.id + '?authuser=0';
    a.setAttribute('aria-label', b.name); a.textContent = b.name;
    a.style.display = 'block'; a.style.height = '60px';
    a.onclick = e => { e.preventDefault(); setTimeout(() => show(b), 150); };
    feed.appendChild(a);
  }
  if (shown >= ALL.length) { const p = document.createElement('p'); p.textContent = "You've reached the end of the list."; feed.appendChild(p); }
}
function show(b) {
  document.getElementById('detail').innerHTML = '<h1>' + b.name + '</h1>' +
    (b.address ? '<button data-item-id="address" aria-label="Address: ' + b.address + '">' + b.address + '</button>' : '') +
    (b.website ? '<a data-item-id="authority" href="' + b.website + '">site</a>' : '') +
    (b.phone ? '<button data-item-id="phone:tel:+1' + b.phone.replace(/\\D/g, '') + '" aria-label="Phone: ' + b.phone + '">' + b.phone + '</button>' : '');
}
feed.addEventListener('scroll', () => { if (feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 5) setTimeout(more, 200); });
more();
</script></body></html>"""

SINGLE = """<!doctype html><html><body><div role="main"><h1>%s</h1>
<button data-item-id="address" aria-label="Address: 9 Bay Rd, Tiny Town, AL 36000">9 Bay Rd</button>
<button data-item-id="phone:tel:+12515550000" aria-label="Phone: (251) 555-0000">(251) 555-0000</button>
</div></body></html>"""


class MapsMock(BaseHTTPRequestHandler):
    sorry_once = False

    def log_message(self, *a):
        pass

    def _out(self, body, code=200, headers=None):
        data = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urllib.parse.unquote(self.path.split("?")[0])
        if path.startswith("/maps/search/"):
            q = path[len("/maps/search/"):]
            if "Tiny Town" in q:  # Google jumps straight to one business
                return self._out("", 302, {"Location": "/maps/place/Tiny+Town+Patios/data=!4m2!3m1!1s0x1:0x2"})
            if "Checkville" in q and not MapsMock.sorry_once:
                MapsMock.sorry_once = True
                return self._out("", 302, {"Location": "/sorry/index?continue=x"})
            if "Nowhere" in q:
                return self._out('<div role="main"><h1>Google Maps</h1><p>No results</p></div>')
            city = q.split("contractor ")[-1]
            return self._out(PAGE % json.dumps(businesses(city)))
        if path.startswith("/sorry/"):  # "unusual traffic" page; the "human" solves it after 3 s
            return self._out("<p>Our systems have detected unusual traffic from your computer network.</p>"
                             "<script>setTimeout(() => location.href = '/maps/search/covered%20patio%20contractor%20"
                             "Fairhope%2C%20AL', 3000)</script>")
        if path.startswith("/maps/place/Tiny+Town") or path.startswith("/maps/place/Tiny Town"):
            return self._out(SINGLE % "Tiny Town Patios")
        if path.startswith("/maps/place/"):
            m = re.search(r"!1s([^!?/]+)", path)
            for city in ("Fairhope, AL", "Daphne, AL"):
                for b in businesses(city):
                    if m and b["id"] == m.group(1):
                        return self._out(PAGE % "[]" + f"<script>show({json.dumps(b)})</script>")
        return self._out("not found", 404)


def chrome_available():
    try:
        import playwright  # noqa: F401
    except ImportError:
        return False
    return bool(os.environ.get("LEADFINDER_CHROME_PATH")) or sys.platform == "darwin"


@unittest.skipUnless(chrome_available(), "Playwright/Chrome not available")
class ScraperTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = ThreadingHTTPServer(("127.0.0.1", 0), MapsMock)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.srv.server_address[1]}/maps"

    def setUp(self):
        self.desk = tempfile.mkdtemp()
        os.environ["LEADFINDER_DESKTOP"] = self.desk
        data = Path(os.environ["LEADFINDER_DATA_DIR"])
        for f in ("scrape_run.json",):
            (data / f).unlink(missing_ok=True)
        self.patch = mock.patch.object(ms, "MAPS_URL", self.base)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        shutil.rmtree(self.desk, ignore_errors=True)

    def run_scraper(self, cities, **kw):
        s = ms.MapsScraper()
        s.start(cities, ["covered patio contractor {city}"], **kw)
        s.thread.join(timeout=240)
        self.assertFalse(s.thread.is_alive(), "scraper did not finish")
        return s, s.snapshot()

    def rows(self, snap):
        with open(snap["csv"], newline="", encoding="utf-8-sig") as fh:
            return list(csv.DictReader(fh))

    def test_bulk_run_two_cities(self):
        s, snap = self.run_scraper(["Fairhope, AL", "Daphne, AL"])
        self.assertEqual(snap["errors"], [])
        self.assertEqual(snap["queries_done"], 2)
        folder = Path(self.desk) / "Contractors – City Scraper"
        self.assertTrue(Path(snap["csv"]).parent == folder)
        rows = self.rows(snap)
        self.assertEqual(list(rows[0].keys()), ms.COLUMNS)
        self.assertEqual(len(rows), 25 + 22)           # 3 Daphne businesses are duplicates
        self.assertEqual(snap["skipped_duplicates"], 3)
        by = {r["Business Name"]: r for r in rows}
        r0 = by["Fairhope Patio Co 8"]
        self.assertEqual(r0["Phone"], "(251) 555-1008")
        self.assertTrue(r0["Website"].startswith("https://site") and "/url?" not in r0["Website"])
        self.assertEqual((r0["City"], r0["State"]), ("Fairhope", "AL"))
        self.assertEqual(by["Fairhope Patio Co 10"]["Phone"], "")        # no phone listed
        self.assertEqual(by["Fairhope Patio Co 4"]["Website"], "")      # no website listed
        self.assertIn("covered patio contractor Fairhope, AL", r0["Search Query"])

    def test_max_per_search_and_skip_known(self):
        s, snap = self.run_scraper(["Fairhope, AL"], max_per_search=10)
        self.assertEqual(len(self.rows(snap)), 10)
        s2, snap2 = self.run_scraper(["Fairhope, AL"], max_per_search=10, file_label="second run")
        self.assertEqual(len(self.rows(snap2)), 0)
        self.assertEqual(snap2["skipped_duplicates"], 10)

    def test_single_result_and_no_result(self):
        s, snap = self.run_scraper(["Tiny Town, AL", "Nowhere, AL"])
        rows = self.rows(snap)
        self.assertEqual([r["Business Name"] for r in rows], ["Tiny Town Patios"])
        self.assertEqual(rows[0]["City"], "Tiny Town")
        self.assertEqual(snap["errors"], [])

    def test_stop_and_resume(self):
        s = ms.MapsScraper()
        s.start(["Fairhope, AL", "Daphne, AL"], ["covered patio contractor {city}"])
        while s.snapshot()["businesses"] < 3:
            time.sleep(0.1)
        s.stop()
        s.thread.join(timeout=60)
        snap = s.snapshot()
        self.assertTrue(snap["can_resume"])
        s2 = ms.MapsScraper()  # e.g. after restarting the app
        self.assertTrue(s2.snapshot()["can_resume"])
        s2.resume()
        s2.thread.join(timeout=240)
        rows = self.rows(s2.snapshot())
        self.assertEqual(len(rows), 47)
        self.assertEqual(len({r["Google Maps URL"] for r in rows}), 47)


@unittest.skipUnless(chrome_available(), "Playwright/Chrome not available")
class HumanCheckTests(ScraperTests):
    def test_waits_for_human_check_then_continues(self):
        MapsMock.sorry_once = False
        s = ms.MapsScraper()
        s.start(["Checkville, AL"], ["covered patio contractor {city}"], max_per_search=5)
        saw_wait = False
        while s.thread.is_alive():
            saw_wait = saw_wait or s.snapshot()["waiting_for_human"]
            time.sleep(0.1)
        self.assertTrue(saw_wait)
        self.assertEqual(len(self.rows(s.snapshot())), 5)

    # do not run the inherited tests a second time
    test_bulk_run_two_cities = test_max_per_search_and_skip_known = None
    test_single_result_and_no_result = test_stop_and_resume = None


class ParsingTests(unittest.TestCase):
    def test_parse_cities(self):
        self.assertEqual(ms.parse_cities("Fairhope, AL\n\nKaty  TX\nfairhope, al\n"), ["Fairhope, AL", "Katy TX"])
        self.assertEqual(ms.parse_cities('city,state_id,population\n"Katy","TX",1\nGilbert,AZ,2\n'),
                         ["Katy, TX", "Gilbert, AZ"])

    def test_queries(self):
        self.assertEqual(ms.build_queries(["Katy, TX"], ["covered patio contractor {city}", "pergola builder"]),
                         [{"city": "Katy, TX", "query": "covered patio contractor Katy, TX"},
                          {"city": "Katy, TX", "query": "pergola builder Katy, TX"}])

    def test_address_and_keys(self):
        self.assertEqual(ms.split_address("12 Oak St, Fairhope, AL 36532, United States"), ("Fairhope", "AL"))
        self.assertEqual(ms.split_address("Fairhope, AL"), ("", ""))
        self.assertEqual(ms.place_key("https://www.google.com/maps/place/X/data=!4m7!3m6!1s0x889a:0x5f2!8m2"),
                         "0x889a:0x5f2")
        self.assertEqual(ms.clean_website("https://www.google.com/url?q=https://acme.test/&opi=8"), "https://acme.test/")


if __name__ == "__main__":
    unittest.main(verbosity=2)
