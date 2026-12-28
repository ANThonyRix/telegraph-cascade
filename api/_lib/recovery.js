// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// How long an online service's outage might last, and which listed companies use it, from Backcast by JDollar
// (https://github.com/jenzylove/backcast), used with permission. Read from its public API: no key, no cost, no code copied.
import { read } from "./io.js";

export const BACKCAST = "https://backcast-two.vercel.app";
// What each service on our maps is called there. "Google" on our maps is Google Workspace, and "Microsoft" is Microsoft 365.
const IDS = {
  "provider:aws-sydney": "aws",
  "provider:amazon": "aws",
  "provider:microsoft": "microsoft365",
  "provider:google": "googleworkspace",
  "provider:cloudflare": "cloudflare",
  "provider:akamai": "akamai",
  "provider:shopify": "shopify",
  "provider:imperva": "imperva",
  "provider:proofpoint": "proofpoint",
};
export const covered = (target) => Object.hasOwn(IDS, target);
const text = (v, max = 120) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const whole = (v) => Number.isInteger(v) && v >= 0;

/** Keeps only what can be shown honestly. Null when any of the three chances, or what it rests on, is missing. */
export function readRecovery(run, board) {
  const calls = (run?.would_call || []).filter((c) => c?.type === "restore");
  const chances = [60, 240, 1440].map((minutes) => {
    const c = calls.find((x) => x.horizon_minutes === minutes);
    const b = c?.basis;
    if (!(c?.probability >= 0 && c.probability <= 1) || !whole(b?.sample) || !whole(b?.hits) || !b.sample || b.hits > b.sample) return null;
    return { hours: minutes / 60, chance: c.probability, fixed: b.hits, outages: b.sample, own: /^same provider\b/.test(b.tier || "") };
  });
  if (chances.includes(null) || chances.some((c, i) => i && c.chance < chances[i - 1].chance)) return null;
  const level = (run.chain?.levels || []).find((l) => l.level === 1);
  const companies = (level?.nodes || [])
    .filter((n) => n.kind === "company" && text(n.name))
    .map((n) => ({ name: text(n.name), use: text((level.links || []).find((l) => l.from === n.id || l.from === `company:${n.symbol}`)?.use) }));
  const past = board?.backtest;
  const score = past?.score?.overall;
  const live = board?.live?.score?.overall?.calls;
  return {
    service: text(run.scenario?.provider?.name) || "this service",
    chances,
    companies,
    test: whole(past?.incidents) && score?.brier >= 0 && score?.baseline_brier >= 0 ? { outages: past.incidents, score: score.brier, baseline: score.baseline_brier } : null,
    liveScored: whole(live) ? live : null,
    source: { name: "Backcast", by: "JDollar", url: BACKCAST },
    readAt: new Date().toISOString(),
  };
}

export async function recovery(target) {
  if (!covered(target)) return null;
  const get = (path) => read(BACKCAST + path, { signal: AbortSignal.timeout(12000) }, 900_000).then(JSON.parse);
  // Its score is worth showing, but the chances stand without it.
  const [run, board] = await Promise.all([get(`/api/detonate?provider=${IDS[target]}`), get("/api/scoreboard").catch(() => null)]);
  return readRecovery(run, board);
}
