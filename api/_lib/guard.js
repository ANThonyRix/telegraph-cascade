// SPDX-License-Identifier: Apache-2.0
// A run replaces the saved map only when it can be trusted to. An incomplete run (a source call failed, or a
// question was not reached) may add to the map, but it may not remove or weaken anything already on it.
import { STATUS } from "../../public/core.js";

const rank = (status) => STATUS[status]?.rank ?? 9;
const organisations = (g) => g.nodes.filter((n) => n.kind === "organisation").length;

/** Why `next` must not replace `prev`, as a sentence, or null when it may. */
export function keepReason(prev, next) {
  const calls = (next.calls || []).filter((c) => !c.optional);
  if (calls.length && !calls.some((c) => c.ok)) return "No source answered.";
  if (!prev) return null;
  const failed = calls.filter((c) => !c.ok).length;
  const skipped = next.stats?.deferred || 0;
  const after = new Map(next.nodes.map((n) => [n.id, n]));
  // A second read that did not find a quote lowers its organisation on purpose.
  const checked = new Set((next.findings || []).filter((f) => f.verification?.failed).map((f) => f.subject));
  const lost = prev.nodes.filter((n) => {
    if (checked.has(n.id)) return false;
    const now = after.get(n.id);
    return !now || rank(now.status) > rank(n.status) || (now.money?.length || 0) < (n.money?.length || 0) || (n.market && !now.market) || (n.price && !now.price);
  });
  if (lost.length && (failed || skipped))
    return `The run was incomplete (${failed} of ${calls.length} source calls failed, ${skipped} questions not reached) and would have removed or weakened ${lost.length} ${lost.length === 1 ? "entry" : "entries"}.`;
  if (organisations(next) * 2 < organisations(prev)) return "The run found fewer than half of the organisations on the saved map.";
  return null;
}
