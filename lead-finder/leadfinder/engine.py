"""Search job, send limits, health check, hand-over to GoHighLevel, CSV export."""

import csv
import datetime as dt
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from . import emails, osm, states
from .config import Settings, data_dir
from .ghl import GHL, GHLError
from .store import Store, today

READY = "ready"


# ---------------------------------------------------------------- messages
def render(template: str, city: str, settings: Settings) -> str:
    return template.replace("{City}", city).replace("{PostalAddress}", settings["postal_address"].strip())


def compose(lead: dict, settings: Settings) -> dict:
    """Subject and the three email bodies (each with signature) for one lead."""
    sig = render(settings["signature"], lead["city"], settings)
    out = {"outreach_subject": render(settings["subject"], lead["city"], settings)}
    for i in (1, 2, 3):
        text = settings[f"message_{i}"].strip()
        out[f"outreach_message_{i}"] = f"{render(text, lead['city'], settings)}\n\n{sig}" if text else ""
    return out


def tags_for(lead: dict) -> list[str]:
    return ["usa", states.timezone_tag(lead["state"]), lead["industry"].strip().lower(),
            lead["city"].strip().lower()]


# ---------------------------------------------------------------- search
class SearchJob:
    def __init__(self, settings: Settings, store: Store):
        self.settings = settings
        self.store = store
        self.lock = threading.Lock()
        self.running = False
        self.cancelled = False
        self.progress = ""
        self.done = 0
        self.total = 0
        self.results: list[dict] = []
        self.errors: list[str] = []

    def snapshot(self) -> dict:
        with self.lock:
            return {"running": self.running, "progress": self.progress, "done": self.done,
                    "total": self.total, "results": list(self.results), "errors": list(self.errors)}

    def start(self, industry: str, state: str, cities: list[str], radius_km: float,
              companies: list[dict] | None = None) -> None:
        with self.lock:
            if self.running:
                raise RuntimeError("A search is already running.")
            self.running, self.cancelled = True, False
            self.results, self.errors, self.done, self.total = [], [], 0, 0
            self.progress = "Starting..."
            self._industry = industry.strip().lower()
            self._state = state
        threading.Thread(target=self._run, daemon=True,
                         args=(industry, state, cities, radius_km, companies)).start()

    def cancel(self):
        self.cancelled = True

    def _set(self, **kw):
        with self.lock:
            for k, v in kw.items():
                setattr(self, k, v)

    def _run(self, industry, state, cities, radius_km, companies):
        try:
            candidates = self._collect(industry, state, cities, radius_km, companies)
            self._enrich(candidates)
            self._set(progress=f"Done. {sum(r['status'] == READY for r in self.results)} leads ready.")
        except Exception as exc:  # shown in the UI
            with self.lock:
                self.errors.append(str(exc))
            self._set(progress="Stopped because of an error.")
        finally:
            self._set(running=False)

    def _collect(self, industry, state, cities, radius_km, companies):
        keywords = self.settings["industries"].get(industry.lower()) or industry.split()
        out = []
        if companies:
            for c in companies:
                out.append({"name": c.get("name", "").strip(), "website": c.get("website"),
                            "city": (c.get("city") or "").strip(), "source": "Your own list"})
            return out
        for i, city in enumerate(cities, 1):
            if self.cancelled:
                break
            self._set(progress=f"Searching OpenStreetMap: {city} ({i}/{len(cities)})")
            try:
                for biz in osm.search(city, state, keywords, radius_km):
                    out.append(dict(biz, city=city, source="OpenStreetMap"))
            except Exception as exc:
                with self.lock:
                    self.errors.append(f"{city}: {exc}")
        return out

    def _enrich(self, candidates):
        state = self._state
        seen = set()
        todo = []
        for c in candidates:
            c["state"] = state
            c["industry"] = self._industry
            c["website"] = emails.normalize_url(c.get("website"))
            c["domain"] = emails.registrable_domain(c["website"]) if c["website"] else None
            key = c["domain"] or f"{c['name'].lower()}|{c['city'].lower()}"
            if key in seen:
                continue  # duplicate inside this search
            seen.add(key)
            if not c["website"]:
                c.update(status="no_website", note="No website listed", email=None)
            elif self.store.is_suppressed(None, c["domain"]):
                c.update(status="suppressed", note="Domain is on your do-not-contact list", email=None)
            elif self.store.already_contacted(None, c["domain"]):
                c.update(status="contacted", note="Already contacted earlier", email=None)
            else:
                todo.append(c)
                continue
            self._add(c)
        self._set(total=len(todo), progress=f"Checking {len(todo)} company websites for a published email...")

        def work(c):
            if self.cancelled:
                c.update(status="skipped", note="Search cancelled", email=None)
                return c
            found = emails.find_email(c["website"])
            c.update(email=found["email"], email_page=found["page"],
                     on_company_domain=found["on_company_domain"], note=found["note"])
            if not found["email"]:
                c["status"] = "no_email"
            elif self.store.is_suppressed(found["email"], c["domain"]):
                c.update(status="suppressed", note="Email is on your do-not-contact list")
            elif self.store.already_contacted(found["email"], None):
                c.update(status="contacted", note="Already contacted earlier")
            else:
                c["status"] = READY
            return c

        with ThreadPoolExecutor(max_workers=6) as pool:
            for c in pool.map(work, todo):
                with self.lock:
                    if c["status"] == READY and any(r.get("email") == c["email"] and r["status"] == READY
                                                    for r in self.results):
                        c.update(status="duplicate", note="Same email as another result")
                    self.done += 1
                self._add(c)

    def _add(self, c):
        with self.lock:
            c["id"] = len(self.results)
            self.results.append(c)



# ---------------------------------------------------------------- limits
def daily_email_limit(settings: Settings, store: Store, day: str | None = None) -> int:
    day = day or today()
    days = store.sending_days_before(day)
    limit = settings["start_per_day"] * (1 + settings["increase_percent"] / 100) ** days
    return int(min(settings["max_emails_per_day"], round(limit)))


def followups_due(store: Store, day: str | None = None) -> int:
    d = dt.date.fromisoformat(day or today())
    return sum(store.sent_on((d - dt.timedelta(days=n)).isoformat()) for n in (3, 7))


def capacity(settings: Settings, store: Store, day: str | None = None) -> dict:
    day = day or today()
    limit = daily_email_limit(settings, store, day)
    due = followups_due(store, day)
    sent = store.sent_on(day)
    return {"limit": limit, "followups_due": due, "sent_today": sent,
            "new_allowed": max(0, limit - due - sent)}


# ---------------------------------------------------------------- health
def health_check(settings: Settings, store: Store, client: GHL) -> dict:
    """Read bounce / complaint / unsubscribe tags from GoHighLevel, update the
    do-not-contact list, and pause sending when a rate is too high."""
    counts = {}
    for kind in ("bounce_tag", "complaint_tag", "unsubscribe_tag"):
        tag = settings[kind]
        contacts = client.contacts_with_tag(tag)
        counts[kind] = len(contacts)
        for c in contacts:
            if c.get("email"):
                store.suppress(c["email"], tag)
    sent = store.total_sent()
    bounce = 100 * counts["bounce_tag"] / sent if sent else 0.0
    complaint = 100 * counts["complaint_tag"] / sent if sent else 0.0
    result = {"sent": sent, "bounces": counts["bounce_tag"], "complaints": counts["complaint_tag"],
              "unsubscribes": counts["unsubscribe_tag"], "bounce_rate": round(bounce, 2),
              "complaint_rate": round(complaint, 2), "paused": False}
    if sent >= settings["min_sent_for_health"]:
        reason = None
        if bounce > settings["max_bounce_rate"]:
            reason = f"Bounce rate {bounce:.1f}% is above {settings['max_bounce_rate']}%"
        elif complaint > settings["max_complaint_rate"]:
            reason = f"Spam complaint rate {complaint:.2f}% is above {settings['max_complaint_rate']}%"
        if reason:
            store.set_meta("paused", reason)
            store.log(f"Sending paused automatically: {reason}")
            result["paused"] = True
    result["pause_reason"] = store.get_meta("paused")
    store.set_meta("last_health", time.strftime("%Y-%m-%d %H:%M"))
    return result


# ---------------------------------------------------------------- send
def send(settings: Settings, store: Store, leads: list[dict], client: GHL | None = None) -> dict:
    """Hand the selected leads to GoHighLevel. Called only after Ben clicks Send."""
    blockers = settings.send_blockers() + settings.ghl_blockers()
    if store.get_meta("paused"):
        blockers.append(f"Sending is paused: {store.get_meta('paused')}")
    if blockers:
        return {"ok": False, "blockers": blockers, "sent": []}
    client = client or GHL(settings["ghl_token"], settings["ghl_location_id"])

    warnings = []
    try:
        health = health_check(settings, store, client)
        if health["paused"]:
            return {"ok": False, "blockers": [f"Sending is paused: {health['pause_reason']}"], "sent": []}
    except GHLError as e:
        warnings.append(f"Could not check bounces/complaints in GoHighLevel: {e}")

    cap = capacity(settings, store)
    ready = [l for l in leads if l.get("status") == READY and l.get("email")]
    if len(ready) > cap["new_allowed"]:
        warnings.append(f"Today's limit allows {cap['new_allowed']} new contacts; "
                        f"{len(ready) - cap['new_allowed']} stay in the list for another day.")
        ready = ready[:cap["new_allowed"]]
    if not ready:
        return {"ok": False, "blockers": ["Nothing to send (daily limit reached or no leads selected)."],
                "warnings": warnings, "sent": []}

    try:
        all_tags = sorted({t for l in ready for t in tags_for(l)})
        created = client.ensure_tags(all_tags)
        if created:
            store.log("Created tags in GoHighLevel: " + ", ".join(created))
    except GHLError as e:
        warnings.append(f"Could not create tags up front ({e}); GoHighLevel adds them with the contact.")
    try:
        field_ids = client.ensure_custom_fields()
    except GHLError as e:
        return {"ok": False, "blockers": [f"Custom fields: {e}"], "warnings": warnings, "sent": []}

    sent, failed = [], []
    for lead in ready:
        if store.is_suppressed(lead["email"], lead.get("domain")) or store.already_contacted(lead["email"], lead.get("domain")):
            failed.append({"name": lead["name"], "error": "On do-not-contact list or already contacted"})
            continue
        fields = compose(lead, settings)
        contact = {
            "email": lead["email"],
            "companyName": lead["name"],
            "website": lead.get("website"),
            "city": lead["city"],
            "state": states.abbreviation(lead["state"]),
            "country": "US",
            "source": f"Lead Finder ({lead.get('source', '')})",
            "tags": tags_for(lead),
            "customFields": [{"id": field_ids[k], "field_value": v} for k, v in fields.items()],
            # Email only: block SMS, calls and WhatsApp for these contacts.
            "dndSettings": {ch: {"status": "active", "message": "Cold B2B lead: email only"}
                            for ch in ("SMS", "Call", "WhatsApp")},
        }
        try:
            cid = client.upsert_contact(contact)
            client.add_tags(cid, tags_for(lead))
            client.add_to_workflow(cid, settings["ghl_workflow_id"])
        except GHLError as e:
            failed.append({"name": lead["name"], "error": str(e)})
            store.log(f"Failed: {lead['name']} <{lead['email']}>: {e}")
            if len(failed) >= 3 and not sent:
                break  # probably a setup problem; stop instead of repeating it
            continue
        store.record(lead, "sent", cid)
        store.log(f"Handed to GoHighLevel: {lead['name']} <{lead['email']}> ({lead['city']})")
        sent.append({"id": lead.get("id"), "name": lead["name"], "email": lead["email"]})
    return {"ok": bool(sent), "sent": sent, "failed": failed, "warnings": warnings, "blockers": []}


# ---------------------------------------------------------------- export
CHECKLIST = """GoHighLevel CSV import checklist (Lead Finder)
=============================================

Use this only if the app cannot talk to GoHighLevel directly.

Before importing
[ ] Your postal address is in the signature of every email (it is already in the
    "Outreach Message" columns).
[ ] The workflow emails are sent from your own authenticated domain
    (SPF, DKIM, DMARC), not from Gmail. Reply-to may be your Gmail address.
[ ] Every email in the workflow has an unsubscribe link.
[ ] The custom fields "Outreach Subject" and "Outreach Message 1/2/3" exist
    (Settings > Custom Fields > Contact, type "Multi line" for messages).

Import
1. Contacts > Import Contacts > upload {filename}.
2. Map the columns: Business Name -> Company Name, Email -> Email, Website -> Website,
   City -> City, State -> State, Country -> Country, Tags -> Tags,
   Outreach Subject / Message 1-3 -> the custom fields with the same names.
3. Do NOT tick "I confirm all contacts have consented" (or any similar consent box).
   These are businesses found on the web; they have NOT consented. Leave it unticked.
   If GoHighLevel will not import without that box, stop and do not import.
4. In the import options, add the contacts to your outreach workflow
   (or create a Smart List with these tags and add them to the workflow).
5. In each contact's DND settings, SMS and calls must stay blocked: this outreach is email only.

After importing
[ ] Send to at most {limit} new contacts today (daily limit shown in the app).
[ ] Check bounces and spam complaints daily. If bounces > 3% or complaints > 0.1%, pause.

Data source: {attribution} and the companies' own websites.
"""


def export_csv(settings: Settings, store: Store, leads: list[dict]) -> dict:
    blockers = settings.send_blockers()
    if blockers:
        return {"ok": False, "blockers": blockers}
    ready = [l for l in leads if l.get("status") == READY and l.get("email")
             and not store.already_contacted(l["email"], l.get("domain"))
             and not store.is_suppressed(l["email"], l.get("domain"))]
    if not ready:
        return {"ok": False, "blockers": ["No new leads to export."]}
    folder = data_dir() / "exports"
    folder.mkdir(exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    path = folder / f"leads-{stamp}.csv"
    cols = ["Business Name", "Email", "Website", "City", "State", "Country", "Tags",
            "Outreach Subject", "Outreach Message 1", "Outreach Message 2", "Outreach Message 3", "Source"]
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for l in ready:
            m = compose(l, settings)
            w.writerow([l["name"], l["email"], l.get("website", ""), l["city"],
                        states.abbreviation(l["state"]), "US", ",".join(tags_for(l)),
                        m["outreach_subject"], m["outreach_message_1"], m["outreach_message_2"],
                        m["outreach_message_3"], l.get("source", "")])
            store.record(l, "exported")
    checklist = folder / f"leads-{stamp}-IMPORT-CHECKLIST.txt"
    checklist.write_text(CHECKLIST.format(filename=path.name, attribution=osm.ATTRIBUTION,
                                          limit=capacity(settings, store)["new_allowed"]), "utf-8")
    store.log(f"Exported {len(ready)} leads to {path.name}")
    return {"ok": True, "count": len(ready), "csv": path.name, "checklist": checklist.name}
