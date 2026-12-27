// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// The published webhook samples must have the shape of what is really sent.
import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createHmac } from "node:crypto";
import webhooks from "../api/webhooks.js";
import { deliverChanges, changeRow } from "../api/_lib/cycle.js";
import { deliver, mergeEvents } from "../api/_lib/signals.js";
import { changeSummary } from "../api/_lib/store.js";
import { checkNotice } from "../api/investigate.js";
import { INCIDENTS } from "../api/_lib/records.js";
import { diff } from "../public/core.js";

const env = { CASCADE_WEBHOOK_URL: "https://receiver.example/hook", CASCADE_WEBHOOK_SECRET: "test-secret" };
const capture = async (send) => {
  let sent;
  const status = await send(async (url, opts) => ((sent = opts), new Response(null, { status: 204 })));
  assert.equal(status, "delivered");
  return { headers: sent.headers, payload: JSON.parse(sent.body), body: sent.body };
};
const keys = (o) => Object.keys(o).sort();
async function samples() {
  const req = Object.assign(Readable.from([]), { method: "GET", url: "/api/webhooks", headers: {} });
  let raw = "";
  await webhooks(req, { setHeader() {}, end: (text) => (raw = text) });
  return JSON.parse(raw);
}
const verify = (sample, header) => assert.equal(sample.headers[header], "sha256=" + createHmac("sha256", "whsec_cascade_demo_verifier_v1").update(JSON.stringify(sample.payload)).digest("hex"));

test("Map-change sample matches a real delivery", async () => {
  const change = diff({ version: "a", nodes: [], links: [], findings: [] }, { version: "b", nodes: [{ id: "x", status: "documented" }], links: [], findings: [{ id: "f", key: "k", statement: "s", status: "confirmed" }] });
  const real = await capture((transport) => deliverChanges([changeRow("au-x", "X", "b", "a", changeSummary(change))], env, transport));
  const { sampleSignedDelivery: sample, webhookSpec } = await samples();
  assert.deepEqual(keys(sample.headers), keys(real.headers));
  assert.deepEqual(keys(sample.payload), keys(real.payload));
  assert.deepEqual(keys(sample.payload.changes[0]), keys(real.payload.changes[0]));
  assert.equal(sample.payload.event, real.payload.event);
  assert.ok(webhookSpec.events.includes(real.payload.event));
  verify(sample, "x-cascade-signature-256");
});

test("Notice-monitor sample matches a real delivery", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ content: "", title: "t" }), { headers: { "content-type": "application/json" } }));
  const inc = INCIDENTS[0];
  const report = await checkNotice(inc, inc.sources[0]);
  const real = await capture((transport) => deliver(mergeEvents([], [report]), env, transport));
  const { sampleNoticeDelivery: sample, webhookSpec } = await samples();
  assert.deepEqual(keys(sample.headers), keys(real.headers));
  assert.deepEqual(keys(sample.payload), keys(real.payload));
  const [s, r] = [sample.payload.events[0], real.payload.events[0]];
  assert.deepEqual(keys(s), keys(r));
  for (const part of ["evaluation", "consensus"]) assert.deepEqual(keys(s[part]), keys(r[part]), part);
  assert.ok(webhookSpec.events.includes(real.payload.event));
  verify(sample, "X-Cascade-Signature-256");
});
