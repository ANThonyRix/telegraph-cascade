// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// POST /api/situation { text: "I sell strawberries at a roadside stand", answers?: [{ q, a }], domain?: "example.com.au" }
// What the person relies on and who relies on them, asked live of two miners, beside what is on record, sourced delays and public DNS.
import { withDeadline } from "./_lib/telegraph.js";
import { situation } from "./_lib/situation.js";
import { cleanDomain } from "./_lib/footprint.js";
import { input, send } from "./_lib/io.js";
import { COST, withBudget } from "./_lib/budget.js";
import { nearby } from "./_lib/conditions.js";

export const config = { maxDuration: 45 };

async function handle(req, res) {
  const query = new URL(req.url, "http://x").searchParams;
  // GET ?near=SA&place=Mount%20Gambier : what to watch there now. Kept for hours and shared, so it is rarely paid for.
  // `place` is a town from a fixed list. What the person wrote is never put in an address, where it could be logged.
  if (req.method === "GET" && query.has("near")) {
    const now = await nearby(query.get("near").toUpperCase(), (query.get("place") || "").slice(0, 40));
    return now ? send(res, { ok: true, now }) : send(res, { ok: false, error: "Give an Australian state or territory, such as SA." }, 400);
  }
  if (req.method !== "POST") return send(res, { ok: true, usage: "POST { text: what you do, in your own words (5 to 300 characters), answers?: [{ q, a }], domain?: website domain }. Asks two miners, AEMO notices and port wait where relevant, and optional domain checks via Countersign Enrich (#6763) and SkyClaim DNS (#6769): up to 0.04 test USDC (0.06 with a domain)." });
  let b;
  try {
    b = await input(req);
  } catch {
    return send(res, { ok: false, error: "Invalid request" }, 400);
  }
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (text.length < 5 || text.length > 300) return send(res, { ok: false, error: "Describe what you do in 5 to 300 characters." }, 400);
  const rawDomain = typeof b.domain === "string" ? b.domain.trim() : "";
  if (b.domain != null && typeof b.domain !== "string") return send(res, { ok: false, error: "Enter a website domain like example.com.au, or leave it blank." }, 400);
  const domain = rawDomain ? cleanDomain(rawDomain) : "";
  if (rawDomain && !domain) return send(res, { ok: false, error: "Enter a website domain like example.com.au, or leave it blank." }, 400);
  const answers = Array.isArray(b.answers) ? b.answers.filter((a) => a && typeof a.q === "string" && typeof a.a === "string").slice(0, 4) : [];
  const done = await withBudget(domain ? COST.situationDns : COST.situation, () => situation({ text, answers, domain }));
  if (!done.ran) return send(res, { ok: false, limited: done.message, error: done.message }, 429);
  const { ok, ...rest } = done.value;
  send(res, ok ? { ok, ...rest } : { ok, error: "Neither miner gave an answer that could be read. Try again in a minute.", ...rest }, ok ? 200 : 502);
}
export default (req, res) => withDeadline(38_000, () => handle(req, res));
