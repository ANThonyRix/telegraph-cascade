// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// Re-reads every supplier and customer quote of the saved maps with the second page reader, then reads what that one
// could not with the first. Each is asked at its own endpoint, which is free: no key, no wallet, nothing through Telegraph.
// A quote the first reader also found is marked as read again by the same reader, not as matched.
//   node tools/reread_quotes.mjs               every quote
//   node tools/reread_quotes.mjs --unreadable  only those still marked not readable
//   node tools/reread_quotes.mjs --new         only those with no mark yet
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { SOURCES } from "../api/_lib/sources.js";
import { judge, quoteKey, foundBy, MATCHED, NOT_FOUND, UNREADABLE, SAME_READER } from "../api/_lib/quotes.js";

const reader = SOURCES.noticeSecondReader;
const first = SOURCES.noticeReader;
const FILE = "public/data/quote-checks.json";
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

/** Whether the first reader produced these words from this page when any saved map was built. */
export function firstReaderFound(url, quote) {
  return readdirSync(maps)
    .filter((f) => f.startsWith("au-"))
    .some((f) => foundBy(JSON.parse(readFileSync(`${maps}/${f}`, "utf8")))(first.minerSlug, url, quote));
}

async function readWithFirst(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(first.endpointUrl, {
        method: first.method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(first.params({ url })),
        signal: AbortSignal.timeout(90_000),
      });
      const d = await r.json();
      // The headline comes apart from the body; both are words on the page.
      if (typeof d?.content === "string") return { text: `${d.title || ""}\n${d.content}` };
      return { error: "Neither reader could extract this page" };
    } catch {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  return { error: "Neither reader answered" };
}

if (process.argv[1]?.endsWith("reread_quotes.mjs")) await run();

async function run() {
  let quotes = supplierQuotes();
  let saved;
  if (process.argv.includes("--unreadable")) saved = JSON.parse(readFileSync(FILE, "utf8"));
  else if (process.argv.includes("--new")) {
    saved = JSON.parse(readFileSync(FILE, "utf8"));
    quotes = quotes.filter((q) => !saved.checks[quoteKey(q.url, q.quote)]);
    const urls = [...new Set(quotes.map((q) => q.url))];
    const pages = new Map(await Promise.all(urls.map(async (url) => [url, await readPage(url)])));
    for (const q of quotes) saved.checks[quoteKey(q.url, q.quote)] = { ...judge(pages.get(q.url), q.quote), at: new Date().toISOString() };
  } else {
    const pages = new Map();
    for (const url of new Set(quotes.map((q) => q.url))) pages.set(url, await readPage(url));
    const checks = Object.fromEntries(quotes.map((q) => [quoteKey(q.url, q.quote), judge(pages.get(q.url), q.quote)]).sort());
    saved = { reader: reader.minerSlug, readAt: new Date().toISOString(), checks };
  }

  const pages = new Map();
  for (const q of quotes) {
    const key = quoteKey(q.url, q.quote);
    if (saved.checks[key]?.result !== UNREADABLE) continue;
    if (!pages.has(q.url)) pages.set(q.url, await readWithFirst(q.url));
    const c = judge(pages.get(q.url), q.quote);
    if (c.result === MATCHED && firstReaderFound(q.url, q.quote)) c.result = SAME_READER;
    saved.checks[key] = { ...c, by: first.minerSlug, at: new Date().toISOString() };
  }
  writeFileSync(FILE, JSON.stringify(saved, null, 1) + "\n");

  const all = Object.values(saved.checks);
  const count = (result) => all.filter((c) => c.result === result).length;
  console.log(`${quotes.length} quotes: ${count(MATCHED)} matched, ${count(SAME_READER)} read again by the same reader, ${count(NOT_FOUND)} not found, ${count(UNREADABLE)} not readable`);
  for (const q of quotes) {
    const c = saved.checks[quoteKey(q.url, q.quote)];
    if (c.by) console.log(`  ${c.result.padEnd(30)} ${c.why || ""} | ${q.quote.slice(0, 50)}`);
  }
}
