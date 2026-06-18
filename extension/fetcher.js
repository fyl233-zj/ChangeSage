// ChangeSage — Page Fetcher
// Uses fetch() + DOMParser (available in Service Worker context).

async function fetchPage(url, selector) {
  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
    }
  });

  if (!resp.ok && resp.status !== 304) {
    return {
      url,
      html: "",
      text: "",
      statusCode: resp.status,
      fetchedAt: Date.now()
    };
  }

  const html = await resp.text();
  let text = html;

  if (selector) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const el = doc.querySelector(selector);
    text = el ? el.textContent.replace(/\s+/g, " ").trim() : "";
  } else {
    const doc = new DOMParser().parseFromString(html, "text/html");
    // Remove noise elements
    const noiseTags = ["script", "style", "nav", "footer", "header", "noscript", "iframe"];
    noiseTags.forEach(tag => {
      doc.querySelectorAll(tag).forEach(el => el.remove());
    });
    text = (doc.body?.textContent || "").replace(/\s+/g, " ").trim();
  }

  return {
    url,
    html: html.substring(0, 500000),  // cap at 500KB to avoid storage issues
    text: text.substring(0, 100000),   // cap text at 100KB
    statusCode: resp.status,
    fetchedAt: Date.now()
  };
}
