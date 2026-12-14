"""Local database: contacted companies, do-not-contact list, send log."""

import datetime as dt
import sqlite3
import threading
from pathlib import Path

from .config import data_dir

SCHEMA = """
CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY,
    name TEXT, website TEXT, domain TEXT, email TEXT,
    city TEXT, state TEXT, industry TEXT, source TEXT,
    status TEXT NOT NULL,           -- sent | exported
    handed_over_on TEXT NOT NULL,   -- YYYY-MM-DD
    ghl_contact_id TEXT
);
CREATE INDEX IF NOT EXISTS leads_email ON leads(email);
CREATE INDEX IF NOT EXISTS leads_domain ON leads(domain);
CREATE TABLE IF NOT EXISTS suppression (
    value TEXT PRIMARY KEY,         -- email address or domain, lower case
    reason TEXT, added_on TEXT
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS log (ts TEXT, message TEXT);
"""


def today() -> str:
    return dt.date.today().isoformat()


class Store:
    def __init__(self, path: Path | None = None):
        self.path = path or (data_dir() / "leadfinder.sqlite")
        self._lock = threading.Lock()
        self.db = sqlite3.connect(self.path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)
        self.db.commit()

    # ---- log -----------------------------------------------------------
    def log(self, message: str) -> None:
        with self._lock:
            self.db.execute("INSERT INTO log VALUES (?, ?)",
                            (dt.datetime.now().isoformat(timespec="seconds"), message))
            self.db.commit()

    def recent_log(self, limit=200):
        rows = self.db.execute("SELECT ts, message FROM log ORDER BY rowid DESC LIMIT ?", (limit,))
        return [dict(r) for r in rows]

    # ---- meta (pause flag etc.) -----------------------------------------
    def get_meta(self, key, default=None):
        row = self.db.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
        return row["value"] if row else default

    def set_meta(self, key, value) -> None:
        with self._lock:
            self.db.execute("INSERT OR REPLACE INTO meta VALUES (?, ?)", (key, value))
            self.db.commit()

    # ---- do-not-contact list ---------------------------------------------
    def suppress(self, value: str, reason: str) -> bool:
        v = value.strip().lower()
        if not v:
            return False
        with self._lock:
            cur = self.db.execute("INSERT OR IGNORE INTO suppression VALUES (?, ?, ?)", (v, reason, today()))
            self.db.commit()
            return cur.rowcount > 0

    def unsuppress(self, value: str) -> None:
        with self._lock:
            self.db.execute("DELETE FROM suppression WHERE value=?", (value.strip().lower(),))
            self.db.commit()

    def suppression_list(self):
        return [dict(r) for r in self.db.execute("SELECT * FROM suppression ORDER BY added_on DESC, value")]

    def is_suppressed(self, email: str | None, domain: str | None) -> bool:
        vals = [v.lower() for v in (email, domain) if v]
        if not vals:
            return False
        q = "SELECT 1 FROM suppression WHERE value IN (%s) LIMIT 1" % ",".join("?" * len(vals))
        return self.db.execute(q, vals).fetchone() is not None

    # ---- contacted companies --------------------------------------------
    def already_contacted(self, email: str | None, domain: str | None) -> bool:
        if email and self.db.execute("SELECT 1 FROM leads WHERE lower(email)=? LIMIT 1",
                                     (email.lower(),)).fetchone():
            return True
        if domain and self.db.execute("SELECT 1 FROM leads WHERE domain=? LIMIT 1",
                                      (domain.lower(),)).fetchone():
            return True
        return False

    def record(self, lead: dict, status: str, ghl_contact_id: str | None = None, day: str | None = None):
        with self._lock:
            self.db.execute(
                "INSERT INTO leads (name, website, domain, email, city, state, industry, source,"
                " status, handed_over_on, ghl_contact_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (lead.get("name"), lead.get("website"), (lead.get("domain") or "").lower(),
                 (lead.get("email") or "").lower(), lead.get("city"), lead.get("state"),
                 lead.get("industry"), lead.get("source"), status, day or today(), ghl_contact_id))
            self.db.commit()

    def sent_on(self, day: str) -> int:
        return self.db.execute("SELECT COUNT(*) FROM leads WHERE status='sent' AND handed_over_on=?",
                               (day,)).fetchone()[0]

    def sending_days_before(self, day: str) -> int:
        return self.db.execute("SELECT COUNT(DISTINCT handed_over_on) FROM leads "
                               "WHERE status='sent' AND handed_over_on < ?", (day,)).fetchone()[0]

    def total_sent(self) -> int:
        return self.db.execute("SELECT COUNT(*) FROM leads WHERE status='sent'").fetchone()[0]

    def history(self, limit=500):
        rows = self.db.execute("SELECT * FROM leads ORDER BY id DESC LIMIT ?", (limit,))
        return [dict(r) for r in rows]
