import httpx
from bs4 import BeautifulSoup
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

# Reusable client to avoid connection pool exhaustion on Windows
_client: Optional[httpx.AsyncClient] = None

def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(
            timeout=30.0,
            follow_redirects=True,
            limits=httpx.Limits(max_connections=10, max_keepalive_connections=5),
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            }
        )
    return _client

async def close_client():
    global _client
    if _client and not _client.is_closed:
        await _client.aclose()
        _client = None


@dataclass
class FetchedPage:
    url: str
    html: str
    text: str
    fetched_at: datetime
    status_code: int

async def fetch_page(url: str, selector: Optional[str] = None) -> FetchedPage:
    client = _get_client()
    resp = await client.get(url)
    html = resp.text
    text = html
    sep = "\n"
    if selector:
        soup = BeautifulSoup(html, "html.parser")
        el = soup.select_one(selector)
        text = el.get_text(separator=sep, strip=True) if el else ""
    elif resp.status_code == 200:
        soup = BeautifulSoup(html, "html.parser")
        for tag in soup(["script", "style", "nav", "footer", "header"]):
            tag.decompose()
        text = soup.get_text(separator=sep, strip=True)
    return FetchedPage(
        url=url, html=html, text=text,
        fetched_at=datetime.now(timezone.utc),
        status_code=resp.status_code
    )
