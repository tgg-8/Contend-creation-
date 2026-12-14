"""Find a business email address that is published on the company's own website.

Rules: only addresses that literally appear on the site (mailto links, page text,
or Cloudflare-protected addresses, which are the same text encoded). Never guess,
never build an address from a name or pattern. robots.txt is respected.
"""

import html
import re
import urllib.parse
import urllib.robotparser

from . import USER_AGENT, net

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,24}")
HREF_RE = re.compile(r"""href\s*=\s*["']([^"'#]+)["']""", re.I)
CFEMAIL_RE = re.compile(r"""data-cfemail\s*=\s*["']([0-9a-fA-F]+)["']""")
LINK_RE = re.compile(r"""<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>(.*?)</a>""", re.I | re.S)
CONTACT_HINT = re.compile(r"contact|about|get-in-touch|reach|quote|estimate|team|company", re.I)

BAD_PARTS = ("example.", "domain.com", "email.com", "yourname", "yourdomain", "sentry",
             "wixpress", "@2x", "@3x", "noreply", "no-reply", "donotreply", "user@")
BAD_ENDINGS = (".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".css", ".js")
PREFERRED_LOCAL = ("info", "office", "contact", "sales", "hello", "estimates", "quotes", "admin")
FALLBACK_PATHS = ("/contact", "/contact-us", "/about", "/about-us")
MAX_PAGES = 5


def normalize_url(url: str | None) -> str | None:
    if not url:
        return None
    url = url.strip().split()[0]
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    parts = urllib.parse.urlsplit(url)
    if not parts.netloc or "." not in parts.netloc:
        return None
    return urllib.parse.urlunsplit((parts.scheme.lower(), parts.netloc.lower(), parts.path or "/", "", ""))


def registrable_domain(url_or_host: str | None) -> str | None:
    if not url_or_host:
        return None
    host = urllib.parse.urlsplit(url_or_host).netloc if "//" in url_or_host else url_or_host
    host = host.split(":")[0].lower().strip(".")
    if host.startswith("www."):
        host = host[4:]
    labels = host.split(".")
    if len(labels) >= 3 and labels[-2] in ("co", "com", "org", "net") and len(labels[-1]) == 2:
        return ".".join(labels[-3:])
    return ".".join(labels[-2:]) if len(labels) >= 2 else host


def decode_cfemail(hexstr: str) -> str:
    key = int(hexstr[:2], 16)
    return "".join(chr(int(hexstr[i:i + 2], 16) ^ key) for i in range(2, len(hexstr), 2))


def extract_emails(page_html: str) -> list[str]:
    found = []
    text = html.unescape(page_html)
    for href in HREF_RE.findall(text):
        if href.lower().startswith("mailto:"):
            addr = urllib.parse.unquote(href[7:].split("?")[0]).strip()
            found.extend(a.strip() for a in addr.split(","))
    for hexstr in CFEMAIL_RE.findall(page_html):
        try:
            found.append(decode_cfemail(hexstr))
        except ValueError:
            pass
    visible = re.sub(r"<(script|style)\b.*?</\1>", " ", text, flags=re.S | re.I)
    visible = re.sub(r"<[^>]+>", " ", visible)
    found.extend(EMAIL_RE.findall(visible))
    clean = []
    for addr in found:
        a = addr.strip().strip(".").lower()
        if not EMAIL_RE.fullmatch(a):
            continue
        if any(p in a for p in BAD_PARTS) or a.endswith(BAD_ENDINGS):
            continue
        if a not in clean:
            clean.append(a)
    return clean


def choose_email(emails: list[str], site_domain: str | None) -> tuple[str | None, bool]:
    """Pick the best published address. Returns (email, on_company_domain)."""
    if not emails:
        return None, False
    own = [e for e in emails if site_domain and registrable_domain(e.split("@")[1]) == site_domain]
    pool = own or emails
    for prefix in PREFERRED_LOCAL:
        for e in pool:
            if e.split("@")[0] == prefix:
                return e, bool(own)
    return pool[0], bool(own)


def _robots(base: str):
    rp = urllib.robotparser.RobotFileParser()
    try:
        _s, _h, text, _u = net.request("GET", urllib.parse.urljoin(base, "/robots.txt"), timeout=8,
                                       max_bytes=200_000)
        rp.parse(text.splitlines())
    except Exception:
        rp.parse([])  # no robots.txt or unreachable: allowed
    return rp


def _contact_links(base: str, page_html: str) -> list[str]:
    host = urllib.parse.urlsplit(base).netloc
    out = []
    for href, label in LINK_RE.findall(page_html):
        if CONTACT_HINT.search(href) or CONTACT_HINT.search(re.sub(r"<[^>]+>", "", label)):
            url = urllib.parse.urljoin(base, href)
            if urllib.parse.urlsplit(url).netloc == host and url not in out:
                out.append(url.split("#")[0])
    return out


def find_email(website: str | None) -> dict:
    """Return {"email", "page", "on_company_domain", "note"} for a website."""
    base = normalize_url(website)
    if not base:
        return {"email": None, "page": None, "on_company_domain": False, "note": "No website"}
    site_domain = registrable_domain(base)
    robots = _robots(base)
    queue = [base]
    seen = set()
    all_emails, pages_with = [], {}
    note = "No email address published on the website"
    while queue and len(seen) < MAX_PAGES:
        url = queue.pop(0)
        if url in seen:
            continue
        seen.add(url)
        if not robots.can_fetch(USER_AGENT, url):
            note = "Website does not allow automated visits (robots.txt)"
            continue
        try:
            _s, _h, page, final = net.request("GET", url, headers={"Accept": "text/html"}, timeout=12)
        except Exception as exc:
            if url == base:
                return {"email": None, "page": None, "on_company_domain": False,
                        "note": f"Website not reachable ({type(exc).__name__})"}
            continue
        for e in extract_emails(page):
            if e not in all_emails:
                all_emails.append(e)
                pages_with[e] = final
        if url == base:
            site_domain = registrable_domain(final) or site_domain
            queue.extend(_contact_links(final, page))
            queue.extend(urllib.parse.urljoin(final, p) for p in FALLBACK_PATHS)
        if any(site_domain and e.endswith("@" + site_domain) for e in all_emails):
            break
    email, own = choose_email(all_emails, site_domain)
    if email:
        note = "Published on company website" if own else "Published on website (not on company domain)"
    return {"email": email, "page": pages_with.get(email), "on_company_domain": own, "note": note}
