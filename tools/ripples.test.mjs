// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// "Could this reach you?" for your own situation: which recorded incidents touch what you rely on, the chain of
// reliance between origin and match, and the provider-switching queue estimate. Uses an incident and a person
// that appear nowhere in the baked fixtures.
import test from "node:test";
import assert from "node:assert/strict";
import { routesFor, traceLinks, pressure, rippleMap } from "../public/ripples.js";
import { situationMaps, readAnswer, combine } from "../api/_lib/situation.js";
import { INCIDENTS } from "../api/_lib/records.js";
import { Investigation } from "../api/_lib/cascade.js";
import { keyOf } from "../api/_lib/capabilities.js";
import { ringLayout } from "../public/layout.js";

// An unseen incident and an unseen person: nothing in these fixtures is baked into the app.
const g = {
  incidentId: "north-quay",
  origin: "north quay cold store",
  nodes: [
    { id: "north quay cold store", name: "North Quay cold store", kind: "organisation", depth: 0, status: "origin" },
    { id: "blue line trucking", name: "Blue Line Trucking", kind: "organisation", status: "confirmed" },
    { id: "port packaging depot", name: "Port Packaging Depot", kind: "organisation", status: "stated" },
    { id: "wharf flowers", name: "Wharf Flowers", kind: "organisation", status: "reported" },
    { id: "curtain call theatres", name: "Curtain Call Theatres", kind: "organisation", status: "possible" },
    { id: "encore programs printer", name: "Encore Programs Printer", kind: "organisation", status: "reported" },
    { id: "matinee mailing house", name: "Matinee Mailing House", kind: "organisation", status: "reported" },
    { id: "mystery carrier", name: "Mystery Carrier", kind: "organisation", status: "reported" },
    { id: "offshore bottler", name: "Offshore Bottler", kind: "organisation", status: "reported" },
    { id: "lone island dairy", name: "Lone Island Dairy", kind: "organisation", status: "reported" },
    { id: "island telco", name: "Island Telco", kind: "provider" },
    { id: "flower growers co-op", name: "Flower Growers Co-op", kind: "market" },
  ],
  links: [
    { id: "l1", from: "north quay cold store", to: "blue line trucking", kind: "dependency", status: "documented", relation: "haulage contract", evidence: [{ url: "https://blueline.example/report", quote: "North Quay is our largest cold store client" }], findingIds: ["f1"] },
    { id: "l2", from: "blue line trucking", to: "port packaging depot", kind: "dependency", status: "documented", relation: "runs the depot shuttle", evidence: [] },
    // A second branch through the florist, then back to the depot: a cycle that must not loop forever.
    { id: "l3", from: "north quay cold store", to: "wharf flowers", kind: "effect", status: "reported", relation: "cold rooms failed", evidence: [{ url: "https://wharf.example/note", quote: "we lost the cold room" }] },
    { id: "l4", from: "wharf flowers", to: "port packaging depot", kind: "dependency", status: "documented", relation: "depot packs stems" },
    // More hops past the depot, beyond the old three-step reading habit.
    { id: "l5", from: "port packaging depot", to: "curtain call theatres", kind: "dependency", status: "stated", relation: "delivers programs and bouquets" },
    { id: "l6", from: "curtain call theatres", to: "wharf flowers", kind: "demand", status: "stated", relation: "orders foyer flowers" },
    // A plain chain out to five hops, no shortcuts.
    { id: "l12", from: "curtain call theatres", to: "encore programs printer", kind: "dependency", status: "documented", relation: "prints every program" },
    { id: "l13", from: "encore programs printer", to: "matinee mailing house", kind: "dependency", status: "documented", relation: "posts tickets and brochures" },
    // Links that do not carry a consequence.
    { id: "l7", from: "island telco", to: "north quay cold store", kind: "infrastructure", status: "documented", relation: "provides connectivity" },
    { id: "l8", from: "flower growers co-op", to: "wharf flowers", kind: "market", status: "estimated", relation: "member prices" },
    // A link whose only backing check failed: it must not carry a consequence.
    { id: "l10", from: "north quay cold store", to: "mystery carrier", kind: "dependency", status: "reported", relation: "said to haul", findingIds: ["f2"] },
    // A link pointing at a name that is not on the map at all.
    { id: "l11", from: "wharf flowers", to: "nowhere co", kind: "dependency", status: "reported", relation: "names a supplier off the map" },
    // Unconnected: no path from the origin reaches the dairy.
    { id: "l9", from: "offshore bottler", to: "lone island dairy", kind: "dependency", status: "documented", relation: "bottles for" },
  ],
  findings: [
    { id: "f1", kind: "dependency", statement: "Blue Line hauls for North Quay.", verification: { method: "Annual report", status: "open" } },
    { id: "f2", kind: "dependency", statement: "Mystery Carrier hauls for North Quay.", verification: { method: "Site check", failed: true } },
  ],
};

const situation = {
  about: "I dispatch cut flowers to theatres",
  heard: [{ miner: "First", usable: true }, { miner: "Second", usable: true }],
  needs: [
    {
      kind: "cold-logistics",
      label: "Cold logistics",
      names: [
        {
          name: "Blue Line Trucking",
          by: ["First", "Second"],
          record: [
            { incidentId: "north-quay", origin: "North Quay cold store", node: "blue line trucking", standing: "affected", says: "haulage client of the cold store", start: "2026-09-14" },
            { incidentId: "north-quay", origin: "North Quay cold store", node: "blue line trucking", standing: "affected", says: "duplicate read", start: "2026-09-14" },
            { incidentId: "other-incident", origin: "Harbour bakehouse", node: "blue line trucking", standing: "possible", says: "possible link only", start: null },
          ],
        },
        { name: "Nowhere Transit", by: ["First"], record: [] },
      ],
      agreed: true,
      said: [
        { miner: "First", what: "a refrigerated courier", behind: "cut flowers wilt", ifLost: "deliveries fail" },
        { miner: "Second", what: "a refrigerated courier", behind: "cold chain", ifLost: "deliveries fail" },
      ],
      alike: [
        { incidentId: "north-quay", origin: "North Quay cold store", start: "2026-09-14" },
        { incidentId: "north-quay", origin: "North Quay cold store", start: "2026-09-14" },
      ],
    },
  ],
  serves: [
    {
      kind: "florist",
      label: "Theatres you supply",
      names: [{ name: "Curtain Call Theatres", by: ["Second"], record: [{ incidentId: "north-quay", origin: "North Quay cold store", node: "curtain call theatres", standing: "possible", says: "gets depot deliveries", start: "2026-09-14" }] }],
      said: [{ miner: "Second", what: "theatre foyers", behind: "weekly displays" }],
      alike: [],
    },
  ],
};

test("routesFor lists every record and industry link, deduped, selected incident first", () => {
  const routes = routesFor(situation, "north-quay");
  const named = routes.filter((x) => x.mode === "named");
  const industry = routes.filter((x) => x.mode === "industry");
  // Three named routes: the trucking firm (its duplicate record collapses), the theatre, and the firm again on a
  // second incident; the two entries on the selected incident come first.
  assert.equal(named.length, 3);
  assert.equal(named[0].incidentId, "north-quay");
  assert.equal(named[0].node, "blue line trucking");
  assert.equal(named[0].standing, "affected");
  assert.equal(named[1].incidentId, "north-quay");
  assert.equal(named[1].name, "Curtain Call Theatres");
  assert.equal(named[1].standing, "possible"); // possible is never upgraded
  assert.equal(named[2].incidentId, "other-incident");
  assert.equal(industry.length, 1);
  assert.equal(industry[0].mode, "industry");
  assert.equal(industry[0].need.kind, "cold-logistics");
  // The other incident stays reachable, after the selected one.
  assert.ok(routes.some((x) => x.incidentId === "other-incident"));
});

test("routesFor keeps an entry for the current incident even without the selected one", () => {
  const routes = routesFor(situation, "other-incident");
  assert.equal(routes[0].incidentId, "other-incident");
});

test("traceLinks keeps every branch that reaches the target, including a cycle", () => {
  const trace = traceLinks(g, "port packaging depot");
  assert.ok(trace);
  assert.equal(trace.origin.id, "north quay cold store");
  const ids = trace.links.map((l) => l.id);
  // Every consequence link that can reach the depot survives, the cycle's back-edge included; only the
  // infrastructure, market and unconnected links stay out.
  assert.deepEqual(ids, ["l1", "l3", "l2", "l4", "l5", "l6"]);
  assert.equal(trace.links.length, new Set(ids).size);
  const depot = trace.nodes.find((n) => n.id === "port packaging depot");
  assert.equal(depot.distance, 2);
});

test("traceLinks reaches beyond four hops and the target equals the origin gives no links", () => {
  const trace = traceLinks(g, "curtain call theatres");
  assert.ok(trace);
  assert.deepEqual(trace.links.map((l) => l.id), ["l1", "l3", "l2", "l4", "l5", "l6"]);
  const theatre = trace.nodes.find((n) => n.id === "curtain call theatres");
  assert.equal(theatre.distance, 3);
  const atOrigin = traceLinks(g, "north quay cold store");
  assert.equal(atOrigin.links.length, 0);
  assert.equal(atOrigin.origin.id, "north quay cold store");
});

test("traceLinks reports true depth five hops out, on a chain with no shortcuts", () => {
  const trace = traceLinks(g, "matinee mailing house");
  assert.ok(trace);
  const mailing = trace.nodes.find((n) => n.id === "matinee mailing house");
  assert.equal(mailing.distance, 5);
  assert.deepEqual(trace.links.map((l) => l.id), ["l1", "l3", "l2", "l4", "l5", "l6", "l12", "l13"]);
});

test("traceLinks ignores infrastructure, market and unconnected links, and returns null off the graph", () => {
  assert.equal(traceLinks(g, "island telco"), null);
  assert.equal(traceLinks(g, "lone island dairy"), null);
  assert.equal(traceLinks(g, "not on the map"), null);
  const trace = traceLinks(g, "wharf flowers");
  assert.ok(!trace.links.some((l) => ["infrastructure", "market"].includes(l.kind)));
});

test("traceLinks drops a link whose only backing checks failed, and one crossing a missing node", () => {
  // The only path to Mystery Carrier is the failed l10, so it is unreachable.
  assert.equal(traceLinks(g, "mystery carrier"), null);
  // l11 points off the map: it is ignored, never kept.
  for (const target of ["wharf flowers", "port packaging depot", "curtain call theatres"]) {
    const trace = traceLinks(g, target);
    assert.ok(!trace.links.some((l) => l.id === "l10" || l.id === "l11"), target);
  }
});

test("traceLinks does not mutate the graph", () => {
  const before = JSON.stringify(g);
  traceLinks(g, "curtain call theatres");
  assert.equal(JSON.stringify(g), before);
});

test("pressure quantifies the example: spare 20, queue 45, clear 3 days, cost 12", () => {
  const x = pressure({ normal: 80, capacity: 100, extra: 35, own: 8, price: 0.5 }, 3);
  assert.equal(x.spare, 20);
  assert.equal(x.queue, 45);
  assert.equal(x.clear, 3);
  assert.equal(x.cost, 12);
});

test("pressure when the spare capacity covers the switch", () => {
  const x = pressure({ normal: 80, capacity: 100, extra: 20 }, 3);
  assert.equal(x.queue, 0);
  assert.equal(x.clear, 0);
  assert.equal(x.cost, null);
});

test("pressure at full utilisation has no clearing promise", () => {
  const x = pressure({ normal: 100, capacity: 100, extra: 10 }, 3);
  assert.equal(x.spare, 0);
  assert.equal(x.queue, 30);
  assert.equal(x.clear, null);
});

test("pressure leaves blank, invalid and extreme figures unknown", () => {
  assert.equal(pressure({ normal: "", capacity: 100, extra: 35 }, 3).queue, null);
  assert.equal(pressure({ normal: 80, capacity: 100, extra: -5 }, 3).queue, null);
  assert.equal(pressure({ normal: 80, capacity: 0, extra: 5 }, 3).queue, null);
  assert.equal(pressure({ normal: 120, capacity: 100, extra: 5 }, 3).queue, null);
  assert.equal(pressure({ normal: 80, capacity: 100, extra: 35 }, 0).queue, 0);
  assert.equal(pressure({ normal: 80, capacity: 100, extra: 2.5 }, 3).queue, null);
  assert.equal(pressure({ normal: 80, capacity: 100, extra: 35 }, 400).queue, null);
  assert.equal(pressure({ normal: 2e9, capacity: 100, extra: 35 }, 3).queue, null);
  // An optional pair half-typed never hides the queue estimate.
  const half = pressure({ normal: 80, capacity: 100, extra: 35, own: 8 }, 3);
  assert.equal(half.queue, 45);
  assert.equal(half.cost, null);
  // Your own units cannot exceed the provider's whole usual day.
  assert.equal(pressure({ normal: 80, capacity: 100, extra: 35, own: 90, price: 0.5 }, 3).cost, null);
  // Money rounds to cents.
  assert.equal(pressure({ normal: 10, capacity: 10, extra: 0, own: 3, price: 0.34 }, 1).cost, 1.02);
  // A price that is not readable in whole cents drops only the cost.
  const odd = pressure({ normal: 80, capacity: 100, extra: 35, own: 8, price: 0.333 }, 3);
  assert.equal(odd.cost, null);
  assert.equal(odd.queue, 45);
  // Huge figures never produce an unsafe money total.
  assert.equal(pressure({ normal: 1e9, capacity: 1e9, extra: 35, own: 1e9, price: 99999999.99 }, 365).cost, null);
});

test("rippleMap for a named route traces the saved path then asks about the switch", () => {
  const route = routesFor(situation, "north-quay")[0];
  const model = rippleMap(situation, route, g, { normal: 80, capacity: 100, extra: 35 }, 3);
  assert.ok(model);
  assert.equal(model.mine, true);
  assert.match(model.incidentId, /^ripple:/);
  assert.equal(model.nodes[0].depth, 0);
  // The saved path ends at the trucking firm; what follows is modelled, not recorded.
  const names = model.nodes.map((n) => n.name);
  assert.ok(names.includes("Blue Line Trucking"));
  assert.ok(names.some((n) => /cold logistics/i.test(n)));
  assert.ok(names.some((n) => /queue/i.test(n)));
  assert.ok(names.includes("You"));
  assert.ok(names.includes("Theatres you supply"));
  // Every id distinct, no invented coordinates anywhere, and no link dangles off the node list.
  assert.equal(new Set(model.nodes.map((n) => n.id)).size, model.nodes.length);
  assert.equal(new Set(model.links.map((l) => l.id)).size, model.links.length);
  assert.ok(model.nodes.every((n) => n.place == null));
  const onMap = (l) => model.nodes.some((n) => n.id === l.from) && model.nodes.some((n) => n.id === l.to);
  assert.ok(model.links.every(onMap));
  assert.equal(model.nodes.find((n) => n.depth === 0).id, "rip:origin");
  // Every schematic node is laid out under the forced exposure, however faint its standing.
  assert.equal(ringLayout(model, { exposure: true }).size, model.nodes.length);
  // The queue estimate rides on the schematic label and the case's days.
  const queueNode = model.nodes.find((n) => /queue/i.test(n.name));
  assert.match(queueNode.name, /45/);
  assert.match(queueNode.name, /3 days/);
});

test("rippleMap with a covered switch shows no queue and no knock-on", () => {
  const route = routesFor(situation, "north-quay")[0];
  const model = rippleMap(situation, route, g, { normal: 80, capacity: 100, extra: 10 }, 3);
  assert.ok(!model.nodes.some((n) => /queue/i.test(n.name)));
  assert.ok(!model.nodes.some((n) => n.id === "you" && n.standing !== "possible"));
});

test("rippleMap for an industry route starts at the incident, not an invented link", () => {
  const route = routesFor(situation, "north-quay").find((x) => x.mode === "industry");
  const model = rippleMap(situation, route, g, { normal: 80, capacity: 100, extra: 35 }, 3);
  assert.ok(model);
  assert.equal(model.nodes.length, new Set(model.nodes.map((n) => n.id)).size);
  assert.ok(!model.links.some((l) => l.to === "port packaging depot" || l.from === "port packaging depot"));
});

test("rippleMap when the match is the origin itself keeps every link on the map", () => {
  const route = { incidentId: "north-quay", origin: "North Quay cold store", node: "north quay cold store", name: "North Quay cold store", need: situation.needs[0], mode: "named" };
  const model = rippleMap(situation, route, g, { normal: 80, capacity: 100, extra: 35 }, 3);
  assert.ok(model);
  assert.equal(model.nodes.find((n) => n.depth === 0).id, "rip:origin");
  assert.ok(model.links.every((l) => model.nodes.some((n) => n.id === l.from) && model.nodes.some((n) => n.id === l.to)));
  assert.equal(ringLayout(model, { exposure: true }).size, model.nodes.length);
});

test("rippleMap leaves the queue unknown on days it cannot read", () => {
  const route = routesFor(situation, "north-quay")[0];
  for (const days of ["", -1, 2.5]) {
    const model = rippleMap(situation, route, g, { normal: 80, capacity: 100, extra: 35 }, days);
    assert.ok(model.nodes.some((n) => /not enough figures/i.test(n.name)), String(days));
  }
});

test("rippleMap returns null when the route has no path on that map", () => {
  const route = routesFor(situation, "north-quay").find((x) => x.name === "Curtain Call Theatres");
  assert.equal(rippleMap(situation, route, { ...g, nodes: [], links: [] }, {}, 3), null);
});

test("situationMaps merges stored graphs, skips candidates not investigated, survives a missing map", async () => {
  const fresh = {
    incidentId: "new-solar",
    origin: "solar array",
    nodes: [{ id: "solar array", name: "Solar Array", kind: "organisation", depth: 0, status: "origin" }],
    links: [],
    findings: [],
    generatedAt: "2026-12-01T00:00:00Z",
  };
  const store = { "new-solar": fresh };
  const discovered = async () => [
    { id: "new-solar", status: "investigated" },
    { id: "still-probing", status: "probing" },
  ];
  const read = async (id) => {
    if (id === INCIDENTS[0].id) throw new Error("gone"); // one baked map that cannot be read
    return store[id] || { ...fresh, incidentId: id, seed: { name: id } };
  };
  const { maps, missed, total } = await situationMaps(read, discovered);
  assert.ok(total > 1);
  assert.equal(missed, 1); // the unreadable map is counted, not fatal
  assert.ok(maps.some((m) => m.incidentId === "new-solar"));
  assert.ok(!maps.some((m) => m.incidentId === "still-probing"));
});

// A documented path past the old six-step wall: the next questions still queue, deduped and only for linked names.
function deepInvestigation(limits = {}) {
  const inv = new Investigation({ id: "t-deep", name: "Alpha Co", display: "Alpha Co", start: "2026-01-01" }, { limits: { placeLookups: 0, budgetMs: 60_000, ...limits }, env: {}, directory: () => true });
  inv.call = async () => ({
    ok: true,
    provenance: { id: "call-1" },
    data: {
      result: {
        relies_on_it: [
          { organisation: "End Co", order: 2, path: [stepRow("Deep Co", "Mid One"), stepRow("Mid One", "Mid Two"), stepRow("Mid Two", "End Co")] },
          { organisation: "Ghost Co", order: 2, path: [] },
        ],
      },
    },
  });
  inv.place = async () => {};
  const chain = ["Alpha Co", "N1 Co", "N2 Co", "N3 Co", "N4 Co", "N5 Co", "N6 Co", "Deep Co"].map((name) => ({ id: keyOf(name), name }));
  for (const n of chain) inv.node({ ...n, kind: "organisation", status: "documented" });
  for (let i = 0; i < chain.length - 1; i++) inv.link({ from: chain[i].id, to: chain[i + 1].id, kind: "dependency", status: "documented", relation: "supplies" });
  // End Co already sits on the graph, connected at hop eight.
  inv.node({ id: keyOf("End Co"), name: "End Co", kind: "organisation", status: "documented" });
  inv.link({ from: keyOf("Deep Co"), to: keyOf("End Co"), kind: "effect", status: "documented", relation: "reported delay" });
  return inv;
}
const stepRow = (supplier, customer) => ({
  supplier,
  customer,
  supplies: "packing",
  service: "packing",
  quote: `${customer} relies on ${supplier}`,
  source_url: `https://${supplier.split(" ")[0]}.example/annual-report.pdf`,
  source_type: "annual report",
  document_date: "2026-01-02",
  checked: "2026-01-03",
  status: "current",
});
const ask = { id: "q0", capability: "dependencies", about: keyOf("Deep Co"), payload: { organisation: "Deep Co", depth: 2 }, depth: 7, reason: "test" };

test("dependencies past six hops still queues disclosures and the frontier, deduped", async () => {
  const inv = deepInvestigation();
  await inv.dependencies(ask);
  const disclosures = inv.questions.filter((x) => x.capability === "disclosures");
  assert.ok(disclosures.some((x) => x.payload.entity === "Mid One"));
  const onward = inv.questions.filter((x) => x.capability === "dependencies" && x.payload.organisation === "End Co");
  assert.equal(onward.length, 1);
  assert.match(onward[0].reason, /edge of the returned links/);
  // Ghost Co is on no link, so it is not followed.
  assert.ok(!inv.questions.some((x) => x.payload.organisation === "Ghost Co"));
  // The same answer again adds nothing.
  await inv.dependencies({ ...ask, id: "q9" });
  assert.equal(inv.questions.filter((x) => x.capability === "dependencies" && x.payload.organisation === "End Co").length, 1);
});

test("an explicit maxDepth still stops the frontier and followAffected", async () => {
  const inv = deepInvestigation({ maxDepth: 5 });
  await inv.dependencies(ask);
  assert.ok(!inv.questions.some((x) => x.capability === "dependencies" && x.payload.organisation === "End Co"));
  inv.followAffected(keyOf("Deep Co"), "Deep Co", ask, "test");
  assert.ok(!inv.questions.some((x) => x.payload.organisation === "Deep Co" && x.capability === "dependencies"));
  const open = deepInvestigation();
  open.followAffected(keyOf("Deep Co"), "Deep Co", ask, "test");
  assert.ok(open.questions.some((x) => x.payload.organisation === "Deep Co" && x.capability === "dependencies"));
});

// A person-first match through the real answer parser and combiner: an invented WA festival ticket printer whose
// courier is named by the miners and by the person themselves.
const festGraph = {
  incidentId: "harbour-freight",
  origin: "harbour freight depot",
  seed: { name: "Harbour Freight Depot", sector: "Logistics", start: "2026-11-01" },
  nodes: [
    { id: "harbour freight depot", name: "Harbour Freight Depot", kind: "organisation", depth: 0, status: "origin", industry: "Logistics" },
    { id: "harbour freight sorting", name: "Harbour Freight Sorting", kind: "organisation", depth: 1, status: "consequence" },
  ],
  links: [{ id: "hf1", from: "harbour freight depot", to: "harbour freight sorting", kind: "effect", status: "confirmed", relation: "sorting halted" }],
  findings: [],
};
const festAnswer = (couriers = ["Orchid Courier"]) => readAnswer({
  answer: JSON.stringify({
    needs: [{ kind: "transport", what: "parcel deliveries", who: couriers, behind: "warehouse sorting", if_lost: "orders stop" }],
    serves: [{ kind: "customers", what: "festival attendees", behind: "ticket packs" }],
  }),
});
const festSituation = (about, couriers) => ({
  about,
  answers: [],
  ...combine([{ miner: "First", read: festAnswer(couriers) }, { miner: "Second", read: festAnswer(couriers) }], [festGraph]),
});

test("an industry what-if names the provider the person themselves mentioned", () => {
  const r = festSituation("I print festival tickets in WA and ship them with Orchid Courier");
  const need = r.needs.find((n) => n.kind === "transport");
  const route = routesFor(r, "harbour-freight").find((x) => x.mode === "industry" && x.need === need);
  assert.ok(route, "no industry route for transport");
  const model = rippleMap(r, route, festGraph, { normal: 80, capacity: 100, extra: 35 }, 3);
  // The mentioned carrier personalises the alternative — without claiming the person is its customer.
  assert.ok(model.nodes.some((n) => /Could Orchid Courier take extra orders/i.test(n.name)));
  // The recorded incident is never marked as having reached anyone in the simulation.
  assert.ok(!model.nodes.some((n) => n.standing === "affected" || n.standing === "consequence"));
  assert.ok(model.nodes.some((n) => /45/.test(n.name)), "waiting queue rendered");
  assert.ok(model.links.some((l) => /festival attendees/i.test(l.relation)), "customers of the person appear");
});

test("the carrier stays anonymous when the person did not name it, or named two", () => {
  const unnamed = festSituation("I print festival tickets in WA");
  const need = unnamed.needs.find((n) => n.kind === "transport");
  const route = { incidentId: "harbour-freight", origin: "Harbour Freight Depot", need, mode: "industry" };
  const a = rippleMap(unnamed, route, festGraph, { normal: 80, capacity: 100, extra: 35 }, 3);
  assert.ok(!a.nodes.some((n) => /Orchid Courier/i.test(n.name)), "suggested name is not imputed to the person");
  // Two suggested carriers mentioned in the text: no single winner, generic wording.
  const r2 = festSituation("I ship with Orchid Courier and Southern Haulage", ["Orchid Courier", "Southern Haulage"]);
  const need2 = r2.needs.find((n) => n.kind === "transport");
  const b = rippleMap(r2, { ...route, need: need2 }, festGraph, { normal: 80, capacity: 100, extra: 35 }, 3);
  assert.ok(b.nodes.some((n) => /Your alternative for transport/i.test(n.name)));
});
