// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// Suppliers and customers an organisation, or the other party itself, names in its own documents, read directly where no miner holds a link.
// They are added when a map is built and when a saved one is read, so a refresh cannot lose them. No miner is asked.
// Each is a relationship only: it stays possible exposure unless a source says the organisation was affected.
import { readFileSync } from "node:fs";
import { applyStanding, stats } from "../../public/core.js";
import { keyOf } from "./capabilities.js";
import { listed } from "./entities.js";
import { domainOf, norm, storedPlaces } from "./places.js";

const DATA = JSON.parse(readFileSync(new URL("./company-links.json", import.meta.url), "utf8"));
const QUESTION = "q-documents";

/** The organisations those documents name, whether or not a saved map holds them yet. */
export const LINKED_NAMES = Object.values(DATA.maps).flatMap((m) => m.links.filter((l) => l.kind !== "sector").map((l) => l.name));

const placeOn = (name) => {
  const p = storedPlaces()[norm(name)];
  return p ? { city: p.city, country: p.country, lat: p.lat, lon: p.lon, region: null, source: p.source, basis: "Headquarters (Wikidata P159)" } : null;
};

/** The map with the links its organisation has published. A map that already has them is returned unchanged;
 * a correction to the file reaches a saved map at its next run. */
export function withCompanyLinks(graph, data = DATA) {
  const entry = data.maps[graph?.incidentId];
  if (!entry?.links.length || graph.questions.some((q) => q.id === QUESTION)) return graph;
  const origin = graph.nodes.find((n) => n.id === graph.origin);
  if (!origin) return graph;
  const nodes = graph.nodes.map((n) =>
    n === origin ? { ...n, open: (n.open || []).filter((o) => !o.startsWith("No documented supplier or customer links")) } : n,
  );
  const links = [...graph.links];
  const findings = [...graph.findings];

  entry.links.forEach((l, i) => {
    const kind = l.kind || "organisation";
    const id = kind === "sector" ? `sector:${norm(l.name)}` : keyOf(l.name);
    const evidence = [{ quote: l.quote, url: l.url, publisher: l.publisher, publishedAt: l.publishedAt, sourceType: l.page ? `company document, page ${l.page}` : "company web page" }];
    const finding = {
      id: `fd${i + 1}`,
      key: `document-${id}`,
      kind: "dependency",
      subject: id,
      object: graph.origin,
      statement: `${l.relation}. ${l.note}`,
      status: "documented",
      publishedAt: l.publishedAt,
      evidence,
      questionId: QUESTION,
      verification: { method: "Company document", result: "Quote checked word for word against the document", readOn: data.checkedAt },
    };
    findings.push(finding);
    // An answer that already put this organisation on the map keeps its own node and link.
    if (!nodes.some((n) => n.id === id)) {
      const asx = kind === "organisation" ? listed(l.name) : null;
      const p = storedPlaces()[norm(l.name)];
      nodes.push({
        id,
        name: l.name,
        kind,
        status: "documented",
        firstSeen: l.publishedAt,
        timeline: [{ at: l.publishedAt, status: "documented" }],
        money: [],
        tags: [],
        open: [],
        questionIds: [],
        place: placeOn(l.name),
        domain: domainOf(p),
        ...(asx ? { ticker: asx.code, industry: asx.industry, marketCap: asx.cap } : {}),
        layer: "consequence",
        depth: 1,
      });
    }
    const pair = links.findIndex((x) => x.kind !== "infrastructure" && [x.from, x.to].includes(id) && [x.from, x.to].includes(graph.origin));
    if (pair >= 0) {
      const had = links[pair];
      links[pair] = { ...had, evidence: [...(had.evidence || []), ...evidence], findingIds: [...(had.findingIds || []), finding.id] };
    } else
      links.push({
        id: `ld_${id.replace(/[^a-z0-9]+/g, "_")}`,
        from: graph.origin,
        to: id,
        kind: "dependency",
        relation: l.relation,
        note: l.note,
        status: "documented",
        effect: "unknown",
        firstSeen: l.publishedAt,
        evidence,
        findingIds: [finding.id],
        direction: l.role === "supplier" ? "upstream" : "downstream",
        depth: 1,
      });
  });

  const questions = [
    ...graph.questions,
    {
      id: QUESTION,
      capability: "record",
      status: "answered",
      text: entry.question || `Which suppliers and customers does ${origin.name} name in its own documents?`,
      reason: entry.reason || "No provider holds these links yet, so they were read from the documents the organisation publishes.",
      answer: `${entry.links.length} named, each with its quote, page and date. None is said to be affected.`,
      about: graph.origin,
      depth: 0,
    },
  ];
  const seen = applyStanding({ nodes, links, findings });
  return { ...graph, ...seen, findings, questions, stats: { ...graph.stats, ...stats({ ...seen, findings }), questions: questions.length } };
}
