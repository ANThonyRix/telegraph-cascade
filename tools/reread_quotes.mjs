// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// Re-reads every supplier and customer quote of the saved maps with the second page reader, asked at its own endpoint.
// That is free: no key, no wallet, nothing goes through Telegraph.   node tools/reread_quotes.mjs
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { SOURCES } from "../api/_lib/sources.js";
import { judge, quoteKey, MATCHED, NOT_FOUND, UNREADABLE } from "../api/_lib/quotes.js";

const reader = SOURCES.noticeSecondReader;
const maps = "public/data/cascades";

export function supplierQuotes() {
  const found = new Map();
  for (const file of readdirSync(maps).filter((f) => f.startsWith("au-"))) {
    const map = JSON.parse(readFileSync(`${maps}/${file}`, "utf8"));
    for (const l of map.links)
      if (l.kind === "dependency" || / (supplies|uses|relies on) /i.test(` ${l.relation} `))
        for (const e of l.evidence || []) if (e?.quote && e.url) found.set(quoteKey(e.url, e.quote), { url: e.url, quote: e.quote });
  }
  return [...found.values()];
}

async function readPage(url) {
  let why = "The reader did not answer";
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(`${reader.endpointUrl}?${new URLSearchParams(reader.params({ url }))}`, { signal: AbortSignal.timeout(60_000) });
      const d = await r.json();
      if (typeof d?.text === "string") return d;
      // The reader's own reason, such as a PDF, which it does not read.
      why = /application\/pdf/.test(d?.summary || "") ? "A PDF, which this reader does not read" : "The reader could not extract this page";
      return { error: why };
    } catch {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  return { error: why };
}

if (process.argv[1]?.endsWith("reread_quotes.mjs")) await run();

async function run() {
  const quotes = supplierQuotes();
  const pages = new Map();
  for (const url of new Set(quotes.map((q) => q.url))) pages.set(url, await readPage(url));
  const checks = Object.fromEntries(quotes.map((q) => [quoteKey(q.url, q.quote), judge(pages.get(q.url), q.quote)]).sort());
  writeFileSync("public/data/quote-checks.json", JSON.stringify({ reader: reader.minerSlug, readAt: new Date().toISOString(), checks }, null, 1) + "\n");

  const all = Object.values(checks);
  const count = (result) => all.filter((c) => c.result === result).length;
  console.log(`${quotes.length} quotes on ${pages.size} pages: ${count(MATCHED)} matched, ${count(NOT_FOUND)} not found, ${count(UNREADABLE)} not readable`);
  const why = {};
  for (const c of all) if (c.why) why[c.why.replace(/first \d+ of \d+/, "first N of M")] = (why[c.why.replace(/first \d+ of \d+/, "first N of M")] || 0) + 1;
  console.log(why);
  for (const q of quotes) if (checks[quoteKey(q.url, q.quote)].result === NOT_FOUND) console.log("NOT FOUND", q.url, "|", q.quote.slice(0, 120));
}
