// SPDX-License-Identifier: Apache-2.0
// The miners behind the notice check, the share price sample and the service status sample: one entry per job.
// To swap a source, change its entry here and nothing else. An entry without `endpointUrl` is never asked and is
// shown as "source unavailable". `params` builds the request; `read` returns the answer fields the app uses.

export const UNAVAILABLE = "Source unavailable";

// What one probe saw. A refusal (401, 403, 429) is the site turning the probe away, not an outage.
export const siteState = (status, down) => {
  if ([401, 403, 429].includes(status)) return "restricted";
  if (status >= 500) return "down";
  if (status >= 200 && status < 400) return "up";
  return !status && down ? "down" : "unclear";
};

export const SOURCES = {
  noticeReader: {
    minerRegistrationId: 5230,
    minerSlug: "zk-docgraph",
    endpointUrl: "https://telegraph-s2-docgraph.margyn.workers.dev/extract",
    endpoint: "/extract",
    method: "POST",
    intent: "CONTENT_EXTRACTION_GENERAL",
    role: "Document extraction",
    params: ({ url }) => ({ content: url, fields: "title, date" }),
    read: (d) => d,
  },
  // Second, independent reader. Replaces structured-content-extractor (#6659), whose host Vercel has paused.
  noticeSecondReader: {
    minerRegistrationId: 6121,
    minerSlug: "txlens",
    endpointUrl: "https://telegraph-onchain-tx-lookup-miner.onrender.com/content-extract",
    endpoint: "/content-extract",
    method: "GET",
    intent: "CONTENT_EXTRACTION_GENERAL",
    role: "Second document reader",
    params: ({ url }) => ({ url }),
    read: (d) => (d && typeof d.text === "string" ? { url: d.url, title: d.title, content: d.text, method: "content-extract", as_of: null } : null),
  },
  // Truvian (mrnetwork0001), suggested by Kelly. Replaces asuraproof-asx-equity (#7046). Its price is the median of
  // four market data services and one of them is ASX's own, so agreeing with ASX's quote is not a second source.
  shareQuote: {
    minerRegistrationId: 7052,
    minerSlug: "truvian-asx-price",
    endpointUrl: "https://truth.truvian.xyz/intel/asx/price",
    endpoint: "/price",
    method: "GET",
    intent: "STOCK_PRICE_ASX_EQUITY",
    role: "ASX market quotes",
    readsReference: true,
    params: ({ ticker }) => ({ ticker }),
    read: (d) => d, // { ticker, currency, price_aud }
  },
  // nightshift-netmonitor, by onchaindc. Replaces asuraproof-uptime-probe (#6835). It is sent the host name only.
  uptimeProbe: {
    minerRegistrationId: 6272,
    minerSlug: "nightshift-netmonitor",
    endpointUrl: "https://nightshift-telegraph.vercel.app/api/miner/netmonitor",
    endpoint: "/api/miner/netmonitor",
    method: "GET",
    intent: "SERVER_UPTIME_MONITOR_GENERAL",
    role: "Website check",
    params: ({ host }) => ({ host }),
    read: (d) =>
      d && typeof d.host === "string"
        ? { http_status: d.http_status ?? null, latency_ms: d.latency_ms ?? null, state: siteState(d.http_status, d.uptime_status === "down") }
        : null,
  },
  // TxLens, a separate builder on a separate host. Replaces live-api-health-verifier (#6664).
  uptimePeer: {
    minerRegistrationId: 6121,
    minerSlug: "txlens",
    endpointUrl: "https://telegraph-onchain-tx-lookup-miner.onrender.com/server-uptime",
    endpoint: "/server-uptime",
    method: "GET",
    intent: "SERVER_UPTIME_MONITOR_GENERAL",
    role: "Second website check",
    params: ({ host }) => ({ url: `https://${host}` }),
    read: (d) =>
      d && "http_status" in d
        ? { http_status: d.http_status ?? null, latency_ms: d.avg_latency_ms ?? null, state: siteState(d.http_status, d.state === "Down") }
        : null,
  },
};

// Hindcast, by NFT KING. Used only to settle dated share price forecasts; see forecasts.js.
SOURCES.outcomeResolver = {
  minerRegistrationId: 7082,
  minerSlug: "hindcast",
  endpointUrl: "https://telegraph-hub.belgiumcentral.cloudapp.azure.com/hindcast/resolve",
  endpoint: "/resolve",
  method: "GET",
  intent: "EVENT_OUTCOME_RESOLUTION_GENERAL",
  role: "Forecast settlement",
  params: ({ question }) => ({ question }),
  read: (d) => d, // { outcome: yes | no | unresolved, resolved_at, sources }
};

export const available = (s) => Boolean(s?.endpointUrl && s.minerRegistrationId);
// What a result records about the source that was, or could not be, asked.
export const describe = ({ params, read, role, ...spec }) => spec;
