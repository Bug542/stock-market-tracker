const test = require("node:test");
const assert = require("node:assert/strict");
const { fetchNews } = require("../news");

test("news filters unrelated tickers, unsafe links and duplicates", async () => {
  const article = { title: "Market headline", link: "https://example.com/story", publisher: "Example", providerPublishTime: 1700000000, relatedTickers: ["AAPL"] };
  const result = await fetchNews("AAPL", { fetchImpl: async url => {
    assert.equal(url.searchParams.get("q"), "AAPL");
    return { ok: true, json: async () => ({ news: [article, article, {...article, link:"javascript:alert(1)"}, {...article, link:"https://example.com/other", relatedTickers:["MSFT"]}] }) };
  }});
  assert.equal(result.articles.length, 1);
  assert.equal(result.articles[0].publishedAt, "2023-11-14T22:13:20.000Z");
});

test("empty news is supported", async () => {
  const result = await fetchNews("AAPL", { fetchImpl: async () => ({ok:true,json:async()=>({news:[]})}) });
  assert.deepEqual(result.articles, []);
});

test("provider failure returns a controlled error", async () => {
  await assert.rejects(fetchNews("AAPL", {fetchImpl:async()=>({ok:false})}), {status:502});
});
