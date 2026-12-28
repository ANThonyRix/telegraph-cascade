// SPDX-License-Identifier: Apache-2.0
// Backcast's chances: shown as it gives them, never filled in, and always with what they rest on.
import test from "node:test";
import assert from "node:assert/strict";
import { readRecovery, recovery, covered } from "../api/_lib/recovery.js";
import { recoveryWords } from "../public/simulate.js";
import { targets } from "../api/_lib/detonate.js";
import handler from "../api/detonate.js";

// Shaped like the answer for Cloudflare on 28 December 2026.
const call = (minutes, probability, hits, tier = "same provider and role", sample = 16) => ({ type: "restore", horizon_minutes: minutes, probability, basis: { tier, sample, hits } });
const run = (calls = [call(60, 0.389, 6), call(240, 0.667, 11), call(1440, 0.944, 16)]) => ({
  scenario: { provider: { name: "Cloudflare" } },
  would_call: [...calls, { type: "dark", probability: 0.24, horizon_minutes: 60 }],
  chain: { levels: [{ level: 0, nodes: [] }, { level: 1, nodes: [{ kind: "company", symbol: "BHP", name: "BHP Group Limited" }, { kind: "vendor", name: "Marketo" }], links: [{ from: "company:BHP", use: "answers its name lookups" }] }] },
});
const board = { backtest: { incidents: 87, score: { overall: { brier: 0.1803, baseline_brier: 0.2163 } } }, live: { score: { overall: { calls: 0 } } } };

test("the three chances, their history and the score are read as given", () => {
  const r = readRecovery(run(), board);
  assert.deepEqual(r.chances.map((c) => [c.hours, c.chance, c.fixed, c.outages, c.own]), [[1, 0.389, 6, 16, true], [4, 0.667, 11, 16, true], [24, 0.944, 16, 16, true]]);
  assert.deepEqual(r.companies, [{ name: "BHP Group Limited", use: "answers its name lookups" }]);
  assert.deepEqual([r.test, r.liveScored], [{ outages: 87, score: 0.1803, baseline: 0.2163 }, 0]);
});
test("a missing, impossible or shrinking chance shows nothing at all", () => {
  for (const bad of [[], [call(60, 0.4, 6), call(240, 0.6, 9)], [call(60, 1.4, 6), call(240, 0.6, 9), call(1440, 0.9, 12)], [call(60, 0.8, 6), call(240, 0.6, 9), call(1440, 0.9, 12)], [call(60, 0.4, 99), call(240, 0.6, 9), call(1440, 0.9, 12)]])
    assert.equal(readRecovery(run(bad), board), null);
  assert.equal(readRecovery(null, null), null);
  const plain = readRecovery(run(), null);
  assert.deepEqual([plain.test, plain.liveScored], [null, null], "without its score the chances still stand, and no score is claimed");
  assert.equal(recoveryWords(plain, 24).test, "");
});
test("the words say whose outages it rests on, and that they were not hacks", () => {
  const own = recoveryWords(readRecovery(run(), board), 168);
  assert.deepEqual(own.chances.map((c) => c.value), ["39%", "67%", "94%"]);
  assert.match(own.picked, /^You picked 7 days\. .* about 6% .* longer than 24 hours\.$/);
  assert.match(own.basis, /16 past outages of Cloudflare .* 16 of them/);
  assert.match(own.basis, /room for a surprise, so it says 94%, not 100%\.$/);
  assert.match(own.limit, /not hacks/);
  assert.match(own.test, /87 past outages.*0\.180 against 0\.216.*did better.*None of its live calls/);
  const borrowed = recoveryWords(readRecovery(run([60, 240, 1440].map((m, i) => call(m, [0.35, 0.67, 0.89][i], [140, 280, 380][i], "every provider", 426))), board), 24, "provider:aws-sydney");
  assert.match(borrowed.basis, /^There is too little history for Cloudflare itself.*426 past outages/);
  assert.doesNotMatch(borrowed.basis, /surprise/);
  assert.match(borrowed.limit, /not only Sydney/);
});
test("every online service that can be simulated is covered, and nothing else is asked for", async () => {
  for (const t of targets()) assert.equal(covered(t.id), t.kind === "provider", t.id);
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (u) => (asked.push(String(u)), new Response(JSON.stringify(/scoreboard/.test(u) ? board : run())));
  const get = async (url) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = JSON.parse(b); } };
    await handler({ method: "GET", url, headers: {} }, res);
    return res;
  };
  try {
    assert.equal((await recovery("provider:google")).service, "Cloudflare");
    assert.ok(asked.some((u) => u === "https://backcast-two.vercel.app/api/detonate?provider=googleworkspace"));
    asked.length = 0;
    assert.equal((await get("/api/detonate?recovery=org:telstra")).statusCode, 404);
    assert.equal((await get("/api/detonate?recovery=https://evil.example")).statusCode, 404);
    assert.equal((await get("/api/detonate?recovery=constructor")).statusCode, 404);
    assert.deepEqual(asked, []);
    assert.equal((await get("/api/detonate?recovery=provider:cloudflare")).body.recovery.chances.length, 3);
    globalThis.fetch = async () => new Response("down", { status: 500 });
    assert.equal((await get("/api/detonate?recovery=provider:cloudflare")).statusCode, 502);
  } finally {
    globalThis.fetch = real;
  }
});
