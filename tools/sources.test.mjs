// SPDX-License-Identifier: Apache-2.0
// A source that cannot be asked, or cannot read, is shown as unavailable and never filled with another value.
import test from "node:test";
import assert from "node:assert/strict";
import { INCIDENTS } from "../api/_lib/records.js";
import { SOURCES } from "../api/_lib/sources.js";
import { ask } from "../api/_lib/telegraph.js";
import { runCascadeInvestigation } from "../api/investigate.js";

const json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const offline = async (run) => {
  const real = globalThis.fetch;
  const hosts = [];
  globalThis.fetch = async (url) => {
    hosts.push(new URL(url).host);
    throw Error("offline");
  };
  try {
    return { value: await run(), hosts };
  } finally {
    globalThis.fetch = real;
  }
};

const civic = INCIDENTS.find((i) => i.icon === "civic");
const site = async (t, first, second) => {
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const u = new URL(url);
    if (u.host.startsWith("nightshift")) return urls.push(u), first();
    if (u.pathname === "/server-uptime") return urls.push(u), second();
    return json({});
  });
  const { payload } = await runCascadeInvestigation({ incidentId: civic.id, intent: "SERVER_UPTIME_MONITOR_GENERAL" });
  return { payload, urls };
};

test("A refused probe reads as restricted, and the first checker is sent the host name only", async (t) => {
  const { payload, urls } = await site(
    t,
    () => json({ host: "immi.homeaffairs.gov.au", http_status: 403, uptime_status: "down" }),
    () => json({ http_status: 403, state: "Degraded" }),
  );
  const sent = urls.find((u) => u.host.startsWith("nightshift"));
  assert.deepEqual([...sent.searchParams], [["host", "immi.homeaffairs.gov.au"]]);
  assert.equal(payload.answer.state, "restricted");
  assert.equal(payload.evaluation.result, "Two checks agree");
  assert.match(payload.summary, /restricted$/);
});

test("When one website checker does not answer, the result is labelled as one check", async (t) => {
  // Past the cache of the test above.
  const later = Date.now() + 3_600_000;
  t.mock.method(Date, "now", () => later);
  const { payload } = await site(
    t,
    () => Promise.reject(Error("offline")),
    () => json({ http_status: 200, state: "Healthy" }),
  );
  assert.equal(payload.answer.state, "up");
  assert.equal(payload.evaluation.result, "One check only");
  assert.equal(payload.evaluation.match, false);
  assert.equal(payload.consensus.providersAnswered, 1);
});

test("A price from a miner that reads ASX's own feed is not verified by agreeing with ASX", async (t) => {
  const listed = INCIDENTS.find((i) => i.asxTicker);
  const code = listed.asxTicker;
  t.mock.method(globalThis, "fetch", async (url) =>
    String(url).includes("asx.api.markitdigital.com")
      ? json({ data: { symbol: code, priceLast: 36.6 } })
      : json({ ticker: code, currency: "AUD", price_aud: 36.6 }),
  );
  const { payload } = await runCascadeInvestigation({ incidentId: listed.id, intent: "STOCK_PRICE_ASX_EQUITY" });
  assert.equal(payload.answer.price_aud, 36.6);
  assert.equal(payload.evaluation.match, false);
  assert.match(payload.evaluation.result, /not a second source/);
});

test("A miner that answers 200 but could not read the page has not answered", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) =>
    String(url).includes("/reader")
      ? json({ error: "extraction_failed", message: "Upstream returned HTTP 403.", status: "unavailable" })
      : json({});
  try {
    const miner = { id: null, slug: "reader", name: "reader", direct: "https://miner.example/reader", method: "GET", endpoint: "/reader" };
    const r = await ask(miner, { url: "https://news.example/a" }, { env: {}, useCache: false });
    assert.equal(r.ok, false);
    assert.equal(r.data, null);
    assert.match(r.provenance.error, /Source unavailable: Upstream returned HTTP 403/);
  } finally {
    globalThis.fetch = real;
  }
});

test("The second reader's answer is read as address, title and text", () => {
  const read = SOURCES.noticeSecondReader.read;
  assert.deepEqual(read({ url: "https://news.example/a", title: "A", text: "Line one\nLine two" }), {
    url: "https://news.example/a",
    title: "A",
    content: "Line one\nLine two",
    method: "content-extract",
    as_of: null,
  });
  assert.equal(read({ url: "https://news.example/a", status: "error" }), null);
});
