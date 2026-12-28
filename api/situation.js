// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// POST /api/situation { text: "I sell strawberries at a roadside stand", answers?: [{ q, a }] }
// What the person relies on and who relies on them, asked live of two miners, beside what is on record.
import { withDeadline } from "./_lib/telegraph.js";
import { situation } from "./_lib/situation.js";
import { input, send } from "./_lib/io.js";
import { COST, withBudget } from "./_lib/budget.js";

export const config = { maxDuration: 45 };

async function handle(req, res) {
  if (req.method !== "POST") return send(res, { ok: true, usage: "POST { text: what you do, in your own words (5 to 300 characters), answers?: [{ q, a }] }. Asks two miners and, for a state on the national grid, AEMO notices: up to 0.03 test USDC." });
  let b;
  try {
    b = await input(req);
  } catch {
    return send(res, { ok: false, error: "Invalid request" }, 400);
  }
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (text.length < 5 || text.length > 300) return send(res, { ok: false, error: "Describe what you do in 5 to 300 characters." }, 400);
  const answers = Array.isArray(b.answers) ? b.answers.filter((a) => a && typeof a.q === "string" && typeof a.a === "string").slice(0, 4) : [];
  const done = await withBudget(COST.situation, () => situation({ text, answers }));
  if (!done.ran) return send(res, { ok: false, limited: done.message, error: done.message }, 429);
  const { ok, ...rest } = done.value;
  send(res, ok ? { ok, ...rest } : { ok, error: "Neither miner gave an answer that could be read. Try again in a minute.", ...rest }, ok ? 200 : 502);
}
export default (req, res) => withDeadline(38_000, () => handle(req, res));
