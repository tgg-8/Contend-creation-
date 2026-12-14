"""End-to-end tests with made-up data. No real service is contacted:
OpenStreetMap, company websites and GoHighLevel are simulated locally."""

import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class Mock(BaseHTTPRequestHandler):
    """One fake server for Nominatim, Overpass, websites and GoHighLevel."""
    calls = []
    tags = ["usa"]
    fields = []
    bounced = []
    port = 0

    def log_message(self, *a):
        pass

    def _out(self, payload, code=200, ctype="application/json"):
        data = payload.encode() if isinstance(payload, str) else json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        p = self.path.split("?")[0]
        Mock.calls.append(("GET", p, None))
        base = f"http://127.0.0.1:{Mock.port}"
        if p == "/nominatim/search":
            return self._out([{"lat": "30.52", "lon": "-87.90"}])
        if p == "/robots.txt":
            return self._out("User-agent: *\nDisallow: /private/\n", ctype="text/plain")
        pages = {
            "/site-a/": '<html><a href="/site-a/contact-us">Contact Us</a> Patio Pros</html>',
            "/site-a/contact-us": '<p>Write us: <a href="mailto:info@patiopros.test?subject=Hi">email</a></p>'
                                  '<img src="logo@2x.png">',
            "/site-b/": "<html><p>Call us for a quote!</p></html>",
            "/site-c/": '<a href="/cdn-cgi/l/email-protection" class="__cf_email__" data-cfemail="'
                        + _cf("office@shadeco.test") + '">[email protected]</a>',
            "/private/": "<p>secret@hidden.test</p>",
        }
        if p in pages:
            return self._out(pages[p], ctype="text/html")
        if p.startswith("/ghl/locations/") and p.endswith("/tags"):
            return self._out({"tags": [{"name": t} for t in Mock.tags]})
        if p.startswith("/ghl/locations/") and p.endswith("/customFields"):
            return self._out({"customFields": Mock.fields})
        return self._out({"error": "nf"}, 404)

    def do_POST(self):
        p = self.path.split("?")[0]
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        try:
            body = json.loads(raw or b"{}")
        except ValueError:
            body = raw.decode()
        Mock.calls.append(("POST", p, body))
        if p == "/overpass":
            base = f"http://127.0.0.1:{Mock.port}"
            return self._out({"elements": [
                {"type": "node", "id": 1, "tags": {"name": "Patio Pros", "website": base + "/site-a/"}},
                {"type": "node", "id": 2, "tags": {"name": "Deck Masters", "website": "http://127.0.0.1:%d/site-b/" % Mock.port2}},
                {"type": "way", "id": 3, "tags": {"name": "Porch Guys"}},
                {"type": "node", "id": 4, "tags": {"name": "Patio Pros Branch", "website": base + "/site-a/"}},
            ]})
        if p.startswith("/ghl/locations/") and p.endswith("/tags"):
            Mock.tags.append(body["name"])
            return self._out({"tag": {"name": body["name"]}})
        if p.startswith("/ghl/locations/") and p.endswith("/customFields"):
            f = {"id": "cf_" + body["name"].lower().replace(" ", "_"), "name": body["name"]}
            Mock.fields.append(f)
            return self._out({"customField": f})
        if p == "/ghl/contacts/upsert":
            return self._out({"contact": {"id": "c_" + body["email"].split("@")[0]}})
        if p == "/ghl/contacts/search":
            tag = body["filters"][0]["value"]
            return self._out({"contacts": [{"email": e} for e in Mock.bounced] if tag == "bounced" else []})
        if p.startswith("/ghl/contacts/"):
            return self._out({"succeeded": True})
        return self._out({"error": "nf"}, 404)


def _cf(email, key=0x42):
    return f"{key:02x}" + "".join(f"{ord(c) ^ key:02x}" for c in email)


srv = ThreadingHTTPServer(("127.0.0.1", 0), Mock)
Mock.port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
srv2 = ThreadingHTTPServer(("127.0.0.1", 0), Mock)  # second "website host"
Mock.port2 = srv2.server_address[1]
threading.Thread(target=srv2.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{Mock.port}"
TMP = tempfile.mkdtemp()
os.environ["NO_PROXY"] = os.environ["no_proxy"] = "127.0.0.1,localhost"
os.environ.update(LEADFINDER_DATA_DIR=TMP, LEADFINDER_NOMINATIM_URL=BASE + "/nominatim/search",
                  LEADFINDER_OVERPASS_URL=BASE + "/overpass", LEADFINDER_GHL_URL=BASE + "/ghl")

from leadfinder import emails, engine, osm, states  # noqa: E402
from leadfinder.config import FIRST_MESSAGE, Settings  # noqa: E402
from leadfinder.ghl import GHL  # noqa: E402
from leadfinder.server import App, parse_company_csv  # noqa: E402
from leadfinder.store import Store  # noqa: E402


def fresh(n):
    d = Path(TMP) / n
    d.mkdir()
    s = Settings(d / "settings.json")
    return s, Store(d / "db.sqlite")


def configure(s):
    s.update({"ghl_token": "test-token", "ghl_location_id": "L1", "ghl_workflow_id": "W1",
              "sending_email": "ben@outdoorlivingscaled.test", "postal_address": "1 Test St, Mobile, AL 36602",
              "confirm_domain_authenticated": True, "confirm_unsubscribe_in_workflow": True})


def lead(i, city="Fairhope", email=None):
    return {"id": i, "name": f"Biz {i}", "website": f"https://biz{i}.test/", "domain": f"biz{i}.test",
            "email": email or f"info@biz{i}.test", "city": city, "state": "Alabama",
            "industry": "covered patios", "source": "test", "status": "ready"}


class EmailFinderTests(unittest.TestCase):
    def test_follows_contact_link_and_reads_mailto(self):
        r = emails.find_email(BASE + "/site-a/")
        self.assertEqual(r["email"], "info@patiopros.test")
        self.assertIn("contact-us", r["page"])

    def test_no_published_email_means_no_email(self):
        self.assertIsNone(emails.find_email(f"http://127.0.0.1:{Mock.port2}/site-b/")["email"])

    def test_cloudflare_protected_address_is_decoded(self):
        self.assertEqual(emails.find_email(BASE + "/site-c/")["email"], "office@shadeco.test")

    def test_robots_txt_is_respected(self):
        r = emails.find_email(BASE + "/private/")
        self.assertIsNone(r["email"])
        self.assertIn("robots", r["note"])

    def test_filters_junk(self):
        self.assertEqual(emails.extract_emails('x logo@2x.png y noreply@a.test z sales@acme.test'),
                         ["sales@acme.test"])

    def test_prefers_company_domain(self):
        self.assertEqual(emails.choose_email(["bob@gmail.com", "info@acme.com"], "acme.com"),
                         ("info@acme.com", True))


class SearchTests(unittest.TestCase):
    def test_full_search_dedupes_and_finds_emails(self):
        # Both fake hosts are 127.0.0.1; tell the domains apart by port in this test.
        from unittest import mock
        import urllib.parse as up
        with mock.patch.object(emails, "registrable_domain", lambda u: up.urlsplit(u).netloc if u else None):
            self._search()

    def _search(self):
        s, st = fresh("search")
        st.suppress("deckmasters.test", "test")
        job = engine.SearchJob(s, st)
        job.start("covered patios", "Alabama", ["Fairhope"], 10)
        for _ in range(200):
            if not job.snapshot()["running"]:
                break
            threading.Event().wait(0.05)
        res = job.snapshot()
        self.assertEqual(res["errors"], [])
        by = {r["name"]: r for r in res["results"]}
        self.assertEqual(by["Patio Pros"]["status"], "ready")
        self.assertEqual(by["Patio Pros"]["email"], "info@patiopros.test")
        self.assertEqual(by["Deck Masters"]["status"], "no_email")
        self.assertNotIn("Patio Pros Branch", by)  # same website -> duplicate removed
        q = [c for c in Mock.calls if c[1] == "/overpass"][-1][2]
        self.assertIn("pergola", q)

    def test_overpass_query_escapes_keywords(self):
        q = osm.build_query(1, 2, 1000, ['patio "x"', "deck"])
        self.assertIn('["website"]["name"~"patio x|deck",i]', q)
        self.assertIn('["contact:website"]', q)

    def test_falls_back_to_next_overpass_server(self):
        from unittest import mock
        with mock.patch.object(osm, "OVERPASS_URLS", [BASE + "/down", BASE + "/overpass"]):
            self.assertEqual(len(osm._overpass("x")["elements"]), 4)

    def test_company_csv(self):
        rows = parse_company_csv("Company,Website,City\nAcme,acme.test,Foley\n,,\n")
        self.assertEqual(rows, [{"name": "Acme", "website": "acme.test", "city": "Foley"}])


class SendTests(unittest.TestCase):
    def setUp(self):
        Mock.calls.clear()
        Mock.bounced = []

    def test_send_locked_without_postal_address(self):
        s, st = fresh("locked")
        configure(s)
        s.update({"postal_address": ""})
        r = engine.send(s, st, [lead(1)])
        self.assertFalse(r["ok"])
        self.assertTrue(any("postal address" in b for b in r["blockers"]))
        self.assertFalse([c for c in Mock.calls if "upsert" in c[1]])

    def test_send_locked_for_gmail_sender(self):
        s, st = fresh("gmail")
        configure(s)
        s.update({"sending_email": "Seidenstuecker.ben@gmail.com"})
        self.assertTrue(any("own domain" in b for b in engine.send(s, st, [lead(1)])["blockers"]))

    def test_send_creates_contacts_tags_and_starts_workflow(self):
        s, st = fresh("send")
        configure(s)
        r = engine.send(s, st, [lead(1), lead(2, city="Daphne")], GHL("t", "L1"))
        self.assertTrue(r["ok"], r)
        self.assertEqual(len(r["sent"]), 2)
        upserts = [c[2] for c in Mock.calls if c[1] == "/ghl/contacts/upsert"]
        self.assertEqual(upserts[0]["tags"], ["usa", "central", "covered patios", "fairhope"])
        self.assertEqual(upserts[0]["dndSettings"]["SMS"]["status"], "active")
        self.assertNotIn("Email", upserts[0]["dndSettings"])
        msg1 = next(f["field_value"] for f in upserts[0]["customFields"] if f["id"] == "cf_outreach_message_1")
        self.assertTrue(msg1.startswith(FIRST_MESSAGE.replace("{City}", "Fairhope")))
        self.assertIn("1 Test St, Mobile, AL 36602", msg1)
        self.assertIn("Seidenstuecker.ben@gmail.com", msg1)
        self.assertIn(("POST", "/ghl/contacts/c_info/workflow/W1", {}), Mock.calls)
        for t in ("central", "covered patios", "fairhope", "daphne"):
            self.assertIn(t, Mock.tags)  # missing tags created
        # second time: already contacted, nothing new
        Mock.calls.clear()
        r2 = engine.send(s, st, [lead(1)], GHL("t", "L1"))
        self.assertFalse([c for c in Mock.calls if c[1] == "/ghl/contacts/upsert"])
        self.assertEqual(r2["sent"], [])

    def test_daily_limit_and_ramp(self):
        s, st = fresh("limit")
        configure(s)
        r = engine.send(s, st, [lead(i) for i in range(30)], GHL("t", "L1"))
        self.assertEqual(len(r["sent"]), 20)
        self.assertTrue(any("limit" in w for w in r["warnings"]))
        self.assertEqual(engine.capacity(s, st)["new_allowed"], 0)
        # next day the limit grows by 15 %
        self.assertEqual(engine.daily_email_limit(s, st, "2999-01-01"), 23)

    def test_followups_reduce_new_contacts(self):
        s, st = fresh("followups")
        import datetime as dt
        three_days_ago = (dt.date.today() - dt.timedelta(days=3)).isoformat()
        for i in range(10):
            st.record(lead(100 + i), "sent", day=three_days_ago)
        cap = engine.capacity(s, st)
        self.assertEqual(cap["followups_due"], 10)
        self.assertEqual(cap["new_allowed"], cap["limit"] - 10)

    def test_auto_pause_on_bounces(self):
        s, st = fresh("pause")
        configure(s)
        for i in range(40):
            st.record(lead(200 + i), "sent", day="2000-01-01")
        Mock.bounced = ["info@biz200.test", "info@biz201.test"]  # 5 % > 3 %
        r = engine.send(s, st, [lead(1)], GHL("t", "L1"))
        self.assertFalse(r["ok"])
        self.assertIn("paused", r["blockers"][0].lower())
        self.assertTrue(st.is_suppressed("info@biz200.test", None))
        self.assertTrue(engine.send(s, st, [lead(1)])["blockers"])  # stays paused


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        s, st = fresh("server")
        cls.app = App(s, st)
        httpd = cls.app.serve(0)
        cls.port = httpd.server_address[1]
        threading.Thread(target=httpd.serve_forever, daemon=True).start()

    def post(self, path, body, token=True):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", json.dumps(body).encode(),
                                     {"Content-Type": "application/json",
                                      **({"X-LF-Token": self.app.token} if token else {})})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_requires_token(self):
        self.assertEqual(self.post("/api/state", {}, token=False)[0], 403)

    def test_send_requires_explicit_confirmation(self):
        code, body = self.post("/api/send", {"ids": [0]})
        self.assertEqual(code, 400)

    def test_token_is_masked(self):
        self.post("/api/settings", {"ghl_token": "secret-123"})
        code, body = self.post("/api/state", {})
        self.assertEqual(body["settings"]["ghl_token"], "********")
        self.post("/api/settings", {"ghl_token": "********"})
        self.assertEqual(self.app.settings["ghl_token"], "secret-123")
        mode = os.stat(self.app.settings.path).st_mode & 0o777
        self.assertEqual(mode, 0o600)

    def test_page_has_no_consent_checkbox(self):
        html = (ROOT / "leadfinder" / "static" / "index.html").read_text()
        self.assertNotIn("have consented\"", html)
        self.assertNotIn("consent", html.lower().replace("do not tick “i confirm all contacts have consented”", ""))


class StateTests(unittest.TestCase):
    def test_timezones(self):
        self.assertEqual(states.timezone_tag("FL"), "eastern")
        self.assertEqual(states.timezone_tag("Texas"), "central")
        self.assertEqual(states.abbreviation("alabama"), "AL")


if __name__ == "__main__":
    unittest.main(verbosity=2)
