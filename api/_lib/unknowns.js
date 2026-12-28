// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// The questions from the consequence queue (claim-guard.js, by George Agbe) that a map does not answer yet, in plain
// words. Read-only: nothing is asked and nothing is added to the map.
import { gained } from "../../public/core.js";
import { consequenceQueue } from "./claim-guard.js";

const PLAIN = {
  "demand-displacement": (n) => `Did ${n}'s customers go somewhere else, and how much business moved?`,
  "downstream-customers": (n) => `Which of ${n}'s customers say this reached them?`,
  "recovery-duration": (n) => `How long did ${n} take to recover, and what did it cost each week?`,
  "same-service-dependents": (n) => `Who else uses the same services as ${n}, and were they hit too?`,
  "upstream-suppliers": (n) => `Did any of ${n}'s suppliers cause this, or get hit by it too?`,
  "shared-infrastructure": (n) => `Which systems does ${n} share with other organisations?`,
  regulatory: (n) => `Which regulators did ${n} have to tell, and has it?`,
};

// What the map already shows is not called unknown.
const ANSWERED = {
  "demand-displacement": (g) => g.nodes.some((n) => n.standing !== "possible" && gained(n)),
  "downstream-customers": (g) => g.nodes.some((n) => n.kind === "organisation" && n.depth > 0 && n.standing !== "possible"),
  "recovery-duration": (g, origin) => (origin.money || []).some((m) => /per week/i.test(m.measure || "")),
};

/** Up to `limit` open questions about the organisation the incident began at. */
export function stillUnknown(graph, limit = 3) {
  const origin = (graph.nodes || []).find((n) => n.depth === 0);
  if (!origin) return [];
  return consequenceQueue(graph, { limit: Infinity })
    .filter((q) => q.about === origin.id && PLAIN[q.branch] && !ANSWERED[q.branch]?.(graph, origin))
    .slice(0, limit)
    .map((q) => PLAIN[q.branch](origin.name));
}
