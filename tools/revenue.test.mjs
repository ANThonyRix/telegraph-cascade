// SPDX-License-Identifier: Apache-2.0
// Revenue at stake from asx-company-facts (#7055): only a dated Australian-dollar figure is used, and the day rate
// is a plain share of the year.
import test from "node:test";
import assert from "node:assert/strict";
import { readRevenue, revenueAtStake, MINERS } from "../api/_lib/capabilities.js";

const answer = {
  asx_code: "ING",
  revenue_aud: 3227400000,
  revenue_period: "2026A",
  revenue_year_end: "2026-06-27",
  revenue_currency: "AUD",
  revenue_reported_after_date: false,
  revenue_source: "https://www.asx.com.au/markets/company/ing",
};

test("reads a dated AUD revenue figure", () => {
  const v = readRevenue(answer);
  assert.equal(v.aud, 3227400000);
  assert.equal(v.yearEnd, "2026-06-27");
  assert.equal(v.code, "ING");
  assert.equal(v.reportedAfter, false);
});

test("refuses missing, foreign-currency, undated or zero figures", () => {
  assert.equal(readRevenue(null), null);
  assert.equal(readRevenue({ ...answer, revenue_aud: null }), null);
  assert.equal(readRevenue({ ...answer, revenue_currency: "USD" }), null);
  assert.equal(readRevenue({ ...answer, revenue_year_end: null }), null);
  assert.equal(readRevenue({ ...answer, revenue_aud: 0 }), null);
});

test("keeps the flag when the only year on file ends after the incident", () => {
  assert.equal(readRevenue({ ...answer, revenue_reported_after_date: true }).reportedAfter, true);
});

test("day rate is revenue over 365", () => {
  assert.equal(revenueAtStake(365e6, 1), 1e6);
  assert.equal(revenueAtStake(365e6, 30), 30e6);
});

test("the capability names the registered miner and intent", () => {
  assert.equal(MINERS.fundamentals.id, "7055");
  assert.equal(MINERS.fundamentals.intent, "FINANCIAL_DATA_GENERAL");
});
