// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// GET  /api/detonate                 targets with evidence, scenario definitions and observed propagation lags
// POST /api/detonate                 { target, durationHours: 24|168|720, scenario: best|baseline|worst, contract?, states?: [], backupHours? }
// states and backupHours apply to power grid targets: where you operate, and how long your backup power lasts.
import { withDeadline } from "./_lib/telegraph.js";
import { detonate, targets, referenceLags, SCENARIOS } from "./_lib/detonate.js";
import { input, send } from "./_lib/io.js";
import { COST, withBudget } from "./_lib/budget.js";
import { addConditions, isFree } from "./_lib/conditions.js";

export const config = { maxDuration: 60 };

async function handle(req, res) {
  if (req.method !== "POST") {
    const t = targets();
    res.setHeader("cache-control", "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400");
    return send(res, {
      ok: true,
      simulation: true,
      targets: t.map((x) => ({ id: x.id, name: x.name, kind: x.kind, organisations: x.domains?.length || null, evidence: x.evidence !== false, ...(x.states ? { states: x.states } : {}) })),
      scenarios: SCENARIOS,
      durations: [24, 168, 720],
      lags: referenceLags().summary,
    }, 200, { cache: true });
  }
  let body;
  try {
    body = await input(req);
  } catch {
    return send(res, { ok: false, error: "Invalid request" }, 400);
  }
  const { target, durationHours = 168, scenario = "baseline", contract = "", states = [], backupHours = 0 } = body;
  if (typeof target !== "string" || target.length > 80 || (contract && typeof contract !== "string"))
    return send(res, { ok: false, error: "target must be a string of at most 80 characters" }, 400);
  if (![24, 168, 720].includes(Number(durationHours)) || !SCENARIOS[scenario])
    return send(res, { ok: false, error: "durationHours must be 24, 168 or 720; scenario best, baseline or worst" }, 400);
  if (!Array.isArray(states) || states.length > 8 || states.some((s) => typeof s !== "string") || !(Number(backupHours) >= 0 && Number(backupHours) <= 720))
    return send(res, { ok: false, error: "states must be a list of at most 8 state codes; backupHours a number from 0 to 720" }, 400);
  try {
    // A power grid loss is worked out from what the user enters, so it runs even when today's paid calls are used up.
    const run = () => detonate({ target, durationHours: Number(durationHours), scenario, contract: String(contract || "").slice(0, 2000), states, backupHours: Number(backupHours) });
    const done = isFree(target, contract) ? { ran: true, value: await run() } : await withBudget(COST.detonate, run);
    if (!done.ran) return send(res, { ok: false, limited: done.message, error: done.message }, 429);
    return send(res, { ok: true, result: await addConditions(done.value) });
  } catch (e) {
    return send(res, { ok: false, error: String(e.message || e).slice(0, 200) }, 400);
  }
}
export default (req, res) => withDeadline(50_000, () => handle(req, res));
