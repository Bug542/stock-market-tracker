const { QuoteError } = require("./quote");

async function fetchNews(symbol, { fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  const url = new URL("https://query1.finance.yahoo.com/v1/finance/search");
  url.searchParams.set("q", symbol);
  url.searchParams.set("quotesCount", "0");
  url.searchParams.set("newsCount", "12");
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetchImpl(url, { signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new QuoteError(502, "The news provider is temporarily unavailable.");
    const data = await response.json();
    if (!Array.isArray(data?.news)) throw new QuoteError(502, "The news provider returned an unexpected response.");
    const articles = [];
    const seen = new Set();
    for (const item of data.news) {
      if (typeof item?.title !== "string" || !item.title.trim() || typeof item.link !== "string") continue;
      if (Array.isArray(item.relatedTickers) && item.relatedTickers.length &&
          !item.relatedTickers.some(t => typeof t === "string" && t.toUpperCase() === symbol.toUpperCase())) continue;
      let link;
      try { link = new URL(item.link); } catch { continue; }
      if (link.protocol !== "https:" || link.username || link.password || seen.has(link.href)) continue;
      seen.add(link.href);
      const date = typeof item.providerPublishTime === "number" && item.providerPublishTime > 0
        ? new Date(item.providerPublishTime * 1000) : null;
      articles.push({
        title: item.title.trim(),
        url: link.href,
        publisher: typeof item.publisher === "string" ? item.publisher : "Publisher unavailable",
        publishedAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : null
      });
    }
    articles.sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));
    return { symbol, articles: articles.slice(0, 8), source: "Yahoo Finance" };
  } catch (error) {
    if (error instanceof QuoteError) throw error;
    if (signal.aborted || error.name === "TimeoutError" || error.name === "AbortError")
      throw new QuoteError(504, "The news request timed out. Please try again.");
    throw new QuoteError(502, "Unable to load market news. Please try again.");
  }
}
module.exports = { fetchNews };
