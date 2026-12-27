# Two sources Cascade is waiting for

Their hosts answer `402 DEPLOYMENT_DISABLED` (checked 27 December 2026). Until replacements are connected the app shows "source unavailable" for them. The third, the ASX share price, is now asked of `truvian-asx-price` (#7052, Truvian), suggested by Kelly. Each is a `GET` with one query parameter, `question`, and a JSON answer.

| # | Replaces | Intent | Question the app asks | Inputs | Answer fields it reads |
|---|---|---|---|---|---|
| 1 | `asuraproof-uptime-probe` (#6835) | `SERVER_UPTIME_MONITOR_GENERAL` | "Check live server availability, TLS reachability and latency of https://immi.homeaffairs.gov.au." | `question` (string) | `http_status` (integer), read live at the time of asking |
| 2 | `live-api-health-verifier` (#6664) | `API_HEALTH_CHECK_GENERAL` | The same question as 1 | `question` (string) | `http_status` (integer); it must be measured independently of 1, because the app compares the two |

For each replacement we need: the registration number, slug, endpoint URL, method, and one real answer to the question above.

To connect one, edit its entry in [`api/_lib/sources.js`](../api/_lib/sources.js) (`uptimeProbe` or `uptimePeer`). If its field names differ, map them in that entry's `read`.
