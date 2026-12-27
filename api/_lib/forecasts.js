// SPDX-License-Identifier: Apache-2.0
// Dated ASX share price forecasts in the calibration ledger, settled by Hindcast (#7082, by NFT KING).
// Hindcast is told when the forecast was made and replies with the day it counted from. Both that day and the date
// of a "yes" are checked here.
import { ask } from "./telegraph.js";
import { SOURCES } from "./sources.js";

/**
 * Forecasts to score. Add one before its dates are known, never after. Shape:
 * { id, kind: "asx-price", incidentId, ticker: "WOW", region: "WOW", direction: "above" | "below", price: 40,
 *   issuedAt: "2027-01-04", by: "2027-01-29", probability: 0.3, provider, statement,
 *   outcome: null, resolvedAt: null, source: null }
 */
export const SHARE_FORECASTS = [];
const MAX_PER_RUN = 5;
const day = (v) => String(v || "").slice(0, 10);

const spoken = (v) => new Date(day(v)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
// "By" a date, not "between" two: Hindcast reads the first of two dates as the deadline.
export const questionFor = (f) =>
  `Did the ASX share price of ${f.ticker} close ${f.direction} A$${f.price.toFixed(2)} by ${day(f.by)}? (forecast made on ${spoken(f.issuedAt)})`;

/** The forecast, settled if Hindcast's answer settles it, otherwise unchanged and still open. */
export function settle(f, answer, today) {
  const on = day(answer?.resolved_at);
  const closed = (outcome, resolvedAt) => ({
    ...f,
    outcome,
    resolvedAt,
    source: { url: answer.sources?.[0] || null, label: "Hindcast #7082", at: resolvedAt },
  });
  // An answer that did not count from the day of the forecast is not used. "Not due yet" is unresolved: it stays open.
  if (day(answer?.counted_after) !== day(f.issuedAt)) return f;
  if (answer?.outcome === "yes" && /^\d{4}-\d\d-\d\d$/.test(on) && on >= day(f.issuedAt) && on <= day(f.by)) return closed(1, on);
  // "No" can only be final once the last day has passed.
  if (answer?.outcome === "no" && day(today) > day(f.by)) return closed(0, day(f.by));
  return f;
}

/** The stored ledger plus any forecast added in the code since it was stored. */
export const withShareForecasts = (ledger, forecasts = SHARE_FORECASTS) => [
  ...ledger,
  ...forecasts.filter((f) => !ledger.some((r) => r.id === f.id)),
];

const askHindcast = async (question) => {
  const s = SOURCES.outcomeResolver;
  const miner = { id: String(s.minerRegistrationId), slug: s.minerSlug, name: s.minerSlug, direct: s.endpointUrl, endpoint: s.endpoint, method: s.method, intent: s.intent };
  const r = await ask(miner, s.params({ question }), { question, useCache: false });
  return r.ok ? s.read(r.data) : null;
};

export async function settleShareForecasts(ledger, { today = new Date().toISOString(), resolve = askHindcast, forecasts = SHARE_FORECASTS } = {}) {
  const rows = withShareForecasts(ledger, forecasts);
  const due = rows.filter((r) => r.kind === "asx-price" && r.outcome === null && day(today) > day(r.issuedAt)).slice(0, MAX_PER_RUN);
  const settled = new Map();
  for (const f of due) settled.set(f.id, settle(f, await resolve(questionFor(f)), today));
  return rows.map((r) => settled.get(r.id) || r);
}
