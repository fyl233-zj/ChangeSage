// ChangeSage — AI Summarizer
// Calls DeepSeek API from Service Worker context.

const SUMMARY_PROMPT = `You are ChangeSage, an AI that monitors webpages for users. A monitored page has changed.

URL: {url}
Page title: {name}

Changes detected:
Added content: {added}
Removed content: {removed}
Modified content: {changed}

Summarize the changes in 2-3 sentences a regular person can understand.
Then add 1 sentence about the practical impact: what does this mean for the person monitoring this page?
Format: SUMMARY: [your 2-3 sentence summary] IMPACT: [1 sentence impact]`;

async function summarizeChanges({ apiKey, url, name, added, removed, changed }) {
  if (!apiKey) return null;

  const prompt = SUMMARY_PROMPT
    .replace("{url}", url)
    .replace("{name}", name)
    .replace("{added}", added || "(none)")
    .replace("{removed}", removed || "(none)")
    .replace("{changed}", changed || "(none)");

  try {
    const resp = await fetch("https://api.deepseek.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        messages: [{ role: "user", content: prompt }],
        max_tokens: 300,
        temperature: 0.3
      })
    });

    if (resp.ok) {
      const data = await resp.json();
      return data.choices?.[0]?.message?.content?.trim() || null;
    }
  } catch (e) {
    console.error("[ChangeSage] AI summary failed:", e.message);
  }
  return null;
}
