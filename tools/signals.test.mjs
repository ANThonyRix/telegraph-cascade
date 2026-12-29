// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
import test from "node:test";
import assert from "node:assert/strict";
import { INCIDENTS, CALIBRATION_LEDGER, computeBrierMetrics, cite, replay } from "../api/_lib/cascade-data.js";
import { compareNotice, runCascadeInvestigation } from "../api/investigate.js";
import { deliver, discover, extendLedger, mergeEvents, readIndex } from "../api/_lib/signals.js";
import { createHmac } from "node:crypto";
import { registerHooks } from "node:module";
import handler from "../api/signals.js";
import { updatedCases } from "../api/_lib/current.js";

test("Webhook collector receives a signed copy of the change set only", async () => {
  const env = { CASCADE_WEBHOOK_URL: "https://example.org/events", CASCADE_WEBHOOK_SECRET: "local-test-only" };
  const changes = [{ summary: "Test revision" }];
  let sent;
  const status = await deliver(changes, env, async (url, opts) => {
    sent = { url, ...opts };
    return new Response(null, { status: 204 });
  });
  assert.equal(status, "delivered");
  assert.equal(sent.url, env.CASCADE_WEBHOOK_URL);
  assert.equal(sent.redirect, "error");
  assert.deepEqual(JSON.parse(sent.body).events, changes);
  assert.equal(
    sent.headers["X-Cascade-Signature-256"],
    "sha256=" + createHmac("sha256", env.CASCADE_WEBHOOK_SECRET).update(sent.body).digest("hex"),
  );
  assert.equal(await deliver([], env), "inactive");
});

test("A subsequent state breakdown changes the displayed map and keeps earlier history", () => {
  const bulletin = {
    incidentId: INCIDENTS[0].id,
    source: { at: "2026-12-25", url: "https://example.org/new" },
    summary: "Test update",
    evaluation: { match: true, regions: { NSW: 1, VIC: 0, QLD: 0, SA: 1, NT: 0, TAS: 0, ACT: 0, WA: 0 } },
  };
  const [latest] = updatedCases([
    bulletin,
    { ...bulletin, source: { at: "2026-12-24", url: "https://example.org/prior" } },
  ]);
  assert.equal(latest.replaySteps.at(-2).at, "2026-12-24");
  assert.deepEqual(latest.affectedStates, ["NSW", "SA"]);
  assert.deepEqual(
    latest.branches.flatMap((b) => b.hubs),
    ["ADL"],
  );
  assert.deepEqual(replay(latest, 2), replay(INCIDENTS[0], 2));
  assert.equal(INCIDENTS[0].affectedStates.length, 6);
});

test("Replay cannot leak forecasts, status, money or later notices", () => {
  for (const item of INCIDENTS)
    for (const s of item.replaySteps) {
      const historical = replay(item, s.step);
      assert.deepEqual(Object.keys(historical).sort(), ["asOf", "id", "organisation", "replaySteps"]);
      assert.ok(historical.replaySteps.every((t) => t.at <= s.at));
      assert.equal(historical.asOf, s.at);
    }
});
test("A matching title or an unrelated document cannot corroborate a finding", () => {
  const s = cite("w23"),
    body = "<title>Delivery update</title><p>Daily store deliveries ramping up.</p>";
  const data = { title: "Delivery update", content: "Daily store deliveries ramping up.", url: s.url };
  assert.ok(compareNotice(s, body, data).match);
  for (const extra of [
    { url: "https://example.org" },
    { content: "Daily store deliveries ramping up despite a closure." },
    { content: "" },
    { title: "New update" },
  ]) {
    assert.equal(compareNotice(s, body, { ...data, ...extra }).match, false);
  }
  assert.equal(compareNotice(s, body.replace("Daily", "No"), data).match, false);
});
test("Unmatched and earlier bulletins keep predictions open. Matched observations settle once.", () => {
  const rows = CALIBRATION_LEDGER,
    region = { WA: 0, TAS: 0, NSW: 0, QLD: 0, NT: 1, ACT: 0, VIC: 1, SA: 0 };
  const observed = { evaluation: { match: true, regions: region }, source: { key: "test", at: "2026-12-25" } };
  const settled = extendLedger(rows, [observed, observed]);
  assert.equal(computeBrierMetrics(settled).resolvedCount, 24);
  assert.equal(settled.length, 32);
  assert.equal(settled.find((r) => r.id === "w20-NT").outcome, 1);
  assert.equal(settled.find((r) => r.id === "test-NT").probability, 4 / 5);
  assert.deepEqual(
    extendLedger(rows, [
      { ...observed, source: cite("w18") },
      { ...observed, evaluation: { ...observed.evaluation, match: false } },
    ]),
    rows,
  );
  assert.equal(computeBrierMetrics(rows).unresolvedCount, 8);
});
test("Discovery restricts links to named publisher paths and deduplicates", () => {
  const link =
    '<a href="/au/en/our-newsroom/media-releases/latest-news/2026/a.html"><p class="cmp-teaser__content__title h5">21 December - Services</p></a>';
  const found = discover(link + link + link.replace("/au/", "https://example.org/au/"));
  assert.equal(found.length, 1);
  assert.equal(new URL(found[0].url).hostname, "www.woolworthsgroup.com.au");
});
test("Repeated evidence does not generate a new event. A revision preserves prior wording.", () => {
  const a = { incidentId: "one", source: cite("w23"), summary: "first", evaluation: { result: "Title only" } };
  const old = mergeEvents([], [a]);
  assert.deepEqual(mergeEvents(old, [a]), []);
  const b = mergeEvents(old, [{ ...a, summary: "new" }]);
  assert.equal(b[0].previous, "first");
});
test("A public visitor cannot trigger storage writes or set publisher destinations", async () => {
  const res = { setHeader() {}, end() {} };
  await handler({ url: "/api/signals?run=1", headers: {} }, res);
  assert.equal(res.statusCode, 401);
  const r = await runCascadeInvestigation({ sourceKey: "https://example.org/" });
  assert.equal(r.statusCode, 400);
});

test("A failed read of the version list never replaces it", async () => {
  // A stand-in for Blob storage, whose reads of one file can be made to fail.
  const files = new Map();
  let failing = 0;
  globalThis.testBlob = {
    get: async (name) => {
      if (name.endsWith("history.json") && failing > 0) {
        failing--;
        throw Error("Failed to fetch blob: 503");
      }
      return files.has(name) ? { statusCode: 200, stream: new Response(files.get(name)).body } : null;
    },
    put: async (name, body) => void files.set(name, body),
  };
  const fake = "data:text/javascript,export const get=(n)=>globalThis.testBlob.get(n);export const put=(n,b)=>globalThis.testBlob.put(n,b);export const head=()=>null";
  const hooks = registerHooks({ resolve: (spec, context, next) => (spec === "@vercel/blob" ? { url: fake, shortCircuit: true } : next(spec, context)) });
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.BLOB_READ_WRITE_TOKEN = "local-test-only";
  try {
    const { save, history, latest } = await import("../api/_lib/store.js?fake-storage");
    const graph = (v) => ({ incidentId: "au-test-history", version: v.repeat(12), generatedAt: "2026-12-26T00:00:00Z", stats: {}, calls: [], nodes: [], links: [], findings: [] });
    const listed = async () => (await history("au-test-history")).map((h) => h.version[0]).join("");
    for (const v of ["a", "b", "c"]) await save(graph(v));
    assert.equal(await listed(), "cba");
    failing = 2;
    await save(graph("d"));
    assert.equal(await listed(), "cba", "an unreadable list is left as it is");
    assert.equal((await latest("au-test-history")).version, "d".repeat(12));
    assert.ok(files.has(`cascade/au-test-history/${"d".repeat(12)}.json`), "the new version itself is still stored");
    failing = 1;
    await save(graph("e"));
    assert.equal(await listed(), "ecba", "one failed read is retried");
    failing = 1;
    await assert.rejects(history("au-test-history"), /503/, "a reader is told, not given a shorter list");
  } finally {
    hooks.deregister();
    delete globalThis.testBlob;
    if (token === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = token;
  }
});

test("A notice check that Telegraph turns away says why, and never replaces an earlier reading", async () => {
  const { checkNotice } = await import("../api/investigate.js");
  const { withAllowance } = await import("../api/_lib/telegraph.js");
  const { INCIDENTS, cite } = await import("../api/_lib/records.js");
  const original = globalThis.fetch;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  let publisher = 200;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/api/miners/")) return json({ miner: { activation_status: "active", validation: [{ routable: true }], min_price_usdc: "10000" } });
    if (u.includes("/api/epoch")) return json({ current_epoch: 293 });
    if (u.includes("/engine/ask/")) return json({ message: "This API key is limited to 30 requests a minute.", statusCode: 429 }, 429);
    return new Response("<title>Notice</title>", { status: publisher });
  };
  process.env.TELEGRAPH_API_KEY = "tgk_" + "n".repeat(24);
  try {
    const check = () => withAllowance({ usd: 1, spent: 0 }, () => checkNotice(INCIDENTS[0], cite("w20")));
    const turnedAway = await check();
    assert.match(turnedAway.failed, /^Refused by Telegraph \(HTTP 429\): This API key is limited to 30 requests a minute\./);
    assert.match(turnedAway.summary, /not checked\. Refused by Telegraph/);
    assert.ok(turnedAway.consensus.providers.every((p) => /429/.test(p.error)));

    const good = { ...turnedAway, failed: undefined, summary: "ACT stock availability varies", consensus: { providers: [{ status: "active" }] } };
    const history = mergeEvents([], [good]);
    assert.deepEqual(mergeEvents(history, [turnedAway]), [], "the good reading stays the latest");
    const noted = mergeEvents([], [turnedAway]);
    assert.equal(noted.length, 1, "with nothing to protect, the failure is noted with its reason");
    assert.equal(mergeEvents(noted, [good]).length, 1, "and a real reading replaces it");

    publisher = 403;
    const unreadable = await check();
    assert.match(unreadable.consensus.providers[0].error, /429|^Not sent/);
  } finally {
    delete process.env.TELEGRAPH_API_KEY;
    globalThis.fetch = original;
  }
});

test("A publisher that refuses the direct read makes the check unreadable, not a new reading", async () => {
  const { checkNotice } = await import("../api/investigate.js");
  const { INCIDENTS, cite } = await import("../api/_lib/records.js");
  const original = globalThis.fetch;
  const src = cite("w23");
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u === src.url) return new Response("denied", { status: 403 });
    return new Response(JSON.stringify({ url: src.url, title: "Notice", content: "Daily store deliveries ramping up", text: "Daily store deliveries ramping up" }), { headers: { "content-type": "application/json" } });
  };
  try {
    const r = await checkNotice(INCIDENTS[0], src);
    assert.match(r.failed, /^Page unreadable: the publisher refused or failed the direct read \(HTTP 403\)/);
    assert.equal(r.evaluation.match, false);
  } finally {
    globalThis.fetch = original;
  }
});

test("A dropped connection to the publisher's list is tried once more, and the reason is kept", async () => {
  const dropped = () => Object.assign(Error("fetch failed"), { cause: { code: "ECONNRESET" } });
  let tries = 0;
  const failed = await readIndex(async () => {
    tries++;
    throw dropped();
  });
  assert.equal(tries, 2);
  assert.equal(failed.pages, null);
  assert.match(failed.error, /^Page unreadable: .*fetch failed: ECONNRESET/);
  tries = 0;
  const second = await readIndex(async () => {
    if (!tries++) throw dropped();
    return "<html></html>";
  });
  assert.deepEqual(second, { pages: [], error: null });
  tries = 0;
  const refused = await readIndex(async () => {
    tries++;
    throw Error("HTTP 403");
  });
  assert.equal(tries, 1, "a refusal is not pressed");
  assert.match(refused.error, /HTTP 403/);
});
