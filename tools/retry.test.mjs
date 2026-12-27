// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// One retry for a timeout, none for anything else, and never past the time left.
import test from "node:test";
import assert from "node:assert/strict";
import { ask, withDeadline } from "../api/_lib/telegraph.js";

const miner = { id: null, slug: "slow", name: "slow", direct: "https://miner.example/slow", method: "GET", endpoint: "/slow" };
const options = { env: {}, useCache: false };
const answer = () => new Response(JSON.stringify({ ok: 1 }), { headers: { "content-type": "application/json" } });
const hang = (url, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
// A pending timeout signal does not keep Node running, so hold it open while waiting.
async function mocked(t, fetcher) {
  const calls = [];
  t.mock.method(globalThis, "fetch", (url, init) => (String(url).includes("miner.example") ? (calls.push(url), fetcher(url, init, calls.length)) : Promise.resolve(answer())));
  const alive = setInterval(() => {}, 1000);
  t.after(() => clearInterval(alive));
  return calls;
}

test("A timed-out request is tried once more and can succeed", async (t) => {
  const calls = await mocked(t, (url, init, n) => (n === 1 ? hang(url, init) : Promise.resolve(answer())));
  const r = await ask(miner, {}, { ...options, timeout: 30 });
  assert.equal(r.ok, true);
  assert.equal(r.provenance.attempts, 2);
  assert.equal(calls.length, 2);
});

test("Two timeouts end the request", async (t) => {
  const calls = await mocked(t, hang);
  const r = await ask(miner, {}, { ...options, timeout: 30 });
  assert.equal(r.ok, false);
  assert.equal(r.provenance.error, "Timed out");
  assert.equal(calls.length, 2);
});

test("A refusal is not retried", async (t) => {
  const calls = await mocked(t, () => Promise.reject(Error("fetch failed")));
  await ask(miner, {}, options);
  assert.equal(calls.length, 1);
});

test("No retry when the time left is too short", async (t) => {
  const calls = await mocked(t, hang);
  const r = await withDeadline(40, () => ask(miner, {}, options));
  assert.equal(r.ok, false);
  assert.equal(calls.length, 1);
});

test("Node's connect timeout, reported as fetch failed, is retried", async (t) => {
  const failure = () => Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } }));
  const calls = await mocked(t, (url, init, n) => (n === 1 ? failure() : Promise.resolve(answer())));
  const r = await ask(miner, {}, options);
  assert.equal(r.ok, true);
  assert.equal(calls.length, 2);
});
