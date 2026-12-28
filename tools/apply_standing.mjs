#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// Adds the links organisations have published (company-links.json) to the saved maps, then recomputes standings and
// counts from the findings in them. Asks no miner.
import fs from "node:fs";
import { applyStanding, stats } from "../public/core.js";
import { withCompanyLinks } from "../api/_lib/company-links.js";

const dir = new URL("../public/data/cascades/", import.meta.url);
const indexFile = new URL("index.json", dir);
const indexText = fs.readFileSync(indexFile, "utf8");
const index = JSON.parse(indexText);
const newline = (text) => (text.endsWith("\n") ? "\n" : "");

for (const name of fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json")) {
  const file = new URL(name, dir);
  const text = fs.readFileSync(file, "utf8");
  const g = withCompanyLinks(JSON.parse(text));
  const seen = applyStanding(g);
  const next = { ...g, ...seen, stats: { ...g.stats, ...stats({ ...seen, findings: g.findings }) } };
  fs.writeFileSync(file, JSON.stringify(next) + newline(text));
  const row = (index.cascades || []).find((c) => c.id === g.incidentId);
  if (row) row.stats = next.stats;
  const others = next.nodes.filter((n) => n.standing && n.id !== g.origin);
  const affected = others.filter((n) => n.standing === "consequence").length;
  console.log(`${g.incidentId}: ${affected} affected, ${others.length - affected} possibly exposed`);
}
fs.writeFileSync(indexFile, JSON.stringify(index, null, indexText.match(/\n( +)/)?.[1].length || 0) + newline(indexText));
