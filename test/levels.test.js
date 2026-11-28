const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calculateLevels } = require("../public/levels.js");
const points = values => values.map(close => ({ close }));

test("finds nearest confirmed swings below and above latest close", () => {
  assert.deepEqual(calculateLevels(points([12,11,8,11,12,16,12,11,12,13,12])), {support: 11, resistance: 16});
});
test("uses daily highs and lows when available", () => {
  const data = points([10,10,10,10,10,10,10,10,10]);
  data[2].low = 7; data[5].high = 14;
  assert.deepEqual(calculateLevels(data), {support: 7, resistance: 14});
});
test("does not invent levels for short, flat or rising history", () => {
  for (const values of [[1,2,3], [5,5,5,5,5], [1,2,3,4,5,6,7]]) {
    assert.deepEqual(calculateLevels(points(values)), {support: null, resistance: null});
  }
});
test("ignores unconfirmed endpoints and invalid latest close", () => {
  assert.deepEqual(calculateLevels(points([10,10,10,10,15,11])), {support:null,resistance:null});
  assert.deepEqual(calculateLevels(points([10,8,10,12,NaN])), {support:null,resistance:null});
});
