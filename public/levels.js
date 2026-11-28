"use strict";

// Nearest confirmed two-session swing on either side of the last close.
function calculateLevels(prices) {
  const empty = { support: null, resistance: null };
  if (!Array.isArray(prices) || prices.length < 5) return empty;
  const last = prices.at(-1)?.close;
  if (!Number.isFinite(last) || last <= 0) return empty;
  const valid = value => Number.isFinite(value) && value > 0;
  const low = p => valid(p?.low) ? p.low : p?.close;
  const high = p => valid(p?.high) ? p.high : p?.close;
  const supports = [], resistances = [];
  for (let i = 2; i < prices.length - 2; i++) {
    const neighbors = [prices[i-2], prices[i-1], prices[i+1], prices[i+2]];
    const l = low(prices[i]), h = high(prices[i]);
    const lows = neighbors.map(low), highs = neighbors.map(high);
    if (valid(l) && l < last && lows.every(v => valid(v) && l <= v) && lows.some(v => l < v)) supports.push(l);
    if (valid(h) && h > last && highs.every(v => valid(v) && h >= v) && highs.some(v => h > v)) resistances.push(h);
  }
  return { support: supports.length ? Math.max(...supports) : null,
    resistance: resistances.length ? Math.min(...resistances) : null };
}

if (typeof module !== "undefined" && module.exports) module.exports = { calculateLevels };
