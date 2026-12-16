"""Layer 1 public ATS JSON APIs, static HTML/JSON-LD extractor, and ethical wall detector."""

from __future__ import annotations

import html as html_lib
import json
import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import trafilatura
from bs4 import BeautifulSoup

from app.ingestion.url_guard import InvalidUrlError, safe_fetch_with_redirects

_GREENHOUSE_RE = re.compile(
    r"^https?://(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/"
    r"(?P<board>[^/]+)/jobs/(?P<job_id>\d+)",
    re.IGNORECASE,
)
_LEVER_RE = re.compile(
    r"^https?://jobs(?:\.eu)?\.lever\.co/(?P<company>[^/]+)/(?P<job_id>[0-9a-fA-F-]+)",
    re.IGNORECASE,
)
_ASHBY_RE = re.compile(
    r"^https?://jobs\.ashbyhq\.com/(?P<company>[^/]+)/(?P<job_id>[0-9a-fA-F-]+)",
    re.IGNORECASE,
)

_ETHICAL_STATUS_REASONS: dict[int, str] = {
    401: "This job page requires signing in (HTTP 401).",
    403: "This site blocked automated reading (HTTP 403).",
    429: "This site rate-limited automated requests (HTTP 429).",
    999: "LinkedIn blocked automated access (HTTP 999).",
}

_LOGIN_PATH_MARKERS = (
    "/authwall",
    "/uas/login",
    "/checkpoint",
    "/login",
    "/signin",
    "/sign-in",
)

_CHALLENGE_MARKERS: tuple[tuple[str, str], ...] = (
    ("cf-browser-verification", "Cloudflare anti-bot verification is active on this page."),
    ("cf-challenge-running", "Cloudflare anti-bot verification is active on this page."),
    ("cdn-cgi/challenge-platform", "Cloudflare anti-bot verification is active on this page."),
    ("checking your browser before accessing", "Anti-bot browser check is active on this page."),
    (
        "attention required! | cloudflare",
        "Cloudflare anti-bot verification is active on this page.",
    ),
    ("<title>just a moment", "Cloudflare anti-bot verification is active on this page."),
    ("g-recaptcha", "This page requires solving a CAPTCHA challenge."),
    ("h-captcha", "This page requires solving a CAPTCHA challenge."),
    ("px-captcha", "This page requires solving an anti-bot CAPTCHA challenge."),
    ("verify you are human", "This page requires human verification (CAPTCHA)."),
    ("please verify you are a human", "This page requires human verification (CAPTCHA)."),
)


@dataclass(frozen=True)
class ExtractedJobData:
    """Normalized job fields extracted from Layer 1 or Layer 2."""

    title: str | None
    company: str | None
    location: str | None
    description_text: str | None
    ingestion_layer: str


def _clean_text(text: str | None) -> str | None:
    if not text:
        return None
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines()]
    collapsed: list[str] = []
    blank_run = 0
    for line in lines:
        if not line:
            blank_run += 1
            if blank_run <= 1 and collapsed:
                collapsed.append("")
        else:
            blank_run = 0
            collapsed.append(line)
    result = "\n".join(collapsed).strip()
    return result or None


def _clip(value: str | None, max_len: int = 255) -> str | None:
    if not value:
        return None
    cleaned = re.sub(r"\s+", " ", html_lib.unescape(value)).strip()
    if not cleaned:
        return None
    return cleaned[:max_len]


def _html_to_text(raw_html: str | None) -> str | None:
    if not raw_html:
        return None
    unescaped = html_lib.unescape(raw_html)
    soup = BeautifulSoup(unescaped, "html.parser")
    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()
    return _clean_text(soup.get_text(separator="\n"))


def detect_ethical_block(
    status_code: int | None,
    final_url: str | None,
    html_or_text: str | None = None,
) -> str | None:
    """Detect login walls, rate limits, and anti-bot challenges without attempting bypass."""
    if status_code in _ETHICAL_STATUS_REASONS:
        return _ETHICAL_STATUS_REASONS[status_code]

    parsed = urlsplit(final_url or "")
    host = (parsed.hostname or "").lower()
    path = (parsed.path or "").lower()

    if any(marker in path for marker in _LOGIN_PATH_MARKERS):
        if "linkedin.com" in host:
            return "LinkedIn requires signing in to view this job posting."
        return "This job page redirected to a login wall."

    snippet = (html_or_text or "").lower()
    if snippet:
        if "linkedin.com" in host and (
            "authwall" in snippet
            or ("sign in to view" in snippet and len(snippet) < 25_000)
            or ("join linkedin" in snippet and "job-description" not in snippet)
        ):
            return "LinkedIn login wall detected."

        for marker, reason in _CHALLENGE_MARKERS:
            if marker in snippet:
                return reason

    return None


def _parse_greenhouse_payload(payload: dict[str, Any], board: str) -> ExtractedJobData:
    title = _clip(payload.get("title"))
    company_obj = payload.get("company")
    company_name = company_obj.get("name") if isinstance(company_obj, dict) else None
    company = _clip(company_name or board.replace("-", " ").title())
    loc_obj = payload.get("location")
    location = _clip(loc_obj.get("name") if isinstance(loc_obj, dict) else None)
    description_text = _html_to_text(payload.get("content"))
    return ExtractedJobData(
        title=title,
        company=company,
        location=location,
        description_text=description_text,
        ingestion_layer="layer1_api",
    )


def _parse_lever_payload(payload: dict[str, Any], company_slug: str) -> ExtractedJobData:
    title = _clip(payload.get("text"))
    company = _clip(company_slug.replace("-", " ").title())
    categories = payload.get("categories")
    location = _clip(categories.get("location") if isinstance(categories, dict) else None)

    sections: list[str] = []
    intro = payload.get("descriptionPlain") or _html_to_text(payload.get("description"))
    if intro:
        sections.append(intro)

    for item in payload.get("lists") or []:
        if not isinstance(item, dict):
            continue
        heading = _clip(item.get("text"))
        body = _html_to_text(item.get("content"))
        if heading and body:
            sections.append(f"{heading}\n{body}")
        elif body:
            sections.append(body)

    additional = payload.get("additionalPlain") or _html_to_text(payload.get("additional"))
    if additional:
        sections.append(additional)

    description_text = _clean_text("\n\n".join(sections))
    return ExtractedJobData(
        title=title,
        company=company,
        location=location,
        description_text=description_text,
        ingestion_layer="layer1_api",
    )


def _parse_ashby_payload(
    payload: dict[str, Any],
    company_slug: str,
    job_id: str,
) -> ExtractedJobData | None:
    jobs = payload.get("jobs")
    if not isinstance(jobs, list):
        return None

    matched = next(
        (item for item in jobs if isinstance(item, dict) and str(item.get("id")) == job_id),
        None,
    )
    if matched is None:
        return None

    title = _clip(matched.get("title"))
    company = _clip(company_slug.replace("-", " ").title())
    location = _clip(matched.get("location"))
    description_text = _clean_text(
        matched.get("descriptionPlain") or _html_to_text(matched.get("descriptionHtml"))
    )
    return ExtractedJobData(
        title=title,
        company=company,
        location=location,
        description_text=description_text,
        ingestion_layer="layer1_api",
    )


async def try_fetch_public_ats_api(
    url: str,
    *,
    client: httpx.AsyncClient | None = None,
) -> ExtractedJobData | None:
    """Attempt Layer 1 extraction via official public Greenhouse, Lever, or Ashby JSON APIs."""
    gh_match = _GREENHOUSE_RE.match(url)
    if gh_match:
        board = gh_match.group("board")
        job_id = gh_match.group("job_id")
        api_url = f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{job_id}"
        try:
            response = await safe_fetch_with_redirects(
                api_url,
                headers={"Accept": "application/json"},
                client=client,
            )
        except (InvalidUrlError, httpx.HTTPError):
            return None
        if response.status_code != 200:
            return None
        try:
            payload = json.loads(response.body.decode("utf-8", errors="replace"))
        except ValueError:
            return None
        if isinstance(payload, dict):
            return _parse_greenhouse_payload(payload, board)
        return None

    lever_match = _LEVER_RE.match(url)
    if lever_match:
        company = lever_match.group("company")
        job_id = lever_match.group("job_id")
        api_url = f"https://api.lever.co/v0/postings/{company}/{job_id}"
        try:
            response = await safe_fetch_with_redirects(
                api_url,
                headers={"Accept": "application/json"},
                client=client,
            )
        except (InvalidUrlError, httpx.HTTPError):
            return None
        if response.status_code != 200:
            return None
        try:
            payload = json.loads(response.body.decode("utf-8", errors="replace"))
        except ValueError:
            return None
        if isinstance(payload, dict):
            return _parse_lever_payload(payload, company)
        return None

    ashby_match = _ASHBY_RE.match(url)
    if ashby_match:
        company = ashby_match.group("company")
        job_id = ashby_match.group("job_id")
        api_url = f"https://api.ashbyhq.com/posting-api/job-board/{company}"
        try:
            response = await safe_fetch_with_redirects(
                api_url,
                headers={"Accept": "application/json"},
                client=client,
            )
        except (InvalidUrlError, httpx.HTTPError):
            return None
        if response.status_code != 200:
            return None
        try:
            payload = json.loads(response.body.decode("utf-8", errors="replace"))
        except ValueError:
            return None
        if isinstance(payload, dict):
            return _parse_ashby_payload(payload, company, job_id)
        return None

    return None


_ASHBY_EMBED_BOARD_RE = re.compile(
    r"https?://jobs\.ashbyhq\.com/([A-Za-z0-9_.-]+)(?:/embed|\?embed|[\"'\s/?])",
    re.IGNORECASE,
)
_GH_EMBED_FOR_RE = re.compile(
    r"greenhouse\.io/embed/job_board(?:/js)?\?[^\"'\s]*\bfor=([A-Za-z0-9_-]+)",
    re.IGNORECASE,
)
_GH_EMBED_BOARD_RE = re.compile(
    r"https?://(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/([A-Za-z0-9_-]+)(?:/jobs|\?|[\"'\s/])",
    re.IGNORECASE,
)


def detect_embedded_ats_job_urls(page_url: str, html_text: str) -> list[str]:
    """Resolve embedded Ashby (?ashby_jid=) or Greenhouse (?gh_jid=) pages to direct board URLs."""
    parsed = urlsplit(page_url)
    params = parse_qs(parsed.query)
    candidates: list[str] = []

    ashby_jids = params.get("ashby_jid")
    if ashby_jids:
        job_id = ashby_jids[0].strip()
        if re.fullmatch(r"[0-9a-fA-F-]+", job_id):
            match = _ASHBY_EMBED_BOARD_RE.search(html_text)
            if match:
                candidates.append(f"https://jobs.ashbyhq.com/{match.group(1)}/{job_id}")
            host = (parsed.hostname or "").lower().removeprefix("www.")
            base_slug = host.split(".")[0] if host else ""
            for slug in (base_slug, base_slug.removesuffix("hq")):
                if slug and slug not in {"careers", "jobs"}:
                    url = f"https://jobs.ashbyhq.com/{slug}/{job_id}"
                    if url not in candidates:
                        candidates.append(url)

    gh_jids = params.get("gh_jid")
    if gh_jids:
        job_id = gh_jids[0].strip()
        if job_id.isdigit():
            match = _GH_EMBED_FOR_RE.search(html_text) or _GH_EMBED_BOARD_RE.search(html_text)
            if match:
                board = match.group(1)
                if board.lower() not in {"embed", "jobs"}:
                    candidates.append(f"https://boards.greenhouse.io/{board}/jobs/{job_id}")

    return candidates


def _iter_json_ld_objects(data: Any) -> list[dict[str, Any]]:
    objects: list[dict[str, Any]] = []
    if isinstance(data, dict):
        objects.append(data)
        graph = data.get("@graph")
        if isinstance(graph, list):
            for item in graph:
                if isinstance(item, dict):
                    objects.append(item)
    elif isinstance(data, list):
        for item in data:
            objects.extend(_iter_json_ld_objects(item))
    return objects


def _extract_location_from_json_ld(node: dict[str, Any]) -> str | None:
    if node.get("jobLocationType") == "TELECOMMUTE":
        return "Remote"
    raw_loc = node.get("jobLocation")
    if isinstance(raw_loc, list) and raw_loc:
        raw_loc = raw_loc[0]
    if isinstance(raw_loc, str):
        return _clip(raw_loc)
    if isinstance(raw_loc, dict):
        address = raw_loc.get("address")
        if isinstance(address, str):
            return _clip(address)
        if isinstance(address, dict):
            parts = [
                str(address[k]).strip()
                for k in ("addressLocality", "addressRegion", "addressCountry")
                if address.get(k) and isinstance(address[k], str)
            ]
            if parts:
                return _clip(", ".join(parts))
        name = raw_loc.get("name")
        if isinstance(name, str):
            return _clip(name)
    return None


def _extract_json_ld_job(
    soup: BeautifulSoup,
) -> tuple[str | None, str | None, str | None, str | None]:
    for script in soup.find_all("script", attrs={"type": re.compile(r"ld\+json", re.IGNORECASE)}):
        raw_json = script.string or script.get_text()
        if not raw_json or not raw_json.strip():
            continue
        try:
            parsed = json.loads(raw_json)
        except ValueError:
            continue
        for obj in _iter_json_ld_objects(parsed):
            raw_type = obj.get("@type")
            types = raw_type if isinstance(raw_type, list) else [raw_type]
            if any(isinstance(t, str) and t.lower() == "jobposting" for t in types):
                title = _clip(obj.get("title") if isinstance(obj.get("title"), str) else None)
                org = obj.get("hiringOrganization")
                if isinstance(org, dict):
                    raw_company = org.get("name") if isinstance(org.get("name"), str) else None
                elif isinstance(org, str):
                    raw_company = org
                else:
                    raw_company = None
                company = (
                    _clip(re.sub(r"^\d{2,6}\s*[-–]?\s+", "", raw_company).strip())
                    if raw_company
                    else None
                )
                location = _extract_location_from_json_ld(obj)
                desc_raw = obj.get("description")
                description = _html_to_text(desc_raw) if isinstance(desc_raw, str) else None
                return title, company, location, description
    return None, None, None, None


_COMPANY_ICON_LIGATURES = frozenset({"corporate_fare", "business", "apartment", "domain"})
_LOCATION_ICON_LIGATURES = frozenset({"place", "location_on", "pin_drop", "fmd_good"})
_TITLE_COMPANY_RE = re.compile(
    r"\s+[—–|\-]\s+([A-Za-z0-9&.' ]{2,60}?)(?:\s+(?:Careers|Jobs|Vagas))?\s*$",
    re.IGNORECASE,
)
_PREFERRED_LOCATIONS_RE = re.compile(
    r"preferred working location from the following:\s*([^\n.]+?)(?:\.|\n|$)",
    re.IGNORECASE,
)
_MORE_LOCATIONS_RE = re.compile(r"(?:;\s*\+\d+\s+more)+", re.IGNORECASE)


def _extract_icon_adjacent_value(
    soup: BeautifulSoup,
    ligatures: frozenset[str],
    *,
    is_location: bool = False,
) -> str | None:
    """Extract metadata adjacent to Material/icon ligatures (e.g. Google Careers)."""
    for icon in soup.find_all(["i", "span"]):
        raw = icon.get_text(" ", strip=True).lower()
        if raw not in ligatures:
            continue
        parent = icon.parent
        if parent is None:
            continue
        parts = [
            chunk.strip()
            for chunk in parent.stripped_strings
            if chunk.strip().lower() not in ligatures
        ]
        raw_joined = " ".join(parts).replace(" ;", ";")
        if is_location:
            # Collapse responsive duplicate "+2 more; +1 more" badges into a clean list.
            cleaned = _MORE_LOCATIONS_RE.sub("", raw_joined).strip(" ;")
            candidate = _clip(cleaned, max_len=255)
        else:
            candidate = _clip(raw_joined, max_len=120)
        if candidate and len(candidate) >= 2:
            return candidate
    return None


def _extract_microdata_job(
    soup: BeautifulSoup,
) -> tuple[str | None, str | None, str | None]:
    """Extract Schema.org Microdata JobPosting fields (e.g. SmartRecruiters, iCIMS)."""
    scope = soup.find(attrs={"itemtype": re.compile(r"JobPosting", re.IGNORECASE)})
    if scope is None:
        return None, None, None

    def _prop(container: Any, name: str) -> str | None:
        tag = container.find(attrs={"itemprop": name})
        if tag is None:
            return None
        val = tag.get("content") or tag.get_text(" ", strip=True)
        return _clip(str(val), max_len=255) if val else None

    title = _prop(scope, "title")
    org = scope.find(attrs={"itemprop": "hiringOrganization"})
    company = _prop(org, "name") if org is not None else None

    location: str | None = None
    formatted = scope.find(attrs={"formattedaddress": True})
    if formatted and formatted.get("formattedaddress"):
        location = _clip(str(formatted["formattedaddress"]), max_len=255)
    if not location:
        loc_scope = scope.find(attrs={"itemprop": "jobLocation"}) or scope
        parts = [
            p
            for p in (
                _prop(loc_scope, "addressLocality"),
                _prop(loc_scope, "addressRegion"),
                _prop(loc_scope, "addressCountry"),
            )
            if p
        ]
        if parts:
            location = _clip(", ".join(parts), max_len=255)
    return title, company, location


def _extract_next_data_job(
    soup: BeautifulSoup,
) -> tuple[str | None, str | None, str | None]:
    """Extract job metadata from Next.js __NEXT_DATA__ (e.g. Gupy career pages)."""
    script = soup.find("script", id="__NEXT_DATA__")
    if script is None:
        return None, None, None
    raw = script.string or script.get_text()
    if not raw or not raw.strip():
        return None, None, None
    try:
        data = json.loads(raw)
    except ValueError:
        return None, None, None

    page_props = data.get("props", {}).get("pageProps", {})
    if not isinstance(page_props, dict):
        return None, None, None
    job = page_props.get("job")
    if not isinstance(job, dict):
        return None, None, None

    title = _clip(job.get("name") if isinstance(job.get("name"), str) else None)
    company_raw = job.get("careerPageName") or page_props.get("subdomain")
    company = (
        _clip(str(company_raw).replace("-", " ").title(), max_len=120)
        if isinstance(company_raw, str) and company_raw.strip()
        else None
    )

    city = _clip(job.get("addressCity") if isinstance(job.get("addressCity"), str) else None)
    state_short = _clip(
        job.get("addressStateShortName")
        if isinstance(job.get("addressStateShortName"), str)
        else None
    )
    state = _clip(job.get("addressState") if isinstance(job.get("addressState"), str) else None)
    country = _clip(
        job.get("addressCountry") if isinstance(job.get("addressCountry"), str) else None
    )

    location: str | None = None
    if city and state_short:
        location = _clip(f"{city} - {state_short}", max_len=255)
    elif city and state:
        location = _clip(f"{city}, {state}", max_len=255)
    elif city:
        location = city
    elif state or country:
        location = _clip(", ".join(p for p in (state, country) if p), max_len=255)
    elif job.get("isRemoteWork"):
        location = "Remote"

    return title, company, location


def extract_from_html(
    html: str,
    url: str | None = None,
    *,
    layer: str = "layer1_html",
) -> ExtractedJobData:
    """Extract job metadata and clean description text via JSON-LD, trafilatura, and BS4."""
    soup = BeautifulSoup(html, "html.parser")
    title, company, location, description = _extract_json_ld_job(soup)
    md_title, md_company, md_location = _extract_microdata_job(soup)
    nd_title, nd_company, nd_location = _extract_next_data_job(soup)
    title = title or md_title or nd_title
    company = company or md_company or nd_company
    location = location or md_location or nd_location

    if not description or len(description) < 120:
        trafilatura_text = trafilatura.extract(
            html,
            url=url,
            include_comments=False,
            include_tables=True,
            no_fallback=False,
        )
        cleaned_traf = _clean_text(trafilatura_text)
        if cleaned_traf and (not description or len(cleaned_traf) > len(description)):
            description = cleaned_traf

    if not description:
        body = soup.body or soup
        for tag in body(["script", "style", "noscript", "svg", "nav", "footer"]):
            tag.decompose()
        description = _clean_text(body.get_text(separator="\n"))

    if not title:
        og_title = soup.find("meta", attrs={"property": "og:title"})
        if og_title and og_title.get("content"):
            title = _clip(str(og_title["content"]))
    if not title:
        h1 = soup.find("h1")
        if h1:
            title = _clip(h1.get_text(" ", strip=True))
    if not title and soup.title and soup.title.string:
        title = _clip(soup.title.string)

    if not company:
        og_site = soup.find("meta", attrs={"property": "og:site_name"})
        if og_site and og_site.get("content"):
            candidate_site = _clip(str(og_site["content"]))
            if candidate_site and (not title or candidate_site.lower() != title.lower()):
                company = candidate_site
    if not company:
        company = _extract_icon_adjacent_value(soup, _COMPANY_ICON_LIGATURES)
    if not company and soup.title and soup.title.string:
        match = _TITLE_COMPANY_RE.search(soup.title.string)
        if match:
            candidate = _clip(match.group(1), max_len=120)
            if candidate and candidate.lower() not in {"linkedin", "indeed", "glassdoor", "gupy"}:
                company = candidate

    if not location and description:
        loc_match = _PREFERRED_LOCATIONS_RE.search(description)
        if loc_match:
            location = _clip(loc_match.group(1), max_len=255)
    if not location:
        location = _extract_icon_adjacent_value(
            soup,
            _LOCATION_ICON_LIGATURES,
            is_location=True,
        )

    return ExtractedJobData(
        title=title,
        company=company,
        location=location,
        description_text=description,
        ingestion_layer=layer,
    )
