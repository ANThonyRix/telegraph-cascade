// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Claim guard and consequence queue, by George Agbe (georgeonweb3).
//
// Two jobs, both read-only and deterministic. Nothing here asks a miner,
// changes a saved map, or turns a question into a finding.
//
// 1. guardClaims(graph) checks that every claim on a map can show its
//    working: a status, the question it answers, and evidence or a stated
//    checking method. Money is totalled by basis and currency, in separate
//    buckets that are never added together, so a confirmed figure and an
//    estimate can never blur into one number.
// 2. consequenceQueue(graph) turns what the map already knows into the
//    next questions worth asking. Each branch is a question at status
//    "unknown" with the real Telegraph intent names from capabilities.js
//    that could answer it and a falsifier:
//    the answer that would close it. A branch the map already answers, or
//    already asks, is not queued again. An abstention (no answer found) is
//    a result that stays queued, not a failure and not a finding.
import { STATUS } from "../../public/core.js";

const rank = (status) => STATUS[status]?.rank ?? 9;
// Only these standings may seed a new question. Documented, observed,
// conditional and simulated entries are leads, not consequences.
const SEED_STATUSES = new Set(["origin", "confirmed", "stated", "estimated", "reported"]);

export const BRANCHES = [
  {
    id: "same-service-dependents",
    kind: "dependency",
    money: true,
    question: (name) => `Which other organisations rely on the same service as ${name}, and has any of them said it was affected?`,
    intents: ["DNS_RECORD_LOOKUP_GENERAL", "PURCHASE_ORDER_VERIFY_GENERAL"],
    falsifier: "A dated statement from each named dependent that it was not affected, or no dependent found in its own documents.",
  },
  {
    id: "shared-infrastructure",
    kind: "infrastructure",
    money: false,
    question: (name) => `What shared infrastructure sits behind ${name}, and who else runs on it?`,
    intents: ["DNS_RECORD_LOOKUP_GENERAL", "B2B_IDENTITY_ENRICHMENT_GENERAL"],
    falsifier: "Public records show no shared provider, or every co-tenant is on record as unaffected.",
  },
  {
    id: "downstream-customers",
    kind: "dependency",
    money: true,
    question: (name) => `Which customers of ${name} have said, in their own words, that this reached them?`,
    intents: ["REGULATORY_FILING_MONITOR_GENERAL", "NEWS_HEADLINES_GENERAL"],
    falsifier: "Customer notices say service continued, or no customer statement exists after a dated search.",
  },
  {
    id: "upstream-suppliers",
    kind: "dependency",
    money: true,
    question: (name) => `Which suppliers does ${name} name in its own documents, and did any of them cause or share this?`,
    intents: ["PURCHASE_ORDER_VERIFY_GENERAL", "DNS_RECORD_LOOKUP_GENERAL"],
    falsifier: "Named suppliers are on record as not involved, or no supplier is named in primary documents.",
  },
  {
    id: "demand-displacement",
    kind: "demand",
    money: true,
    question: (name) => `Did demand move away from ${name}, and is there a dated figure for where it went?`,
    intents: ["RESEARCH_SYNTHESIS_GENERAL", "STOCK_PRICE_ASX_EQUITY"],
    falsifier: "No dated figure from a named source. A named beneficiary without a figure stays a question, never a gain.",
  },
  {
    id: "recovery-duration",
    kind: "effect",
    money: true,
    question: (name) => `How long did ${name} take to recover, and what did each week of it cost, by a named source?`,
    intents: ["REGULATORY_FILING_MONITOR_GENERAL", "CONTRACT_OBLIGATION_AUDIT_GENERAL"],
    falsifier: "A dated recovery statement with no cost figure. Duration alone is not a loss figure.",
  },
  {
    id: "regulatory",
    kind: "obligation",
    money: false,
    question: (name) => `Which regulator or reporting duty applies to ${name} here, and has anything been filed?`,
    intents: ["REGULATORY_FILING_MONITOR_GENERAL", "CONTRACT_OBLIGATION_AUDIT_GENERAL"],
    falsifier: "The regulator or the organisation states no filing was required, or the filing is on record and closed.",
  },
];

const hasEvidence = (row) => (row.evidence || []).some((e) => e && (e.url || e.quote));

/** Receipt for a map: what stands, what is missing, money kept apart. */
export function guardClaims(graph) {
  const questions = new Set((graph.questions || []).map((q) => q.id));
  const issues = [];
  for (const f of graph.findings || []) {
    if (!f.status || !(f.status in STATUS)) issues.push({ id: f.id, reason: "Finding has no known status." });
    if (f.kind !== "method" && !questions.has(f.questionId)) issues.push({ id: f.id, reason: "Finding does not name the question it answers." });
    if (!hasEvidence(f) && !f.verification) issues.push({ id: f.id, reason: "Finding has no evidence and no stated checking method." });
  }
  for (const l of graph.links || []) {
    if (!hasEvidence(l) && !(l.findingIds || []).length) issues.push({ id: l.id, reason: "Link has no evidence and no finding behind it." });
  }
  // Money by basis and currency. Buckets are reported side by side and
  // never summed: confirmed, stated, estimated and reported are different
  // kinds of knowledge, and liquidity or revenue at stake is not a loss.
  const money = {};
  for (const n of graph.nodes || []) {
    for (const m of n.money || []) {
      if (m.low == null) continue;
      const key = `${m.basis || "unknown"} ${m.currency || "?"} ${m.unit || ""}`.trim();
      money[key] = money[key] || { low: 0, high: 0, entries: 0, measures: [] };
      money[key].low += m.low;
      money[key].high += m.high ?? m.low;
      money[key].entries += 1;
      if (m.measure && !money[key].measures.includes(m.measure)) money[key].measures.push(m.measure);
    }
  }
  const byStatus = {};
  for (const n of graph.nodes || []) byStatus[n.status] = (byStatus[n.status] || 0) + 1;
  return { ok: issues.length === 0, issues, byStatus, money };
}

/**
 * The next investigations, in priority order. Priority favours money
 * branches off strongly evidenced nodes near the origin. Every item is a
 * question at status "unknown"; answering it is a miner's job, and only a
 * filed or reported answer may promote it onto the map.
 */
export function consequenceQueue(graph, { limit = 50 } = {}) {
  const asked = new Set((graph.questions || []).map((q) => `${q.about || ""}|${(q.text || "").toLowerCase()}`));
  const linkedKinds = new Map();
  for (const l of graph.links || []) {
    if (!linkedKinds.has(l.from)) linkedKinds.set(l.from, new Set());
    linkedKinds.get(l.from).add(l.kind);
  }
  const queue = [];
  const seen = new Set();
  for (const n of graph.nodes || []) {
    if (n.kind !== "organisation" || !SEED_STATUSES.has(n.status)) continue;
    for (const b of BRANCHES) {
      const text = b.question(n.name);
      const key = `${n.id}|${b.id}`;
      if (seen.has(key) || asked.has(`${n.id}|${text.toLowerCase()}`)) continue;
      seen.add(key);
      // A branch the map already evidences is answered, not queued. The
      // origin keeps its branches: its own notices rarely answer them.
      if (n.depth > 0 && linkedKinds.get(n.id)?.has(b.kind)) continue;
      const strength = 10 - rank(n.status);
      const priority = Number(((strength + (b.money ? 3 : 0)) / (1 + (n.depth || 0))).toFixed(2));
      queue.push({
        id: `queue:${n.id}:${b.id}`,
        about: n.id,
        name: n.name,
        branch: b.id,
        kind: b.kind,
        money: b.money,
        status: "unknown",
        question: text,
        minerIntents: b.intents,
        falsifier: b.falsifier,
        priority,
      });
    }
  }
  return queue.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id)).slice(0, limit);
}

/**
 * Fold miner answers back in. A filed or reported answer resolves its
 * queue item and may seed the next order; an abstention stays queued with
 * its receipt. Answers never edit the map here: promotion onto the map
 * stays with the investigation run and its evidence rules.
 */
export function foldAnswers(queue, answers = []) {
  const byId = new Map(answers.map((a) => [a.queueId, a]));
  const resolved = [];
  const stillQueued = [];
  for (const item of queue) {
    const a = byId.get(item.id);
    if (a && (a.status === "confirmed" || a.status === "stated" || a.status === "reported")) {
      resolved.push({ ...item, status: a.status, evidence: a.evidence || [], answer: a.answer || null });
    } else {
      stillQueued.push(a ? { ...item, abstention: a.answer || "No answer found." } : item);
    }
  }
  return { resolved, stillQueued };
}
