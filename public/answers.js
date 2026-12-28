// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// Who answered what: every question a map asked, the provider it went to, what came back and what stands behind it.
// All of it is read from the saved map. Only a provider's own test results on Telegraph are fetched, when it is opened.

export const isPublicData = (c) => c.transport === "public-data";
export const sourceName = (c) => (c.miner?.slug || c.provider || "Data source").replace(/ \(.*\)$/, "");

/** A call saved twice in a map is one call. */
export const onceEach = (calls) => [...new Map((calls || []).map((c) => [c.id || c, c])).values()];

/** One entry per provider, most asked first. */
export function answersBy(g) {
  const questionOf = new Map((g.questions || []).flatMap((q) => (q.callIds || []).map((id) => [id, q])));
  const by = new Map();
  for (const c of onceEach(g.calls).filter((x) => !isPublicData(x))) {
    const name = sourceName(c);
    const p = by.get(name) || { name, id: c.miner?.id || null, builder: c.miner?.builder || null, intents: [], calls: 0, ok: 0, asked: [] };
    p.calls += 1;
    if (c.ok !== false) p.ok += 1;
    if (c.intent && !p.intents.includes(c.intent)) p.intents.push(c.intent);
    const q = questionOf.get(c.id);
    // A question can go to two providers, but its answer is one line, so it is shown only where one provider was asked.
    const answer = q && q.callIds.length === 1 ? q.answer : null;
    p.asked.push({
      question: c.question || q?.text || "",
      ok: c.ok !== false,
      error: c.ok === false ? c.error || "It did not answer" : null,
      answer: c.ok === false ? null : answer || null,
      facts: (g.findings || []).filter((f) => f.callId === c.id).map((f) => ({ statement: f.statement, status: f.status, evidence: (f.evidence || []).find((e) => /^https:/.test(e?.url || "")) || null, check: f.verification || null })),
    });
    by.set(name, p);
  }
  return [...by.values()].sort((a, b) => b.calls - a.calls);
}

/** Questions the map raised that no provider could answer. */
export const unanswered = (g) => (g.questions || []).filter((q) => q.status === "open" && !(q.callIds || []).length).map((q) => q.text);

/** How Telegraph's own test of a provider went, in plain words. `miner` is what /api/miners/{id} returns. */
export function testWords(miner, intents = []) {
  const rows = (miner?.validation || []).filter((v) => !intents.length || intents.includes(v.intent_id));
  if (!rows.length) return ["Telegraph shows no test for the kind of question asked here."];
  return rows.map((v) => {
    if (v.state === "approved" && v.graded) return `Telegraph tested it with ${v.graded} ${v.graded === 1 ? "question" : "questions"} of this kind and it passed ${v.passed}.`;
    if (v.state === "approved") return "Telegraph approved it for this kind of question, with no graded answers shown.";
    if (v.state === "inconclusive") return "Telegraph's test of it was inconclusive, so it has no score for this kind of question.";
    if (v.state === "not_queued") return "Telegraph has not tested it for this kind of question.";
    if (v.state === "rejected") return `Telegraph's test did not approve it for this kind of question${v.graded ? `: it passed ${v.passed} of ${v.graded}` : ""}.`;
    return "Telegraph's test of it has not finished.";
  });
}
