# Changes since zkasuran's Telegraph Cascade

Base: commit `f9cbbf0` (25 December 2026). Each change is its own commit after it; `git log f9cbbf0..` shows them.

## Changed files

| File | What changed |
|---|---|
| `api/_lib/cascade.js`, `api/_lib/entities.js` | Whole-word name matching, share codes checked, failed quote checks lower the finding |
| `public/core.js`, `public/app.js`, `public/stage.js`, `public/styles.css` | Replay cut-off, live result kept on screen and named, run limit and kept-map notices, offline source pages shown as text |
| `api/_lib/store.js`, `api/cascade.js`, `api/_lib/cycle.js`, `api/mcp.js`, `tools/bake_cascades.mjs` | Failed reads and failed runs replace nothing; live run caps; fewer storage reads |
| `api/investigate.js`, `api/_lib/telegraph.js`, `api/live-feed.js`, `api/market.js` | One table of sources; unavailable instead of stand-in values |
| `api/_lib/capabilities.js`, `api/_lib/places.js`, `api/incidents.js`, `docs/QUICKSTART.md` | Old site links replaced |
| `api/signals.js`, `api/_lib/signals.js`, `api/detonate.js`, `vercel.json` | Caching; the daily job does nothing without storage on Vercel |
| `public/data/cascades/au-nab-settlement.json`, `public/data/cascades/index.json` | NAB map rebuilt with whole-word matching |
| `tools/cascade.test.mjs`, `tools/signals.test.mjs`, `tools/e2e_verify.mjs`, `verify.sh` | Tests for the above |
| `public/core.js`, `api/_lib/cascade.js`, `api/cascade.js`, `api/mcp.js`, `api/_lib/footprint.js`, `public/app.js`, `public/stage.js`, `public/layout.js`, `public/panels.js`, `public/styles.css` | Affected and possibly exposed are separated: a supplier or customer link alone is not a consequence |
| `public/data/cascades/*.json` | Standings and counts recomputed from the findings already saved; nothing new was asked or added |
| `api/webhooks.js`, `api/_lib/cycle.js`, `api/_lib/signals.js`, `api/_lib/store.js`, `tools/test_api.mjs` | Webhook samples are built by the functions that send the real deliveries |
| `api/_lib/sources.js`, `api/investigate.js`, `tools/sources.test.mjs` | Share price read from `truvian-asx-price` (#7052), suggested by Kelly; not counted as verified against ASX, whose feed it reads. Website check asks `nightshift-netmonitor` (#6272, by onchaindc) and TxLens (#6121) |
| `api/_lib/forecasts.js`, `api/_lib/signals.js`, `tools/forecasts.test.mjs` | Dated ASX share price forecasts settled by Hindcast (#7082, by NFT KING); the question states the forecast date, and an answer that counted from another day, or a yes dated before it, is not accepted. None are listed yet |
| `public/core.js`, `public/app.js`, `public/data/cascades/`, `api/_lib/cascade.js` | Verified quotes (second reads) and share price cross-checks counted separately. Saved maps lose headline matches made on a name's first word, and a share code that belonged to another company |
| `api/_lib/detonate.js`, `api/mcp.js`, `public/app.js` | Detonate says that duration makes no difference for a provider. MCP says when findings are cut off and how to get the rest |
| `public/stage.js`, `public/app.js` | More names on the map at first load; the scenario panel says when two scenarios give the same count. Later: a name may sit a little further out, joined to its node by a line, and nodes a scenario does not count keep a faint name (the Yotpo map went from 4 of 24 names to all 24 on desktop and 23 on a phone) |
| `api/_lib/capabilities.js`, `api/_lib/detonate.js`, `api/_lib/cascade.js`, `public/app.js` | Map depth filter, Countersign Maritime (#6596) with Port of Melbourne in Detonate, and MONEY OWED supplier links (#7116), contributed by Kelly (kellycryptos). Then: register records are not shown as quotes, missing dates stay empty, contract links say "relies on" and are not counted as exposed, assumed delays are labelled |
| `api/_lib/telegraph.js`, `public/app.js`, `public/panels.js` | Ready for a key: an account key names a miner by id, as Telegraph documents; every call says whether it went through Telegraph and links its receipt; a paying deployment does not start Detonate by itself |
| `api/_lib/markets.js`, `api/_lib/cascade.js` | Investor reaction from Truvian #7052 `/reaction` (pull request #2, by mrnetwork0001). Our changes: the call keeps to the run's limits and record, a date held by one history is said so, the price from the same feeds no longer counts as a cross-check, and the Yahoo Finance fallback is labelled |
| `api/_lib/capabilities.js`, `api/_lib/cascade.js`, `api/mcp.js`, `public/panels.js`, `tools/revenue.test.mjs` | Revenue at stake in Follow the money (by AdversarialEval): each listed organisation's reported annual revenue from asx-company-facts #7055, for the last financial year that ended before the incident, shown per day at 1, 7 and 30 days. Labelled modelled, an upper bound and not a loss; never added to the confirmed figures. A figure that is not in Australian dollars, has no year, or belongs to another code is not used |
| `api/_lib/capabilities.js`, `api/_lib/footprint.js`, `tools/footprint.test.mjs` | Footprint shared SaaS and CDN check via Countersign Enrich #6763 (`/enrich`) through the shared budget, matching active observed providers across all saved cascades beyond the 10-domain live DNS cap |
| `api/_lib/budget.js`, `api/_lib/blob.js`, `api/_lib/telegraph.js`, `api/_lib/limits.js`, the request handlers, `api/_lib/cycle.js`, `api/_lib/signals.js`, `tools/budget.test.mjs` | One daily spending limit in shared storage for every path that asks a miner, with a separate share for MCP and a part kept for the daily job; a read race in the counts fixed. Gaps found by onchaindc |
| `api/_lib/telegraph.js`, `api/_lib/cascade.js`, `api/investigate.js`, `api/footprint.js`, `api/detonate.js` | A request that times out is tried once more, inside a deadline set below each function's time limit |
| `api/_lib/cycle.js`, `api/_lib/budget.js`, `api/_lib/store.js`, `public/app.js` | The daily job takes maps in turn, longest waiting first, and keeps back enough for the next one so small spends cannot block a large map. Each incident in the list shows when its map was made |
| `api/_lib/quotes.js`, `tools/reread_quotes.mjs`, `public/data/quote-checks.json`, `api/cascade.js`, `public/core.js`, `public/panels.js` | Supplier and customer quotes of the saved maps re-read by the second page reader (txlens), free. Each is marked matched, not found or page not readable; only a match counts as verified. Those the second reader could not read were then read by the first (zk-docgraph). Where that one also found the quote, here or when a map was built, it is marked "read again by the same reader" and not counted |
| `api/_lib/terms.js`, `api/_lib/detonate.js`, `public/app.js` | Outage length now matters for a provider where a published service agreement was read (AWS EC2, CloudFront and Route 53, Google Workspace, Cloudflare Business): what is owed at each length, quoted and linked. Who is exposed does not change, and where no term was read Detonate still says length changes nothing. Added later: Microsoft Exchange Online. Akamai keeps its agreements in its customer portal and Shopify promises no uptime; Detonate says so with their words |
| `api/_lib/detonate.js`, `public/app.js`, `public/styles.css` | When scenarios give the same count, Live and Detonate show what still differs (rule, depth, timing or weeks assumed). Provider simulations no longer print the lag rule they do not apply |
| `api/_lib/forecasts.js`, `tools/record_forecasts.mjs`, `public/data/share-forecasts.json`, `api/_lib/cascade-data.js`, `api/_lib/records.js`, `api/_lib/signals.js`, `public/app.js` | Dated share price forecasts on five listed companies, recorded 27 December 2026 before the next trading day and settled by Hindcast after 8 January. Every score has "same as last time" beside it. Hindcast is asked once per forecast, after its last day. A second set on the same five, also recorded 27 December, ends 31 December, the ASX's last trading day of 2026 (early close) |
| `api/footprint.js`, `api/_lib/footprint.js`, `api/mcp.js`, `api/_lib/records.js`, `public/app.js` | Footprint takes critical infrastructure sectors, named as in the SOCI Act; says duties may apply and that it is not legal advice |
| `tools/telegraph.test.mjs` | Spending caps and no second paid request, tested with fake keys |
| `README.md`, `SECURITY.md` | Continuation note, credits, limits |

## New files

`api/_lib/guard.js`, `api/_lib/limits.js`, `api/_lib/site.js`, `api/_lib/sources.js`, `tools/guard.test.mjs`, `tools/limits.test.mjs`, `tools/sources.test.mjs`, `tools/standing.test.mjs`, `tools/webhooks.test.mjs`, `tools/retry.test.mjs`, `api/_lib/soci.js`, `docs/TELEGRAPH_SETUP.md`, `tools/soci.test.mjs`, `tools/apply_standing.mjs`, `docs/SOURCES_WANTED.md`, `DEPLOY.md`, `CHANGES.md`.

`LICENSE` and `NOTICE` are unchanged.
