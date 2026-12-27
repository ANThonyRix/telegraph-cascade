// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// One autonomous intelligence cycle, run by the scheduler without a person starting it:
// discover new incidents, re-investigate tracked cascades, keep every version, and send signed change sets.
import { createHmac } from "node:crypto";
import { investigate, seedFor } from "./cascade.js";
import { discoverIncidents, seedFromCandidate } from "./discover.js";
import { save, candidates, saveCandidates, latest } from "./store.js";
import { INCIDENTS } from "./records.js";
import { isMaterial } from "../../public/core.js";

export async function runCycle({ maxCascades = 2, env = process.env, transport = fetch, now = Date.now() } = {}) {
  const started = Date.now();
  const log = [];
  // 1. Discovery. A candidate needs the company's own ASX notice.
  const known = await candidates();
  let found = [];
  try {
    const d = await discoverIncidents({ env });
    found = d.candidates.filter((c) => !known.some((k) => k.id === c.id));
    log.push({ step: "discover", checked: d.checked, found: found.length });
    if (found.length) await saveCandidates([...found, ...known].slice(0, 40));
  } catch (e) {
    log.push({ step: "discover", error: String(e.message || e) });
  }
  // 2. Re-investigate the cascades least recently refreshed, plus the newest discovery.
  const ages = await Promise.all(INCIDENTS.map(async (i) => [i, (await latest(i.id))?.generatedAt || ""]));
  const due = ages.sort((a, b) => a[1].localeCompare(b[1])).slice(0, maxCascades).map(([i]) => seedFor(i));
  const fresh = [...found, ...known].find((c) => c.status === "candidate");
  if (fresh) due.push(seedFromCandidate(fresh));
  const changes = [];
  for (const seed of due) {
    if (Date.now() - started > 70_000) break;
    const graph = await investigate(seed, { limits: { budgetMs: 35_000, maxCalls: 90 }, env });
    const { change, entry, kept } = await save(graph);
    if (kept) {
      log.push({ step: "kept", id: seed.id, reason: kept.reason, calls: graph.stats.calls });
      continue;
    }
    log.push({ step: "investigate", id: seed.id, version: graph.version, nodes: graph.stats.nodes, calls: graph.stats.calls });
    if (fresh && seed.id === fresh.id) {
      fresh.status = "investigated";
      await saveCandidates([...found, ...known].map((c) => (c.id === fresh.id ? fresh : c)));
    }
    if (isMaterial(change)) changes.push(changeRow(seed.id, seed.display, graph.version, change.from, entry.change));
  }
  const webhook = await deliverChanges(changes, env, transport);
  return { ranAt: new Date(now).toISOString(), durationMs: Date.now() - started, log, changes: changes.length, webhook };
}

export const changeRow = (incidentId, organisation, version, previous, change) => ({ incidentId, organisation, version, previous: previous || null, ...change });

/** The exact body and headers of a map-change delivery. The published sample is built here too. */
export function changeDelivery(changes, key, sentAt = new Date().toISOString()) {
  const body = JSON.stringify({ event: "cascade.changed", sentAt, changes });
  return {
    body,
    headers: {
      "content-type": "application/json",
      "x-cascade-event": "cascade.changed",
      "x-cascade-signature-256": "sha256=" + createHmac("sha256", key).update(body).digest("hex"),
    },
  };
}

/** POST the change set to the configured receiver, signed with HMAC-SHA256 over the exact body. */
export async function deliverChanges(changes, env = process.env, transport = fetch) {
  const { CASCADE_WEBHOOK_URL: url, CASCADE_WEBHOOK_SECRET: key } = env;
  if (!url || !key || !changes.length) return "inactive";
  try {
    if (new URL(url).protocol !== "https:") return "invalid destination";
    const { body, headers } = changeDelivery(changes, key);
    const r = await transport(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      body,
      headers,
    });
    await r.body?.cancel?.();
    return r.ok ? "delivered" : "failed";
  } catch {
    return "failed";
  }
}
