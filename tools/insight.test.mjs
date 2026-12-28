// SPDX-License-Identifier: Apache-2.0
// What the forecast and comparison panels count, checked on small examples and on the saved maps.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { trackRecord, compareProviders } from "../public/insight.js";
import { quoteCounts } from "../public/core.js";

test("a track record counts the way each forecast leaned, and leaves open ones out", () => {
  const rows = [
    { probability: 0.8, baseline: 1, outcome: 1 },
    { probability: 0.3, baseline: 0, outcome: 1 },
    { probability: 0.5, baseline: 0, outcome: 0 },
    { probability: 0, baseline: 0, outcome: 0 },
    { probability: 0.9, baseline: 1, outcome: null },
  ];
  assert.deepEqual(trackRecord(rows), { settled: 4, ours: { right: 2, wrong: 1, even: 1 }, same: { right: 3, wrong: 1, even: 0 } });
});

const call = (id, slug, ok = true, latencyMs = 100) => ({ id, ok, latencyMs, miner: { slug, id: 1 } });
const quoted = (id, callId, reread, verification) => ({ id, callId, kind: "dependency", evidence: [{ quote: "q", reread }], verification });

test("only another provider's reading counts as a comparison", () => {
  const c = compareProviders({
    calls: [call("a", "osuwon-footing"), call("b", "zk-docgraph")],
    nodes: [],
    findings: [
      quoted("1", "a", { by: "txlens", result: "re-read and matched" }),
      quoted("2", "a", { by: "txlens", result: "not found" }, { failed: true }),
      quoted("3", "a", { by: "zk-docgraph", result: "page not readable" }),
      quoted("4", "b", { by: "zk-docgraph", result: "read again by the same reader" }),
      quoted("5", "a", null),
    ],
  });
  assert.deepEqual([c.quotes.match, c.quotes.miss, c.quotes.unread], [1, 1, 1]);
  assert.deepEqual([...c.quotes.finders], ["osuwon-footing"]);
  assert.deepEqual([...c.quotes.checkers].sort(), ["txlens", "zk-docgraph"]);
});

test("the same headline from two providers is one story", () => {
  const lead = (callId, statement) => ({ callId, kind: "lead", statement, evidence: [] });
  const c = compareProviders({
    calls: [call("a", "truvian-news-headlines"), call("b", "countersign-intel")],
    nodes: [],
    findings: [lead("a", "Shop hit by hack"), lead("a", "Other story"), lead("b", "Shop hit by hack!")],
  });
  assert.equal(c.news.both, 1);
  assert.deepEqual(c.news.counts.map((x) => x.found), [2, 1]);
});

test("a job is only marked as having one provider when no other one answered", () => {
  const jobs = (calls) => compareProviders({ calls, nodes: [], findings: [] }).alone.map((x) => x.job);
  assert.deepEqual(jobs([call("a", "truvian-news-headlines")]), ["News"]);
  assert.deepEqual(jobs([call("a", "truvian-news-headlines"), call("b", "countersign-intel")]), []);
  assert.deepEqual(jobs([call("a", "truvian-news-headlines"), call("b", "countersign-intel", false)]), ["News"]);
});

test("on the saved maps the matched quotes never exceed the checked quotes shown elsewhere", () => {
  const dir = "public/data/cascades/";
  for (const f of readdirSync(dir).filter((x) => x !== "index.json")) {
    const g = JSON.parse(readFileSync(dir + f, "utf8"));
    const c = compareProviders(g);
    assert.ok(c.quotes.match <= quoteCounts(g.findings).verifiedQuotes, f);
    assert.ok(c.rows.every((r) => r.ok <= r.asked && r.facts <= g.findings.length), f);
  }
});
