// SPDX-License-Identifier: Apache-2.0
// A source that cannot be asked, or cannot read, is shown as unavailable and never filled with another value.
import test from "node:test";
import assert from "node:assert/strict";
import { INCIDENTS } from "../api/_lib/records.js";
import { SOURCES, available } from "../api/_lib/sources.js";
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

test("A source waiting for a replacement is not asked and has no value", async () => {
  const listed = INCIDENTS.find((i) => i.asxTicker);
  const civic = INCIDENTS.find((i) => i.icon === "civic");
  for (const [slot, incident, intent] of [
    ["uptimeProbe", civic, "SERVER_UPTIME_MONITOR_GENERAL"],
  ]) {
    assert.equal(available(SOURCES[slot]), false);
    const { value, hosts } = await offline(() => runCascadeInvestigation({ incidentId: incident.id, intent }));
    assert.equal(value.statusCode, 503);
    assert.equal(value.payload.answer, null);
    assert.equal(value.payload.evaluation.result, "Source unavailable");
    assert.match(value.payload.summary, /source unavailable/);
    assert.deepEqual(hosts, []);
  }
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
