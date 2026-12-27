// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// The two deliveries Cascade sends, built by the same functions that send them and signed with a public demo key.
import { INCIDENTS } from "./_lib/cascade-data.js";
import { input, send } from "./_lib/io.js";
import { snapshot, changeSummary } from "./_lib/store.js";
import { changeRow, changeDelivery } from "./_lib/cycle.js";
import { mergeEvents, noticeDelivery } from "./_lib/signals.js";
import { compareNotice } from "./investigate.js";
import { diff, projectAsOf } from "../public/core.js";

const DEMO_KEY = "whsec_cascade_demo_verifier_v1";

// The changes between two dates of a saved map, so the sample holds nothing made up.
function mapChanges(inc) {
  const map = snapshot(inc.id);
  if (!map) return [];
  const change = diff(projectAsOf(map, inc.reportedAt || map.seed.start), map);
  return [changeRow(inc.id, map.seed.name, map.version, change.from, changeSummary(change))];
}

// A notice report in which no notice was read, so it claims nothing.
function noticeSample(inc) {
  const source = inc.sources[0];
  return {
    ok: false,
    incidentId: inc.id,
    executedAt: new Date().toISOString(),
    question: `What does ${source.label} say about ${inc.title.toLowerCase()}?`,
    summary: "Sample delivery. No miner was asked and no notice was read.",
    source,
    evaluation: compareNotice(source, "", null),
    consensus: { providersQueried: 0, providers: [] },
    answer: { url: source.url, title: "", matchedText: null, method: null, asOf: null },
    provenance: { intent: null, telegraphEpoch: null },
    autonomousFollowUpQuestions: [],
  };
}

const sample = (event, { headers, body }) => ({ event, headers, payload: JSON.parse(body) });

export default async function handler(req, res) {
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");

  let body = {};
  if (req.method === "POST") {
    try {
      body = await input(req);
    } catch {
      return send(res, { ok: false, error: "Invalid request" }, 400);
    }
  }

  const inc = INCIDENTS.find((x) => x.id === (body.incidentId ?? INCIDENTS[0].id));
  if (!inc) return send(res, { ok: false, error: "Unknown incident" }, 400);

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      ok: true,
      note: "Samples, signed with a public demo key. Real deliveries are signed with CASCADE_WEBHOOK_SECRET over the exact body.",
      webhookSpec: {
        headerSignature: "X-Cascade-Signature-256",
        algorithm: "HMAC-SHA256",
        events: ["cascade.changed", "cascade.incident.material_delta"],
      },
      sampleSignedDelivery: sample("cascade.changed", changeDelivery(mapChanges(inc), DEMO_KEY)),
      sampleNoticeDelivery: sample("cascade.incident.material_delta", noticeDelivery(mergeEvents([], [noticeSample(inc)]), DEMO_KEY)),
    }),
  );
}
