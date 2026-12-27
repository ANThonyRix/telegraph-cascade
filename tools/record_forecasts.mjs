// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// Records dated share price forecasts for the listed companies among the saved maps, before their outcome is known.
// The issue date is today's and cannot be set, a recorded forecast is never rewritten, and a company gets no second
// forecast for the same last day. Prices are Yahoo Finance daily closes, free and public.
//   node tools/record_forecasts.mjs 2027-01-08        the last day the forecasts run to
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { windows } from "../api/_lib/forecasts.js";

const FILE = "public/data/share-forecasts.json";
// Weekdays the ASX is closed around the turn of the year, from its trading calendar:
// https://www.asx.com.au/markets/market-resources/trading-hours-calendar/cash-market-trading-hours/trading-calendar
// 24 and 31 December are trading days that close early, at 14:10 Sydney time.
const CLOSED = ["2026-12-25", "2026-12-28", "2027-01-01", "2027-01-26"];

export function sessionsBetween(after, by) {
  let n = 0;
  for (let t = Date.parse(after) + 86_400_000; t <= Date.parse(by); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() % 6 && !CLOSED.includes(d.toISOString().slice(0, 10))) n++;
  }
  return n;
}

async function closes(ticker) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}.AX?range=1y&interval=1d`;
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0 TelegraphCascade" } });
  if (!r.ok) throw Error(`${ticker}: HTTP ${r.status}`);
  const d = (await r.json()).chart.result[0];
  const rows = new Map();
  d.timestamp.forEach((t, i) => {
    const close = d.indicators.quote[0].close[i];
    // Sessions are stamped at the open, Sydney time (UTC+11 in summer).
    if (Number.isFinite(close)) rows.set(new Date((t + 11 * 3600) * 1000).toISOString().slice(0, 10), Number(close.toFixed(3)));
  });
  return { url: `https://finance.yahoo.com/quote/${ticker}.AX/history/`, rows: [...rows] };
}

async function record(by) {
  const today = new Date().toISOString().slice(0, 10);
  if (!(by > today)) throw Error("Give a last day after today.");
  const list = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : [];
  const maps = readdirSync("public/data/cascades").filter((f) => f.startsWith("au-")).map((f) => JSON.parse(readFileSync(`public/data/cascades/${f}`, "utf8")));
  const sessions = sessionsBetween(today, by);
  for (const g of maps) {
    const ticker = g.seed?.asx;
    if (!ticker || list.some((f) => f.ticker === ticker && f.by === by)) continue;
    const { url, rows } = await closes(ticker);
    const known = rows.filter(([date]) => date <= today);
    const [lastDay, price] = known.at(-1);
    const past = windows(known.map((x) => x[1]), sessions);
    list.push({
      id: list.some((f) => f.id === `px-${ticker}-${today}`) ? `px-${ticker}-${today}-to-${by}` : `px-${ticker}-${today}`,
      kind: "asx-price",
      incidentId: g.incidentId,
      region: ticker,
      ticker,
      direction: "above",
      price,
      issuedAt: today,
      by,
      probability: Number((past.filter(Boolean).length / past.length).toFixed(3)),
      // Same as last time: what the latest complete window did.
      baseline: past.at(-1) ? 1 : 0,
      provider: "Cascade · share of past windows",
      statement: `${ticker} closes above A$${price.toFixed(Number.isInteger(Math.round(price * 1000) / 10) ? 2 : 3)} on at least one day up to ${by}`,
      inputs: { closes: "Yahoo Finance daily closes", url, from: known[0][0], to: lastDay, sessions, windows: past.length },
      outcome: null,
      resolvedAt: null,
      source: null,
    });
    console.log(ticker, "A$" + price, "close of", lastDay, "| estimate", list.at(-1).probability, "| baseline", list.at(-1).baseline, "|", past.length, "windows of", sessions);
  }
  writeFileSync(FILE, JSON.stringify(list, null, 1) + "\n");
}

if (process.argv[1]?.endsWith("record_forecasts.mjs")) await record(process.argv[2]);
