// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// What a simulation came to, in sentences anyone can read. Every number is taken from the simulated map.
const list = (names, max = 3) => {
  const shown = names.slice(0, max);
  const more = names.length - shown.length;
  if (more) return `${shown.join(", ")} and ${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0] || "";
};
const days = (n) => `${n} day${n === 1 ? "" : "s"}`;
const LENGTH = { 24: "24 hours", 168: "7 days", 720: "30 days" };
export const lengthOf = (hours) => LENGTH[hours] || `${hours} hours`;

/** Who is hit, who would be hit only if it went on, and who is shown without being counted. */
export function groups(g) {
  const others = g.nodes.filter((n) => n.depth > 0);
  const hit = others.filter((n) => n.status === "simulated");
  const listed = others.filter((n) => n.status === "documented" && !n.unclear);
  const unclear = others.filter((n) => n.unclear);
  const rest = others.filter((n) => n.status !== "simulated" && n.status !== "documented" && !n.unclear);
  const later = rest.filter((n) => !n.userStated && n.exposedFromDay > g.horizonDays);
  return { hit, listed, unclear, later, unsure: rest.filter((n) => !later.includes(n)) };
}

/** The answer first, in one to three sentences. */
export function answer(g) {
  const { hit, listed, later, unsure } = groups(g);
  const name = g.target.name;
  const mine = [...hit, ...unsure].filter((n) => n.userStated);
  if (mine.length) return mine.map((n) => `${n.name}: ${n.relation}`);
  const out = [];
  const first = (xs) => Math.min(...xs.map((n) => n.exposedFromDay));
  if (hit.length) {
    const timed = hit.filter((n) => n.exposedFromDay);
    const when = !timed.length ? "" : new Set(timed.map((n) => n.exposedFromDay)).size === 1 && timed.length === hit.length ? `, from about day ${first(timed)}` : `, the first from about day ${first(timed)}`;
    out.push(`${list(hit.map((n) => n.name))} would feel it${when}.`);
  } else if (later.length) out.push(`Nobody Cascade knows of would feel it within ${days(g.horizonDays)}.`);
  if (later.length) out.push(`If it went on, ${list(later.map((n) => n.name))} could feel it from about day ${first(later)}.`);
  if (!hit.length && !later.length)
    out.push(
      listed.length
        ? `${list(listed.map((n) => n.name))} ${listed.length === 1 ? "uses" : "use"} ${name}, going by published contracts and lists. Nothing says how soon they would feel it.`
        : unsure.length
          ? "Nobody is counted as hit in this case. The names below may rely on it, but nothing shows that they do."
          : `Nothing published was found that says who relies on ${name}, so nobody is shown.`,
    );
  return out;
}
