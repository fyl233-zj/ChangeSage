import json
import httpx
from typing import Optional

SUMMARY_PROMPT = """You are ChangeSage, an AI that monitors webpages for users. A monitored page has changed.

URL: {url}
Page title: {name}

Changes detected:
Added content: {added}
Removed content: {removed}
Modified content: {changed}

Summarize the changes in 2-3 sentences a regular person can understand.
Then add 1 sentence about the practical impact: what does this mean for the person monitoring this page?
Format: SUMMARY: [your 2-3 sentence summary] IMPACT: [1 sentence impact]"""

# Reusable client -- avoids creating new connections every call
_client: Optional[httpx.AsyncClient] = None


def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(
            timeout=30.0,
            limits=httpx.Limits(max_connections=5, max_keepalive_connections=3),
        )
    return _client


async def summarize_changes(
    api_key: str,
    url: str,
    name: str,
    added: str,
    removed: str,
    changed: str,
    model: str = "deepseek-chat"
) -> Optional[str]:
    if not api_key:
        return None
    prompt = SUMMARY_PROMPT.format(
        url=url, name=name,
        added=added or "(none)",
        removed=removed or "(none)",
        changed=changed or "(none)"
    )
    try:
        client = _get_client()
        resp = await client.post(
            "https://api.deepseek.com/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json"
            },
            json={
                "model": model,
                "messages": [{"role": "user", "content": prompt}],
                "max_tokens": 300,
                "temperature": 0.3
            }
        )
        if resp.status_code == 200:
            data = resp.json()
            return data["choices"][0]["message"]["content"].strip()
    except Exception:
        pass
    return None
