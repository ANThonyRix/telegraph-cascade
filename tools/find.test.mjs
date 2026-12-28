// SPDX-License-Identifier: Apache-2.0
// Plain-language search, checked against the saved maps.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { find, examples, topicOf } from "../public/find.js";

const dir = "public/data/cascades/";
const maps = fs.readdirSync(dir).filter((f) => f !== "index.json").map((f) => JSON.parse(fs.readFileSync(dir + f, "utf8")));
const incidents = maps.map((g) => ({ id: g.incidentId, organisation: g.seed.name, title: "" }));
const ask = (q, openId = "au-woolworths-dc") => find(q, { maps, incidents, openId });

for (const [q, route, id] of [
  ["who was affected by the woolworths hack?", "affected", "au-woolworths-dc"],
  ["How much did the Yotpo breach cost", "money", "au-yotpo-retail"],
  ["what should i watch next after the bunnings hack", "providers", "au-bunnings-trade"],
  ["when did the Australia Post thing happen", "replay", "au-auspost-edi"],
  ["how much money was lost?", "money", "au-woolworths-dc"],
  ["who was hit", "affected", "au-woolworths-dc"],
  ["could a hack reach my business", "footprint", "au-woolworths-dc"],
  ["I sell strawberries at a roadside stand", "footprint", "au-woolworths-dc"],
  ["what happens if Telstra goes down", "detonate", "au-woolworths-dc"],
  ["show me the latest hacks", "live", "au-woolworths-dc"],
  ["are your forecasts accurate", "calibration", "au-woolworths-dc"],
])
  test(`"${q}" opens ${route}`, () => {
    const top = ask(q)[0];
    assert.ok(top, "no result");
    assert.deepEqual([top.route, top.id], [route, id]);
  });

test("a name alone opens that company, in the hack on screen first", () => {
  const top = ask("Coles")[0];
  assert.equal(top.label, "Coles");
  assert.equal(top.id, "au-woolworths-dc");
  assert.ok(top.node);
});
test("a company in another hack is found without opening that hack", () => {
  const top = ask("kmart")[0];
  assert.equal(top.id, "au-yotpo-retail");
});
test("an industry in everyday words finds its companies", () => {
  const xs = ask("which banks were affected");
  assert.ok(xs.filter((x) => /Banks/.test(x.hint)).length >= 2);
});
test("a half-typed name is found", () => assert.equal(ask("wool")[0].id, "au-woolworths-dc"));
test("something the maps do not hold gives no result", () => {
  assert.deepEqual(ask("zzyzx plumbing"), []);
  assert.deepEqual(ask(""), []);
  assert.equal(topicOf("zzyzx"), null);
});
test("every result names a node or hack that exists", () => {
  for (const q of ["coles", "banks", "retail", "telstra", "who was affected by nab"])
    for (const x of ask(q)) {
      const g = maps.find((m) => m.incidentId === x.id);
      assert.ok(g);
      if (x.node) assert.ok(g.nodes.some((n) => n.id === x.node));
    }
});
test("every example leads somewhere, whatever hack is open", () => {
  for (const { id } of incidents) for (const q of examples(incidents, id)) assert.ok(ask(q, id).length, q);
});

test("a first-person description becomes a personal check, even naming a known incident", () => {
  for (const q of ["I run a bakery in Cairns", "I'm a florist supplying theatres", "We use couriers for our deliveries", "Our shop depends on card payments", "My cafe sells breakfast"]) {
    const top = ask(q)[0];
    assert.equal(top.route, "footprint", q);
    assert.equal(top.label, "Check how this could affect me");
    assert.equal(top.description, q);
  }
  // Naming a real incident inside a first-person sentence still lands on the personal check, not the incident page.
  const named = ask("I bank with National Australia Bank for payroll")[0];
  assert.equal(named.route, "footprint");
  assert.equal(named.description, "I bank with National Australia Bank for payroll");
});
test("a normal informational question is never mistaken for a personal description", () => {
  for (const q of ["what should I watch next after the bunnings hack", "who was affected by the woolworths hack?"]) {
    const top = ask(q)[0];
    assert.notEqual(top.route, "footprint", q);
    assert.ok(!top.description, q);
  }
});

test("asked which banks were affected, the affected one comes first and nothing is added", () => {
  const xs = ask("which banks were affected", "au-auspost-edi");
  assert.match(xs[0].hint, /^Banks · where it began/);
  assert.equal(xs.note, undefined);
  assert.ok(xs.slice(1).every((x) => !/· (affected|where it began) ·/.test(x.hint) || x.id === xs[0].id));
});
test("where no bank was affected, that is said before any possible exposure", () => {
  const without = maps.filter((g) => g.incidentId !== "au-nab-settlement");
  const xs = find("which banks were affected", { maps: without, incidents: incidents.filter((i) => i.id !== "au-nab-settlement") });
  assert.match(xs.note, /Nothing on the saved maps says any company matching “banks” was affected/);
  assert.ok(xs.length && xs.every((x) => /possible exposure/.test(x.hint)));
  assert.equal(find("banks", { maps: without, incidents }).note, undefined, "only a question about being affected");
});
