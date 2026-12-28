// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// Suppliers and customers named in an organisation's own documents: shown as possible exposure, never as affected.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { withCompanyLinks } from "../api/_lib/company-links.js";
import { projectAsOf } from "../public/core.js";
import { latest } from "../api/_lib/store.js";

const data = JSON.parse(fs.readFileSync(new URL("../api/_lib/company-links.json", import.meta.url), "utf8"));
const bare = (id, name) => ({
  incidentId: id,
  origin: "org:x",
  nodes: [{ id: "org:x", name, kind: "organisation", status: "origin", depth: 0, open: [`No documented supplier or customer links for ${name} yet.`, "Another question"] }],
  links: [],
  findings: [],
  questions: [],
  calls: [],
  stats: {},
});
const PPS = "au-pps-2026-12-24";
const AFG = "au-afg-2026-12-23";
const NAB = "au-nab-settlement";
const BUNNINGS = "au-bunnings-trade";

test("every link carries its quote, a dated official page and who published it", () => {
  for (const [id, m] of Object.entries(data.maps))
    for (const l of m.links) {
      assert.ok(l.quote.length > 20 && l.publisher && l.relation && l.note, `${id}: ${l.name}`);
      assert.match(l.url, /^https:\/\/(announcements\.asx\.com\.au|afgonline\.com\.au|afghomeloans\.com\.au|www\.nab\.com\.au|www\.mrisoftware\.com|www\.uber\.com|galaxy\.maropost\.com|www\.myob\.com)\//);
      assert.match(l.publishedAt, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(["supplier", "customer"].includes(l.role));
    }
});

test("they are possible exposure: none is affected, given an order or counted in a loss", () => {
  for (const id of [PPS, AFG, NAB, BUNNINGS]) {
    const g = withCompanyLinks(bare(id, "Origin"));
    const others = g.nodes.filter((n) => n.depth !== 0);
    assert.equal(others.length, data.maps[id].links.length);
    assert.ok(others.every((n) => n.standing === "possible" && n.depth === null && n.linkSteps === 1 && !n.money.length));
    assert.equal(g.stats.affected, 0);
    assert.equal(g.stats.possible, others.length);
    assert.equal(g.stats.verifiedQuotes, 0, "our own reading is not a provider's check");
    assert.ok(g.findings.every((f) => g.questions.some((q) => q.id === f.questionId)));
    assert.deepEqual(g.nodes[0].open, ["Another question"]);
  }
});

test("Praemium: AWS hosted the data, and no customer is said to use Powerwrap", () => {
  const links = data.maps[PPS].links;
  assert.equal(links[0].name, "Amazon Web Services");
  assert.match(links[0].note, /No source says Amazon Web Services itself was hacked/);
  const customers = links.filter((l) => l.role === "customer");
  assert.equal(customers.length, 6);
  for (const l of customers) assert.match(l.relation, /not known to use Powerwrap/);
});

test("AFG: a loan or an insurance product is not shown as exposure, and the NAB hack is not tied to this one", () => {
  const names = data.maps[AFG].links.map((l) => l.name);
  assert.equal(names[0], "Brokers outside AFG");
  for (const n of ["National Australia Bank", "ANZ", "AIA", "Allianz"]) assert.ok(!names.includes(n), n);
});

test("NAB and Bunnings: only those that rely on what was hit, and each says no source reports an effect", async () => {
  const names = (id) => data.maps[id].links.map((l) => l.name);
  assert.deepEqual(names(NAB), ["Urbanise", "MRI Software", "NSW Government"]);
  assert.deepEqual(names(BUNNINGS), ["Uber", "Maropost", "MYOB"]);
  for (const id of [NAB, BUNNINGS]) for (const l of data.maps[id].links) assert.match(l.note, /[Nn]o source says/);
  // Bunnings named the systems that were accessed, and PowerPass is not among them.
  assert.match(data.maps[BUNNINGS].links.find((l) => l.name === "MYOB").note, /has not named PowerPass/);
  for (const id of [NAB, BUNNINGS]) {
    const g = await latest(id);
    assert.equal(g.questions.find((q) => q.id === "q-documents").text, data.maps[id].question);
    for (const n of names(id)) assert.equal(g.nodes.find((x) => x.name === n)?.standing, "possible", n);
  }
});

test("a page that breaks off with an ellipsis was read in part, so its missing words are not called absent", async () => {
  const { judge, NOT_FOUND, UNREADABLE } = await import("../api/_lib/quotes.js");
  const page = "Words from the opening of a help article. ".repeat(8);
  assert.equal(judge({ text: page + "If you do not already have a…" }, "orders downloaded to Neto").result, UNREADABLE);
  assert.equal(judge({ text: page }, "orders downloaded to Neto").result, NOT_FOUND);
});

test("adding twice changes nothing, other maps are untouched, and a link already found is kept", () => {
  const once = withCompanyLinks(bare(PPS, "Praemium"));
  assert.equal(withCompanyLinks(once), once);
  const other = bare("au-woolworths-dc", "Woolworths");
  assert.equal(withCompanyLinks(other), other);

  const found = bare(PPS, "Praemium");
  found.nodes.push({ id: "org:jbwere", name: "JBWere", kind: "organisation", status: "confirmed", depth: 1 });
  found.links.push({ id: "l_1", from: "org:x", to: "org:jbwere", kind: "effect", relation: "Reported a delay", status: "confirmed", evidence: [], findingIds: ["f1"] });
  found.findings.push({ id: "f1", kind: "effect", subject: "org:jbwere", object: "org:x", status: "confirmed", evidence: [] });
  const g = withCompanyLinks(found);
  assert.equal(g.nodes.filter((n) => n.id === "org:jbwere").length, 1);
  assert.equal(g.nodes.find((n) => n.id === "org:jbwere").standing, "consequence");
  const pair = g.links.filter((l) => l.to === "org:jbwere");
  assert.equal(pair.length, 1);
  assert.equal(pair[0].relation, "Reported a delay");
  assert.equal(pair[0].findingIds.length, 2);
});

test("a saved map gets them when read, and replay shows each from its document's date", async () => {
  const g = await latest(PPS);
  assert.equal(g.nodes.filter((n) => n.standing === "possible").length, 7);
  const early = projectAsOf(g, "2025-12-31").nodes.map((n) => n.name);
  assert.ok(early.includes("Morgans") && !early.includes("Bell Potter"));
});
