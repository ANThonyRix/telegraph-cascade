// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// Supplier and customer quotes, re-read on the page each one cites by the second page reader, and by the first one
// where the second cannot (tools/reread_quotes.mjs). A reader that also found a quote is no check on it.
// The marks are kept apart from the maps, so a newer map with the same quote keeps them.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

export const MATCHED = "re-read and matched";
export const NOT_FOUND = "not found";
export const UNREADABLE = "page not readable";
export const SAME_READER = "read again by the same reader";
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
  // Some pages hand the reader only an opening that breaks off with an ellipsis.
  if (/(…|\.{3})\s*$/.test(raw)) return { result: UNREADABLE, why: "The reader got only the opening of this page, without these words" };
  return { result: NOT_FOUND };
}

let saved;
export function quoteChecks() {
  return (saved ??= existsSync(FILE()) ? JSON.parse(readFileSync(FILE(), "utf8")) : { checks: {} });
}

// Spaces are dropped, as in judge().
const squash = (s) => norm(s).replace(/ /g, "");

/** Did this miner itself produce these words, or a longer or shorter run of them, from this page? */
export function foundBy(graph) {
  const calls = new Map((graph.calls || []).map((c) => [c.id, c.miner?.slug]));
  const found = (graph.findings || []).flatMap((f) =>
    (f.evidence || []).filter((e) => e?.quote && e.url).map((e) => ({ by: calls.get(f.callId), url: e.url, words: squash(e.quote) })),
  );
  return (reader, url, quote) => {
    const w = squash(quote);
    return Boolean(w) && found.some((y) => y.by === reader && y.url === url && y.words && (y.words.includes(w) || w.includes(y.words)));
  };
}

/** The map with each re-read quote marked on the evidence that carries it. */
export function withRereads(graph, data = quoteChecks()) {
  const found = foundBy(graph);
  const mark = (e) => {
    const c = e?.quote && e.url ? data.checks[quoteKey(e.url, e.quote)] : null;
    if (!c) return e;
    const reread = { ...c, by: c.by || data.reader, at: c.at || data.readAt };
    if (reread.result === MATCHED && found(reread.by, e.url, e.quote)) reread.result = SAME_READER;
    return { ...e, reread };
  };
  const marked = (rows) => (rows || []).map((r) => ({ ...r, evidence: (r.evidence || []).map(mark) }));
  // The same rule for a check made when the map was built.
  const findings = marked(graph.findings).map((f) => {
    const v = f.verification;
    const self = v?.matched && v.by && f.evidence.some((e) => e?.quote && found(v.by, e.url, e.quote));
    return self ? { ...f, verification: { ...v, sameReader: true } } : f;
  });
  return { ...graph, links: marked(graph.links), findings };
}
