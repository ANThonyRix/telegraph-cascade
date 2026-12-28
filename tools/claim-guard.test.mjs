// SPDX-License-Identifier: Apache-2.0
// Claim guard and consequence queue: questions stay questions, money stays apart.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { guardClaims, consequenceQueue, foldAnswers, BRANCHES } from "../api/_lib/claim-guard.js";
import { MINERS } from "../api/_lib/capabilities.js";

const graph = {
  nodes: [
    { id: "org:origin", kind: "organisation", name: "Origin Co", status: "origin", depth: 0, money: [{ low: 180, high: 180, currency: "AUD", unit: "million", basis: "confirmed", measure: "sales impact" }] },
    { id: "org:customer", kind: "organisation", name: "Customer Co", status: "confirmed", depth: 1, money: [{ low: 200, high: 200, currency: "AUD", unit: "million", basis: "estimated", measure: "sales lost per week" }] },
    { id: "org:lead", kind: "organisation", name: "Lead Co", status: "documented", depth: 1, money: [] },
  ],
  links: [{ id: "l1", from: "org:origin", to: "org:customer", kind: "dependency", evidence: [{ url: "https://example.com/notice" }], findingIds: ["f1"] }],
  findings: [{ id: "f1", kind: "effect", subject: "org:customer", status: "confirmed", questionId: "q1", evidence: [{ url: "https://example.com/notice" }] }],
  questions: [{ id: "q1", about: "org:customer", text: "What did Customer Co publish?" }],
};

test("A claim must show its working", () => {
  assert.equal(guardClaims(graph).ok, true);
  const bad = structuredClone(graph);
  bad.findings.push({ id: "f2", kind: "effect", subject: "org:lead", status: "confirmed", questionId: "missing", evidence: [] });
  bad.links.push({ id: "l2", from: "org:origin", to: "org:lead", kind: "dependency", evidence: [], findingIds: [] });
  const receipt = guardClaims(bad);
  assert.equal(receipt.ok, false);
  assert.equal(receipt.issues.length, 3);
});

test("Money is never summed across bases", () => {
  const { money } = guardClaims(graph);
  assert.deepEqual(Object.keys(money).sort(), ["confirmed AUD million", "estimated AUD million"]);
  assert.equal(money["confirmed AUD million"].low, 180);
  assert.equal(money["estimated AUD million"].low, 200);
});

test("Every branch is a question, never an assertion", () => {
  const queue = consequenceQueue(graph);
  assert.ok(queue.length > 0);
  for (const item of queue) {
    assert.equal(item.status, "unknown");
    assert.ok(item.question.endsWith("?"));
    assert.ok(item.minerIntents.length > 0);
    assert.ok(item.falsifier.length > 0);
  }
  assert.equal(BRANCHES.length, 7);
  const realIntents = new Set(Object.values(MINERS).map((m) => m.intent).filter(Boolean));
  for (const b of BRANCHES) for (const intent of b.intents) assert.ok(realIntents.has(intent), `${b.id} uses real intent ${intent}`);
  // Documented leads do not seed questions, and an answered branch is not re-queued.
  assert.ok(!queue.some((i) => i.about === "org:lead"));
});

test("Money branches off the origin come first", () => {
  const queue = consequenceQueue(graph);
  assert.equal(queue[0].about, "org:origin");
  assert.equal(queue[0].money, true);
  const priorities = queue.map((i) => i.priority);
  assert.deepEqual(priorities, [...priorities].sort((a, b) => b - a));
});

test("An abstention stays queued, a filed answer resolves", () => {
  const queue = consequenceQueue(graph, { limit: 3 });
  const { resolved, stillQueued } = foldAnswers(queue, [
    { queueId: queue[0].id, status: "unknown", answer: "No answer found." },
    { queueId: queue[1].id, status: "confirmed", answer: "Named in its own notice.", evidence: [{ url: "https://example.com/a" }] },
  ]);
  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].status, "confirmed");
  assert.equal(stillQueued.length, 2);
  assert.match(stillQueued[0].abstention, /No answer found/);
});

test("Every saved map passes the guard and yields a queue", () => {
  const dir = new URL("../public/data/cascades/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.startsWith("au-") && f.endsWith(".json"));
  assert.ok(files.length >= 5);
  for (const f of files) {
    const saved = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    const receipt = guardClaims(saved);
    assert.equal(receipt.ok, true, `${f}: ${JSON.stringify(receipt.issues.slice(0, 3))}`);
    const queue = consequenceQueue(saved);
    assert.ok(queue.length > 0, f);
    assert.ok(queue.every((i) => i.status === "unknown"), f);
  }
});

test("what a map still does not know is three plain questions, and never one it answers", async () => {
  const { stillUnknown } = await import("../api/_lib/unknowns.js");
  const { readFileSync, readdirSync } = await import("node:fs");
  const maps = readdirSync("public/data/cascades").map((f) => JSON.parse(readFileSync(`public/data/cascades/${f}`))).filter((g) => g.nodes);
  for (const g of maps) {
    const said = stillUnknown(g);
    assert.equal(said.length, 3, g.incidentId);
    assert.ok(said.every((q) => q.endsWith("?") && !/[A-Z]{3,}_[A-Z]|intent|miner|falsif/i.test(q)), g.incidentId);
  }
  // Woolworths: Coles is shown with what it gained, and the lost sales per week are on the map.
  const said = stillUnknown(maps.find((g) => g.incidentId === "au-woolworths-dc")).join(" ");
  assert.doesNotMatch(said, /go somewhere else|cost each week|customers say/);
});
