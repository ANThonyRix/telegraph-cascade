// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { questionFor, settle, settleShareForecasts } from "../api/_lib/forecasts.js";
import { extendLedger } from "../api/_lib/signals.js";
import { CALIBRATION_LEDGER } from "../api/_lib/records.js";

const forecast = { id: "f1", kind: "asx-price", ticker: "WOW", region: "WOW", direction: "above", price: 40, issuedAt: "2027-01-04", by: "2027-01-29", probability: 0.3, outcome: null, resolvedAt: null, source: null };
const counted = { counted_after: "2027-01-04" };
const yes = (resolved_at) => ({ outcome: "yes", resolved_at, sources: ["https://prices.example/WOW"], ...counted });

test("The question names the ticker, price and both dates", () => {
  assert.equal(questionFor(forecast), "Did the ASX share price of WOW close above A$40.00 by 2027-01-29? (forecast made on 4 January 2027)");
});

test("A yes dated before the forecast was made does not settle it", () => {
  assert.equal(settle(forecast, yes("2026-11-09"), "2027-01-10").outcome, null);
  assert.equal(settle(forecast, yes(undefined), "2027-01-10").outcome, null);
  assert.equal(settle(forecast, yes("2027-02-02"), "2027-02-03").outcome, null);
});

test("A yes dated on or after the forecast date settles it", () => {
  const done = settle(forecast, yes("2027-01-04"), "2027-01-10");
  assert.equal(done.outcome, 1);
  assert.equal(done.resolvedAt, "2027-01-04");
  assert.equal(done.source.url, "https://prices.example/WOW");
});

test("An answer that counted from another day is not used", () => {
  for (const counted_after of ["2027-01-03", "2026-12-04", undefined])
    assert.equal(settle(forecast, { ...yes("2027-01-06"), counted_after }, "2027-01-10").outcome, null);
});

test("Unresolved stays open, and no is final only after the last day", () => {
  const notDue = { outcome: "unresolved", reason: "not due yet: the deadline 2027-01-29 has not passed", ...counted };
  assert.equal(settle(forecast, notDue, "2027-01-10").outcome, null);
  assert.equal(settle(forecast, { outcome: "unresolved", ...counted }, "2027-03-01").outcome, null);
  assert.equal(settle(forecast, { outcome: "no", ...counted }, "2027-01-29").outcome, null);
  assert.equal(settle(forecast, { outcome: "no", ...counted }, "2027-01-30").outcome, 0);
  assert.equal(settle(forecast, null, "2027-03-01").outcome, null);
});

test("The daily job asks only about open share forecasts, and they do not disturb the state forecasts", async () => {
  const asked = [];
  const ledger = await settleShareForecasts(CALIBRATION_LEDGER, { today: "2027-01-10", forecasts: [forecast], resolve: async (q) => (asked.push(q), yes("2027-01-06")) });
  assert.equal(asked.length, 1);
  assert.equal(ledger.length, CALIBRATION_LEDGER.length + 1);
  assert.equal(ledger.at(-1).outcome, 1);
  const open = [...CALIBRATION_LEDGER, forecast];
  assert.deepEqual(extendLedger(open, []), open);
});
