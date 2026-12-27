#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Runs the autonomous investigation for each tracked incident and saves the result as the offline snapshot
// (public/data/cascades/<id>.json). Each snapshot records when it ran and how every call was transported.
// Usage: node tools/bake_cascades.mjs [incident-id ...]
import { runEstimate, withBudget } from "../api/_lib/budget.js";
import fs from "node:fs";
import path from "node:path";
import { investigate, incidentById } from "../api/_lib/cascade.js";
import { INCIDENTS } from "../api/_lib/records.js";
import { transport } from "../api/_lib/telegraph.js";
import { discoverIncidents, seedFromCandidate } from "../api/_lib/discover.js";
import { keepReason } from "../api/_lib/guard.js";

const out = path.join(process.cwd(), "public", "data", "cascades");
fs.mkdirSync(out, { recursive: true });
const ids = process.argv.slice(2).length ? process.argv.slice(2) : INCIDENTS.map((i) => i.id);
console.log(`Transport: ${transport()}`);
for (const id of ids) {
  const inc = incidentById(id);
  if (!inc) {
    console.log("unknown incident", id);
    continue;
  }
  const t0 = Date.now();
  const file = path.join(out, `${id}.json`);
  const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
  const done = await withBudget(runEstimate(prev), () => investigate(inc, { limits: { budgetMs: 120_000, maxCalls: 90 } }));
  if (!done.ran) {
    console.log(`${id.padEnd(20)} not run. ${done.message}`);
    continue;
  }
  const graph = done.value;
  const kept = keepReason(prev, graph);
  if (kept) {
    console.log(`${id.padEnd(20)} snapshot kept. ${kept}`);
    continue;
  }
  graph.snapshot = { bakedAt: new Date().toISOString(), transport: transport(), previousVersion: prev?.version || null };
  fs.writeFileSync(file, JSON.stringify(graph));
  const s = graph.stats;
  console.log(
    `${id.padEnd(20)} ${((Date.now() - t0) / 1000).toFixed(1)}s nodes=${s.nodes} links=${s.links} depth=${s.depth} findings=${s.findings} calls=${s.calls} quantified=${s.quantified} verified=${s.verifiedQuotes} ${(fs.statSync(file).size / 1024).toFixed(0)}KB`,
  );
}
// Discovery: incidents confirmed by the company's own ASX notice, investigated like tracked ones.
if (!process.argv.slice(2).length || process.argv.includes("--discover")) {
  const looked = await withBudget(0.1, () => discoverIncidents());
  if (!looked.ran) console.log(`discovery not run. ${looked.message}`);
  const d = looked.ran ? looked.value : { candidates: [], checked: 0, calls: [] };
  const found = [];
  for (const c of d.candidates.slice(0, 3)) {
    const t0 = Date.now();
    const done = await withBudget(0.45, () => investigate(seedFromCandidate(c), { limits: { budgetMs: 90_000, maxCalls: 45 } }));
    if (!done.ran) break;
    const graph = done.value;
    const existing = path.join(out, `${c.id}.json`);
    const kept = keepReason(fs.existsSync(existing) ? JSON.parse(fs.readFileSync(existing, "utf8")) : null, graph);
    if (kept) {
      console.log(`${c.id.padEnd(20)} not saved. ${kept}`);
      continue;
    }
    graph.snapshot = { bakedAt: new Date().toISOString(), transport: transport(), discovered: true };
    fs.writeFileSync(path.join(out, `${c.id}.json`), JSON.stringify(graph));
    found.push({ ...c, status: "investigated", version: graph.version, stats: graph.stats });
    console.log(`${c.id.padEnd(20)} ${((Date.now() - t0) / 1000).toFixed(1)}s discovered: ${c.organisation} "${c.title}" nodes=${graph.stats.nodes} depth=${graph.stats.depth}`);
  }
  fs.writeFileSync(path.join(out, "..", "discovered.json"), JSON.stringify({ discoveredAt: new Date().toISOString(), checked: d.checked, calls: d.calls, candidates: found }, null, 1));
}
const index = fs
  .readdirSync(out)
  .filter((f) => f.endsWith(".json") && f !== "index.json")
  .map((f) => {
    const g = JSON.parse(fs.readFileSync(path.join(out, f), "utf8"));
    return { id: g.incidentId, version: g.version, generatedAt: g.generatedAt, stats: g.stats };
  });
fs.writeFileSync(path.join(out, "index.json"), JSON.stringify({ cascades: index }, null, 1));
