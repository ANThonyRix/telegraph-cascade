// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// POST /api/footprint { orgName?, domain?, suppliers?: [], customers?: [], states?: [], industries?: [], sociSectors?: [], gridDate?: "YYYY-MM-DD" }
// Returns every route by which a cascade could reach the organisation, with the evidence for each step.
import { withDeadline } from "./_lib/telegraph.js";
import { footprint } from "./_lib/footprint.js";
import { input, send } from "./_lib/io.js";
import { COST, withBudget } from "./_lib/budget.js";
import { ACT_SECTORS, SOCI_ACT } from "./_lib/soci.js";

export const config = { maxDuration: 45 };
const strings = (v, n = 20) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, n).map((x) => x.slice(0, 80)) : []);

async function handle(req, res) {
  if (req.method !== "POST")
    return send(res, {
      ok: true,
      catalog: { states: ["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"], sociSectors: ACT_SECTORS, sociAct: SOCI_ACT },
      usage: "POST orgName, domain, suppliers, customers, states, industries, sociSectors (ids from catalog), gridDate (YYYY-MM-DD, optional: the market day to check for grid events; default the last 24 hours)",
    });
  let b;
  try {
    b = await input(req);
  } catch {
    return send(res, { ok: false, error: "Invalid request" }, 400);
  }
  const done = await withBudget(COST.footprint, () => footprint({
    orgName: typeof b.orgName === "string" ? b.orgName.slice(0, 80) : "",
    domain: typeof b.domain === "string" ? b.domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") : "",
    suppliers: strings(b.suppliers),
    customers: strings(b.customers),
    states: strings(b.states, 8),
    industries: strings(b.industries, 10),
    sociSectors: strings(b.sociSectors, 11),
    gridDate: typeof b.gridDate === "string" ? b.gridDate.slice(0, 10) : "",
  }));
  if (!done.ran) return send(res, { ok: false, limited: done.message, error: done.message }, 429);
  send(res, { ok: true, ...done.value });
}
export default (req, res) => withDeadline(38_000, () => handle(req, res));
