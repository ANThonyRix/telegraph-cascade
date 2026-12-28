// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// What a map may claim: who was affected, which amounts are losses so far, whose share price is shown, one entry per
// company. Offline: no miner is asked.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { applyStanding, beneficiary, conditional, marketGroups, mergeTwins, settle } from "../public/core.js";
import { amounts, furtherAmounts, weeklyLoss } from "../public/steps.js";
import { latest, snapshot } from "../api/_lib/store.js";

const origin = { id: "org:shop", kind: "organisation", name: "Shop", depth: 0, status: "origin", money: [] };
const org = (name, extra = {}) => ({ id: "org:" + name.toLowerCase(), kind: "organisation", name, status: "estimated", money: [], tags: [], ...extra });
const link = (from, to, kind = "demand", extra = {}) => ({ id: `${from}>${to}`, from, to, kind, status: "estimated", evidence: [], findingIds: [], ...extra });
const effect = (id, subject, status = "stated") => ({ id, key: id, kind: "effect", subject, object: "org:shop", status });
const standing = (node, findings) => applyStanding({ nodes: [origin, node], links: [link("org:shop", node.id)], findings }).nodes[1].standing;
const money = (measure, sign = -1) => ({ low: 5, high: 5, sign, measure });

test("A company only named as where shoppers may go is a possible beneficiary, not affected", () => {
  const named = org("Grocer", { tags: ["possible beneficiary"] });
  assert.equal(standing(named, [effect("f1", named.id)]), "possible");
  // A published figure, or the company's own confirmation, counts it.
  assert.equal(standing({ ...named, money: [money("extra sales", 1)] }, [effect("f1", named.id)]), "consequence");
  assert.equal(standing(named, [effect("f1", named.id, "confirmed")]), "consequence");
  // A company not named as a beneficiary counts on a stated effect, as before.
  assert.equal(standing(org("Supplier"), [effect("f1", "org:supplier")]), "consequence");
});

test("An amount that applies only if something happens is not a loss so far", () => {
  const later = money("Possible loss for the fiscal year if the disruption lasts to the end of January 2027");
  for (const measure of ["sales impact", "Sales lost per week", "earnings (EBIT) impact", "Extra supermarket sales, 8 to 22 December"]) assert.equal(conditional(money(measure)), false, measure);
  assert.equal(conditional(later), true);
  const g = { nodes: [{ ...origin, money: [money("sales impact"), money("Sales lost per week"), later] }] };
  assert.deepEqual(amounts(g, -1).map((x) => x.m.measure), ["sales impact", "Sales lost per week"]);
  assert.deepEqual(furtherAmounts(g).map((x) => x.m), [later]);
  assert.equal(weeklyLoss(g).m.measure, "Sales lost per week");
});

test("Share prices with nothing linking them to the hack are set apart", () => {
  const owners = [origin, org("Hit", { standing: "consequence" }), org("Winner", { standing: "possible", tags: ["possible beneficiary"] }), org("Bystander", { standing: "possible" })];
  const nodes = [...owners, ...owners.map((o) => ({ id: "mkt:" + o.id.slice(4), kind: "market", market: {} }))];
  const { shown, aside } = marketGroups({ nodes, links: owners.map((o) => link(o.id, "mkt:" + o.id.slice(4), "market")) });
  assert.deepEqual(shown.map((n) => n.id), ["mkt:shop", "mkt:hit", "mkt:winner"]);
  assert.deepEqual(aside.map((n) => n.id), ["mkt:bystander"]);
});

test("One company named two ways is one entry, with everything about it", () => {
  const nodes = [origin, org("Drakes", { tags: ["possible beneficiary"] }), org("Drakes Supermarkets", { status: "documented", domain: "drakes.example" }), org("Metcash"), org("Ritchies Stores")];
  const graph = {
    nodes,
    links: [link("org:shop", "org:drakes"), link("org:metcash", "org:drakes supermarkets", "dependency"), link("org:metcash", "org:drakes", "dependency"), link("org:drakes", "org:drakes supermarkets", "dependency")],
    findings: [{ id: "f1", key: "f1", kind: "dependency", subject: "org:drakes supermarkets", object: "org:metcash", status: "documented" }],
    questions: [{ id: "q1", about: "org:drakes supermarkets" }],
  };
  const g = mergeTwins(graph);
  assert.deepEqual(g.nodes.map((n) => n.name), ["Shop", "Drakes", "Metcash", "Ritchies Stores"]);
  assert.deepEqual(g.links.map((l) => `${l.from}>${l.to}`), ["org:shop>org:drakes", "org:metcash>org:drakes"]);
  assert.deepEqual([g.findings[0].subject, g.questions[0].about, g.nodes[1].domain], ["org:drakes", "org:drakes", "drakes.example"]);
  assert.equal(g.nodes.filter(beneficiary).length, 1);
  assert.equal(mergeTwins(g), g, "nothing left to join");
});

test("Every saved map already follows the rules, and is read under them", async () => {
  for (const file of readdirSync(new URL("../public/data/cascades/", import.meta.url)).filter((f) => f.endsWith(".json") && f !== "index.json")) {
    const id = file.replace(/\.json$/, "");
    const saved = snapshot(id);
    const again = settle(saved);
    assert.deepEqual(again.nodes, saved.nodes, id);
    for (const n of saved.nodes.filter((n) => n.standing === "consequence" && n.depth > 0 && beneficiary(n)))
      assert.ok((n.money || []).some((m) => m.low != null) || saved.findings.some((f) => f.subject === n.id && f.status === "confirmed"), `${id}: ${n.name} is counted on being named`);
    const read = await latest(id);
    assert.equal(read.stats.affected, saved.stats.affected, id);
  }
});
