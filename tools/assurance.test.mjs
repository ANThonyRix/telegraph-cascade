#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Opt-in secondary checks of saved findings. Keys here are fake and every miner answer is stubbed or served by a
// mocked fetch: nothing is paid and nothing leaves the machine.
import test from "node:test";
import assert from "node:assert/strict";

import { checkReport } from "../api/_lib/assurance.js";
import { reports } from "../public/assurance.js";
import { getCascade } from "../api/cascade.js";
import { MINERS } from "../api/_lib/capabilities.js";
import { ask, withAllowance } from "../api/_lib/telegraph.js";

const env = { TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24), CASCADE_ALLOW_DIRECT: "0", CASCADE_JOB_RESERVE_USD: "0", CASCADE_DAILY_LIMIT_USD: "5" };

const graph = await getCascade("au-woolworths-dc");
const report = reports(graph).find((r) => r.findingId === "f23");
const args = { incidentId: "au-woolworths-dc", version: graph.version, findingId: "f23" };
const load = async () => graph;

const prov = (miner, over = {}) => ({ ok: true, answeredBy: { id: miner.id, name: miner.slug }, routedThroughTelegraph: true, transport: "telegraph-key", ...over });
const eventAnswer = (over = {}) => ({
  data: {
    event: report.event,
    outcome: "yes",
    resolved: true,
    resolved_yes: true,
    sources: [report.source],
    evidence: { type: "public_record_explicit_outcome", quote_verified: true, quote: "Endeavour Group advised that some of its systems are impacted.", url: report.source, publish_date: "2026-12-10" },
  },
  ...over,
});
const teqAnswer = (over = {}) => ({
  data: {
    task: report.task,
    result: report.result,
    verdict: "satisfies",
    score: 9.8,
    evaluation: {
      mode: "explicit_constraints",
      constraints: [
        { type: "count", requirement: "under 45 words", passed: true, detail: "observed 11; expected under 45 words" },
        { type: "required_term", requirement: `include "${report.subject}"`, passed: true, detail: "term is present" },
      ],
    },
  },
  ...over,
});
// A query that answers like the real miners but echoes back only what it was asked, so a mismatched echo stands out.
const stub = (o = {}) => {
  const calls = [];
  const query = async (miner, payload, opts) => {
    calls.push({ miner, payload, opts });
    const a = payload.event ? { ...eventAnswer(o.event), ...o.event } : { ...teqAnswer(o.wording), ...o.wording };
    if (o.drop === (payload.event ? "event" : "wording")) return null;
    const rep = reports(graph).find((r) => r.event === payload.event || r.task === payload.task);
    if (payload.event && !o.event?.data?.event) {
      // Echo the event back and point the passage at the report it was asked about.
      a.data.event = payload.event;
      if (rep) {
        a.data.sources = [rep.source];
        a.data.evidence = { ...a.data.evidence, url: rep.source };
      }
    }
    if (payload.task && !o.wording?.data) {
      a.data.task = payload.task;
      a.data.result = payload.result;
      if (rep) a.data.evaluation.constraints[1] = { ...a.data.evaluation.constraints[1], requirement: `include "${rep.subject}"` };
    }
    return { ok: o.ok !== false, data: a.data, provenance: prov(miner, o.prov) };
  };
  return { calls, query };
};
const run = (o = {}) => checkReport(args, { env: o.env || env, load: o.load || load, query: o.query || stub(o).query });
const runWith = (o = {}) => {
  const s = stub(o);
  return { s, done: checkReport(args, { env, load, query: s.query }) };
};

test("a saved confirmed effect checks out: passage, wording, two calls, map untouched", async () => {
  assert.ok(report, "f23 (Endeavour Group) is a checkable report");
  const before = JSON.stringify(graph);
  const { s, done } = runWith();
  const r = await done;
  assert.equal(r.code, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.record.status, "passage");
  assert.equal(r.body.record.sameSource, true, "the found passage is the finding's own source");
  assert.equal(r.body.record.quote.length > 0, true);
  assert.equal(r.body.wording.status, "satisfies");
  assert.deepEqual(
    r.body.wording.checks.map((c) => c.requirement),
    ["under 45 words", `include "${report.subject}"`],
  );
  assert.equal(s.calls.length, 2, "exactly two checks were sent");
  assert.equal(s.calls[0].payload.event, report.event);
  assert.equal(s.calls[1].payload.task, report.task);
  assert.equal(s.calls[1].payload.result, report.result);
  assert.equal(s.calls[0].opts.useCache, false, "a check is never answered from cache");
  assert.equal(s.calls[0].opts.env.CASCADE_ALLOW_DIRECT, "0", "checks never go to a miner directly");
  assert.ok(Number(s.calls[0].opts.env.CASCADE_MAX_ASK_USD) <= 0.01, "each check is capped at half the reserve");
  assert.equal(r.body.calls.length, 2);
  assert.ok(r.body.next.length > 0 && r.body.next.every((q) => q.status === "unknown"), "still-open questions stay questions");
  assert.equal(JSON.stringify(graph), before, "the saved map was not mutated");
});

test("only the named arguments are accepted; personal text and injected params are refused", async () => {
  const s = stub();
  const r = await checkReport({ ...args, about: "I run a bottle shop", extra: "x" }, { env, load, query: s.query });
  assert.equal(r.code, 400);
  const none = await checkReport({ ...args, incidentId: "../secret" }, { env, load, query: s.query });
  assert.equal(none.code, 400);
  assert.equal(s.calls.length, 0);
});

test("an old version asks for a reload before anything is sent", async () => {
  const s = stub();
  const r = await checkReport({ ...args, version: "deadbeef" }, { env, load, query: s.query });
  assert.equal(r.code, 409);
  assert.equal(s.calls.length, 0);
});

test("findings that must not be asked about are rejected with zero calls", async () => {
  const variants = {
    failed: (g) => ({ ...g, findings: g.findings.map((x) => (x.id === "f23" ? { ...x, verification: { ...x.verification, failed: true } } : x)) }),
    simulated: (g) => ({ ...g, modelled: true }),
    noQuestion: (g) => ({ ...g, findings: g.findings.map((x) => (x.id === "f23" ? { ...x, questionId: "q-none" } : x)) }),
    hedged: (g) => ({ ...g, findings: g.findings.map((x) => (x.id === "f23" ? { ...x, evidence: x.evidence.map((e) => ({ ...e, quote: "The impact may be material." })) } : x)) }),
    denied: (g) => ({ ...g, findings: g.findings.map((x) => (x.id === "f23" ? { ...x, statement: "Endeavour Group reported it was not affected by the Woolworths Group incident." } : x)) }),
    number: (g) => ({ ...g, findings: g.findings.map((x) => (x.id === "f23" ? { ...x, statement: "Endeavour Group delayed 250 parcels." } : x)) }),
  };
  for (const [name, make] of Object.entries(variants)) {
    const g = make(graph);
    assert.equal(reports(g).some((r) => r.findingId === "f23"), false, `${name} is not a checkable report`);
    const s = stub();
    const r = await checkReport(args, { env, load: async () => g, query: s.query });
    assert.equal(r.code, 400, name);
    assert.equal(s.calls.length, 0, `${name}: nothing was sent`);
  }
});

test("no Telegraph connection is a clear 503, and a spent budget a 429, both before any query", async () => {
  const s = stub();
  const r = await checkReport(args, { env: { CASCADE_ALLOW_DIRECT: "0" }, load, query: s.query });
  assert.equal(r.code, 503);
  assert.match(r.body.error, /No Telegraph connection/);
  const broke = await checkReport(args, { env: { ...env, CASCADE_DAILY_LIMIT_USD: "0" }, load, query: s.query });
  assert.equal(broke.code, 429);
  assert.ok(broke.body.limited);
  assert.equal(s.calls.length, 0, "nothing was queried");
});

test("a missing or invalid spend cap refuses before reserving budget", async () => {
  const s = stub();
  for (const cap of ["NaN", "0", "-1"]) {
    const r = await checkReport(args, { env: { ...env, CASCADE_MAX_ASK_USD: cap }, load, query: s.query });
    assert.equal(r.code, 429, cap);
    assert.equal(r.body.limited, "Paid checks are switched off.");
  }
  assert.equal(s.calls.length, 0, "nothing was queried");
});

test("each guard: unusable or mismatched answers never become a finding", async () => {
  const cases = {
    unresolved: { event: { data: { event: report.event, outcome: "unresolved", resolved: false } }, status: "unresolved" },
    wrongMiner: { prov: { answeredBy: { id: "0000" } }, status: "unavailable" },
    mismatchedEcho: { event: { data: { ...eventAnswer().data, event: "Was it reported that something else happened?" } }, status: "unavailable" },
    noQuote: { event: { data: { ...eventAnswer().data, evidence: { ...eventAnswer().data.evidence, quote: "  " } } }, status: "unresolved" },
    unsafeUrl: { event: { data: { ...eventAnswer().data, evidence: { ...eventAnswer().data.evidence, url: "http://example.com/x" } } }, status: "unresolved" },
    cached: { prov: { cached: true }, status: "unavailable" },
    direct: { prov: { transport: "direct-endpoint" }, status: "unavailable" },
  };
  for (const [name, o] of Object.entries(cases)) {
    const r = await run(o);
    assert.equal(r.code, 200, name);
    assert.equal(r.body.record.status, o.status, name);
  }
  // The wording check applies the same discipline.
  const noConstraints = await run({ wording: { data: { ...teqAnswer().data, evaluation: { mode: "explicit_constraints", constraints: [{ type: "count", requirement: "under 45 words", passed: true, detail: "11 observed" }] } } } });
  assert.equal(noConstraints.body.wording.status, "unavailable");
  const oneMiss = await run({
    wording: {
      data: {
        ...teqAnswer().data,
        evaluation: {
          mode: "explicit_constraints",
          constraints: [
            { type: "count", requirement: "under 45 words", passed: true, detail: "observed 11" },
            { type: "required_term", requirement: `include "${report.subject}"`, passed: false, detail: "term is absent" },
          ],
        },
      },
    },
  });
  assert.equal(oneMiss.body.wording.status, "unavailable", "a satisfies with a failed check cannot stand");
  const down = await run({ drop: "event" });
  assert.equal(down.body.record.status, "unavailable");
  assert.equal(down.body.wording.status, "satisfies");
});

test("a second report checks independently of the first", async () => {
  const other = reports(graph).find((r) => r.findingId !== "f23");
  assert.ok(other, "the saved map has another checkable report");
  const s = stub();
  const r = await checkReport({ ...args, findingId: other.findingId }, { env, load, query: s.query });
  assert.equal(r.code, 200);
  assert.equal(r.body.report.findingId, other.findingId);
  assert.equal(r.body.record.status, "passage");
  assert.equal(s.calls.length, 2);
});

// The real ask() against a mocked fetch registry: both engine envelopes keep the task and result.
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const registry = (url) =>
  url.includes("/api/miners/")
    ? json({ miner: { registration_id: 6898, slug: "cognivern-task-quality", activation_status: "active", validation: [{ routable: true }], min_price_usdc: "10000" } })
    : url.endsWith("/api/epoch")
      ? json({ current_epoch: 265 })
      : null;
const withFetch = (router, fn) => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => router(String(url), opts);
  return fn().finally(() => (globalThis.fetch = original));
};
const askEnv = { TELEGRAPH_API_KEY: "tgk_" + "a".repeat(24) };
const teqPayload = { task: report.task, result: report.result };
const teqResult = { task: report.task, result: report.result, score: 9.8, verdict: "satisfies", evaluation: { mode: "explicit_constraints", constraints: [] } };
test("a flat TEQ answer is not unwrapped past its own result", () =>
  withFetch(async (url, opts) => {
    const r = registry(url);
    if (r) return r;
    assert.ok(url.endsWith("/engine/ask/6898"), url);
    const sent = JSON.parse(opts.body);
    assert.equal(sent.method, "GET");
    assert.deepEqual(sent.payload, teqPayload);
    return json({ result: teqResult, miner_id: "6898", cost_usd: 0.01, receipt: { receipt_hash: "0x" + "cd".repeat(32), epoch_id: 265 } });
  }, async () => {
    const r = await withAllowance({ usd: 1, spent: 0, closed: false }, () => ask(MINERS.quality, teqPayload, { env: askEnv, useCache: false }));
    assert.equal(r.ok, true);
    assert.equal(r.data.task, report.task);
    assert.equal(r.data.result, report.result);
    assert.equal(r.data.verdict, "satisfies");
    assert.equal(r.provenance.answeredBy.id, "6898");
    assert.equal(r.provenance.transport, "telegraph-key");
    assert.ok(r.provenance.receipt.receipt_hash);
  }));

test("a nested engine envelope unwraps to the same answer", () =>
  withFetch(async (url) => {
    const r = registry(url);
    if (r) return r;
    assert.ok(url.endsWith("/engine/ask/6898"), url);
    return json({ result: { result: teqResult, miner_id: "6898", cost_usd: 0.01 }, receipt: { receipt_hash: "0x" + "ef".repeat(32), epoch_id: 265 } });
  }, async () => {
    const r = await withAllowance({ usd: 1, spent: 0, closed: false }, () => ask(MINERS.quality, teqPayload, { env: askEnv, useCache: false }));
    assert.equal(r.ok, true);
    assert.equal(r.data.task, report.task);
    assert.equal(r.data.result, report.result);
    assert.equal(r.provenance.answeredBy.id, "6898");
  }));
