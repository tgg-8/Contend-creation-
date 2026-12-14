"""Small HTTP helper on top of urllib (no extra packages needed)."""

import json
import ssl
import urllib.error
import urllib.parse
import urllib.request

from . import USER_AGENT

try:  # certifi ships with the Mac build so HTTPS certificates verify
    import certifi
    _SSL = ssl.create_default_context(cafile=certifi.where())
except Exception:  # pragma: no cover - falls back to the system store
    _SSL = ssl.create_default_context()


class HttpError(Exception):
    def __init__(self, status: int, body: str, url: str):
        super().__init__(f"HTTP {status} for {url}: {body[:300]}")
        self.status = status
        self.body = body
        self.url = url


def request(method: str, url: str, *, headers=None, params=None, json_body=None,
            data=None, timeout=20, max_bytes=3_000_000):
    """Return (status, headers, text, final_url)."""
    if params:
        url = url + ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
    hdrs = {"User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.8"}
    if headers:
        hdrs.update(headers)
    body = None
    if json_body is not None:
        body = json.dumps(json_body).encode("utf-8")
        hdrs.setdefault("Content-Type", "application/json")
    elif data is not None:
        body = urllib.parse.urlencode(data).encode("utf-8")
        hdrs.setdefault("Content-Type", "application/x-www-form-urlencoded")
    req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=_SSL) as resp:
            raw = resp.read(max_bytes)
            charset = resp.headers.get_content_charset() or "utf-8"
            return resp.status, dict(resp.headers), raw.decode(charset, "replace"), resp.geturl()
    except urllib.error.HTTPError as e:
        text = e.read(200_000).decode("utf-8", "replace") if e.fp else ""
        raise HttpError(e.code, text, url) from None


def get_json(url, **kw):
    _s, _h, text, _u = request("GET", url, headers={"Accept": "application/json"}, **kw)
    return json.loads(text)
