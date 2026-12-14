"""GoHighLevel API v2 client (Private Integration token of a sub-account).

Docs: https://marketplace.gohighlevel.com/docs/
Scopes needed: contacts.write, contacts.readonly, locations/tags.write,
locations/tags.readonly, locations/customFields.write, locations/customFields.readonly
"""

import json
import os

from . import net

BASE_URL = os.environ.get("LEADFINDER_GHL_URL", "https://services.leadconnectorhq.com")
API_VERSION = "2021-07-28"

# Contact custom fields the workflow emails read from, e.g. {{contact.outreach_message_1}}
CUSTOM_FIELDS = {
    "outreach_subject": ("Outreach Subject", "TEXT"),
    "outreach_message_1": ("Outreach Message 1", "LARGE_TEXT"),
    "outreach_message_2": ("Outreach Message 2", "LARGE_TEXT"),
    "outreach_message_3": ("Outreach Message 3", "LARGE_TEXT"),
}


class GHLError(Exception):
    pass


class GHL:
    def __init__(self, token: str, location_id: str, base_url: str | None = None):
        self.token = token
        self.location_id = location_id
        self.base = (base_url or BASE_URL).rstrip("/")

    def _call(self, method, path, body=None, params=None):
        headers = {"Authorization": f"Bearer {self.token}", "Version": API_VERSION,
                   "Accept": "application/json"}
        try:
            _s, _h, text, _u = net.request(method, self.base + path, headers=headers,
                                           json_body=body, params=params, timeout=30)
        except net.HttpError as e:
            hint = {401: "token invalid or missing scope", 403: "token lacks permission (scope)",
                    422: "GoHighLevel rejected the data", 429: "rate limit, try again in a minute"}
            raise GHLError(f"GoHighLevel {e.status} ({hint.get(e.status, 'error')}): {e.body[:300]}") from None
        except OSError as e:
            raise GHLError(f"Cannot reach GoHighLevel: {e}") from None
        return json.loads(text) if text.strip() else {}

    # ---- tags ---------------------------------------------------------
    def list_tags(self) -> list[str]:
        data = self._call("GET", f"/locations/{self.location_id}/tags")
        return [t.get("name", "") for t in data.get("tags", [])]

    def ensure_tags(self, tags: list[str]) -> list[str]:
        """Create tags that do not exist yet. Returns the names created."""
        existing = {t.lower() for t in self.list_tags()}
        created = []
        for tag in tags:
            if tag.lower() not in existing:
                self._call("POST", f"/locations/{self.location_id}/tags", {"name": tag})
                existing.add(tag.lower())
                created.append(tag)
        return created

    # ---- custom fields -------------------------------------------------
    def ensure_custom_fields(self) -> dict:
        """Return {our_key: field_id}, creating missing contact fields."""
        data = self._call("GET", f"/locations/{self.location_id}/customFields", params={"model": "contact"})
        fields = data.get("customFields", [])
        ids = {}
        for key, (name, data_type) in CUSTOM_FIELDS.items():
            match = next((f for f in fields if f.get("fieldKey") in (f"contact.{key}", key)
                          or f.get("name", "").lower() == name.lower()), None)
            if not match:
                made = self._call("POST", f"/locations/{self.location_id}/customFields",
                                  {"name": name, "dataType": data_type, "model": "contact"})
                match = made.get("customField", made)
            ids[key] = match["id"]
        return ids

    # ---- contacts ------------------------------------------------------
    def upsert_contact(self, contact: dict) -> str:
        body = dict(contact, locationId=self.location_id)
        try:
            data = self._call("POST", "/contacts/upsert", body)
        except GHLError as e:
            # Some accounts reject per-channel DND on upsert; retry without it.
            if "dndSettings" in body and str(e).startswith("GoHighLevel 422"):
                body.pop("dndSettings")
                data = self._call("POST", "/contacts/upsert", body)
            else:
                raise
        contact_obj = data.get("contact") or {}
        cid = contact_obj.get("id") or data.get("id")
        if not cid:
            raise GHLError(f"GoHighLevel did not return a contact id: {str(data)[:200]}")
        return cid

    def add_tags(self, contact_id: str, tags: list[str]) -> None:
        self._call("POST", f"/contacts/{contact_id}/tags", {"tags": tags})

    def add_to_workflow(self, contact_id: str, workflow_id: str) -> None:
        self._call("POST", f"/contacts/{contact_id}/workflow/{workflow_id}", {})

    def contacts_with_tag(self, tag: str, max_pages: int = 20) -> list[dict]:
        out, page = [], 1
        while page <= max_pages:
            data = self._call("POST", "/contacts/search", {
                "locationId": self.location_id, "page": page, "pageLimit": 100,
                "filters": [{"field": "tags", "operator": "contains", "value": tag}],
            })
            batch = data.get("contacts", [])
            out.extend(batch)
            if len(batch) < 100:
                break
            page += 1
        return out
