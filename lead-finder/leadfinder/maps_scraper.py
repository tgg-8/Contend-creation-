"""Bulk Google Maps search: one search per city and category, business details into CSV.

Runs a visible Google Chrome window on Ben's Mac (his installed Chrome, separate
profile). It works at a human pace. If Google shows a "verify you're human" page,
the scraper waits until Ben solves it in the window; it never tries to bypass it.
"""

import csv
import datetime as dt
import json
import os
import random
import re
import threading
import time
import urllib.parse
from pathlib import Path

from .config import data_dir

MAPS_URL = os.environ.get("LEADFINDER_MAPS_URL", "https://www.google.com/maps")
DEFAULT_CATEGORY = "covered patio contractor {city}"
FOLDER_NAME = "Contractors – City Scraper"
COLUMNS = ["Business Name", "Phone", "Website", "City", "State", "Address",
           "Searched City", "Search Query", "Google Maps URL"]

STATE_ABBR = set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV "
                 "NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split())
ADDRESS_RE = re.compile(r",\s*([^,]+?),\s*([A-Z]{2})\s+\d{5}(?:-\d{4})?")


def output_folder() -> Path:
    base = Path(os.environ.get("LEADFINDER_DESKTOP") or (Path.home() / "Desktop"))
    folder = base / FOLDER_NAME
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def parse_cities(text: str) -> list[str]:
    """One city per line. "Fairhope, AL" or "Fairhope AL" or just "Fairhope".
    Also reads CSV exports with a header row (columns city and state)."""
    lines = [l for l in text.replace("\r", "\n").split("\n") if l.strip()]
    if not lines:
        return []
    rows = [[c.strip() for c in r] for r in csv.reader(lines)]
    header = [h.lower() for h in rows[0]]
    cities = []
    if "city" in header:
        ci = header.index("city")
        si = next((header.index(k) for k in ("state_id", "state", "st", "state_code") if k in header), None)
        for r in rows[1:]:
            city = r[ci] if ci < len(r) else ""
            st = r[si] if si is not None and si < len(r) else ""
            if city:
                cities.append(f"{city}, {st}" if st else city)
    else:
        cities = [re.sub(r"\s+", " ", l.strip().strip('"')) for l in lines]
    seen, out = set(), []
    for c in cities:
        if c.lower() not in seen:
            seen.add(c.lower())
            out.append(c)
    return out


def build_queries(cities: list[str], categories: list[str]) -> list[dict]:
    out = []
    for city in cities:
        for cat in categories:
            cat = cat.strip() or DEFAULT_CATEGORY
            q = cat.replace("{city}", city).replace("{City}", city)
            if q == cat:  # template without {city}
                q = f"{cat} {city}"
            out.append({"city": city, "query": q})
    return out


def split_address(address: str) -> tuple[str, str]:
    m = ADDRESS_RE.search(address or "")
    if m and m.group(2) in STATE_ABBR:
        return m.group(1).strip(), m.group(2)
    return "", ""


def place_key(url: str, name: str = "", phone: str = "") -> str:
    m = re.search(r"!1s(0x[0-9a-fA-F]+:0x[0-9a-fA-F]+)", url or "") or re.search(r"!19s([^!?/]+)", url or "")
    if m:
        return m.group(1).lower()
    digits = re.sub(r"\D", "", phone or "")
    return f"{name.strip().lower()}|{digits}" if (name or digits) else (url or "")


def known_keys(folder: Path) -> set[str]:
    """Businesses already saved in earlier CSVs of the folder (to skip them)."""
    keys = set()
    for f in folder.glob("*.csv"):
        try:
            with f.open(newline="", encoding="utf-8-sig") as fh:
                for r in csv.DictReader(fh):
                    keys.add(place_key(r.get("Google Maps URL", ""), r.get("Business Name", ""), r.get("Phone", "")))
        except (OSError, csv.Error, UnicodeDecodeError):
            continue
    return keys


# --------------------------------------------------------------------------- page reading
JS_RESULT_LINKS = """() => {
  const feed = document.querySelector('div[role="feed"]');
  if (!feed) return [];
  return [...feed.querySelectorAll('a[href*="/maps/place/"]')].map(a => ({
    name: (a.getAttribute('aria-label') || a.textContent || '').trim(), href: a.href }));
}"""

JS_DETAILS = """() => {
  const main = [...document.querySelectorAll('div[role="main"]')].pop() || document;
  const h1 = main.querySelector('h1') || document.querySelector('h1');
  const q = s => main.querySelector(s) || document.querySelector(s);
  const web = q('a[data-item-id="authority"]');
  const phoneBtn = q('[data-item-id^="phone:tel:"]');
  const addr = q('[data-item-id="address"]');
  const label = el => (el && (el.getAttribute('aria-label') || el.textContent) || '').replace(/\\s+/g, ' ').trim();
  let phone = label(phoneBtn).replace(/^Phone:\\s*/i, '');
  if (!phone && phoneBtn) phone = phoneBtn.getAttribute('data-item-id').replace('phone:tel:', '');
  return { name: h1 ? h1.textContent.trim() : '', website: web ? web.href : '',
           phone, address: label(addr).replace(/^Address:\\s*/i, '') };
}"""

END_OF_LIST = "reached the end of the list"
HUMAN_WAIT_MAX = int(os.environ.get("LEADFINDER_HUMAN_WAIT", 30 * 60))  # seconds


def clean_website(href: str) -> str:
    """Google sometimes wraps the website in a redirect link (/url?q=...)."""
    if not href:
        return ""
    parts = urllib.parse.urlsplit(href)
    if parts.path == "/url":
        target = urllib.parse.parse_qs(parts.query).get("q", [""])[0]
        return target or href
    return href


class Blocked(Exception):
    pass


class MapsScraper:
    """Background job. All state is readable through snapshot()."""

    def __init__(self):
        self.lock = threading.Lock()
        self.thread = None
        self.stop_requested = False
        self.state = self._fresh_state()
        self.state_file = data_dir() / "scrape_run.json"
        self._load_resume_info()

    @staticmethod
    def _fresh_state():
        return {"running": False, "status": "Ready", "csv": "", "queries_total": 0, "queries_done": 0,
                "businesses": 0, "skipped_duplicates": 0, "current": "", "waiting_for_human": False,
                "errors": [], "recent": [], "can_resume": False, "finished_at": ""}

    def snapshot(self):
        with self.lock:
            return json.loads(json.dumps(self.state))

    def _set(self, **kw):
        with self.lock:
            self.state.update(kw)

    def _error(self, msg):
        with self.lock:
            self.state["errors"] = (self.state["errors"] + [msg])[-30:]

    # ---- run bookkeeping (resume) -----------------------------------------
    def _load_resume_info(self):
        try:
            run = json.loads(self.state_file.read_text("utf-8"))
            if run["done"] < len(run["queries"]):
                self.state.update(can_resume=True, csv=run["csv"], queries_total=len(run["queries"]),
                                  queries_done=run["done"], status="A previous run was not finished. You can resume it.")
        except (OSError, ValueError, KeyError):
            pass

    def _save_run(self, run):
        self.state_file.write_text(json.dumps(run), "utf-8")

    # ---- control ------------------------------------------------------------
    def start(self, cities: list[str], categories: list[str], max_per_search: int = 60,
              skip_known: bool = True, file_label: str = "") -> dict:
        if self.thread and self.thread.is_alive():
            raise RuntimeError("The scraper is already running.")
        if not cities:
            raise ValueError("Add at least one city.")
        categories = [c for c in categories if c.strip()] or [DEFAULT_CATEGORY]
        queries = build_queries(cities, categories)
        folder = output_folder()
        label = re.sub(r"[^A-Za-z0-9 _-]+", "", file_label or categories[0].replace("{city}", "").strip())[:50].strip()
        stamp = dt.datetime.now().strftime("%Y-%m-%d %H-%M")
        csv_path = folder / f"{label or 'businesses'} - {stamp}.csv"
        run = {"queries": queries, "done": 0, "csv": str(csv_path), "max_per_search": int(max_per_search),
               "skip_known": bool(skip_known)}
        self._save_run(run)
        return self._launch(run, new_file=True)

    def resume(self) -> dict:
        if self.thread and self.thread.is_alive():
            raise RuntimeError("The scraper is already running.")
        try:
            run = json.loads(self.state_file.read_text("utf-8"))
        except (OSError, ValueError):
            raise ValueError("There is no unfinished run to resume.") from None
        if run["done"] >= len(run["queries"]):
            raise ValueError("The last run is already finished.")
        return self._launch(run, new_file=not Path(run["csv"]).exists())

    def stop(self):
        self.stop_requested = True
        self._set(status="Stopping after the current business...")

    def _launch(self, run, new_file):
        self.stop_requested = False
        with self.lock:
            self.state = self._fresh_state()
            self.state.update(running=True, csv=run["csv"], queries_total=len(run["queries"]),
                              queries_done=run["done"], status="Starting Google Chrome...")
        self.thread = threading.Thread(target=self._run, args=(run, new_file), daemon=True)
        self.thread.start()
        return self.snapshot()

    # ---- the actual work --------------------------------------------------------
    def _run(self, run, new_file):
        csv_path = Path(run["csv"])
        seen = known_keys(csv_path.parent) if run.get("skip_known", True) else set()
        if csv_path.exists():
            seen |= known_keys_file(csv_path)
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            self._set(running=False, status="Playwright is missing in this build.")
            return
        try:
            with sync_playwright() as p:
                ctx = self._open_browser(p)
                page = ctx.pages[0] if ctx.pages else ctx.new_page()
                page.set_default_timeout(20000)
                with csv_path.open("a", newline="", encoding="utf-8-sig") as fh:
                    writer = csv.DictWriter(fh, fieldnames=COLUMNS)
                    if new_file or csv_path.stat().st_size == 0:
                        writer.writeheader()
                        fh.flush()
                    while run["done"] < len(run["queries"]) and not self.stop_requested:
                        q = run["queries"][run["done"]]
                        self._set(current=q["query"],
                                  status=f"Searching: {q['query']} ({run['done'] + 1}/{len(run['queries'])})")
                        try:
                            self._search(page, q, run["max_per_search"], writer, fh, seen)
                        except Blocked:
                            break
                        except Exception as exc:  # one bad search must not stop hundreds of cities
                            self._error(f"{q['query']}: {type(exc).__name__}: {str(exc)[:150]}")
                        if self.stop_requested:
                            break  # this search was not finished: Resume repeats it
                        run["done"] += 1
                        self._save_run(run)
                        self._set(queries_done=run["done"])
                        if run["done"] < len(run["queries"]):
                            self._sleep(4, 9)
                try:
                    ctx.close()
                except Exception:
                    pass
        except Exception as exc:
            msg = str(exc)
            if "chrome" in msg.lower() and ("not found" in msg.lower() or "executable" in msg.lower()
                                            or "distribution" in msg.lower()):
                msg = "Google Chrome was not found. Please install Google Chrome from google.com/chrome and try again."
            self._error(msg[:300])
        finished = run["done"] >= len(run["queries"])
        self._set(running=False, waiting_for_human=False, current="", can_resume=not finished,
                  finished_at=dt.datetime.now().strftime("%H:%M") if finished else "",
                  status=("Finished. All searches done." if finished else
                          "Stopped. Click Resume to continue where it stopped."))

    def _open_browser(self, p):
        profile = data_dir() / "chrome-profile"
        opts = dict(headless=os.environ.get("LEADFINDER_HEADLESS") == "1", locale="en-US",
                    viewport={"width": 1280, "height": 900})
        exe = os.environ.get("LEADFINDER_CHROME_PATH")
        if exe:
            return p.chromium.launch_persistent_context(str(profile), executable_path=exe, **opts)
        return p.chromium.launch_persistent_context(str(profile), channel="chrome", **opts)

    def _sleep(self, lo, hi):
        if os.environ.get("LEADFINDER_FAST") == "1":
            lo, hi = lo / 50, hi / 50
        end = time.monotonic() + random.uniform(lo, hi)
        while time.monotonic() < end and not self.stop_requested:
            time.sleep(0.1)

    def _check_blocked(self, page):
        """Consent page: accept. 'Unusual traffic' page: wait for Ben to solve it."""
        if "consent.google" in page.url:
            for label in ("Accept all", "Reject all", "Alle akzeptieren", "Alle ablehnen"):
                btn = page.get_by_role("button", name=label)
                if btn.count():
                    btn.first.click()
                    page.wait_for_load_state("domcontentloaded")
                    break
        if "/sorry/" in page.url or "unusual traffic" in (page.content()[:20000]).lower():
            self._set(waiting_for_human=True,
                      status="Google wants to check that you're human. Please solve it in the Chrome window. "
                             "The scraper continues by itself afterwards.")
            waited = 0
            while ("/sorry/" in page.url) and not self.stop_requested:
                page.wait_for_timeout(2000)  # keeps the browser connection alive (time.sleep would not)
                waited += 2
                if waited > HUMAN_WAIT_MAX:
                    self._error("Waited too long for the human check. Stopped; click Resume later.")
                    raise Blocked()
            if self.stop_requested:
                raise Blocked()
            self._set(waiting_for_human=False, status="Thanks! Continuing...")
            self._sleep(20, 40)  # slow down after a check
            try:
                page.wait_for_load_state("domcontentloaded")
            except Exception:
                pass

    def _search(self, page, q, max_results, writer, fh, seen):
        url = f"{MAPS_URL}/search/{urllib.parse.quote(q['query'])}?hl=en"
        page.goto(url, wait_until="domcontentloaded")
        self._check_blocked(page)
        try:
            page.wait_for_selector('div[role="feed"], h1', timeout=15000)
        except Exception:
            self._check_blocked(page)
            page.wait_for_selector('div[role="feed"], h1', timeout=15000)
        if not page.query_selector('div[role="feed"]'):
            # Google jumped straight to a single business, or found nothing.
            if "/maps/place/" in page.url:
                self._save(self._read_details(page, page.url), q, writer, fh, seen)
            return
        links = self._scroll_results(page, max_results)
        for i, link in enumerate(links):
            if self.stop_requested:
                return
            self._set(status=f"{q['query']}: business {i + 1} of {len(links)}")
            key = place_key(link["href"])
            if key in seen:
                with self.lock:
                    self.state["skipped_duplicates"] += 1
                continue
            try:
                details = self._open_result(page, link)
            except Blocked:
                raise
            except Exception as exc:
                self._error(f"{link['name']}: {type(exc).__name__}")
                continue
            self._save(details, q, writer, fh, seen)
            self._sleep(1.2, 2.8)

    def _scroll_results(self, page, max_results):
        feed = page.query_selector('div[role="feed"]')
        last, still = -1, 0
        while True:
            links = page.evaluate(JS_RESULT_LINKS)
            if len(links) >= max_results or END_OF_LIST in (feed.inner_text() or "").lower():
                break
            if len(links) == last:
                still += 1
                if still >= 4:
                    break
            else:
                still = 0
            last = len(links)
            feed.evaluate("el => el.scrollBy(0, el.scrollHeight)")
            self._sleep(1.5, 2.5)
            if self.stop_requested:
                break
        uniq, seen = [], set()
        for l in page.evaluate(JS_RESULT_LINKS):
            if l["href"] not in seen:
                seen.add(l["href"])
                uniq.append(l)
        return uniq[:max_results]

    def _open_result(self, page, link):
        """Click the result in the list; fall back to opening its page directly."""
        target = link["name"].strip().lower()
        try:
            el = page.query_selector(f'div[role="feed"] a[href="{link["href"]}"]')
            if el is None:
                raise LookupError
            el.scroll_into_view_if_needed()
            el.click()
            page.wait_for_function(
                "t => [...document.querySelectorAll('h1')].some(h => h.textContent.trim().toLowerCase() === t)",
                arg=target, timeout=8000)
            page.wait_for_timeout(600)  # let phone/website rows render
        except Exception:
            page.goto(link["href"] + ("&" if "?" in link["href"] else "?") + "hl=en", wait_until="domcontentloaded")
            self._check_blocked(page)
            page.wait_for_selector("h1", timeout=15000)
            page.wait_for_timeout(800)
        return self._read_details(page, link["href"], fallback_name=link["name"])

    def _read_details(self, page, href, fallback_name=""):
        d = page.evaluate(JS_DETAILS)
        return {"name": d["name"] or fallback_name, "phone": d["phone"], "website": clean_website(d["website"]),
                "address": d["address"], "href": href}

    def _save(self, d, q, writer, fh, seen):
        key = place_key(d["href"], d["name"], d["phone"])
        if key in seen or not d["name"]:
            return
        seen.add(key)
        city, state = split_address(d["address"])
        row = {"Business Name": d["name"], "Phone": d["phone"], "Website": d["website"],
               "City": city or q["city"].split(",")[0].strip(), "State": state or _state_of(q["city"]),
               "Address": d["address"], "Searched City": q["city"], "Search Query": q["query"],
               "Google Maps URL": d["href"].split("?")[0] if "/maps/place/" in d["href"] else d["href"]}
        writer.writerow(row)
        fh.flush()
        with self.lock:
            self.state["businesses"] += 1
            self.state["recent"] = ([{k: row[k] for k in ("Business Name", "Phone", "Website", "City")}]
                                    + self.state["recent"])[:15]


def _state_of(city: str) -> str:
    m = re.search(r"[, ]\s*([A-Z]{2})$", city.strip())
    return m.group(1) if m and m.group(1) in STATE_ABBR else ""


def known_keys_file(path: Path) -> set[str]:
    keys = set()
    try:
        with path.open(newline="", encoding="utf-8-sig") as fh:
            for r in csv.DictReader(fh):
                keys.add(place_key(r.get("Google Maps URL", ""), r.get("Business Name", ""), r.get("Phone", "")))
    except (OSError, csv.Error):
        pass
    return keys
