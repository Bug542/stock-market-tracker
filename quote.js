class QuoteError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "QuoteError";
    this.status = status;
  }
}

const finiteNumber = (value) => typeof value === "number" && Number.isFinite(value);
const nonemptyText = (value) => typeof value === "string" && value.trim() ? value.trim() : null;

async function fetchQuote(symbol, { fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
  url.searchParams.set("interval", "1d");
  url.searchParams.set("range", "1d");

  try {
    const response = await fetchImpl(url, {
      headers: { Accept: "application/json" },
      signal,
    });
    const notFound = () => new QuoteError(404, `No quote found for ${symbol}. Check the ticker and try again.`);
    if (response.status === 404) throw notFound();
    if (!response.ok) throw new QuoteError(502, "The quote service is unavailable. Please try again later.");

    const data = await response.json();
    if (data?.chart?.error?.code === "Not Found") throw notFound();
    if (data?.chart?.error) throw new QuoteError(502, "The quote service could not complete this lookup.");

    const meta = data?.chart?.result?.[0]?.meta;
    if (!meta || !nonemptyText(meta.symbol) || !nonemptyText(meta.currency) ||
        !finiteNumber(meta.regularMarketPrice) || meta.regularMarketPrice < 0) {
      throw new QuoteError(502, "The quote service returned incomplete data. Please try again later.");
    }

    const previousClose = finiteNumber(meta.chartPreviousClose) ? meta.chartPreviousClose : meta.previousClose;
    const change = finiteNumber(previousClose) ? meta.regularMarketPrice - previousClose : null;
    const changePercent = change !== null && previousClose > 0 ? (change / previousClose) * 100 : null;
    const time = finiteNumber(meta.regularMarketTime) && meta.regularMarketTime > 0
      ? new Date(meta.regularMarketTime * 1000) : null;

    return {
      symbol: meta.symbol.trim().toUpperCase(),
      name: nonemptyText(meta.shortName) || nonemptyText(meta.longName),
      currency: meta.currency.trim(),
      price: meta.regularMarketPrice,
      change,
      changePercent,
      volume: finiteNumber(meta.regularMarketVolume) && meta.regularMarketVolume >= 0 ? meta.regularMarketVolume : null,
      asOf: time && Number.isFinite(time.getTime()) ? time.toISOString() : null,
      exchange: nonemptyText(meta.fullExchangeName) || nonemptyText(meta.exchangeName),
      source: "Yahoo Finance",
    };
  } catch (error) {
    if (error instanceof QuoteError) throw error;
    if (signal.aborted || error.name === "TimeoutError" || error.name === "AbortError") {
      throw new QuoteError(504, "The quote service took too long to respond. Please try again.");
    }
    throw new QuoteError(502, "Unable to reach the quote service. Please try again later.");
  }
}


const historyRanges = Object.freeze({ "1d": "5m", "5d": "15m", "1mo": "1d", "3mo": "1d" });
const allowedIntervals = Object.freeze({
  "1d": ["1m", "5m", "15m", "60m"],
  "5d": ["5m", "15m", "60m", "1d"],
  "1mo": ["5m", "15m", "60m", "1d"],
  "3mo": ["60m", "1d"]
});
function validHistorySelection(range, interval) {
  return Object.hasOwn(allowedIntervals, range) && allowedIntervals[range].includes(interval);
}

/**
 * Fetch intraday or daily historical closing prices for the prototype chart.
 * Missing observations and non-trading days are omitted.
 */
async function fetchHistory(symbol, { fetchImpl = globalThis.fetch, timeoutMs = 8000, range = "1mo", interval = historyRanges[range] } = {}) {
  if (!validHistorySelection(range, interval)) {
    throw new QuoteError(400, "Choose a supported chart range and candle interval.");
  }
  const signal = AbortSignal.timeout(timeoutMs);
  const url = new URL("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(symbol));
  url.searchParams.set("interval", interval);
  url.searchParams.set("range", range);

  try {
    const response = await fetchImpl(url, { headers: { Accept: "application/json" }, signal });
    if (response.status === 404) {
      throw new QuoteError(404, "No history found for " + symbol + ".");
    }
    if (!response.ok) {
      throw new QuoteError(502, "Historical data is temporarily unavailable.");
    }
    const data = await response.json();
    if (data?.chart?.error) {
      throw new QuoteError(502, "Historical data could not be loaded.");
    }
    const result = data?.chart?.result?.[0];
    const timestamps = result?.timestamp;
    const daily = result?.indicators?.quote?.[0];
    const closes = daily?.close;
    const opens = daily?.open;
    const highs = daily?.high;
    const lows = daily?.low;
    if (!Array.isArray(timestamps) || !Array.isArray(closes)) {
      throw new QuoteError(502, "No historical closing prices were returned.");
    }
    const byDate = new Map();
    for (let i = 0; i < Math.min(timestamps.length, closes.length); i++) {
      if (!finiteNumber(timestamps[i]) || !finiteNumber(closes[i]) || closes[i] < 0) continue;
      const date = new Date(timestamps[i] * 1000);
      if (!Number.isFinite(date.getTime())) continue;
      const point = { close: closes[i] };
      const volume = daily?.volume?.[i];
      if (finiteNumber(volume) && volume >= 0) point.volume = volume;
      // A candle is meaningful only when the four prices are finite and consistent.
      const open = opens?.[i], high = highs?.[i], low = lows?.[i];
      if ([open, high, low].every(finiteNumber) && open >= 0 && low >= 0 &&
          high >= Math.max(open, point.close) && low <= Math.min(open, point.close)) {
        Object.assign(point, { open, high, low });
      }
      const key = interval === "1d" ? date.toISOString().slice(0, 10) : date.toISOString();
      byDate.set(key, point);
    }
    const prices = [...byDate].sort(([a], [b]) => a.localeCompare(b))
      .map(([date, point]) => ({ date, ...point }));
    if (prices.length < 2) {
      throw new QuoteError(502, "Not enough historical prices are available to draw a chart.");
    }
    return {
      symbol: symbol.toUpperCase(),
      range,
      interval,
      timeZone: nonemptyText(result?.meta?.exchangeTimezoneName) || "UTC",
      currency: nonemptyText(result?.meta?.currency) || "USD",
      prices,
    };
  } catch (error) {
    if (error instanceof QuoteError) throw error;
    if (signal.aborted || error.name === "TimeoutError" || error.name === "AbortError") {
      throw new QuoteError(504, "Historical data request timed out. Please try again.");
    }
    throw new QuoteError(502, "Unable to reach the historical data provider.");
  }
}

module.exports = { fetchQuote, fetchHistory, QuoteError, historyRanges, validHistorySelection };
