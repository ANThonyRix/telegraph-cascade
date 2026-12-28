// SPDX-License-Identifier: Apache-2.0
// Detonate: a labelled simulation of a hypothetical disruption. Dependants come from evidence (documented links or
// public DNS read through Telegraph miners). Timing comes from what was observed in real cascades: how many days
// after the first notice each kind of dependant disclosed an effect. Scenarios change those assumptions, which
// are listed with every result. Nothing here is written back to the incident record or the forecast scores.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ask } from "./telegraph.js";
import { MINERS, readContracts, readDependencies, readOutage, readObligations, readPort, keyOf } from "./capabilities.js";
import { GRID_REGIONS, GRID_NAMES, statesIn, regionPlace, statePlace, OBSERVED_LOSS } from "./grid.js";
import { placeOf } from "./places.js";
import { stateOf } from "./cascade.js";
import { termsFor, NOTHING_OWED } from "./terms.js";

const DIR = path.join(process.cwd(), "public", "data", "cascades");
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);
const plain = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function loadCascades() {
  try {
    return readdirSync(DIR)
      .filter((f) => f.endsWith(".json") && f !== "index.json")
      .map((f) => JSON.parse(readFileSync(path.join(DIR, f), "utf8")));
  } catch {
    return [];
  }
}

/** Days from the first notice to each confirmed dependant's first disclosure, by relationship. */
export function referenceLags(cascades = loadCascades()) {
  const rows = [];
  for (const g of cascades) {
    const start = g.seed?.start;
    if (!start) continue;
    for (const n of g.nodes) {
      if (n.depth !== 1 || n.kind !== "organisation") continue;
      const first = (n.timeline || []).find((t) => ["confirmed", "estimated", "stated"].includes(t.status) && t.at >= start);
      if (!first) continue;
      const touching = g.links.filter((l) => (l.to === n.id || l.from === n.id) && l.kind !== "infrastructure" && l.kind !== "market");
      const link = touching.find((l) => l.direction) || touching.find((l) => l.kind === "demand") || touching[0];
      const role =
        link?.kind === "demand"
          ? "competitor"
          : link?.direction === "downstream"
            ? "relies on it"
            : link?.direction === "upstream"
              ? "sells to it"
              : "customer of a supplier";
      const lag = days(start, first.at);
      if (lag >= 0 && lag <= 60)
        rows.push({ incident: g.seed.name, organisation: n.name, role, lagDays: lag, at: first.at, findingId: first.findingId });
    }
  }
  const by = {};
  for (const r of rows) (by[r.role] ||= []).push(r);
  const summary = Object.fromEntries(
    Object.entries(by).map(([role, list]) => {
      const lags = list.map((x) => x.lagDays).sort((a, b) => a - b);
      return [role, { min: lags[0], median: lags[Math.floor(lags.length / 2)], max: lags.at(-1), n: lags.length, cases: list }];
    }),
  );
  return { rows, summary };
}

export const SCENARIOS = {
  best: { label: "Best case", speed: 1.5, maxOrder: 1, unknownExposed: false, note: "Dependants take 1.5 times the observed lag to feel effects; only direct dependants are exposed." },
  baseline: { label: "Baseline", speed: 1, maxOrder: 2, unknownExposed: false, note: "Observed lags; effects reach two documented steps." },
  worst: { label: "Worst case", speed: 0.5, maxOrder: 3, unknownExposed: true, note: "Effects arrive in half the observed lag and follow every documented step; unknown reliance counts as exposed." },
};
// A provider outage has no lag to apply: the scenarios differ in which reliance is counted.
export const PROVIDER_RULES = {
  best: "Only services that rely wholly on the provider are counted.",
  baseline: "Every service public DNS shows on the provider is counted; documented dependants of those organisations are shown, not counted.",
  worst: "Unknown reliance counts as exposed, and so do documented dependants of exposed organisations.",
};
const HORIZON = { 24: 1, 168: 7, 720: 30 };

/** What one scenario came to, so that two with the same count can be told apart. */
function outcome(g, key) {
  const hit = g.nodes.filter((n) => n.depth > 0 && n.status === "simulated");
  const days = hit.map((n) => n.exposedFromDay).filter(Boolean);
  return {
    scenario: key,
    label: SCENARIOS[key].label,
    exposed: hit.length,
    names: hit.map((n) => n.name),
    firstDay: days.length ? Math.min(...days) : null,
    lastDay: days.length ? Math.max(...days) : null,
    depth: Math.max(0, ...hit.map((n) => n.depth || 0)),
    rule: g.target.kind === "provider" ? PROVIDER_RULES[key] : g.target.id.startsWith("grid:") ? GRID_SCENARIOS[key] : SCENARIOS[key].note,
  };
}

// Targets with evidence. Providers come from DNS observations in the cascades; organisations from documented links.
export function targets(cascades = loadCascades()) {
  const providers = new Map();
  for (const g of cascades)
    for (const l of g.links.filter((x) => x.kind === "infrastructure" && x.status === "observed")) {
      const p = g.nodes.find((n) => n.id === l.to);
      const o = g.nodes.find((n) => n.id === l.from);
      if (!p || !o?.domain) continue;
      const v = providers.get(p.name) || { id: "provider:" + plain(p.name).replace(/ /g, "-"), name: p.name, kind: "provider", domains: new Map(), regions: new Set() };
      v.domains.set(o.domain, o.name);
      for (const r of l.regions || []) v.regions.add(r);
      providers.set(p.name, v);
    }
  const list = [...providers.values()]
    .filter((p) => p.domains.size >= 2)
    .map((p) => ({ ...p, domains: [...p.domains].map(([domain, name]) => ({ domain, name })), regions: [...p.regions] }))
    .sort((a, b) => b.domains.length - a.domains.length);
  const aws = list.find((p) => /^amazon/i.test(p.name));
  return [
    ...(aws ? [{ ...aws, id: "provider:aws-sydney", name: "AWS Sydney (ap-southeast-2)", provider: aws.name, region: "ap-southeast-2" }] : []),
    ...list.filter((p) => p !== aws || true).slice(0, 8),
    ...["Telstra", "Australia Post", "Microsoft", "Google Cloud", "Woolworths Group", "Bunnings"].map((name) => ({ id: keyOf(name), name, kind: "organisation" })),
    ...Object.keys(GRID_NAMES).map((r) => ({ id: "grid:" + r.toLowerCase(), name: `${GRID_NAMES[r]} power grid`, kind: "infrastructure", gridRegion: r, states: statesIn(r) })),
    { id: "infra:port-of-melbourne", name: "Port of Melbourne", kind: "infrastructure", port: "Melbourne", region: "VIC", evidence: true },
  ];
}

const status = (exposedAt, horizon) => (exposedAt <= horizon ? "simulated" : "unknown");

/** A power grid run with no contract asks no miner, so it needs no spending allowance and takes none. */
export function asksNoMiner({ target, contract } = {}) {
  if (typeof target !== "string" || (contract && typeof contract === "string")) return false;
  return Boolean(targets().find((x) => x.id === target || plain(x.name) === plain(target))?.gridRegion);
}

export async function detonate({ target, durationHours = 168, scenario = "baseline", contract = "", states = [], backupHours = 0, env = process.env } = {}) {
  const horizon = HORIZON[durationHours];
  const sc = SCENARIOS[scenario];
  if (!horizon || !sc) throw Error("durationHours must be 24, 168 or 720 and scenario best, baseline or worst");
  const cascades = loadCascades();
  const all = targets(cascades);
  const t = all.find((x) => x.id === target || plain(x.name) === plain(target)) || (target ? { id: keyOf(target), name: String(target).slice(0, 80), kind: "organisation", custom: true } : null);
  if (!t) throw Error("Unknown target");
  const lags = referenceLags(cascades);
  // The three scenarios read the same miner answers, each asked once.
  const answers = new Map();
  const askOnce = (miner, payload, options) => {
    const key = miner.id + JSON.stringify(payload);
    if (!answers.has(key)) answers.set(key, ask(miner, payload, options));
    return answers.get(key);
  };
  const shared = { t, horizon, cascades, lags, durationHours, contract, states, backupHours, env, ask: askOnce };
  const graph = await simulate(scenario, shared);
  const all3 = [];
  for (const key of Object.keys(SCENARIOS)) all3.push(outcome(key === scenario ? graph : await simulate(key, shared), key));
  graph.compare = all3;
  return graph;
}

async function simulate(scenario, { t, horizon, cascades, lags, durationHours, contract, states, backupHours, env, ask }) {
  const sc = SCENARIOS[scenario];
  const graph = {
    schema: "cascade/1",
    simulation: true,
    label: "Simulation",
    target: { id: t.id, name: t.name, kind: t.kind },
    durationHours,
    horizonDays: horizon,
    // A provider's dependants come from public DNS, which says who relies on it and not for how long they could cope,
    // so length does not change who is exposed. It does change what a published agreement owes (`terms`).
    durationMatters: t.kind !== "provider",
    scenario,
    scenarioLabel: sc.label,
    origin: "sim:" + t.id,
    nodes: [],
    links: [],
    findings: [],
    questions: [],
    calls: [],
    assumptions: [t.kind === "provider" ? PROVIDER_RULES[scenario] : sc.note],
    wouldChange: [],
    openQuestions: [],
    reference: lags.summary,
    generatedAt: new Date().toISOString(),
  };
  graph.nodes.push({ id: graph.origin, name: t.name, kind: t.kind, status: "origin", depth: 0, simulated: true });

  if (t.gridRegion) gridOutage(graph, t, { scenario, durationHours, horizon, states, backupHours });
  else if (t.kind === "infrastructure") await portOutage(graph, t, { horizon, sc, lags, env, ask });
  else if (t.kind === "provider") await providerOutage(graph, t, { horizon, sc, durationHours, cascades, env, ask });
  else await organisationOutage(graph, t, { horizon, sc, lags, env, ask });

  if (contract && typeof contract === "string") {
    const question =
      `${t.name} has a disruption. It could last 24 hours, 7 days or 30 days. ` +
      `Contract terms supplied by the user: ${contract.slice(0, 2000)}`;
    const r = await ask(MINERS.obligations, { question }, { question: "What is owed under the contract at each length?", env, useCache: false });
    graph.calls.push(r.provenance);
    if (r.ok) graph.contract = { ...readObligations(r.data), totals: r.data?.totals || [], callId: r.provenance.id };
  }
  // Locations: from the investigated cascades, else the reviewed headquarters list. Never guessed.
  const known = new Map();
  for (const g of cascades) for (const n of g.nodes) if (n.place && !known.has(n.id)) known.set(n.id, n.place);
  for (const n of graph.nodes) {
    if (n.place) continue;
    let p = known.get(n.id) || null;
    if (!p) {
      const q = await placeOf(n.name, { offline: true });
      if (q) p = { city: q.city, country: q.country, lat: q.lat, lon: q.lon, region: q.country === "Australia" ? stateOf(q.lat, q.lon) : null, source: q.source, basis: "Headquarters (Wikidata P159)" };
    }
    n.place = p;
  }
  const origin = graph.nodes[0];
  if (t.gridRegion) origin.place = regionPlace(t.gridRegion);
  if (t.region === "ap-southeast-2") origin.place = { city: "Sydney", country: "Australia", lat: -33.8688, lon: 151.2093, region: "NSW", basis: "AWS names ap-southeast-2 Asia Pacific (Sydney)" };
  if (t.id === "infra:port-of-melbourne" && !origin.place) {
    origin.place = { city: "Melbourne", country: "Australia", lat: -37.8328, lon: 144.9183, region: "VIC", basis: "Port of Melbourne (AUMEL)" };
  }
  graph.stats = {
    nodes: graph.nodes.length,
    exposed: graph.nodes.filter((n) => n.status === "simulated").length,
    pending: graph.nodes.filter((n) => n.status === "unknown").length,
    depth: Math.max(0, ...graph.nodes.filter((n) => n.status === "simulated").map((n) => n.depth || 0)),
    calls: graph.calls.length,
  };
  return graph;
}

function relies(graph, contracts, l) {
  if (l.to === graph.origin || graph.nodes.some((n) => n.id === l.to)) return;
  const name = contracts.nodes.find((n) => n.id === l.to)?.name || l.to.replace(/^org:/, "");
  graph.nodes.push({ id: l.to, name, kind: "organisation", depth: 1, status: "documented", relation: l.relation, ...(l.unclear ? { unclear: true } : {}) });
  graph.links.push({ id: `sl_${graph.links.length}`, from: graph.origin, to: l.to, kind: "dependency", status: "documented", relation: `${name} ${l.relation}`, evidence: l.evidence, documented: true });
}

const contractNote = (c) =>
  `Contract and published-list links (MONEY OWED, #${MINERS.contracts.id}) show who relies on it. They are not counted as exposed in any scenario.${c.links.some((l) => l.unclear) ? " A tenant at a wharf the list says is not used for commercial shipping is shown as use unclear, not as relying on it." : ""}${c.partial.map((p) => ` The miner returns ${p.shown} of ${p.total} ${p.what}.`).join("")}`;

// Loss of supply in a grid region. No public source lists who is supplied where, so the only dependants drawn are the
// states the user says they operate in. Everyone else stays an open question, as for the Port of Melbourne.
const GRID_SCENARIOS = {
  best: "Best case: only part of the region loses supply. Whether your sites are in that part is unknown, so none is counted as exposed.",
  baseline: "Baseline: the whole region loses supply, and your sites are exposed once their backup power runs out.",
  worst: "Worst case: the whole region loses supply and backup power does not start, so your sites are exposed at once.",
};
function gridOutage(graph, t, { scenario, durationHours, horizon, states, backupHours }) {
  const wanted = [...new Set((Array.isArray(states) ? states : []).map((s) => String(s).toUpperCase()))];
  const here = wanted.filter((s) => GRID_REGIONS[s] === t.gridRegion);
  const backup = Math.min(720, Math.max(0, Number(backupHours) || 0));
  const from = scenario === "worst" ? 0 : backup;
  const exposed = scenario !== "best" && from < durationHours;
  const h = (n) => `${n} hour${n === 1 ? "" : "s"}`;
  graph.regions = t.states;
  graph.observed = OBSERVED_LOSS;
  graph.assumptions = [
    GRID_SCENARIOS[scenario],
    `The loss lasts ${h(durationHours)} without a break. That length is the one you chose, not an AEMO forecast.`,
    backup ? `Backup power: ${h(backup)} at every site, as you entered.` : "Backup power: none entered, so none is assumed.",
  ];
  for (const s of here) {
    const id = `you:${s.toLowerCase()}`;
    const relation = exposed
      ? from
        ? `If your sites here lose supply, their backup runs out after ${h(from)}.`
        : backup
          ? "If your sites here lose supply and the backup does not start, they are without power from the first hour."
          : "If your sites here lose supply, they are without power from the first hour."
      : scenario === "best"
        ? "Only part of the region loses supply; whether your sites are in it is unknown."
        : `Backup of ${h(backup)} covers the whole ${h(durationHours)}.`;
    const state = exposed ? "simulated" : "unknown";
    const day = exposed && from ? Math.min(horizon, Math.ceil(from / 24)) : null;
    graph.nodes.push({ id, name: `Your sites in ${s === "ACT" ? "the ACT" : s}`, kind: "organisation", place: statePlace(s), depth: 1, status: state, simulated: true, userStated: true, relation, ...(day ? { exposedFromDay: day } : {}) });
    graph.links.push({ id: `sl_${graph.links.length}`, from: graph.origin, to: id, kind: "outage", status: state, relation, documented: false, basis: "You said you operate here", ...(day ? { exposedFromDay: day } : {}) });
  }
  if (!here.length)
    graph.openQuestions.push(`Your own exposure: select ${t.states.join(" or ")} under "Where you operate" if you have sites there.`);
  graph.openQuestions.push(
    `Who else loses power in ${GRID_NAMES[t.gridRegion]}: no Telegraph miner documents which organisations have sites on this grid. Cascade does not draw dependants without evidence.`,
    "Builder request: a sourced list of organisations' sites by state, or distributor outage records by suburb.",
  );
  graph.wouldChange.push("A loss that is shorter, or that covers only part of the region.", "Generators or batteries that run for longer, or refuelling.", "Sites on a separate supply, or work moved to another state.");
}

async function organisationOutage(graph, t, { horizon, sc, lags, env, ask }) {
  const r = await ask(MINERS.dependencies, { organisation: t.name, depth: 3 }, { question: `Who relies on ${t.name}, step by step?`, env });
  graph.calls.push(r.provenance);
  const d = r.ok ? readDependencies(r.data, graph.origin) : { known: false, nodes: [], links: [] };
  if (!r.ok || !d.known) {
    const rc = await ask(MINERS.contracts, { organisation: t.name }, { question: `Which customers and federal agencies buy from ${t.name}?`, env });
    graph.calls.push(rc.provenance);
    const c = rc.ok ? readContracts(rc.data, graph.origin) : null;
    const downstream = (c?.links || []).filter((l) => l.direction === "downstream");
    if (c && c.known && downstream.length) {
      // Contract links show who relies on it. They are listed, and never counted as exposed.
      for (const l of downstream) relies(graph, c, l);
      graph.durationMatters = false;
      graph.assumptions.push(contractNote(c));
      if (!r.ok) graph.openQuestions.push(`The dependency miner did not answer (${r.provenance.error}).`);
      return;
    }
    graph.openQuestions.push(
      r.ok ? `${t.name} is not in the documented dependency dataset, so Cascade does not draw dependants.` : `The dependency miner did not answer (${r.provenance.error}).`,
    );
    return;
  }
  const ref = (role) => lags.summary[role] || lags.summary["relies on it"] || { median: 7, min: 7, max: 7, n: 0, cases: [] };
  const byName = new Map(d.nodes.map((n) => [n.id, n]));
  const items = (r.data?.result?.relies_on_it || []).filter((x) => x.order <= sc.maxOrder);
  const seen = new Set();
  for (const item of items) {
    let prev = graph.origin,
      lagSoFar = 0;
    for (const [i, step] of (item.path || []).entries()) {
      const id = keyOf(step.customer);
      const role = "relies on it";
      const lag = Math.max(1, Math.round(ref(role).median * sc.speed));
      lagSoFar += lag;
      if (!seen.has(id)) {
        seen.add(id);
        graph.nodes.push({
          id,
          name: byName.get(id)?.name || step.customer,
          kind: "organisation",
          depth: i + 1,
          status: status(lagSoFar, horizon),
          exposedFromDay: lagSoFar,
          simulated: true,
          relation: `relies on ${step.supplier} for ${step.supplies}`,
        });
      }
      graph.links.push({
        id: `sl_${graph.links.length}`,
        from: prev === graph.origin && i === 0 ? graph.origin : keyOf(step.supplier),
        to: id,
        kind: "dependency",
        status: status(lagSoFar, horizon),
        relation: `${step.customer} relies on ${step.supplier} for ${step.supplies}`,
        evidence: [{ quote: step.quote, url: step.source_url, publishedAt: step.document_date, sourceType: step.source_type }],
        documented: true,
        exposedFromDay: lagSoFar,
      });
      prev = id;
    }
  }
  const basis = ref("relies on it");
  graph.assumptions.push(
    `Timing: dependants that rely on an organisation disclosed effects a median ${basis.median} days after the first notice in ${basis.n} observed case(s): ${basis.cases.map((c) => `${c.organisation} (${c.lagDays} days after ${c.incident})`).join("; ") || "no observed case, 7 days assumed"}.`,
    `Each further step adds the same lag, times ${sc.speed}.`,
    "Every link is a documented supply relationship. A link does not show that a disruption reaches the other side.",
  );
  graph.wouldChange.push("An alternative supplier or a manual workaround at a dependant.", "A disruption limited to one product or service.");
  if (!items.length) graph.openQuestions.push(`No documented organisation relies on ${t.name} within ${sc.maxOrder} step(s).`);
}

async function providerOutage(graph, t, { horizon, sc, durationHours, cascades, env, ask }) {
  const domains = t.domains.slice(0, 18);
  const batches = [];
  for (let i = 0; i < domains.length; i += 6) batches.push(domains.slice(i, i + 6));
  const duration = { 24: "24h", 168: "7d", 720: "30d" }[durationHours];
  const results = await Promise.all(
    batches.map((b) =>
      ask(
        MINERS.dependencies,
        { domains: b.map((x) => x.domain).join(","), provider: t.provider || t.name, duration },
        { question: `What would a ${duration} ${t.provider || t.name} outage do to ${b.map((x) => x.domain).join(", ")}?`, env },
      ),
    ),
  );
  const names = new Map(domains.map((x) => [x.domain, x.name]));
  for (const r of results) {
    graph.calls.push(r.provenance);
    const o = r.ok ? readOutage(r.data) : null;
    if (!o) continue;
    if (!graph.assumptions.some((a) => o.assumptions.includes(a))) graph.assumptions.push(...o.assumptions);
    graph.wouldChange.push(...o.wouldChange.filter((x) => !graph.wouldChange.includes(x)));
    graph.openQuestions.push(...o.openQuestions.filter((x) => !graph.openQuestions.includes(x)));
    for (const org of o.organisations) {
      const wholly = org.services.filter((s) => s.relies === "wholly" && s.exposure === "full");
      const any = org.services.filter((s) => s.exposure === "full");
      const hit =
        scenarioPick(sc, { wholly, any, affected: org.affected });
      const name = names.get(org.domain) || org.domain;
      graph.nodes.push({
        id: keyOf(name),
        name,
        domain: org.domain,
        kind: "organisation",
        depth: 1,
        status: hit.length ? "simulated" : "unknown",
        simulated: true,
        services: hit.map((s) => ({ service: s.service, hostname: s.hostname, effect: s.effect })),
        affected: org.affected,
      });
      graph.links.push({
        id: `sl_${graph.links.length}`,
        from: graph.origin,
        to: keyOf(name),
        kind: "outage",
        status: hit.length ? "simulated" : "unknown",
        relation: hit.length ? `${[...new Set(hit.map((s) => s.service))].join(", ")} fail${hit.length === 1 ? "s" : ""}` : "No reliance seen in public DNS",
        documented: true,
      });
    }
  }
  if (t.region) {
    const regional = domains.filter((x) => (cascades.flatMap((g) => g.links).find((l) => l.kind === "infrastructure" && (l.regions || []).includes(t.region) && l.relation?.startsWith(x.domain))));
    graph.assumptions.push(
      `Hosting in ${t.region} is observed for ${regional.map((x) => x.domain).join(", ") || "none of these domains"}. Amazon name servers (Route 53) are global, so a regional outage would not stop name lookup; this simulation follows the dependency miner, which treats ${t.provider} as wholly unavailable.`,
    );
  }
  // Worst case: documented dependants of exposed organisations, from the investigated cascades.
  if (sc.maxOrder >= 2) {
    for (const n of graph.nodes.filter((x) => x.depth === 1 && x.status === "simulated")) {
      for (const g of cascades) {
        if (g.origin !== n.id) continue;
        for (const l of g.links.filter((x) => x.kind === "dependency" && x.from === n.id && x.direction === "downstream")) {
          const dep = g.nodes.find((x) => x.id === l.to);
          if (!dep || graph.nodes.some((x) => x.id === dep.id)) continue;
          graph.nodes.push({ id: dep.id, name: dep.name, kind: "organisation", depth: 2, status: sc.unknownExposed ? "simulated" : "unknown", simulated: true, assumed: true });
          graph.links.push({ id: `sl_${graph.links.length}`, from: n.id, to: dep.id, kind: "dependency", status: sc.unknownExposed ? "simulated" : "unknown", relation: l.relation, evidence: l.evidence, documented: true });
        }
      }
    }
    graph.assumptions.push(
      sc.unknownExposed
        ? "Organisations that rely on an exposed organisation (documented links) are assumed exposed too."
        : "Organisations that rely on an exposed organisation are shown, not counted as exposed.",
    );
  }
  // What the provider's own published agreements owe, for the services its dependants are seen to use.
  const provider = t.provider || t.name;
  const uses = cascades
    .flatMap((g) => g.links)
    .filter((l) => l.kind === "infrastructure" && l.status === "observed" && l.to === "provider:" + provider.toLowerCase())
    .flatMap((l) => domains.filter((x) => l.relation.startsWith(x.domain + " ")).map((x) => [x.name, l.relation]));
  graph.terms = termsFor(provider, uses, { 24: 24, 168: 168, 720: 720 }[durationHours], { region: t.region || null });
  const same = "public DNS shows who relies on this provider, not how long each service could cope without it";
  graph.assumptions.push(
    graph.terms.length
      ? `Who is exposed is the same at 24 hours, 7 days and 30 days: ${same}. Length changes what ${provider}'s published agreements owe, listed separately. A service credit is not compensation for loss, an organisation's own contract may differ, and it assumes one outage in a 30-day month.`
      : NOTHING_OWED[provider]
        ? `Duration makes no difference here: ${same}. ${NOTHING_OWED[provider].said}: "${NOTHING_OWED[provider].quote}" (${NOTHING_OWED[provider].url}).`
        : `Duration makes no difference here: ${same}. No published recovery time, contract term or regulator deadline was read for ${provider}, so 24 hours, 7 days and 30 days are shown the same.`,
  );
}

function scenarioPick(sc, { wholly, any, affected }) {
  if (sc.speed > 1) return wholly;
  if (sc.unknownExposed && affected === "unknown") return [{ service: "unknown reliance", hostname: "", effect: "Treated as exposed in the worst case." }];
  return any;
}

async function portOutage(graph, t, { horizon, sc, lags, env, ask }) {
  const [portRes, contractsRes] = await Promise.all([
    ask(MINERS.port, { port: t.port || "Melbourne" }, { question: `What are current congestion, wait hours and stevedores at ${t.name}?`, env }),
    ask(MINERS.contracts, { organisation: t.name }, { question: `Which published tenants and users rely on ${t.name}?`, env }),
  ]);
  graph.calls.push(portRes.provenance, contractsRes.provenance);

  const port = portRes.ok ? readPort(portRes.data) : null;
  if (port) {
    graph.portConditions = port;
    graph.assumptions.push(
      `${port.port} (${port.locode || "AU"}) baseline before simulated shock: ${port.congestionLevel || "unknown"} congestion, ~${port.waitHours ?? "?"}h wait (${port.waitHoursBasis || "reported"}).`,
      ...port.caveats,
    );
    graph.wouldChange.push("Shift in container traffic to Port Botany or Port of Brisbane, or manual berth allocation.");
  }

  const contracts = contractsRes.ok ? readContracts(contractsRes.data, graph.origin) : null;
  const lagBase = lags.summary["relies on it"]?.median ?? 4;
  const stepLag = Math.max(1, Math.round(lagBase * sc.speed));

  const tenants = (contracts?.links || []).filter((l) => l.direction === "downstream");
  for (const l of tenants) relies(graph, contracts, l);
  if (tenants.length) graph.assumptions.push(contractNote(contracts));
  const seen = new Set(graph.nodes.map((n) => n.id).filter((id) => id !== graph.origin));

  if (port?.stevedores?.length) {
    for (const sName of port.stevedores) {
      const sid = keyOf(sName);
      if (seen.has(sid)) continue;
      seen.add(sid);
      const stLag = Math.max(1, Math.round(sc.speed));
      graph.nodes.push({
        id: sid,
        name: sName,
        kind: "organisation",
        depth: 1,
        status: status(stLag, horizon),
        exposedFromDay: stLag,
        simulated: true,
        relation: "container terminal stevedore",
      });
      graph.links.push({
        id: `sl_${graph.links.length}`,
        from: graph.origin,
        to: sid,
        kind: "dependency",
        status: status(stLag, horizon),
        relation: `${sName} operates container berths at ${t.name}`,
        evidence: [{ record: `Countersign Maritime (#6596) lists ${sName} as a stevedore at ${t.name}.`, url: null, publisher: "Countersign Maritime (#6596)", publishedAt: null, sourceType: "register record" }],
        documented: true,
        exposedFromDay: stLag,
      });
    }
  }

  if (sc.maxOrder >= 2 && port?.exposedIndustries?.length) {
    const order2Lag = stepLag * 2;
    for (const ind of port.exposedIndustries) {
      const sid = `sector:port:${ind.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      if (seen.has(sid)) continue;
      seen.add(sid);
      const st = sc.unknownExposed ? status(order2Lag, horizon) : "unknown";
      graph.nodes.push({
        id: sid,
        name: ind,
        kind: "sector",
        depth: 2,
        status: st,
        exposedFromDay: order2Lag,
        simulated: true,
      });
      graph.links.push({
        id: `sl_${graph.links.length}`,
        from: graph.origin,
        to: sid,
        kind: "dependency",
        status: st,
        relation: `${ind} downstream exposure if ${t.name} closes`,
        evidence: [{ record: `Countersign Maritime (#6596) names ${ind} among the industries exposed at this port.`, url: null, publisher: "Countersign Maritime (#6596)", publishedAt: null, sourceType: "register record" }],
        documented: false,
        exposedFromDay: order2Lag,
      });
    }
  }

  // No source says how quickly either would feel it.
  const dayOf = (kind) => graph.nodes.find((n) => n.depth && n.kind === kind && n.exposedFromDay)?.exposedFromDay;
  if (dayOf("organisation"))
    graph.assumptions.push(`Assumed delay, not from any source: terminal operators stop on day ${dayOf("organisation")}.`);
  if (dayOf("sector"))
    graph.assumptions.push(
      `Assumed delay, not from any source: industries that use the port feel it on day ${dayOf("sector")}, taken from delays seen in other incidents, none of them a port closure.`,
    );
  if (!seen.size && !tenants.length) {
    graph.openQuestions.push(
      `Neither ${MINERS.port.slug} (#${MINERS.port.id}) nor ${MINERS.contracts.slug} (#${MINERS.contracts.id}) returned dependants for ${t.name}.`,
    );
  }
}
