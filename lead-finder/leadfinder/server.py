"""Local web server for the app window. Listens on 127.0.0.1 only."""

import csv
import datetime as dt
import io
import json
import os
import platform
import secrets
import subprocess
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import APP_NAME, VERSION, engine, maps_scraper, osm, states
from .config import Settings, data_dir
from .ghl import GHL, GHLError
from .store import Store

STATIC = Path(__file__).parent / "static"


class App:
    def __init__(self, settings: Settings | None = None, store: Store | None = None):
        self.settings = settings or Settings()
        self.store = store or Store()
        self.job = engine.SearchJob(self.settings, self.store)
        self.scraper = maps_scraper.MapsScraper()
        self.token = secrets.token_urlsafe(24)
        self.httpd = None

    def client(self) -> GHL:
        return GHL(self.settings["ghl_token"], self.settings["ghl_location_id"])

    def state(self) -> dict:
        return {
            "app": APP_NAME, "version": VERSION,
            "settings": self.settings.public(),
            "states": list(states.STATES),
            "send_blockers": self.settings.send_blockers() + self.settings.ghl_blockers(),
            "paused": self.store.get_meta("paused"),
            "last_health": self.store.get_meta("last_health"),
            "capacity": engine.capacity(self.settings, self.store),
            "total_sent": self.store.total_sent(),
            "attribution": osm.ATTRIBUTION,
        }

    def selected(self, ids) -> list[dict]:
        wanted = {int(i) for i in ids}
        return [r for r in self.job.snapshot()["results"] if r["id"] in wanted]

    # ---- API ------------------------------------------------------------
    def api(self, path: str, body: dict):
        s = self.settings
        if path == "/api/state":
            return self.state()
        if path == "/api/settings":
            s.update(body)
            return self.state()
        if path == "/api/search":
            state = states.normalize_state(body.get("state", ""))
            if not state:
                raise ValueError("Choose a state.")
            cities = [c.strip() for c in body.get("cities", []) if c.strip()]
            companies = body.get("companies") or None
            if not cities and not companies:
                raise ValueError("Enter at least one city or load a company list.")
            self.job.start(body.get("industry") or s["default_industry"], state, cities,
                           float(body.get("radius_km") or s["search_radius_km"]), companies)
            return {"started": True}
        if path == "/api/job":
            return self.job.snapshot()
        if path == "/api/cancel":
            self.job.cancel()
            return {"cancelled": True}
        if path == "/api/preview":
            leads = self.selected(body.get("ids", []))
            if not leads:
                return {"previews": []}
            return {"previews": [dict(engine.compose(l, s), city=l["city"], tags=engine.tags_for(l))
                                 for l in leads[:1]]}
        if path == "/api/send":
            if body.get("confirm") is not True:
                raise ValueError("Send needs your explicit confirmation.")
            result = engine.send(s, self.store, self.selected(body.get("ids", [])))
            return dict(result, state=self.state())
        if path == "/api/export":
            return engine.export_csv(s, self.store, self.selected(body.get("ids", [])))
        if path == "/api/test-ghl":
            missing = s.ghl_blockers()
            if missing:
                return {"ok": False, "message": " ".join(missing)}
            try:
                tags = self.client().list_tags()
                self.client().ensure_custom_fields()
                return {"ok": True, "message": f"Connected. {len(tags)} tags found; custom fields ready."}
            except GHLError as e:
                return {"ok": False, "message": str(e)}
        if path == "/api/health":
            try:
                return {"ok": True, **engine.health_check(s, self.store, self.client())}
            except GHLError as e:
                return {"ok": False, "message": str(e)}
        if path == "/api/resume":
            self.store.set_meta("paused", "")
            self.store.log("Sending resumed by user.")
            return self.state()
        if path == "/api/pause":
            self.store.set_meta("paused", "Paused by you")
            self.store.log("Sending paused by user.")
            return self.state()
        if path == "/api/suppression":
            return {"items": self.store.suppression_list()}
        if path == "/api/suppress":
            added = sum(self.store.suppress(v, body.get("reason") or "added by you")
                        for v in _split_values(body.get("values", "")))
            return {"added": added, "items": self.store.suppression_list()}
        if path == "/api/unsuppress":
            self.store.unsuppress(body.get("value", ""))
            return {"items": self.store.suppression_list()}
        if path == "/api/history":
            return {"leads": self.store.history(), "log": self.store.recent_log()}
        if path == "/api/parse-companies":
            return {"companies": parse_company_csv(body.get("text", ""))}
        # ---- Google Maps scraper ----
        if path == "/api/scrape/parse-cities":
            return {"cities": maps_scraper.parse_cities(body.get("text", ""))}
        if path == "/api/scrape/start":
            cities = maps_scraper.parse_cities("\n".join(body.get("cities", [])))
            return self.scraper.start(cities, body.get("categories") or [maps_scraper.DEFAULT_CATEGORY],
                                      int(body.get("max_per_search") or 60), bool(body.get("skip_known", True)))
        if path == "/api/scrape/status":
            return dict(self.scraper.snapshot(), folder=str(maps_scraper.output_folder()),
                        files=scrape_files())
        if path == "/api/scrape/stop":
            self.scraper.stop()
            return self.scraper.snapshot()
        if path == "/api/scrape/resume":
            return self.scraper.resume()
        if path == "/api/scrape/open-folder":
            folder = str(maps_scraper.output_folder())
            if platform.system() == "Darwin":
                subprocess.run(["open", folder], check=False)
            return {"folder": folder}
        if path == "/api/quit":
            threading.Timer(0.3, self.httpd.shutdown).start()
            return {"bye": True}
        raise KeyError(path)

    def serve(self, port: int = 8765) -> ThreadingHTTPServer:
        app = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _send(self, code, payload, ctype="application/json", extra=None):
                data = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Frame-Options", "DENY")
                for k, v in (extra or {}).items():
                    self.send_header(k, v)
                self.end_headers()
                self.wfile.write(data)

            def _host_ok(self):
                host = (self.headers.get("Host") or "").split(":")[0]
                return host in ("127.0.0.1", "localhost")

            def do_GET(self):
                if not self._host_ok():
                    return self._send(403, {"error": "forbidden"})
                url = urllib.parse.urlsplit(self.path)
                if url.path in ("/", "/index.html"):
                    page = (STATIC / "index.html").read_text("utf-8").replace("__TOKEN__", app.token)
                    return self._send(200, page.encode(), "text/html; charset=utf-8")
                if url.path == "/download":
                    q = urllib.parse.parse_qs(url.query)
                    if q.get("t", [""])[0] != app.token:
                        return self._send(403, {"error": "forbidden"})
                    name = os.path.basename(q.get("f", [""])[0])
                    folder = maps_scraper.output_folder() if q.get("src", [""])[0] == "maps" else data_dir() / "exports"
                    file = folder / name
                    if not name or not file.is_file():
                        return self._send(404, {"error": "not found"})
                    return self._send(200, file.read_bytes(), "application/octet-stream",
                                      {"Content-Disposition": f'attachment; filename="{name}"'})
                return self._send(404, {"error": "not found"})

            def do_POST(self):
                if not self._host_ok() or self.headers.get("X-LF-Token") != app.token:
                    return self._send(403, {"error": "forbidden"})
                length = int(self.headers.get("Content-Length") or 0)
                try:
                    body = json.loads(self.rfile.read(length) or b"{}")
                    return self._send(200, app.api(self.path, body))
                except KeyError:
                    return self._send(404, {"error": "unknown action"})
                except (ValueError, RuntimeError) as e:
                    return self._send(400, {"error": str(e)})
                except Exception as e:  # keep the app alive, show the problem
                    app.store.log(f"Error in {self.path}: {e}")
                    return self._send(500, {"error": f"{type(e).__name__}: {e}"})

        self.httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
        return self.httpd


def scrape_files() -> list[dict]:
    files = []
    for f in sorted(maps_scraper.output_folder().glob("*.csv"), key=lambda p: p.stat().st_mtime, reverse=True)[:20]:
        try:
            rows = max(0, sum(1 for _ in f.open(encoding="utf-8-sig")) - 1)
        except OSError:
            rows = 0
        files.append({"name": f.name, "rows": rows,
                      "modified": dt.datetime.fromtimestamp(f.stat().st_mtime).strftime("%Y-%m-%d %H:%M")})
    return files


def _split_values(text: str) -> list[str]:
    return [v.strip() for v in text.replace(",", "\n").replace(";", "\n").splitlines() if v.strip()]


def parse_company_csv(text: str) -> list[dict]:
    """Ben's own list: CSV with columns name, website, city (header names are flexible)."""
    rows = list(csv.reader(io.StringIO(text)))
    if not rows:
        return []
    header = [h.strip().lower() for h in rows[0]]

    def col(*names):
        for n in names:
            for i, h in enumerate(header):
                if n in h:
                    return i
        return None

    i_name, i_web, i_city = col("name", "company", "business"), col("website", "url", "domain", "web"), col("city", "town")
    has_header = i_name is not None or i_web is not None
    if not has_header:
        i_name, i_web, i_city = 0, 1, 2
    out = []
    for r in rows[1:] if has_header else rows:
        def get(i):
            return r[i].strip() if i is not None and i < len(r) else ""
        if get(i_web) or get(i_name):
            out.append({"name": get(i_name) or get(i_web), "website": get(i_web), "city": get(i_city)})
    return out
