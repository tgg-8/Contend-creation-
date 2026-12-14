"""Settings stored only on this computer."""

import json
import os
import platform
import threading
from pathlib import Path

FIRST_MESSAGE = "Hey, This is Ben can you take on more Outdoor Living Projects in {City} ?"

DEFAULTS = {
    # GoHighLevel (entered by Ben)
    "ghl_token": "",
    "ghl_location_id": "",
    "ghl_workflow_id": "",
    # Sender / CAN-SPAM
    "sender_name": "Ben",
    "sending_email": "",          # address on Ben's own authenticated domain
    "reply_to": "Seidenstuecker.ben@gmail.com",
    "postal_address": "",         # required before Send works
    "confirm_domain_authenticated": False,   # Ben ticks: SPF, DKIM, DMARC set up
    "confirm_unsubscribe_in_workflow": False,  # Ben ticks: workflow emails contain unsubscribe link
    # Messages ({City} is replaced automatically)
    "subject": "Outdoor living projects in {City}",
    "message_1": FIRST_MESSAGE,
    "message_2": (
        "Hey, just bumping this up. Are you open to taking on more "
        "outdoor living projects in {City} right now?"
    ),
    "message_3": (
        "Last note from me. If more outdoor living jobs in {City} aren't a fit "
        "right now, no problem. Just reply \"not now\" and I won't follow up."
    ),
    "signature": "Ben, Outdoor Living scaled\nSeidenstuecker.ben@gmail.com\n{PostalAddress}",
    # Search
    "default_industry": "covered patios",
    "industries": {
        "covered patios": [
            "patio", "pergola", "outdoor living", "deck", "sunroom",
            "awning", "porch", "screen room", "shade",
        ],
    },
    "search_radius_km": 25,
    # Volume and safety
    "start_per_day": 20,            # emails on the first sending day
    "increase_percent": 15,         # growth per sending day while healthy
    "max_emails_per_day": 500,
    "max_bounce_rate": 3.0,         # percent
    "max_complaint_rate": 0.1,      # percent
    "min_sent_for_health": 20,
    "bounce_tag": "bounced",
    "complaint_tag": "spam-complaint",
    "unsubscribe_tag": "unsubscribed",
}

SECRET_KEYS = {"ghl_token"}

FREE_MAIL_DOMAINS = {
    "gmail.com", "googlemail.com", "yahoo.com", "hotmail.com", "outlook.com",
    "live.com", "aol.com", "icloud.com", "me.com", "msn.com", "proton.me",
    "protonmail.com", "gmx.com", "gmx.de", "web.de", "mail.com",
}


def data_dir() -> Path:
    override = os.environ.get("LEADFINDER_DATA_DIR")
    if override:
        p = Path(override)
    elif platform.system() == "Darwin":
        p = Path.home() / "Library" / "Application Support" / "Lead Finder"
    else:
        p = Path.home() / ".lead-finder"
    p.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(p, 0o700)
    except OSError:
        pass
    return p


class Settings:
    def __init__(self, path: Path | None = None):
        self.path = path or (data_dir() / "settings.json")
        self._lock = threading.Lock()
        self.values = dict(DEFAULTS)
        if self.path.exists():
            try:
                stored = json.loads(self.path.read_text("utf-8"))
                self.values.update({k: v for k, v in stored.items() if k in DEFAULTS})
            except (OSError, ValueError):
                pass

    def __getitem__(self, key):
        return self.values[key]

    def get(self, key, default=None):
        return self.values.get(key, default)

    def update(self, changes: dict) -> None:
        with self._lock:
            for key, value in changes.items():
                if key not in DEFAULTS:
                    continue
                if key in SECRET_KEYS and value in ("", None, "********"):
                    continue  # keep the stored secret when the field is left masked
                self.values[key] = _coerce(DEFAULTS[key], value)
            self.save()

    def save(self) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.values, indent=2), "utf-8")
        os.chmod(tmp, 0o600)
        os.replace(tmp, self.path)

    def public(self) -> dict:
        """Settings for the UI, with secrets masked."""
        out = dict(self.values)
        for key in SECRET_KEYS:
            out[key] = "********" if out.get(key) else ""
        return out

    def send_blockers(self) -> list[str]:
        """Reasons why Send must stay locked."""
        problems = []
        if not str(self["postal_address"]).strip():
            problems.append("Enter your postal address in Settings (required by CAN-SPAM).")
        if "{PostalAddress}" not in self["signature"] and self["postal_address"].strip() not in self["signature"]:
            problems.append("The signature must contain {PostalAddress}.")
        sending = str(self["sending_email"]).strip().lower()
        if "@" not in sending:
            problems.append("Enter the sending address on your own domain in Settings.")
        elif sending.split("@", 1)[1] in FREE_MAIL_DOMAINS:
            problems.append("The sending address must be on your own domain, not a free mailbox like Gmail.")
        if not self["confirm_domain_authenticated"]:
            problems.append("Confirm in Settings that SPF, DKIM and DMARC are set up for your sending domain.")
        if not self["confirm_unsubscribe_in_workflow"]:
            problems.append("Confirm in Settings that every email in your GoHighLevel workflow has an unsubscribe link.")
        for key in ("subject", "message_1"):
            if not str(self[key]).strip():
                problems.append(f"The {key.replace('_', ' ')} is empty.")
        return problems

    def ghl_blockers(self) -> list[str]:
        problems = []
        if not self["ghl_token"]:
            problems.append("Enter your GoHighLevel Private Integration token in Settings.")
        if not self["ghl_location_id"]:
            problems.append("Enter your GoHighLevel Location ID in Settings.")
        if not self["ghl_workflow_id"]:
            problems.append("Enter your GoHighLevel Workflow ID in Settings.")
        return problems


def _coerce(default, value):
    if isinstance(default, bool):
        return bool(value)
    if isinstance(default, int) and not isinstance(default, bool):
        return int(float(value))
    if isinstance(default, float):
        return float(value)
    if isinstance(default, dict):
        return value if isinstance(value, dict) else default
    return str(value)
