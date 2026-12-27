// SPDX-License-Identifier: Apache-2.0
// The miners behind the notice check, the share price sample and the service status sample: one entry per job.
// To swap a source, change its entry here and nothing else. An entry without `endpointUrl` is never asked and is
// shown as "source unavailable". `params` builds the request; `read` returns the answer fields the app uses.

export const UNAVAILABLE = "Source unavailable";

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
  // Waiting for replacements. Fill in the miner, its endpoint and `read`; see docs/SOURCES_WANTED.md.
  uptimeProbe: {
    replaces: "asuraproof-uptime-probe (#6835)",
    minerRegistrationId: null,
    minerSlug: null,
    endpointUrl: null,
    endpoint: null,
    method: "GET",
    intent: "SERVER_UPTIME_MONITOR_GENERAL",
    role: "Service availability",
    params: ({ question }) => ({ question }),
    read: (d) => d, // { http_status }
  },
  uptimePeer: {
    replaces: "live-api-health-verifier (#6664)",
    minerRegistrationId: null,
    minerSlug: null,
    endpointUrl: null,
    endpoint: null,
    method: "GET",
    intent: "API_HEALTH_CHECK_GENERAL",
    role: "Second availability check",
    params: ({ question }) => ({ question }),
    read: (d) => d, // { http_status }
  },
};

export const available = (s) => Boolean(s?.endpointUrl && s.minerRegistrationId);
// What a result records about the source that was, or could not be, asked.
export const describe = ({ params, read, role, ...spec }) => spec;
