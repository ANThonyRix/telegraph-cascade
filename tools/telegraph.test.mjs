// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Telegraph direct miner requests: signing, the 402 escrow handshake, transport labelling and fallbacks.
import test from "node:test";
import assert from "node:assert/strict";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { personalSign, addressOf, escrowChallenge, escrowHeader, transport, ask as unbudgeted, withAllowance } from "../api/_lib/telegraph.js";

// Paid requests are made inside an allowance, as budget.js gives one.
const ask = (...args) => withAllowance({ usd: 10, spent: 0 }, () => unbudgeted(...args));

const PK = "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318"; // public test key, never funded
const MESSAGE = "Telegraph Escrow Payment\n\nWallet: x\nNonce: 0x01";
// Produced by viem's account.signMessage for the same key and message.
const VIEM_SIGNATURE =
  "0xdbecc43e42c17f565d262d0a8194cb47c978ee87d405779b0fb6b8537ffab2ed258fe57cef4ac1a6a81411a4c1f1ec11e7e04d3df1ca8acef6e0cae9ed5951e31b";

const CHALLENGE = {
  accepts: [
    { scheme: "exact", price: "$0.01", network: "eip155:84532", payTo: "0xC0A3FB6d3F1f4B54617d29ffbdA4663Af5F96e2e" },
    {
      scheme: "escrow",
      price: "$0.01",
      network: "eip155:11155111",
      payTo: "0x72a70e949362670bf8bcead24efc5b8f950aa08b",
      extra: {
        message:
          "Telegraph Escrow Payment\n\nWallet: {from}\nPay To: 0x72a70e949362670bf8bcead24efc5b8f950aa08b\nNetwork: eip155:11155111\nAmount: 10000 uUSDC\nResource: /v1/ask/7039\nNonce: {nonce}\nValid After: {validAfter}\nValid Before: {validBefore}",
        resource: "/v1/ask/7039",
      },
    },
  ],
};
const MINER = { id: "7039", slug: "osuwon-footing", name: "Osuwon", intent: "DNS_RECORD_LOOKUP_GENERAL", endpoint: "/footing", method: "GET", direct: "https://miner.example/footing" };

function recover(message, signature) {
  const enc = new TextEncoder();
  const body = enc.encode(message);
  const prefix = enc.encode(`\x19Ethereum Signed Message:\n${body.length}`);
  const all = new Uint8Array(prefix.length + body.length);
  all.set(prefix);
  all.set(body, prefix.length);
  const raw = Buffer.from(signature.slice(2), "hex");
  const sig = secp256k1.Signature.fromBytes(raw.subarray(0, 64), "compact").addRecoveryBit(raw[64] - 27);
  const pub = sig.recoverPublicKey(keccak_256(all)).toBytes(false);
  return "0x" + Buffer.from(keccak_256(pub.slice(1)).slice(-20)).toString("hex");
}

function withFetch(router, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => router(String(url), opts);
  return fn().finally(() => (globalThis.fetch = original));
}
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const registry = (url) =>
  url.includes("/api/miners/")
    ? json({ miner: { registration_id: 7039, slug: "osuwon-footing", activation_status: "active", validation: [{ routable: true }], min_price_usdc: "10000" } })
    : url.endsWith("/api/epoch")
      ? json({ current_epoch: 265 })
      : null;

test("EIP-191 signatures match viem byte for byte and recover to the signer", () => {
  assert.equal(personalSign(MESSAGE, PK), VIEM_SIGNATURE);
  assert.equal(addressOf(PK), "0x2c7536E3605D9C16a7a3D7b1898e529396a65c23");
  assert.equal(recover(MESSAGE, VIEM_SIGNATURE), addressOf(PK).toLowerCase());
});

test("The escrow header signs the node's own message with the wallet lowercased", () => {
  const ch = escrowChallenge(new Headers(), CHALLENGE);
  assert.equal(ch.scheme, "escrow");
  assert.equal(ch.amount, "10000");
  const env = JSON.parse(Buffer.from(escrowHeader(ch, PK, 1_800_000_000), "base64").toString());
  assert.equal(env.scheme, "escrow");
  assert.equal(env.network, "eip155:11155111");
  const a = env.payload.authorization;
  assert.equal(a.value, "10000");
  assert.equal(Number(a.validBefore) - Number(a.validAfter), 70);
  const message = CHALLENGE.accepts[1].extra.message
    .replace("{from}", a.from.toLowerCase())
    .replace("{nonce}", a.nonce)
    .replace("{validAfter}", a.validAfter)
    .replace("{validBefore}", a.validBefore);
  assert.equal(recover(message, env.payload.signature), addressOf(PK).toLowerCase());
});

test("The PAYMENT-REQUIRED header is preferred over the JSON body", () => {
  const header = Buffer.from(JSON.stringify({ accepts: [{ scheme: "escrow", amount: "20000", network: "eip155:11155111", payTo: "0x1", extra: { message: "m {from}" } }] })).toString("base64");
  const ch = escrowChallenge(new Headers({ "payment-required": header }), CHALLENGE);
  assert.equal(ch.amount, "20000");
  assert.equal(ch.priceUsd, 0.02);
});

test("Transport follows server configuration only", () => {
  assert.equal(transport({}), "direct-endpoint");
  assert.equal(transport({ CASCADE_ALLOW_DIRECT: "0" }), "none");
  assert.equal(transport({ TELEGRAPH_PRIVATE_KEY: PK }), "telegraph-escrow");
  assert.equal(transport({ TELEGRAPH_API_KEY: "anjoman_" + "x".repeat(24) }), "telegraph-key");
  assert.equal(transport({ TELEGRAPH_PRIVATE_KEY: "not-a-key" }), "direct-endpoint");
});

test("A Telegraph ask pays the 402 escrow challenge and records the receipt", () =>
  withFetch(async (url, opts) => {
    const r = registry(url);
    if (r) return r;
    assert.ok(url.endsWith("/engine/v1/ask/7039"), url);
    const body = JSON.parse(opts.body);
    assert.deepEqual(body, { method: "GET", endpoint: "/footing", payload: { organisation: "Coles", depth: 3 } });
    if (!opts.headers["X-PAYMENT"]) return json(CHALLENGE, 402);
    const receipt = Buffer.from(JSON.stringify({ receipt_hash: "0xabc", epoch_id: 265 })).toString("base64");
    return json({ result: { ok: 1 }, miner_id: "7039", miner_name: "Osuwon Footing", cost_usd: 0.01 }, 200, { "x-payment-response": receipt });
  }, async () => {
    const r = await ask(MINER, { organisation: "Coles", depth: 3 }, { env: { TELEGRAPH_PRIVATE_KEY: PK }, useCache: false });
    assert.equal(r.ok, true);
    assert.deepEqual(r.data, { ok: 1 });
    assert.equal(r.provenance.transport, "telegraph-escrow");
    assert.equal(r.provenance.routedThroughTelegraph, true);
    assert.equal(r.provenance.receipt.receipt_hash, "0xabc");
    assert.equal(r.provenance.costUsd, 0.01);
    assert.equal(r.provenance.telegraphEpoch, 265);
    assert.equal(r.provenance.answeredBy.id, "7039");
  }));

test("A refused payment is a failure, never a silent direct call, when the miner is routable", () =>
  withFetch(async (url) => {
    const r = registry(url);
    if (r) return r;
    if (url.includes("miner.example")) throw Error("must not call the miner directly");
    return json({ ...CHALLENGE, reason: "insufficient escrow" }, 402);
  }, async () => {
    const r = await ask(MINER, { organisation: "Coles" }, { env: { TELEGRAPH_PRIVATE_KEY: PK }, useCache: false });
    assert.equal(r.ok, false);
    assert.equal(r.provenance.transport, "telegraph-escrow");
    assert.match(r.provenance.error, /HTTP 402|insufficient|payment/i);
  }));

test("Without Telegraph credentials the miner endpoint is used and labelled as such", () =>
  withFetch(async (url) => registry(url) || json({ result: { answer: "ok" } }), async () => {
    const r = await ask(MINER, { organisation: "Coles", depth: 3 }, { env: {}, useCache: false });
    assert.equal(r.ok, true);
    assert.equal(r.provenance.transport, "direct-endpoint");
    assert.equal(r.provenance.routedThroughTelegraph, false);
    assert.equal(r.provenance.url, "https://miner.example/footing");
    assert.equal(r.provenance.registration.activation, "active");
  }));

test("The price cap refuses a dearer miner before anything is signed", () => {
  const paid = [];
  return withFetch(async (url, opts) => {
    const r = registry(url);
    if (r) return r;
    if (opts.headers["X-PAYMENT"]) paid.push(url);
    return json(CHALLENGE, 402);
  }, async () => {
    const r = await ask(MINER, { organisation: "Aldi" }, { env: { TELEGRAPH_PRIVATE_KEY: PK, CASCADE_MAX_ASK_USD: "0.000001" }, useCache: false });
    assert.match(r.provenance.error, /exceeds CASCADE_MAX_ASK_USD/);
    assert.deepEqual(paid, []);
  });
});

test("An account key is used as a bearer token and the daily cap stops further calls", () => {
  const env = { TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24), CASCADE_DAILY_LIMIT_USD: "0.000001" };
  const asked = [];
  return withFetch(async (url) => {
    const r = registry(url);
    if (r) return r;
    asked.push(url);
    return json({});
  }, async () => {
    const r = await ask(MINER, { organisation: "Metcash" }, { env, useCache: false });
    assert.equal(r.provenance.transport, "telegraph-key");
    assert.match(r.provenance.error, /Daily limit reached/);
    assert.deepEqual(asked, []);
  });
});

test("A paid request that times out is not sent a second time", () => {
  let paidSends = 0;
  const alive = setInterval(() => {}, 1000);
  return withFetch(async (url, opts) => {
    const r = registry(url);
    if (r) return r;
    if (!opts.headers["X-PAYMENT"]) return json(CHALLENGE, 402);
    paidSends++;
    return new Promise((_, reject) => opts.signal.addEventListener("abort", () => reject(opts.signal.reason)));
  }, async () => {
    const r = await ask(MINER, { organisation: "Amazon" }, { env: { TELEGRAPH_PRIVATE_KEY: PK }, useCache: false, timeout: 40 });
    assert.equal(r.provenance.error, "Timed out");
    assert.equal(paidSends, 1);
  }).finally(() => clearInterval(alive));
});

test("Without a reserved allowance nothing is paid for", () => {
  const env = { TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24) };
  const sent = [];
  return withFetch(async (url) => {
    const r = registry(url);
    if (r) return r;
    sent.push(url);
    return json({});
  }, async () => {
    const r = await unbudgeted(MINER, { organisation: "Kmart" }, { env, useCache: false });
    assert.match(r.provenance.error, /No spending allowance was reserved/);
    assert.deepEqual(sent, []);
  });
});

test("An account key names the miner by id, and a call that was never sent is not called routed", () => {
  const env = { TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24) };
  const receipt = { receipt_hash: "0x" + "ab".repeat(32), epoch_id: 314, amount_uusdc: "10000" };
  const sent = [];
  return withFetch(async (url) => {
    const r = registry(url);
    if (r) return r;
    sent.push(String(url));
    return json({ result: { result: { ok: 1 }, cost_usd: 0.01 }, receipt });
  }, async () => {
    const done = await ask(MINER, { organisation: "Myer" }, { env, useCache: false });
    assert.ok(sent[0].endsWith("/engine/ask/" + MINER.id), sent[0]);
    assert.equal(done.provenance.routedThroughTelegraph, true);
    assert.equal(done.provenance.receiptUrl, "https://devnode.telegraphprotocol.com/v1/blocks/314/deliveries/" + receipt.receipt_hash);
    const refused = await unbudgeted(MINER, { organisation: "David Jones" }, { env, useCache: false });
    assert.equal(sent.length, 1);
    assert.equal(refused.provenance.routedThroughTelegraph, false);
    assert.equal(refused.provenance.receiptUrl, null);
  });
});

// The key path: what is set aside is the miner's listed price, read from the node, then corrected to the real cost.
// Each case uses its own node address, so that no price comes from the cache.
async function keyCall(node, { listed, cost, status = 200, allowance = 1, env = {} }) {
  const seen = { sent: 0, held: null };
  const spending = { usd: allowance, spent: 0, closed: false };
  const out = await withFetch(async (url) => {
    if (url.includes("/api/miners/"))
      return listed === "unreadable" ? json({ error: "down" }, 500) : json({ miner: { registration_id: 7039, activation_status: "active", validation: [{ routable: true }], ...(listed == null ? {} : { min_price_usdc: listed }) } });
    if (url.endsWith("/api/epoch")) return json({ current_epoch: 265 });
    seen.sent++;
    seen.held = spending.spent;
    return json(status === 200 ? { result: { result: { ok: 1 }, ...(cost == null ? {} : { cost_usd: cost }) } } : { error: "no" }, status);
  }, () => withAllowance(spending, () => unbudgeted(MINER, { organisation: node }, { env: { TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24), TELEGRAPH_URL: `https://${node}.example`, ...env }, useCache: false })));
  return { ...seen, spent: Number(spending.spent.toFixed(6)), error: out.provenance.error };
}

test("The key path reserves the miner's listed price and counts what the call cost", async () => {
  assert.deepEqual(await keyCall("listed", { listed: "20000" }), { sent: 1, held: 0.02, spent: 0.02, error: null });
  assert.deepEqual(await keyCall("costed", { listed: "20000", cost: 0.015 }), { sent: 1, held: 0.02, spent: 0.015, error: null });
  assert.equal((await keyCall("failed", { listed: 20000, status: 500 })).spent, 0, "a failed request is given back");
});

test("A listed price above the per-call maximum is refused before anything is sent", async () => {
  const over = await keyCall("dear", { listed: "60000" });
  assert.deepEqual([over.sent, over.spent], [0, 0]);
  assert.match(over.error, /exceeds CASCADE_MAX_ASK_USD/);
});

test("A price that cannot be read reserves the per-call maximum", async () => {
  for (const [node, listed] of [["down", "unreadable"], ["unpriced", null], ["garbled", "n/a"]]) {
    const r = await keyCall(node, { listed });
    assert.deepEqual([r.held, r.spent], [0.05, 0.05], node);
  }
  assert.equal((await keyCall("told", { listed: null, cost: 0.01 })).spent, 0.01, "a stated cost still corrects it");
  const short = await keyCall("short", { listed: null, allowance: 0.04 });
  assert.deepEqual([short.sent, short.spent], [0, 0]);
  assert.match(short.error, /allowance is used up/);
});

// 28 December 2026: the daily job sent far more than 30 requests in its first minute. Telegraph answered 30 and refused
// the rest with 429, so both maps were kept and every notice check said "Source unavailable".
const MESSAGE_429 = "This API key is limited to 30 requests a minute.";
function limitedEngine(windowMs, limit = 30) {
  const seen = { answered: 0, refused: 0, times: [] };
  const router = (url) => {
    if (url.includes("/api/miners/")) return json({ miner: { registration_id: 7039, activation_status: "active", validation: [{ routable: true }], min_price_usdc: "10000" } });
    if (url.endsWith("/api/epoch")) return json({ current_epoch: 293 });
    const now = Date.now();
    seen.times = seen.times.filter((t) => now - t < windowMs);
    if (seen.times.length >= limit) return seen.refused++, json({ message: MESSAGE_429, statusCode: 429 }, 429);
    seen.times.push(now);
    seen.answered++;
    return json({ result: { result: { ok: 1 }, cost_usd: 0.01 } });
  };
  return { seen, router };
}
// Each case has its own key, so that no case inherits another's minute.
const keyEnv = (name, extra = {}) => ({ TELEGRAPH_API_KEY: "tgk_" + name.repeat(24), TELEGRAPH_URL: `https://${name}.node.example`, ...extra });
const many = (n, env, options = {}) => Promise.all(Array.from({ length: n }, (_, i) => unbudgeted(MINER, { organisation: "Org " + i }, { env, useCache: false, ...options })));

test("Forty-five requests at once stay inside Telegraph's 30 a minute, and all are answered", () => {
  const engine = limitedEngine(300);
  const spending = { usd: 1, spent: 0, closed: false };
  return withFetch(async (url) => engine.router(url), async () => {
    const out = await withAllowance(spending, () => many(45, keyEnv("p", { TELEGRAPH_KEY_MINUTE_MS: "400" })));
    assert.deepEqual([engine.seen.answered, engine.seen.refused], [45, 0]);
    assert.ok(out.every((r) => r.ok));
    assert.equal(Number(spending.spent.toFixed(2)), 0.45);
  });
});

test("A request Telegraph refuses for the minute is sent again once the minute has passed, and charged once", () => {
  const engine = limitedEngine(200, 1);
  const spending = { usd: 1, spent: 0, closed: false };
  return withFetch(async (url) => engine.router(url), async () => {
    const out = await withAllowance(spending, () => many(2, keyEnv("q", { TELEGRAPH_KEY_MINUTE_MS: "300" })));
    assert.deepEqual([engine.seen.answered, engine.seen.refused], [2, 1]);
    assert.ok(out.every((r) => r.ok));
    assert.equal(Number(spending.spent.toFixed(2)), 0.02);
  });
});

test("A call with no time to wait for the minute says who stopped it, and costs nothing", () => {
  const engine = limitedEngine(60_000, 1);
  const spending = { usd: 1, spent: 0, closed: false };
  return withFetch(async (url) => engine.router(url), async () => {
    const env = keyEnv("r");
    const [first] = await withAllowance(spending, () => many(1, env));
    const [refused] = await withAllowance(spending, () => many(1, env, { deadline: Date.now() + 5_000 }));
    assert.ok(first.ok);
    assert.equal(refused.provenance.error, `Refused by Telegraph (HTTP 429): ${MESSAGE_429}`);
    const [held] = await withAllowance(spending, () => many(1, env, { deadline: Date.now() + 5_000 }));
    assert.match(held.provenance.error, /^Not sent: Telegraph allows a key 30 requests a minute/);
    assert.equal(held.provenance.routedThroughTelegraph, false);
    assert.equal(engine.seen.refused, 1, "nothing more is sent into a used minute");
    assert.equal(Number(spending.spent.toFixed(2)), 0.01);
  });
});

test("A call our own budget stops says so", () =>
  withFetch(async (url) => limitedEngine(1000).router(url), async () => {
    const [r] = await withAllowance({ usd: 0.001, spent: 0 }, () => many(1, keyEnv("s")));
    assert.equal(r.provenance.error, "Refused by our budget: This run's spending allowance is used up");
  }));
