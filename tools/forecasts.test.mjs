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
  const ledger = await settleShareForecasts(CALIBRATION_LEDGER, { today: "2027-01-30", forecasts: [forecast], resolve: async (q) => (asked.push(q), yes("2027-01-06")) });
  assert.equal(asked.length, 1);
  assert.equal(ledger.length, CALIBRATION_LEDGER.length + 1);
  assert.equal(ledger.at(-1).outcome, 1);
  const open = [...CALIBRATION_LEDGER, forecast];
  assert.deepEqual(extendLedger(open, []), open);
});

test("The ledger the server sends counts the recorded forecasts", async () => {
  const { feed } = await import("../api/_lib/signals.js");
  const { calibration } = await feed(0);
  assert.equal(calibration.ledger.length, CALIBRATION_LEDGER.length + 10);
  assert.equal(calibration.metrics.groups.find((g) => g.id === "shares").unresolvedCount, 10);
});

test("A share forecast is asked about only after its last day", async () => {
  const asked = [];
  await settleShareForecasts([], { today: "2027-01-29", forecasts: [forecast], resolve: async (q) => asked.push(q) });
  assert.equal(asked.length, 0);
});

test("The recorded share forecasts were made before anything they forecast, on five companies", async () => {
  const { SHARE_FORECASTS, windows } = await import("../api/_lib/forecasts.js");
  const { sessionsBetween } = await import("./record_forecasts.mjs");
  const five = ["AFG", "NAB", "PPS", "WES", "WOW"];
  for (const by of ["2026-12-31", "2027-01-08"]) assert.deepEqual(SHARE_FORECASTS.filter((f) => f.by === by).map((f) => f.ticker).sort(), five, by);
  assert.equal(new Set(SHARE_FORECASTS.map((f) => f.id)).size, SHARE_FORECASTS.length);
  for (const f of SHARE_FORECASTS) {
    assert.ok(f.issuedAt >= "2026-12-27", "never dated before this list was begun");
    assert.ok(f.inputs.to < f.issuedAt, "the last price used is from before the forecast was made");
    assert.ok(f.by > f.issuedAt && f.probability >= 0 && f.probability <= 1 && (f.baseline === 0 || f.baseline === 1));
    assert.equal(f.inputs.sessions, sessionsBetween(f.issuedAt, f.by));
  }
  assert.deepEqual(windows([1, 2, 1, 1], 2), [true, false]);
  // 28 December and 1 January are not trading days.
  assert.equal(sessionsBetween("2026-12-27", "2027-01-08"), 8);
  // 29, 30 and 31 December: the last closes early but is a trading day.
  assert.equal(sessionsBetween("2026-12-27", "2026-12-31"), 3);
});

test("Every score has the simple baseline beside it, also when the baseline wins", async () => {
  const { computeBrierMetrics } = await import("../api/_lib/cascade-data.js");
  const m = computeBrierMetrics([
    { probability: 0.6, baseline: 1, outcome: 1 },
    { probability: 0.7, baseline: 0, outcome: 0 },
    { kind: "asx-price", probability: 0.8, baseline: 1, outcome: null },
  ]);
  assert.equal(m.brierScore, 0.325);
  assert.equal(m.baselineBrierScore, 0, "the baseline wins here and is shown");
  assert.deepEqual(m.groups.map((g) => [g.id, g.resolvedCount, g.unresolvedCount, g.brierScore, g.baselineBrierScore]), [["states", 2, 0, 0.325, 0], ["shares", 0, 1, null, null]]);
  assert.ok(CALIBRATION_LEDGER.every((r) => r.baseline === 0 || r.baseline === 1));
});
