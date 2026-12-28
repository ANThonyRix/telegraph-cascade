// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Optional secondary checks of a finding already on a saved map, sent to other miners only when the reader asks.
// Not a new investigation: nothing is queued in the background, nothing is written to the map, and a report that
// no miner confirms is not a denial, it stays exactly what it was.
import { reports } from "../../public/assurance.js";
import { guardClaims, consequenceQueue } from "./claim-guard.js";
import { ask, config, withDeadline } from "./telegraph.js";
import { paid, COST, withBudget } from "./budget.js";
import { MINERS } from "./capabilities.js";
import { getCascade } from "../cascade.js";

const unavailable = { status: "unavailable" };
// Only a real Telegraph answer from the named miner counts: no direct calls, no cache, no other provider.
function usable(r, miner) {
  const p = r?.provenance;
  return r?.ok && p?.ok && p.routedThroughTelegraph && !p.cached && p.transport?.startsWith("telegraph") && String(p.answeredBy?.id) === miner.id;
}
function record(r, report) {
  const d = r?.data,
    e = d?.evidence;
  if (!usable(r, MINERS.occurrence) || d?.event !== report.event) return unavailable;
  if (d.outcome === "unresolved" && d.resolved === false) return { status: "unresolved" };
  if (d.resolved !== true) return { status: "unresolved" };
  if (!["yes", "no"].includes(d.outcome) || d.resolved_yes !== (d.outcome === "yes")) return { status: "unresolved" };
  if (e?.type !== "public_record_explicit_outcome" || e.quote_verified !== true) return { status: "unresolved" };
  if (typeof e.quote !== "string" || !e.quote.trim()) return { status: "unresolved" };
  if (typeof e.url !== "string" || !/^https:\/\//.test(e.url) || !Array.isArray(d.sources) || !d.sources.includes(e.url)) return { status: "unresolved" };
  return { status: d.outcome === "yes" ? "passage" : "conflict", quote: e.quote, url: e.url, date: e.publish_date || null, sameSource: e.url === report.source };
}
function wording(r, report) {
  const d = r?.data,
    checks = d?.evaluation?.constraints;
  if (!usable(r, MINERS.quality) || d?.task !== report.task || d.result !== report.result) return unavailable;
  if (d.evaluation?.mode !== "explicit_constraints" || !["satisfies", "partially_satisfies", "fails"].includes(d.verdict)) return unavailable;
  if (!Number.isFinite(d.score) || d.score < 0 || d.score > 10) return unavailable;
  if (!Array.isArray(checks) || !checks.every((c) => typeof c?.passed === "boolean" && typeof c.requirement === "string" && typeof c.detail === "string")) return unavailable;
  if (!checks.some((c) => c.type === "count" && c.requirement === "under 45 words")) return unavailable;
  if (!checks.some((c) => c.type === "required_term" && c.requirement === `include "${report.subject}"`)) return unavailable;
  if (d.verdict === "satisfies" && checks.some((c) => !c.passed)) return unavailable;
  return { status: d.verdict, score: d.score, checks: checks.map(({ requirement, passed, detail }) => ({ requirement, passed, detail })) };
}

export async function checkReport(args, { env = process.env, load = getCascade, query = ask, share } = {}) {
  const bad = { code: 400, body: { ok: false, error: "Choose a current saved report." } };
  const { incidentId, version, findingId } = args;
  if (Object.keys(args).some((k) => !["incidentId", "version", "findingId", "action"].includes(k)) || typeof incidentId !== "string" || !/^[a-z0-9-]{3,60}$/.test(incidentId) || typeof version !== "string" || !version || typeof findingId !== "string" || !findingId) return bad;
  const g = await load(incidentId);
  if (!g || g.incidentId !== incidentId || g.version !== version) return { code: 409, body: { ok: false, error: "Reload the latest map before checking." } };
  const report = reports(g).find((r) => r.findingId === findingId);
  if (!report || guardClaims(g).issues.some((i) => i.id === findingId)) return bad;
  if (!paid(env)) return { code: 503, body: { ok: false, error: "No Telegraph connection. No checks sent." } };
  const askMax = config(env).maxAskUsd;
  if (!Number.isFinite(askMax) || askMax <= 0) return { code: 429, body: { ok: false, limited: "Paid checks are switched off." } };
  const options = { env: { ...env, CASCADE_ALLOW_DIRECT: "0", CASCADE_MAX_ASK_USD: String(Math.min(askMax, COST.assurance / 2)) }, useCache: false };
  const run = await withBudget(
    COST.assurance,
    () =>
      withDeadline(35000, async () => {
        const get = async (miner, payload, question) => {
          try {
            return await query(miner, payload, { ...options, question });
          } catch {
            return null;
          }
        };
        const [a, b] = await Promise.all([get(MINERS.occurrence, { event: report.event }, report.event), get(MINERS.quality, { task: report.task, result: report.result }, report.task)]);
        const subject = g.findings.find((f) => f.id === findingId).subject;
        const next = consequenceQueue(g)
          .filter((q) => q.about === subject)
          .slice(0, 2)
          .map(({ question, falsifier, status }) => ({ question, falsifier, status }));
        return { ok: true, incidentId, version, report, record: record(a, report), wording: wording(b, report), calls: [a?.provenance, b?.provenance].filter(Boolean), next };
      }),
    env,
    { share },
  );
  return run.ran ? { code: 200, body: run.value } : { code: 429, body: { ok: false, limited: run.message } };
}
