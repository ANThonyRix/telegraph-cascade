// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// Affected or only related: a supplier link, a headline or a share price is not an effect.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { applyStanding, projectAsOf } from "../public/core.js";

const org = (id, extra = {}) => ({ id, name: id, kind: "organisation", status: "documented", depth: null, firstSeen: "2026-01-01", ...extra });
const link = (from, to, extra = {}) => ({ id: `${from}>${to}`, from, to, kind: "dependency", status: "documented", relation: "supplies", firstSeen: "2026-01-01", findingIds: [], ...extra });
const fact = (id, kind, subject, extra = {}) => ({ id, kind, subject, object: "o", status: "confirmed", publishedAt: "2026-01-05", statement: "supplies", evidence: [], ...extra });
const graph = (findings) => ({
  nodes: [org("o", { depth: 0, status: "origin" }), org("a"), org("b")],
  links: [link("o", "a", { findingIds: ["f0"] }), link("a", "b")],
  findings,
  questions: [],
});
const node = (g, id) => applyStanding(g).nodes.find((n) => n.id === id);

test("Documented links alone are possible exposure with no order number", () => {
  const g = graph([fact("f1", "dependency", "a"), fact("f2", "lead", "a"), fact("f3", "market", "a")]);
  assert.deepEqual([node(g, "a").standing, node(g, "a").depth, node(g, "a").linkSteps], ["possible", null, 1]);
  assert.deepEqual([node(g, "b").standing, node(g, "b").depth, node(g, "b").linkSteps], ["possible", null, 2]);
});

test("A source tying an organisation to the incident makes it 1st order, even if it is a supplier's supplier", () => {
  const g = graph([fact("f1", "effect", "b", { status: "reported" })]);
  assert.deepEqual([node(g, "b").standing, node(g, "b").depth], ["consequence", 1]);
  assert.equal(node(g, "a").standing, "possible");
});

test("Order counts steps between consequences only", () => {
  const g = graph([fact("f1", "effect", "a"), fact("f2", "effect", "b", { object: "a" })]);
  assert.equal(node(g, "b").depth, 2);
  assert.equal(node(graph([fact("f2", "effect", "b", { object: "a" })]), "b").standing, "possible");
});

test("A failed quote check, or a beneficiary with no figure, is not evidence of an effect", () => {
  assert.equal(node(graph([fact("f1", "effect", "a", { verification: { failed: true } })]), "a").standing, "possible");
  assert.equal(node(graph([fact("f1", "demand", "a")]), "a").standing, "possible");
  assert.equal(node(graph([fact("f1", "demand", "a", { amount: { low: 5, high: 5 } })]), "a").standing, "consequence");
});

test("Replay uses only what was published by the chosen day", () => {
  const g = graph([fact("f0", "dependency", "a", { publishedAt: "2026-01-02" }), fact("f1", "effect", "a")]);
  const on = (day) => projectAsOf(g, day).nodes.find((n) => n.id === "a");
  assert.equal(on("2026-01-03").standing, "possible");
  assert.equal(on("2026-01-05").standing, "consequence");
});

test("Saved maps: affected and possibly exposed counts follow from their findings", () => {
  const expected = {
    "au-yotpo-retail": [23, 0],
    "au-woolworths-dc": [3, 11],
    "au-bazaarvoice-retail": [4, 0],
    "au-home-affairs": [0, 19],
    "au-auspost-edi": [0, 12],
    "au-nab-settlement": [0, 10],
    "au-bunnings-trade": [0, 8],
  };
  for (const [id, [affected, possible]] of Object.entries(expected)) {
    const g = JSON.parse(fs.readFileSync(new URL(`../public/data/cascades/${id}.json`, import.meta.url), "utf8"));
    assert.deepEqual([g.stats.affected, g.stats.possible], [affected, possible], id);
    assert.deepEqual(applyStanding(g).nodes, g.nodes, `${id} was saved with its own standings`);
  }
});

test("Saved maps tie a headline or a share code only to an organisation it actually names", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { hasName, owns } = await import("../api/_lib/entities.js");
  const dir = new URL("../public/data/cascades/", import.meta.url);
  const short = (n) => String(n).replace(/\s*\(.*?\)/g, "").replace(/^Department of /i, "").replace(/\s+(group|limited|ltd|holdings|pty|corporation|inc)\b.*$/i, "").trim();
  for (const file of readdirSync(dir).filter((f) => f !== "index.json")) {
    const g = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
    for (const f of g.findings.filter((f) => f.kind === "lead"))
      for (const id of f.mentions || []) {
        const name = g.nodes.find((n) => n.id === id).name;
        assert.ok(hasName(f.statement, short(name)), `${file}: "${f.statement}" does not name ${name}`);
      }
    for (const n of g.nodes.filter((n) => n.kind === "organisation" && n.ticker))
      assert.ok(owns(n.name, n.ticker), `${file}: ${n.ticker} is not ${n.name}'s share code`);
  }
});

test("Verified quotes are second reads only; price cross-checks are counted apart", async () => {
  const { quoteCounts } = await import("../public/core.js");
  const check = (kind, method, matched = true) => ({ kind, verification: { method, matched } });
  assert.deepEqual(
    quoteCounts([
      check("effect", "Independent read by zk-docgraph (extraction)"),
      check("demand", "Independent read by zk-docgraph (extraction)", false),
      check("effect", "Full text of the ASX notice read by zk-docgraph (pdfjs-text-layer)"),
      { kind: "market", verification: { matched: true, independent: true } },
      // A price that shares its feeds with the closes is one source, not two.
      { kind: "market", verification: { matched: true, independent: false } },
      check("market", "Saved before sources were told apart"),
      { kind: "lead" },
    ]),
    { verifiedQuotes: 1, priceCrossChecks: 1 },
  );
});

test("A page is matched, not found or not readable, and only a match is counted", async () => {
  const { judge, quoteKey, withRereads } = await import("../api/_lib/quotes.js");
  const { quoteCounts } = await import("../public/core.js");
  const quote = "Acme supplies packaging to Woolworths Group.";
  const filler = "Words about other things on the same page. ".repeat(8);
  const page = (text, more = {}) => ({ text, truncated: false, ...more });
  assert.equal(judge(page(filler + quote), quote).result, "re-read and matched");
  assert.equal(judge(page(filler), quote).result, "not found");
  // Cut short, a PDF, a blocked page and an empty one prove nothing either way.
  assert.equal(judge(page(filler, { truncated: true, full_length: 9000 }), quote).result, "page not readable");
  assert.equal(judge({ error: "A PDF" }, quote).result, "page not readable");
  assert.equal(judge(page("Access denied. " + filler), quote).result, "page not readable");
  assert.equal(judge(page("too short"), quote).result, "page not readable");

  const url = "https://example.com/a";
  const finding = (q) => ({ kind: "dependency", evidence: [{ url, quote: q }], verification: {} });
  const data = { reader: "txlens", readAt: "2026-12-27T00:00:00Z", checks: { [quoteKey(url, "one")]: { result: "re-read and matched" }, [quoteKey(url, "two")]: { result: "page not readable" } } };
  const marked = withRereads({ links: [], findings: [finding("one"), finding("two"), finding("three")] }, data);
  assert.equal(marked.findings[0].evidence[0].reread.by, "txlens");
  assert.equal(marked.findings[2].evidence[0].reread, undefined);
  assert.equal(quoteCounts(marked.findings).verifiedQuotes, 1);
});

test("Outage length changes what a published agreement owes, and nothing where none was read", async () => {
  const { TERMS, owed, termsFor } = await import("../api/_lib/terms.js");
  const by = (title, hours) => owed(TERMS.find((t) => t.title.includes(title)), hours);
  // 24 hours leaves 96.67% of a 30-day month, 7 days 76.67%, 30 days nothing.
  assert.deepEqual([24, 168, 720].map((h) => by("Compute", h)), ["30%", "100%", "100%"]);
  assert.deepEqual([24, 168, 720].map((h) => by("CloudFront", h)), ["25%", "100%", "100%"]);
  assert.deepEqual([24, 168, 720].map((h) => by("Workspace", h)), ["7 days", "15 days", "15 days"]);
  assert.deepEqual([24, 168, 720].map((h) => by("Cloudflare", h)), ["3.3%", "23.3%", "100%"]);
  for (const t of TERMS) assert.match(t.url, /^https:\/\//);

  const uses = [["Acme", "acme.com → Amazon: Amazon Route 53, Amazon Web Services hosting"], ["Bolt", "bolt.com → Amazon: Amazon SES"]];
  assert.deepEqual(termsFor("Amazon", uses, 24).map((t) => t.covers.split(",")[0]), ["EC2 hosting", "Route 53 name servers"]);
  // A regional outage does not stop global name servers or delivery.
  assert.deepEqual(termsFor("Amazon", uses, 24, { region: "ap-southeast-2" }).map((t) => t.seen), [["Acme"]]);
  // Microsoft's published figures: 24 hours leaves 96.67% of a month, 7 days 76.67%.
  const mail = [["Acme", "acme.com → Microsoft: Microsoft 365"]];
  assert.deepEqual([24, 168, 720].map((h) => termsFor("Microsoft", mail, h)[0].owed.split(" ")[0]), ["50%", "100%", "100%"]);
  assert.deepEqual(termsFor("Microsoft", [["Acme", "acme.com → Microsoft: Microsoft Azure"]], 720), [], "which Azure product is not known");
  assert.deepEqual(termsFor("Akamai", [["Acme", "acme.com → Akamai: Akamai delivery"]], 720), []);

  const { detonate } = await import("../api/_lib/detonate.js");
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { headers: { "content-type": "application/json" } });
  try {
    const run = (target, durationHours) => detonate({ target, durationHours, env: {} });
    const [day, week] = [await run("provider:aws-sydney", 24), await run("provider:aws-sydney", 168)];
    assert.ok(day.terms.length > 0);
    assert.notEqual(day.terms[0].owed, week.terms[0].owed);
    assert.ok((await run("provider:microsoft", 24)).terms[0].owed.startsWith("50%"));
    const none = await run("provider:akamai", 720);
    assert.deepEqual(none.terms, []);
    assert.ok(none.assumptions.some((a) => a.startsWith("Duration makes no difference here") && /Akamai customer portal/.test(a)));
  } finally {
    globalThis.fetch = real;
  }
});

test("Detonate compares the three scenarios from one set of answers", async () => {
  const { detonate, PROVIDER_RULES } = await import("../api/_lib/detonate.js");
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { headers: { "content-type": "application/json" } });
  try {
    const g = await detonate({ target: "infra:port-of-melbourne", durationHours: 168, env: {} });
    assert.deepEqual(g.compare.map((c) => c.scenario), ["best", "baseline", "worst"]);
    assert.equal(g.compare[1].exposed, g.stats.exposed);
    const p = await detonate({ target: "provider:microsoft", durationHours: 24, env: {} });
    assert.ok(p.assumptions.includes(PROVIDER_RULES.baseline));
    assert.ok(!p.assumptions.some((a) => a.startsWith("Observed lags")), "a provider outage applies no lag");
    assert.equal(p.compare[0].rule, PROVIDER_RULES.best);
    // Three scenarios, but the three batches of domains were each asked once.
    assert.equal(p.calls.length, 3);
  } finally {
    globalThis.fetch = real;
  }
});

test("Every supplier and customer quote in the saved maps carries a mark", async () => {
  const { quoteChecks, quoteKey } = await import("../api/_lib/quotes.js");
  const { supplierQuotes } = await import("./reread_quotes.mjs");
  const { checks } = quoteChecks();
  const quotes = supplierQuotes();
  assert.ok(quotes.length > 0);
  for (const q of quotes) assert.match(checks[quoteKey(q.url, q.quote)]?.result || "", /^(re-read and matched|not found|page not readable|read again by the same reader)$/);
});

test("A reader that also found a quote is no check on it", async () => {
  const { withRereads, quoteKey } = await import("../api/_lib/quotes.js");
  const { quoteCounts } = await import("../public/core.js");
  const url = "https://example.com/notice.pdf";
  const checked = { method: "Independent read by zk-docgraph (extraction)", matched: true, by: "zk-docgraph" };
  const graph = {
    calls: [{ id: "c1", miner: { slug: "zk-docgraph" } }, { id: "c2", miner: { slug: "other" } }],
    links: [],
    findings: [
      // The reader pulled a longer sentence from the notice, which holds the words another miner quoted.
      { kind: "effect", callId: "c1", evidence: [{ url, quote: "Some of its systems are impacted by the incident" }] },
      { kind: "effect", callId: "c2", evidence: [{ url, quote: "systems are impacted" }], verification: checked },
      { kind: "effect", callId: "c2", evidence: [{ url, quote: "no material impact" }], verification: checked },
    ],
  };
  const data = { reader: "txlens", readAt: "2026-12-27T00:00:00Z", checks: { [quoteKey(url, "systems are impacted")]: { result: "re-read and matched", by: "zk-docgraph" } } };
  const marked = withRereads(graph, data);
  assert.equal(marked.findings[1].evidence[0].reread.result, "read again by the same reader");
  assert.equal(marked.findings[1].verification.sameReader, true);
  assert.equal(marked.findings[2].verification.sameReader, undefined);
  assert.equal(quoteCounts(marked.findings).verifiedQuotes, 1);
});
