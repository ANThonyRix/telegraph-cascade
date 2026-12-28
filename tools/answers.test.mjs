// SPDX-License-Identifier: Apache-2.0
// Who answered what: nothing is lost or credited to the wrong provider, and a missing score is said, not guessed.
import test from "node:test";
import assert from "node:assert/strict";
import { answersBy, unanswered, testWords, isPublicData, onceEach } from "../public/answers.js";
import { loadCascades } from "../api/_lib/detonate.js";

test("on every saved map, each call and each fact it gave appears once, under the provider that gave it", () => {
  const maps = loadCascades();
  assert.ok(maps.length > 5);
  for (const g of maps) {
    const rows = answersBy(g);
    const calls = onceEach(g.calls).filter((c) => !isPublicData(c));
    assert.equal(rows.reduce((n, p) => n + p.calls, 0), calls.length, g.incidentId);
    const ids = new Set(calls.map((c) => c.id));
    assert.equal(rows.flatMap((p) => p.asked).flatMap((a) => a.facts).length, g.findings.filter((f) => ids.has(f.callId)).length, g.incidentId);
    for (const p of rows) for (const a of p.asked) assert.ok(a.question, `${g.incidentId}: ${p.name} has a call with no question`);
  }
});
test("an answer shared by two providers is credited to neither, and a failed call has no answer", () => {
  const g = { calls: [{ id: "a", ok: true, question: "Q", miner: { slug: "one" } }, { id: "b", ok: true, question: "Q", miner: { slug: "two" } }, { id: "c", ok: false, error: "timed out", question: "R", miner: { slug: "one" } }], questions: [{ callIds: ["a", "b"], answer: "both" }, { callIds: ["c"], answer: "stale" }], findings: [] };
  const [one, two] = answersBy(g);
  assert.deepEqual([one.asked[0].answer, two.asked[0].answer, one.asked[1].answer, one.asked[1].error], [null, null, null, "timed out"]);
  assert.deepEqual([one.ok, one.calls], [1, 2]);
});
test("questions nobody took are listed, answered ones are not", () => {
  assert.deepEqual(unanswered({ questions: [{ status: "open", text: "x" }, { status: "answered", text: "y", callIds: ["a"] }] }), ["x"]);
});
test("test results are told as Telegraph recorded them on 28 December", () => {
  const v = (state, passed, graded, intent_id = "I") => ({ validation: [{ intent_id, state, passed, graded }] });
  assert.match(testWords(v("approved", 3, 5), ["I"])[0], /5 questions .* it passed 3/);
  assert.match(testWords(v("inconclusive", 0, 0), ["I"])[0], /no score/);
  assert.match(testWords(v("not_queued"), ["I"])[0], /has not tested/);
  assert.match(testWords(v("approved", 5, 5, "OTHER"), ["I"])[0], /shows no test/);
  assert.match(testWords(null)[0], /shows no test/);
});
test("a call saved twice, as in the Woolworths map, is counted once", () => {
  const c = { id: "a", ok: true, question: "Q", miner: { slug: "one" } };
  assert.equal(answersBy({ calls: [c, { ...c }], questions: [], findings: [] })[0].calls, 1);
});
