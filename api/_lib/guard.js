// SPDX-License-Identifier: Apache-2.0
// A run replaces the saved map only when it can be trusted to. An incomplete run (a source call failed, or a
// question was not reached) may add to the map, but it may not remove or weaken anything already on it.
import { STATUS } from "../../public/core.js";

const rank = (status) => STATUS[status]?.rank ?? 9;
const organisations = (g) => g.nodes.filter((n) => n.kind === "organisation").length;

/** Why `next` must not replace `prev`, as a sentence, or null when it may. */
// What most of the failed calls said, so that a kept map says why.
const why = (calls) => {
  const said = new Map();
  for (const c of calls.filter((c) => !c.ok && c.error)) said.set(c.error, (said.get(c.error) || 0) + 1);
  const [top] = [...said].sort((a, b) => b[1] - a[1]);
  return top ? ` Most often (${top[1]}): ${top[0].slice(0, 200)}` : "";
};

export function keepReason(prev, next) {
  // A notice kept from an earlier run was not asked for in this one, so it says nothing about how this one went.
  const calls = (next.calls || []).filter((c) => !c.optional && !c.reused);
  if (calls.length && !calls.some((c) => c.ok)) return `No source answered.${why(calls)}`;
  if (!prev) return null;
  const failed = calls.filter((c) => !c.ok).length;
  const skipped = next.stats?.deferred || 0;
  const after = new Map(next.nodes.map((n) => [n.id, n]));
  // A second read that did not find a quote lowers its organisation on purpose.
  const checked = new Set((next.findings || []).filter((f) => f.verification?.failed).map((f) => f.subject));
  // A provider that only the DNS cross-check saw comes and goes with that extra, so it never keeps a map back.
  const dnsOnly = new Set(
    prev.nodes
      .filter((n) => n.kind === "provider")
      .filter((n) => {
        const own = (prev.findings || []).filter((f) => f.object === n.id);
        return own.length && own.every((f) => f.evidence?.length && f.evidence.every((e) => e.publisher?.startsWith("SkyClaim DNS")));
      })
      .map((n) => n.id),
  );
  const lost = prev.nodes.filter((n) => {
    if (checked.has(n.id) || dnsOnly.has(n.id)) return false;
    const now = after.get(n.id);
    return !now || rank(now.status) > rank(n.status) || (now.money?.length || 0) < (n.money?.length || 0) || (n.market && !now.market) || (n.price && !now.price);
  });
  if (lost.length && (failed || skipped))
    return `The run was incomplete (${failed} of ${calls.length} source calls failed, ${skipped} questions not reached) and would have removed or weakened ${lost.length} ${lost.length === 1 ? "entry" : "entries"}.${why(calls)}`;
  if (organisations(next) * 2 < organisations(prev)) return "The run found fewer than half of the organisations on the saved map.";
  return null;
}
