// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// Supplier and customer quotes, re-read on the page each one cites by the second page reader
// (tools/reread_quotes.mjs). The marks are kept apart from the maps, so a newer map with the same quote keeps them.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

export const MATCHED = "re-read and matched";
export const NOT_FOUND = "not found";
export const UNREADABLE = "page not readable";
const FILE = () => path.join(process.cwd(), "public", "data", "quote-checks.json");
const BLOCKED = /access to this site|access denied|enable javascript|are you a robot|captcha|just a moment/i;
const norm = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const quoteKey = (url, quote) => `${url}|${norm(quote)}`;

/** What one reading of a page says about one quote. A page not read, or read only in part, proves no absence. */
export function judge(page, quote) {
  const words = norm(quote);
  const raw = String(page?.text || "");
  const text = norm(raw);
  // A text layer can split or join words, so spacing is not held against the quote.
  if (words && (` ${text} `.includes(` ${words} `) || text.replace(/ /g, "").includes(words.replace(/ /g, "")))) return { result: MATCHED };
  if (page?.error) return { result: UNREADABLE, why: page.error };
  if (text.length <= 200 || BLOCKED.test(raw.slice(0, 300))) return { result: UNREADABLE, why: "The reader got no usable text" };
  if (page.truncated)
    return { result: UNREADABLE, why: `The reader returned only the first ${raw.length} of ${page.full_length} characters, without these words` };
  return { result: NOT_FOUND };
}

let saved;
export function quoteChecks() {
  return (saved ??= existsSync(FILE()) ? JSON.parse(readFileSync(FILE(), "utf8")) : { checks: {} });
}

/** The map with each re-read quote marked on the evidence that carries it. */
export function withRereads(graph, data = quoteChecks()) {
  const mark = (e) => {
    const c = e?.quote && e.url ? data.checks[quoteKey(e.url, e.quote)] : null;
    return c ? { ...e, reread: { ...c, by: data.reader, at: data.readAt } } : e;
  };
  const marked = (rows) => (rows || []).map((r) => ({ ...r, evidence: (r.evidence || []).map(mark) }));
  return { ...graph, links: marked(graph.links), findings: marked(graph.findings) };
}
