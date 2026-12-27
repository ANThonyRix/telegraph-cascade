# Three sources Cascade is waiting for

Their hosts answer `402 DEPLOYMENT_DISABLED` (checked 27 December 2026). Until replacements are connected the app shows "source unavailable" for them. Each is a `GET` with one query parameter, `question`, and a JSON answer.

| # | Replaces | Intent | Question the app asks | Inputs | Answer fields it reads |
|---|---|---|---|---|---|
| 1 | `asuraproof-asx-equity` (#7046) | `STOCK_PRICE_ASX_EQUITY` | "What is the current share price of WOW on the ASX in Australian dollars?" (the code changes per incident) | `question` (string) | `ticker` (the same ASX code), `currency` (`"AUD"`), `price_aud` (number above 0) |
| 2 | `asuraproof-uptime-probe` (#6835) | `SERVER_UPTIME_MONITOR_GENERAL` | "Check live server availability, TLS reachability and latency of https://immi.homeaffairs.gov.au." | `question` (string) | `http_status` (integer), read live at the time of asking |
| 3 | `live-api-health-verifier` (#6664) | `API_HEALTH_CHECK_GENERAL` | The same question as 2 | `question` (string) | `http_status` (integer); it must be measured independently of 2, because the app compares the two |

For each replacement we need: the registration number, slug, endpoint URL, method, and one real answer to the question above.

The app checks price 1 against ASX's own quote and reports "Price matched" only when they are equal. To connect one, edit its entry in [`api/_lib/sources.js`](../api/_lib/sources.js) (`shareQuote`, `uptimeProbe` or `uptimePeer`). If its field names differ, map them in that entry's `read`.
