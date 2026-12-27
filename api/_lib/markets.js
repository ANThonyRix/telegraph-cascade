// SPDX-License-Identifier: Apache-2.0
// Investor reaction around a disclosure, measured against the S&P/ASX 200.
// Asked through Telegraph first (Truvian miner 7052, /reaction: closes from two daily histories that must agree).
// Public daily closes are a labelled fallback only, used when the Telegraph call fails.
import { bounded } from "./io.js";
import { ask } from "./telegraph.js";
import { MINERS } from "./capabilities.js";

// Every trading day from 1 to 60 after the event: the miner returns only the sessions that have happened.
const WINDOWS = Array.from({ length: 60 }, (_, i) => i + 1).join(",");

/** Event study through Telegraph. Returns null when the call fails, so the caller can fall back. */
async function viaTelegraph(code, eventDate, asOf) {
  const r = await ask(MINERS.reaction, { ticker: code, date: eventDate, windows: WINDOWS }, {
    question: `How did ASX:${code} trade after ${eventDate}, against the S&P/ASX 200?`,
  });
  const d = r.ok ? r.data : null;
  if (!d || !d.base || !Array.isArray(d.windows)) return { ok: false, provenance: r.provenance };
  const keep = (x) => x && Number.isFinite(x.close) && (!asOf || x.date <= asOf);
  const rows = d.windows.filter(keep);
  const idx = new Map((d.index_closes || []).filter(keep).map((x) => [x.date, x.close]));
  const latest = rows.at(-1);
  const mBase = d.index_base?.close;
  const mLatest = latest ? idx.get(latest.date) : null;
  if (!latest || !Number.isFinite(mBase) || !Number.isFinite(mLatest)) return { ok: false, provenance: r.provenance, error: "Not enough trading days" };
  const stockPct = pct(latest.close, d.base.close);
  const marketPct = pct(mLatest, mBase);
  const first = rows[0];
  return {
    ok: true,
    code,
    eventDate,
    base: { date: d.base.date, close: d.base.close },
    firstSession: first ? { date: first.date, close: first.close, changePct: pct(first.close, d.base.close) } : null,
    latest: { date: latest.date, close: latest.close },
    stockPct,
    marketPct,
    abnormalPct: Number((stockPct - marketPct).toFixed(2)),
    sessions: rows.length,
    series: [[d.base.date, Number(d.base.close.toFixed(3))], ...rows.map((x) => [x.date, Number(x.close.toFixed(3))])],
    indexSeries: [[d.index_base.date, Number(mBase.toFixed(2))], ...rows.filter((x) => idx.has(x.date)).map((x) => [x.date, Number(idx.get(x.date).toFixed(2))])],
    noTradeDays: d.no_trade_days || [],
    assumptions: d.assumptions || [],
    sources: d.sources || [],
    method: `${d.method} A price move shows correlation, not cause.`,
    provenance: { ...r.provenance, capability: "ASX price history", url: (d.sources || [])[0]?.url || null },
  };
}

const cache = new Map();
async function closes(symbol, from) {
  const key = symbol + from;
  if (cache.has(key) && Date.now() - cache.get(key).at < 1800_000) return cache.get(key).value;
  const p1 = Math.floor(Date.parse(from + "T00:00:00Z") / 1000) - 21 * 86400;
  const p2 = Math.floor(Date.now() / 1000);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${p2}&interval=1d`;
  const r = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { "user-agent": "Mozilla/5.0 TelegraphCascade", accept: "application/json" },
  });
  if (!r.ok) throw Error(`HTTP ${r.status}`);
  const d = JSON.parse(await bounded(r.body, 400_000))?.chart?.result?.[0];
  const ts = d?.timestamp || [];
  const c = d?.indicators?.quote?.[0]?.close || [];
  // Yahoo stamps ASX sessions at the open, 10:00 Sydney time (UTC+11 in summer), so the UTC date is the session day.
  const rows = ts
    .map((t, i) => ({ date: new Date((t + 11 * 3600) * 1000).toISOString().slice(0, 10), close: c[i] }))
    .filter((x) => Number.isFinite(x.close));
  const value = { rows, url: url.replace(/period1=\d+&period2=\d+/, "range=custom") };
  cache.set(key, { at: Date.now(), value });
  return value;
}

const pct = (a, b) => Number(((a / b - 1) * 100).toFixed(2));

/** Price change from the last close before `eventDate` to the latest close, less the index change. */
export async function eventStudy(code, eventDate, { asOf = null } = {}) {
  const t = await viaTelegraph(code, eventDate, asOf).catch((e) => ({ ok: false, error: String(e?.message || e) }));
  if (t.ok) return t;
  const started = Date.now();
  const source = {
    capability: "ASX price history",
    transport: "public-data",
    routedThroughTelegraph: false,
    provider: "Yahoo Finance daily closes (fallback: the Telegraph call to miner 7052 failed)",
    fallbackReason: t.error || t.provenance?.error || "Telegraph call failed",
  };
  try {
    const [stock, index] = await Promise.all([closes(`${code}.AX`, eventDate), closes("^AXJO", eventDate)]);
    const cut = (rows) => rows.filter((r) => !asOf || r.date <= asOf);
    const s = cut(stock.rows),
      m = cut(index.rows);
    const before = s.filter((r) => r.date < eventDate).at(-1);
    const after = s.filter((r) => r.date >= eventDate);
    const mBefore = m.filter((r) => r.date <= (before?.date || "")).at(-1);
    const latest = after.at(-1),
      first = after[0];
    const mLatest = m.filter((r) => r.date <= (latest?.date || "")).at(-1);
    if (!before || !latest || !mBefore || !mLatest) throw Error("Not enough trading days");
    const stockPct = pct(latest.close, before.close);
    const marketPct = pct(mLatest.close, mBefore.close);
    return {
      ok: true,
      code,
      eventDate,
      base: before,
      firstSession: first ? { ...first, changePct: pct(first.close, before.close) } : null,
      latest,
      stockPct,
      marketPct,
      abnormalPct: Number((stockPct - marketPct).toFixed(2)),
      sessions: after.length,
      series: s.filter((r) => r.date >= before.date).map((r) => [r.date, Number(r.close.toFixed(3))]),
      indexSeries: m.filter((r) => r.date >= mBefore.date).map((r) => [r.date, Number(r.close.toFixed(2))]),
      method:
        "Close on the last session before the first notice to the latest close, minus the S&P/ASX 200 change over the same sessions. A price move shows correlation, not cause.",
      provenance: { ...source, url: stock.url, latencyMs: Date.now() - started, startedAt: new Date(started).toISOString() },
    };
  } catch (e) {
    return { ok: false, code, eventDate, error: String(e.message || e), provenance: { ...source, latencyMs: Date.now() - started } };
  }
}
