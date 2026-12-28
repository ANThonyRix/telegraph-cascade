// SPDX-License-Identifier: Apache-2.0
// A failed or partial run must not replace a good map.
import test from "node:test";
import assert from "node:assert/strict";
import { keepReason } from "../api/_lib/guard.js";
import { save, latest, snapshot } from "../api/_lib/store.js";

const node = (id, status = "confirmed", extra = {}) => ({ id, kind: "organisation", status, money: [], ...extra });
const graph = (version, nodes, { ok = 3, failed = 0, deferred = 0, findings = [] } = {}) => ({
  incidentId: "au-test-guard",
  version,
  generatedAt: "2026-12-27T00:00:00Z",
  stats: { deferred },
  calls: [...Array(ok).fill({ ok: true }), ...Array(failed).fill({ ok: false })],
  nodes,
  links: [],
  findings,
});
const good = graph("a".repeat(12), [node("org:a"), node("org:b", "estimated", { money: [{ low: 1 }] })]);

test("Only a run that can be trusted replaces the saved map", () => {
  assert.equal(keepReason(good, graph("b", good.nodes)), null);
  assert.equal(keepReason(good, graph("b", [...good.nodes, node("org:c")], { failed: 2 })), null, "a partial run may add");
  assert.match(keepReason(good, graph("b", [], { ok: 0, failed: 5 })), /No source answered/);
  assert.match(keepReason(null, graph("b", [node("org:a")], { ok: 0, failed: 1 })), /No source answered/);
  assert.match(keepReason(good, graph("b", [node("org:a")], { failed: 1 })), /removed or weakened 1 entry/);
  assert.match(keepReason(good, graph("b", [node("org:a", "documented"), good.nodes[1]], { deferred: 4 })), /removed or weakened 1 entry/);
  assert.match(keepReason(good, graph("b", [node("org:a"), node("org:b", "estimated")], { failed: 1 })), /removed or weakened/, "a lost amount counts");
  assert.equal(keepReason(good, graph("b", [node("org:a"), node("org:b", "documented")], { failed: 1, findings: [{ subject: "org:b", verification: { failed: true } }] })), null, "a failed quote check still lowers it");
  assert.equal(keepReason(good, graph("b", [node("org:a")])), null, "a complete run may remove one");
  assert.match(keepReason(graph("a", [node("org:a"), node("org:b"), node("org:c")]), graph("b", [node("org:a")])), /fewer than half/);
});

test("A failed run is not stored over a good map", async () => {
  assert.equal((await save(good)).kept, undefined);
  const r = await save(graph("c".repeat(12), [], { ok: 0, failed: 9 }));
  assert.match(r.kept.reason, /No source answered/);
  assert.equal(r.kept.map.version, good.version);
  assert.equal((await latest("au-test-guard")).version, good.version);
  assert.equal(snapshot("au-test-guard"), null);
});

test("A revenue lookup that fails does not count against a new map", () => {
  const good = graph("a", [node("org:a"), node("org:b")]);
  const next = graph("b", [node("org:a")]);
  next.calls.push({ ok: false, optional: true });
  assert.equal(keepReason(good, next), null, "a complete run may drop an entry, whatever the extra lookup did");
});

test("A kept map says what the failed calls said", () => {
  const next = graph("b", [node("org:a")]);
  next.calls.push({ ok: false, error: "Refused by Telegraph (HTTP 429): limit" }, { ok: false, error: "Refused by Telegraph (HTTP 429): limit" }, { ok: false, error: "Timed out" });
  assert.match(keepReason(good, next), /Most often \(2\): Refused by Telegraph \(HTTP 429\): limit$/);
});
