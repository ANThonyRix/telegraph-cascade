// SPDX-License-Identifier: Apache-2.0
// The price and storm risk shown beside a grid loss. Offline: storage, Telegraph and both miners are stand-ins and
// every key is fake, so nothing is paid.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const files = new Map();
let tag = 0;
globalThis.conditionsBlob = {
  get: async (name) => (files.has(name) ? { statusCode: 200, stream: new Response(files.get(name).body).body } : null),
  head: async (name) => ({ etag: files.get(name)?.etag }),
  put: async (name, body) => void files.set(name, { body, etag: `"${++tag}"` }),
};
const fake = "data:text/javascript,export const get=(...a)=>globalThis.conditionsBlob.get(...a);export const put=(...a)=>globalThis.conditionsBlob.put(...a);export const head=(...a)=>globalThis.conditionsBlob.head(...a)";
registerHooks({ resolve: (spec, context, next) => (spec === "@vercel/blob" ? { url: fake, shortCircuit: true } : next(spec, context)) });
const { addConditions, forget } = await import("../api/_lib/conditions.js");
const { detonate } = await import("../api/_lib/detonate.js");

const PRICE = (region) => ({ node_or_zone: region, interval_start: "2026-12-27T12:00:00Z", original_price: "101.96 AUD/MWh", source_url: "https://nemweb.com.au/x" });
const STORM = { answer: "Storm risk is LOW.", location: "Adelaide", risk_level: "LOW", peak_gust_kmh: 54.2, window: "a to b (48 h)" };
let price, storm, asked;
const reply = (x) => new Response(JSON.stringify(x ?? { error: "down" }), { status: x === undefined ? 502 : 200, headers: { "content-type": "application/json" } });
test.beforeEach(() => ((price = PRICE), (storm = STORM), (asked = []), files.clear(), forget()));
globalThis.fetch = async (u) => {
  const url = new URL(String(u));
  if (/power-price|storm-alert/.test(url.pathname)) asked.push(url.searchParams.get("node_or_zone") || url.searchParams.get("location"));
  if (url.pathname === "/api/power-price") return reply(price?.(url.searchParams.get("node_or_zone")));
  if (url.pathname === "/api/storm-alert") return reply(storm);
  throw Error("offline");
};
const loss = (o = {}) => detonate({ target: "grid:sa1", durationHours: 168, scenario: "baseline", states: ["SA"], backupHours: 10, env: {}, ...o });
const same = (r) => JSON.stringify([r.nodes, r.links, r.compare, r.assumptions]);
const MIN = 60_000;

test("Both are shown with the time each was read, and change nothing in the simulation", async () => {
  const plain = same(await loss());
  assert.deepEqual(asked, [], "the simulation itself asks nobody");
  const r = await addConditions(await loss(), {});
  assert.deepEqual([r.now.price.audPerMwh, r.now.price.at, r.now.storm.level, r.now.storm.gustKmh, r.now.city], [101.96, "2026-12-27T12:00:00.000Z", "LOW", 54, "Adelaide"]);
  for (const k of ["price", "storm"]) assert.ok(Math.abs(Date.now() - Date.parse(r.now[k].readAt)) < MIN);
  assert.deepEqual(asked.sort(), ["Adelaide, SA", "SA1"]);
  assert.equal(r.stats.calls, 2);
  assert.equal(same(r), plain);
  storm = { ...STORM, risk_level: "SEVERE", peak_gust_kmh: 140 };
  forget();
  assert.equal(same(await addConditions(await loss(), {})), plain, "a severe storm does not change who is exposed");
});

test("Repeat runs use the kept answers: the price for an hour, the storm risk for three", async () => {
  const at = Date.now();
  const again = async (minutes) => ((asked = []), await addConditions(await loss(), {}, {}, at + minutes * MIN), asked.sort());
  assert.deepEqual(await again(0), ["Adelaide, SA", "SA1"]);
  assert.deepEqual(await again(30), []);
  assert.deepEqual(await again(90), ["SA1"]);
  const r = await addConditions(await loss(), {}, {}, at + 10 * MIN);
  assert.ok(r.calls.every((c) => c.cached), "a kept answer is marked as such");
});

test("Kept answers are shared between servers through private storage", async () => {
  const env = { BLOB_READ_WRITE_TOKEN: "local-test-only" };
  await addConditions(await loss(), env);
  assert.deepEqual([...files.keys()], ["cascade/conditions/SA1.json"]);
  forget();
  asked = [];
  assert.equal((await addConditions(await loss(), env)).now.price.audPerMwh, 101.96);
  assert.deepEqual(asked, []);
});

test("With the day's limit used up, the simulation still runs and says the two were not checked", async () => {
  const env = { BLOB_READ_WRITE_TOKEN: "local-test-only", TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24), CASCADE_DAILY_LIMIT_USD: "0.01", CASCADE_JOB_RESERVE_USD: "0" };
  const r = await addConditions(await loss(), env);
  assert.equal(r.nodes.find((n) => n.id === "you:sa").status, "simulated");
  assert.deepEqual([r.now.price, r.now.storm, asked.length], [null, null, 0]);
  assert.ok(r.openQuestions.some((q) => /not checked, because today's paid calls are used up/.test(q)));
  // An answer kept earlier is still shown, with its own time, until it is six hours old.
  const readAt = new Date(Date.now() - 5 * 60 * MIN).toISOString();
  files.set("cascade/conditions/SA1.json", { etag: '"1"', body: JSON.stringify({ price: { value: { region: "SA1", audPerMwh: 80, at: readAt }, readAt } }) });
  assert.deepEqual((await addConditions(await loss(), env)).now.price, { region: "SA1", audPerMwh: 80, at: readAt, readAt });
  assert.equal((await addConditions(await loss(), env, {}, Date.now() + 2 * 60 * MIN)).now.price, null);
});

test("Missing, broken or wrong-region answers are unknown, never low or zero, and are not kept", async () => {
  let later = Date.now();
  for (const [p, s] of [[undefined, undefined], [() => null, null], [() => ({}), {}], [() => PRICE("NSW1"), { ...STORM, risk_level: "none" }], [() => ({ ...PRICE("SA1"), original_price: null }), { ...STORM, peak_gust_kmh: null }]]) {
    [price, storm, asked] = [p, s, []];
    later += 11 * MIN;
    const r = await addConditions(await loss(), {}, {}, later);
    assert.deepEqual([r.now.price, r.now.storm], [null, null]);
    assert.ok(r.openQuestions.some((q) => /unknown, not low/.test(q)));
    assert.ok(asked.length >= 2, "asked again after ten minutes, because no answer was kept");
  }
  price = (x) => ({ ...PRICE(x), original_price: "-35.2 AUD/MWh" });
  assert.equal((await addConditions(await loss(), {}, {}, later + 11 * MIN)).now.price.audPerMwh, -35.2);
});

test("Only power grid targets are checked", async () => {
  const port = await detonate({ target: "infra:port-of-melbourne", durationHours: 24, scenario: "best", env: {} });
  assert.equal((await addConditions(port, {})).now, undefined);
  assert.deepEqual(asked, []);
});

test("A failed answer is not asked for again for ten minutes, so repeated presses do not pay twice", async () => {
  for (const env of [{}, { BLOB_READ_WRITE_TOKEN: "local-test-only" }]) {
    files.clear();
    forget();
    price = () => undefined;
    const at = Date.now();
    const again = async (minutes) => {
      asked = [];
      const r = await addConditions(await loss(), env, {}, at + minutes * MIN);
      return [asked.sort(), r];
    };
    assert.deepEqual((await again(0))[0], ["Adelaide, SA", "SA1"]);
    for (const minutes of [0, 1, 9]) {
      const [calls, r] = await again(minutes);
      assert.deepEqual(calls, [], `${minutes} minutes`);
      assert.equal(r.now.price, null);
      assert.ok(r.openQuestions.some((q) => /electricity price .* no usable answer/.test(q)));
    }
    price = PRICE;
    assert.deepEqual((await again(11))[0], ["SA1"]);
  }
});

test("Two requests for one place at the same moment share one reading", async () => {
  const both = await Promise.all([addConditions(await loss(), {}), addConditions(await loss(), {})]);
  assert.deepEqual(asked.sort(), ["Adelaide, SA", "SA1"]);
  assert.equal(both[1].now.price.audPerMwh, 101.96);
});
