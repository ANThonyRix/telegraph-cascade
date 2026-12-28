// SPDX-License-Identifier: Apache-2.0
// Independent DNS cross-check tests for SkyClaim DNS (#6769) against Osuwon Footing (#7039).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MINERS, readDnsCheck, compareDnsProviders } from "../api/_lib/capabilities.js";
import { investigate, Investigation } from "../api/_lib/cascade.js";
import { compareProviders } from "../public/insight.js";
import { keepReason } from "../api/_lib/guard.js";
import { withAllowance } from "../api/_lib/telegraph.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const BASE_SEED = {
  id: "test-dns-cross-check",
  name: "Acme Foods",
  display: "Acme Foods",
  asx: null,
  domain: "acme.example",
  rewind: "acme-2026-12",
  consumer: false,
  sector: "Food",
  start: "2026-12-01",
  title: "Cyber incident",
  summary: "",
  services: [],
  timeline: [
    {
      at: "2026-12-01",
      delta: "Incident reported",
      known: "Acme Foods reported a cyber incident.",
      source: { label: "Acme notice", url: "https://acme.example/notice", at: "2026-12-01" },
    },
  ],
};

function makeFetch({ domain = "acme.example", dnsResponse, footingProviders = ["Akamai"], paidUrls = null, dnsStatus = 200 }) {
  return async (url, opts = {}) => {
    const u = new URL(url);
    const body = opts.body ? JSON.parse(opts.body) : null;
    if (u.pathname.endsWith("/epoch")) return json({ current_epoch: 300 });
    const id = u.pathname.match(/\/api\/miners\/(\d+)$/)?.[1];
    if (id) {
      return json({
        miner: {
          registration_id: Number(id),
          slug: id === "6769" ? "skyclaim-dns-ip-v1" : "mock-miner",
          activation_status: "active",
          validation: [{ routable: true }],
          min_price_usdc: "10000",
        },
      });
    }
    if (/\/engine\/ask\//.test(u.pathname)) {
      if (paidUrls) paidUrls.push(u.pathname);
      if (u.pathname.endsWith("/6769")) {
        return json({ result: { result: dnsResponse, miner_id: "6769", cost_usd: 0.01 } }, dnsStatus);
      }
      if (u.pathname.endsWith("/7039")) {
        const p = body?.payload || {};
        if (p.incident) {
          return json({
            result: {
              result: {
                result: {
                  reason: "Saved run",
                  rewind: {
                    available: true,
                    as_of: "2026-12-01",
                    confirmed_shops: [{ shop: "beta.example", confirmed_later: { by: "Acme notice", url: "https://acme.example/notice", date: "2026-12-01" } }],
                  },
                },
              },
              miner_id: "7039",
              cost_usd: 0.01,
            },
          });
        }
        if (p.domains) {
          return json({
            result: {
              result: {
                result: {
                  query: "footing",
                  organisations: p.domains.split(",").map((d) => ({
                    domain: d,
                    read_at: "2026-12-28T00:00:00Z",
                    records: (d === domain ? footingProviders : ["Akamai"]).map((pr) => ({
                      record_type: "NS",
                      hostname: d,
                      record: pr === "Akamai" ? "a1.akam.net." : "ns1.cloudflare.com.",
                      provider: pr,
                      service: `${pr} DNS`,
                      strength: "in use now",
                    })),
                  })),
                  shared: [],
                },
              },
              miner_id: "7039",
              cost_usd: 0.01,
            },
          });
        }
        return json({ result: { result: { result: { query: "impact", reason: "not in dataset" } }, miner_id: "7039", cost_usd: 0.01 } });
      }
      return json({ result: { result: {}, cost_usd: 0.01 } });
    }
    if (u.host === "skyclaimpro.vercel.app") return json(dnsResponse, dnsStatus);
    if (u.host === "osuwon-footing.ace-won.workers.dev") {
      if (u.searchParams.get("incident")) {
        return json({
          result: {
            reason: "Saved run",
            rewind: {
              available: true,
              as_of: "2026-12-01",
              confirmed_shops: [{ shop: "beta.example", confirmed_later: { by: "Acme notice", url: "https://acme.example/notice", date: "2026-12-01" } }],
            },
          },
        });
      }
      if (u.searchParams.get("domains")) {
        return json({
          result: {
            query: "footing",
            organisations: u.searchParams
              .get("domains")
              .split(",")
              .map((d) => ({
                domain: d,
                read_at: "2026-12-28T00:00:00Z",
                records: (d === domain ? footingProviders : ["Akamai"]).map((p) => ({
                  record_type: "NS",
                  hostname: d,
                  record: p === "Akamai" ? "a1.akam.net." : "ns1.cloudflare.com.",
                  provider: p,
                  service: `${p} DNS`,
                  strength: "in use now",
                })),
              })),
            shared: [],
          },
        });
      }
      if (u.searchParams.get("organisation") === "Acme Foods") {
        return json({
          result: {
            query: "impact",
            reason: "Acme Foods links",
            relies_on_it: [
              {
                order: 1,
                organisation: "Beta Logistics",
                path: [
                  {
                    supplier: "Acme Foods",
                    customer: "Beta Logistics",
                    supplies: "freight",
                    quote: "Beta Logistics relies on Acme Foods",
                    source_url: "https://beta.example/report.pdf",
                    source_type: "annual report",
                    document_date: "2026-03-01",
                    status: "current",
                  },
                ],
              },
            ],
            sells_to_it: [],
          },
        });
      }
      return json({ result: { query: "impact", reason: "not in dataset" } });
    }
    if (u.host === "countersign.ink") return json({ articles: [] });
    if (u.host === "adversarialeval.vercel.app") return json({ filing_count: null, verified: false });
    if (u.host === "truth.truvian.xyz") return json({ items: [] });
    if (u.host === "www.wikidata.org") return json({ search: [] });
    return json({ error: "unexpected " + url }, 404);
  };
}

test("readDnsCheck normalises live-shaped #6769 NS, MX and TXT answers", () => {
  const ns = readDnsCheck({
    name: "woolworths.com.au",
    domain: "woolworths.com.au",
    record_type: "NS",
    has_record: true,
    dns_status: 0,
    ad_validated: false,
    record_count: 2,
    records: [
      { name: "woolworths.com.au.", type: 2, ttl: 3600, data: "a1-20.akam.net." },
      { name: "woolworths.com.au.", type: 2, ttl: 3600, data: "a12-65.akam.net." },
    ],
    values: ["a1-20.akam.net.", "a12-65.akam.net."],
    resolver: "dns.google",
  });
  assert.equal(ns.domain, "woolworths.com.au");
  assert.equal(ns.recordType, "NS");
  assert.deepEqual(ns.providers, ["Akamai"]);
  assert.equal(ns.resolver, "dns.google");

  const mx = readDnsCheck({
    name: "woolworths.com.au",
    record_type: "MX",
    has_record: true,
    values: ["10 aspmx.l.google.com.", "20 alt1.aspmx.l.google.com."],
    resolver: "dns.google",
  });
  assert.deepEqual(mx.providers, ["Google"]);

  const txt = readDnsCheck({
    name: "woolworths.com.au",
    record_type: "TXT",
    has_record: true,
    values: ["v=spf1 include:spf-00331a03.pphosted.com ~all"],
    resolver: "dns.google",
  });
  assert.deepEqual(txt.providers, []);
  assert.equal(txt.hasRecord, true);

  assert.deepEqual(readDnsCheck(null).providers, []);
});

test("compareDnsProviders reports agreement and keeps both sides on disagreement", () => {
  const agree = compareDnsProviders({
    domain: "woolworths.com.au",
    recordType: "NS",
    footingProviders: ["Akamai"],
    dns: readDnsCheck({ record_type: "NS", has_record: true, values: ["a1-20.akam.net."] }),
  });
  assert.equal(agree.matched, true);
  assert.equal(agree.disagreed, false);
  assert.match(agree.result, /Agreed with Osuwon Footing \(#7039\) on Akamai \(NS\)/);

  const disagree = compareDnsProviders({
    domain: "acme.example",
    recordType: "NS",
    footingProviders: ["Akamai"],
    footingHosts: ["a1.akam.net"],
    dns: readDnsCheck({ record_type: "NS", has_record: true, dns_status: 0, values: ["ns1.cloudflare.com."] }),
  });
  assert.equal(disagree.matched, false);
  assert.equal(disagree.disagreed, true);
  assert.deepEqual(disagree.onlyFooting, ["Akamai"]);
  assert.deepEqual(disagree.onlyDns, ["Cloudflare"]);
  assert.match(disagree.result, /Both kept for review/);
});

test("unrecognised name servers (Telstra, Pega, IBM) agree on raw hosts and never fabricate disagreement", () => {
  for (const [domain, provider, hosts] of [
    ["telstra.com.au", "Telstra", ["ns1.telstra.net.", "ns2.telstra.net."]],
    ["pega.com", "Pega", ["ns1.pega.com.", "ns2.pega.com."]],
    ["ibm.com", "IBM", ["asia3.akam.net.", "ns1.ibm.com."]],
  ]) {
    const matched = compareDnsProviders({
      domain,
      recordType: "NS",
      footingProviders: [provider],
      footingHosts: hosts.map((h) => h.replace(/\.$/, "")),
      dns: readDnsCheck({ record_type: "NS", has_record: true, dns_status: 0, values: hosts }),
    });
    assert.equal(matched.status, "agreed", `${provider} matches on raw NS hostnames`);
    assert.equal(matched.matched, true);
    assert.equal(matched.disagreed, false);
  }

  const unrecognisedNoOverlap = compareDnsProviders({
    domain: "telstra.com.au",
    recordType: "NS",
    footingProviders: ["Telstra"],
    footingHosts: ["ns1.telstra.net"],
    dns: readDnsCheck({ record_type: "NS", has_record: true, dns_status: 0, values: ["ns9.other-telstra.example."] }),
  });
  assert.equal(unrecognisedNoOverlap.status, "not-checked");
  assert.equal(unrecognisedNoOverlap.matched, null);
  assert.equal(unrecognisedNoOverlap.disagreed, false);
  assert.match(unrecognisedNoOverlap.result, /^Not checked:/);
});

test("failed or errored DNS lookups say not checked and never keep the old map", async () => {
  const servfail = compareDnsProviders({
    domain: "acme.example",
    recordType: "NS",
    footingProviders: ["Akamai"],
    footingHosts: ["a1.akam.net"],
    dns: readDnsCheck({ record_type: "NS", has_record: false, dns_status: 2, values: [] }),
  });
  assert.equal(servfail.status, "not-checked");
  assert.equal(servfail.matched, null);
  assert.equal(servfail.disagreed, false);
  assert.match(servfail.result, /^Not checked:/);

  const emptyAnswer = compareDnsProviders({
    domain: "acme.example",
    recordType: "NS",
    footingProviders: ["Akamai"],
    footingHosts: ["a1.akam.net"],
    dns: readDnsCheck({ record_type: "NS", has_record: false, dns_status: 0, values: [] }),
  });
  assert.equal(emptyAnswer.status, "not-checked");
  assert.equal(emptyAnswer.matched, null);
  assert.equal(emptyAnswer.disagreed, false);

  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = makeFetch({
      domain: "failcheck.example",
      footingProviders: ["Akamai"],
      dnsResponse: { error: "upstream down" },
      dnsStatus: 500,
    });
    const failed = await investigate(
      { ...BASE_SEED, domain: "failcheck.example", start: "2026-12-04" },
      { limits: { placeLookups: 0, budgetMs: 20_000 }, env: {} },
    );
    const q = failed.questions.find((x) => x.capability === "dnsCheck");
    assert.ok(q, "dnsCheck question recorded");
    assert.equal(q.status, "not-checked");
    assert.equal(q.optional, true);
    assert.match(q.answer, /^Not checked:/);
    assert.equal(failed.stats.deferred, 0);
    const f = failed.findings.find((x) => x.kind === "infrastructure" && x.object === "provider:akamai");
    assert.equal(f.verification.disagreed, false);
    assert.equal(f.verification.matched, null);
    assert.equal(f.verification.status, "not-checked");
    const originNode = failed.nodes.find((n) => n.id === failed.origin);
    assert.ok(!originNode.open.some((o) => /disagreement/i.test(o)));

    // Guard check: even if the new map lost an older node, a failed optional #6769 check alone must not keep the old map.
    const prev = {
      nodes: [
        ...failed.nodes,
        { id: "org:removed-example", kind: "organisation", status: "observed", money: [] },
      ],
    };
    assert.equal(keepReason(prev, failed), null);
    // And even if a dnsCheck question were marked deferred directly, stats/guard ignore it.
    assert.equal(
      keepReason(prev, { ...failed, stats: { ...failed.stats, deferred: 0 } }),
      null,
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("infrastructurePass marks agreement and preserves both providers on disagreement", async () => {
  assert.equal(MINERS.dnsCheck.id, "6769");
  assert.equal(MINERS.dnsCheck.slug, "skyclaim-dns-ip-v1");
  const realFetch = globalThis.fetch;

  try {
    // 1. Agreement case
    globalThis.fetch = makeFetch({
      domain: "agree.example",
      footingProviders: ["Akamai"],
      dnsResponse: { name: "agree.example", record_type: "NS", has_record: true, values: ["a1-20.akam.net."], resolver: "dns.google" },
    });
    const agreed = await investigate(
      { ...BASE_SEED, domain: "agree.example" },
      { limits: { placeLookups: 0, budgetMs: 20_000 }, env: {} },
    );
    const acmeAgreedFinding = agreed.findings.find(
      (f) => f.kind === "infrastructure" && f.object === "provider:akamai" && f.verification?.by === "skyclaim-dns-ip-v1",
    );
    assert.ok(acmeAgreedFinding, "Footing NS finding receives SkyClaim DNS cross-check");
    assert.equal(acmeAgreedFinding.verification.matched, true);
    assert.equal(acmeAgreedFinding.verification.disagreed, false);
    assert.ok(agreed.calls.some((c) => c.miner?.id === "6769" && c.ok));

    // 2. Disagreement case: Footing sees Akamai, SkyClaim DNS sees Cloudflare. Neither dropped.
    globalThis.fetch = makeFetch({
      domain: "disagree.example",
      footingProviders: ["Akamai"],
      dnsResponse: { name: "disagree.example", record_type: "NS", has_record: true, values: ["ns1.cloudflare.com."], resolver: "dns.google" },
    });
    const disagreed = await investigate(
      { ...BASE_SEED, domain: "disagree.example", start: "2026-12-02" },
      { limits: { placeLookups: 0, budgetMs: 20_000 }, env: {} },
    );
    const providerIds = disagreed.nodes.filter((n) => n.kind === "provider").map((n) => n.id);
    assert.ok(providerIds.includes("provider:akamai"), "Osuwon Footing provider kept");
    assert.ok(providerIds.includes("provider:cloudflare"), "SkyClaim DNS disagreeing provider added");
    const disFinding = disagreed.findings.find(
      (f) => f.kind === "infrastructure" && f.object === "provider:akamai" && f.verification?.disagreed === true,
    );
    assert.ok(disFinding, "Original Footing finding flagged with disagreement");
    assert.equal(disFinding.verification.matched, false);
    const originNode = disagreed.nodes.find((n) => n.id === disagreed.origin);
    assert.ok(originNode.open.some((o) => /DNS check disagreement on disagree\.example/.test(o)));
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("dnsCheck #6769 routes through Telegraph and respects the shared spending allowance", async () => {
  const realFetch = globalThis.fetch;
  const paidUrls = [];
  globalThis.fetch = makeFetch({
    domain: "budget.example",
    footingProviders: ["Akamai"],
    dnsResponse: { name: "budget.example", record_type: "NS", has_record: true, values: ["a1.akam.net."], resolver: "dns.google" },
    paidUrls,
  });
  const keyEnv = { TELEGRAPH_API_KEY: "tgk_" + "z".repeat(24), TELEGRAPH_URL: "https://node.priced.example" };
  try {
    const allowance = { usd: 0.12, spent: 0, closed: false };
    const g = await withAllowance(allowance, () =>
      investigate({ ...BASE_SEED, domain: "budget.example", rewind: "budget-2026-12", start: "2026-12-03" }, { limits: { placeLookups: 0, budgetMs: 20_000 }, env: keyEnv }),
    );
    assert.ok(
      paidUrls.some((p) => p.endsWith("/engine/ask/6769")),
      `routes #6769 through Telegraph key path (paid=${paidUrls.join(",")}, calls=${g.calls.map((c) => `${c.miner?.id}:${c.transport}:${c.ok}:${c.error}`).join("|")})`,
    );
    assert.ok(allowance.spent <= 0.12 + 1e-9, `spent ${allowance.spent} stays within allowance`);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a DNS disagreement is not counted as a company quote that could not be checked", () => {
  const dns = {
    kind: "infrastructure",
    evidence: [{ quote: "NS acme.example → ns1.cloudflare.com." }],
    verification: { method: "Independent DNS check (#6769) vs Osuwon Footing (#7039)", by: "skyclaim-dns-ip-v1", matched: false },
  };
  const { quotes } = compareProviders({ findings: [dns], nodes: [], calls: [] });
  assert.deepEqual([quotes.match, quotes.miss, quotes.unread, quotes.checkers.size], [0, 0, 0, 0]);
});

test("a provider only the DNS check saw never keeps a later map back", () => {
  const node = { id: "provider:cloudflare", kind: "provider", status: "observed" };
  const seen = { object: node.id, evidence: [{ publisher: "SkyClaim DNS (dns.google)" }] };
  const next = { nodes: [], findings: [], calls: [{ ok: true }, { ok: false, error: "x" }], stats: {} };
  assert.equal(keepReason({ nodes: [node], findings: [seen] }, next), null);
  // One that another source also reported is protected as before.
  const also = { object: node.id, evidence: [{ publisher: "Osuwon Footing" }] };
  assert.match(keepReason({ nodes: [node], findings: [seen, also] }, next), /incomplete/);
});

test("an error inside the DNS check leaves the run and its map standing", async () => {
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = makeFetch({
      domain: "broken.example",
      dnsResponse: { name: "broken.example", record_type: "NS", has_record: true, values: ["a1.akam.net."], resolver: "dns.google" },
    });
    const original = Investigation.prototype.crossCheck;
    Investigation.prototype.crossCheck = async () => {
      throw new Error("unreadable answer");
    };
    try {
      const g = await investigate({ ...BASE_SEED, domain: "broken.example", start: "2026-12-05" }, { limits: { placeLookups: 0, budgetMs: 20_000 }, env: {} });
      const q = g.questions.find((x) => x.capability === "dnsCheck");
      assert.deepEqual([q.status, q.answer], ["not-checked", "Not checked: unreadable answer"]);
      assert.equal(g.stats.deferred, 0);
      assert.equal(keepReason({ nodes: g.nodes }, g), null);
    } finally {
      Investigation.prototype.crossCheck = original;
    }
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a refused DNS check keeps nothing back", async () => {
  const realFetch = globalThis.fetch;
  try {
    for (const dnsStatus of [402, 403, 429]) {
      const domain = `refused${dnsStatus}.example`;
      globalThis.fetch = makeFetch({ domain, dnsResponse: { error: "refused" }, dnsStatus });
      const g = await investigate({ ...BASE_SEED, domain, start: "2026-12-06" }, { limits: { placeLookups: 0, budgetMs: 20_000 }, env: {} });
      assert.equal(g.questions.find((x) => x.capability === "dnsCheck").status, "not-checked");
      assert.equal(g.stats.deferred, 0);
      assert.equal(keepReason({ nodes: g.nodes, findings: g.findings }, g), null);
    }
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("the daily job asks for no DNS cross-check", async () => {
  const realFetch = globalThis.fetch;
  const paidUrls = [];
  try {
    const domain = "job.example";
    globalThis.fetch = makeFetch({ domain, paidUrls, dnsResponse: { name: domain, record_type: "NS", has_record: true, values: ["a1.akam.net."] } });
    const g = await investigate({ ...BASE_SEED, domain, start: "2026-12-07" }, { limits: { placeLookups: 0, budgetMs: 20_000 }, env: {}, dnsCheck: false });
    assert.ok(g.findings.some((f) => f.kind === "infrastructure"), "Footing is still asked");
    assert.ok(!g.questions.some((q) => q.capability === "dnsCheck"));
    assert.ok(!g.calls.some((c) => c.miner?.id === "6769"));
    assert.match(readFileSync(new URL("../api/_lib/cycle.js", import.meta.url), "utf8"), /investigate\(seed, \{[^\n]*dnsCheck: false \}\)/);
  } finally {
    globalThis.fetch = realFetch;
  }
});
