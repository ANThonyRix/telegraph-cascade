// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// A dated ASX notice read by an earlier run is kept with its date and call, not paid for again, and nothing that can
// be edited is kept. Run offline against a scripted miner network.
import test from "node:test";
import assert from "node:assert/strict";
import { investigate } from "../api/_lib/cascade.js";
import { priorRead, priorQuote, datedNotice } from "../api/_lib/reuse.js";
import { inDirectory } from "../api/_lib/entities.js";
import { runEstimate } from "../api/_lib/budget.js";
import { keepReason } from "../api/_lib/guard.js";

const PDF = "https://announcements.asx.com.au/asxpdf/20261205/pdf/test-notice.pdf";
const TEXT =
  "Acme Foods advises that a cyber security incident has disrupted its online ordering. Group sales to 5 December have been impacted by approximately $12 million. Stock availability varies in Victoria and South Australia, with gaps in supply. The impact on contract growers who supply the network remains uncertain.";
const SEED = {
  id: "test-reuse",
  name: "Acme Foods",
  display: "Acme Foods",
  asx: "ZZQ",
  domain: "acme.example",
  rewind: null,
  consumer: false,
  sector: "Food",
  start: "2026-12-01",
  title: "Cyber incident",
  summary: "",
  services: [],
  timeline: [{ at: "2026-12-01", delta: "Incident reported", known: "Acme Foods reported a cyber incident.", source: { label: "Acme notice", url: "https://acme.example/notice", at: "2026-12-01" } }],
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const run = async (previous) => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    if (u.host === "adversarialeval.vercel.app" && !u.pathname.includes("company-facts") && JSON.parse(opts.body).entity === "ZZQ")
      return json({ filing_count: 1, asx_code: "ZZQ", company: "ACME FOODS LIMITED", filings: ["2026-12-05 Cyber security incident update (price-sensitive)"], urls: [PDF], verified: true });
    if (u.host === "telegraph-s2-docgraph.margyn.workers.dev") return json({ content: TEXT, method: "pdfjs-text-layer" });
    return json({ error: "not scripted" }, 404);
  };
  try {
    return await investigate(SEED, { previous, limits: { placeLookups: 0, budgetMs: 20_000 }, env: {} });
  } finally {
    globalThis.fetch = real;
  }
};
const notice = (g) => g.questions.find((q) => q.capability === "document");
const said = (g) => g.findings.filter((f) => f.questionId === notice(g).id).map((f) => f.statement).sort();

test("a notice already read is kept with its date and call, and says the same as when it was read", async () => {
  const first = JSON.parse(JSON.stringify(await run()));
  assert.ok(first.nodes.some((n) => n.kind === "sector"), "the notice names a group further on");
  // Both a map that kept its passages and one saved before they were kept.
  const older = structuredClone(first);
  for (const q of older.questions) delete q.read;
  for (const previous of [first, older]) {
    const next = await run(previous);
    const q = notice(next);
    const call = next.calls.find((c) => q.callIds.includes(c.id));
    const original = previous.calls.find((c) => c.id === call.id);
    assert.equal(call.reused, true);
    assert.equal(call.readOn, original.startedAt);
    assert.equal(call.startedAt, original.startedAt, "the original call's time is unchanged");
    assert.equal(q.readOn, original.startedAt);
    assert.deepEqual(said(next), said(first));
    assert.equal(next.findings.find((f) => f.questionId === q.id).verification.readOn, original.startedAt);
    assert.ok(next.findings.every((f) => (f.evidence || []).every(Boolean)), "every passage is quoted");
    // And it can be kept again, still dated to the day it was read.
    assert.equal(priorRead(JSON.parse(JSON.stringify(next)), PDF).readOn, original.startedAt);
  }
});

test("only dated ASX notices are kept, and a quote not found is looked for again", () => {
  assert.ok(datedNotice(PDF));
  assert.ok(datedNotice("https://www.asx.com.au/asx/v2/statistics/displayAnnouncement.do?display=pdf&idsId=1"));
  assert.ok(!datedNotice("https://news.example/asxpdf/story"));
  const call = { id: "c1", ok: true, startedAt: "2026-12-24T00:00:00Z" };
  const map = (matched, url) => ({
    calls: [call],
    questions: [{ capability: "extraction", status: "answered", payload: { content: url }, quote: "Q", findingId: "f1", callIds: ["c1"] }],
    findings: [{ id: "f1", verification: { matched } }],
  });
  assert.ok(priorQuote(map(true, PDF), PDF, "Q"));
  assert.equal(priorQuote(map(false, PDF), PDF, "Q"), null);
  assert.equal(priorQuote(map(true, PDF), PDF, "Another quote"), null);
  assert.equal(priorQuote(map(true, "https://news.example/a"), "https://news.example/a", "Q"), null);
});

test("a kept read is not counted as a call of the run", () => {
  const call = (i, reused) => ({ id: `c${i}`, ok: true, reused, miner: { id: "1" } });
  const map = { calls: [...Array.from({ length: 20 }, (_, i) => call(i)), ...Array.from({ length: 30 }, (_, i) => call(100 + i, true))] };
  assert.equal(runEstimate(map), 0.3);
  // All of this run's own calls failed: the kept reads do not hide that.
  const failed = { calls: [{ ok: false, error: "Refused" }, call(1, true)], nodes: [], links: [] };
  assert.ok(keepReason({ calls: [], nodes: [{ id: "a", status: "confirmed", kind: "organisation" }], links: [] }, failed));
});

test("ASX notices are asked for only where ASX's directory could hold the name", () => {
  for (const name of ["Woolworths", "Coles", "AMP", "CSL", "Domino's Pizza"]) assert.ok(inDirectory(name), name);
  for (const name of ["Google Cloud", "Microsoft", "RELEX", "Drakes"]) assert.ok(!inDirectory(name), name);
});
