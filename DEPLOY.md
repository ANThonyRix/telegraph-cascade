# Deploy on Vercel's free plan

Limits and prices here were read from each provider's documentation on 27 December 2026. They change, so check them before relying on a figure.

## Before you start

- Vercel's terms limit the free Hobby plan to personal or non-commercial use.
- Hobby limits are a monthly allowance that your other projects draw from too. A team that exceeds one is paused, every project on it included, and usually waits 30 days.
- Do not set any `TELEGRAPH_*` key unless you mean to pay for miner calls. Without keys, Cascade asks each miner's own endpoint and labels it "not via Telegraph".

## Steps

1. Sign in at vercel.com with GitHub. **Add New**, **Project**, then import `ace-coderr/telegraph-cascade`.
2. Framework preset: **Other**. Root directory: leave as is. Leave the build and install settings alone; `vercel.json` sets them. Node 24 comes from `package.json`.
3. Add the environment variable `CRON_SECRET` with a long random value. In PowerShell this makes one:

   ```powershell
   [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
   ```

4. **Deploy.** In the build output, check that there are 10 functions (the free plan allows 12; files under `api/_lib` are shared code, not functions).
5. In the project, open **Storage**, **Create Storage**, **Blob**, **Continue**, set access to **Private**, name it, and **tick "Add a read-write token env var to this connection"**, then **Create**. Vercel leaves that box off by default, and without the token Cascade cannot see its storage. Access cannot be changed later.
6. In **Settings**, **Environment Variables**, check that `BLOB_READ_WRITE_TOKEN` is there, and add `CASCADE_SITE_URL` with your deployment's address (`https://<project>.vercel.app`).
7. **Deployments**, open the latest, **Redeploy**. Variables only apply to new deployments.
8. **Settings**, **Cron Jobs**: `/api/signals?run=1` should be listed, once a day at 05:00 UTC (Hobby runs it some time within that hour).
9. **Firewall**, add one rate limit rule (Hobby includes one per project): request path starts with `/api/`, 60 requests per 60 seconds, per IP address. The app's own caps cover live runs, not raw traffic.
10. Open the site, open an incident, and press **Investigate now** once. If the run is saved, `/api/cascade` shows that incident's `storage` as `blob` (allow 15 minutes for the cache). A run that was incomplete is not saved, and the screen says why.

## Environment variables

| Variable | Needed for | Without it |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | Saved runs, version history, the run count, the daily job | The maps in the repository are shown with their date. Replay, money, footprint and Detonate work. Live runs and the daily job are off |
| `CRON_SECRET` | The daily job | The job is refused. Maps change only when someone runs one |
| `CASCADE_SITE_URL` | Naming your deployment to miners | The repository address is sent |
| `CASCADE_DAILY_LIVE_RUNS` | Live runs per day. Default 3, `0` turns them off | Default applies |
| `CASCADE_VISITOR_LIVE_RUNS` | Live runs per visitor per day. Default 2 | Default applies |
| `CASCADE_WEBHOOK_URL`, `CASCADE_WEBHOOK_SECRET` | Signed change notices to your own receiver | No webhooks |
| `TELEGRAPH_API_KEY` or `TELEGRAPH_PRIVATE_KEY` | Paid calls routed through Telegraph | Direct miner endpoints, free |
| `TELEGRAPH_URL`, `TELEGRAPH_API_URL` | A different Telegraph node or account API | The public defaults |
| `CASCADE_ALLOW_DIRECT` | `0` forbids direct endpoints | Direct endpoints are allowed |
| `CASCADE_MAX_ASK_USD`, `CASCADE_DAILY_LIMIT_USD` | Spending caps when a Telegraph key is set (counted per server instance, so not a hard total) | 0.05 and 2 |

## What Cascade uses

Visits and live runs were measured on a local machine. The daily job is estimated, not measured.

| | Per visit | Per live run | Per daily job |
|---|---|---|---|
| Requests | 19, of which 3 reach a function | 1 | 1 |
| Transfer | about 400 KB compressed | 0.2 to 0.7 MB, more as maps grow | small |
| Function time | under 3 seconds in total | 9 to 23 seconds (60 at most) | about 2 to 3 minutes (5 at most) |
| Processor time | about 0.05 seconds, plus 0.3 for the live feed at most once in 5 minutes | about 1.3 seconds | a few seconds |
| Storage writes | 0 | 5 | about 15 |
| Storage reads | shared: about one in 15 minutes per server instance | about 5 | about 15 |

## How much is safe

**About 500 visits and 3 live runs a day**, with the daily job. That is an estimate from the figures above:

| Monthly allowance (Hobby) | Used at that level |
|---|---|
| Blob writes, 2,000 | about 920 (46%): 450 for the daily job, 465 for live runs |
| Blob reads, 10,000 | about 3,000 to 6,000 (30 to 60%) |
| Fast origin transfer, 10 GB | up to 3 GB (30%) if nothing were cached |
| CDN requests, 1,000,000 | about 285,000 (29%) |
| Active CPU, 4 hours | about 1.1 hours (27%) |
| Provisioned memory, 360 GB-hours | about 25 (7%) |
| Fast data transfer, 100 GB | about 6 GB (6%) |
| Function invocations, 1,000,000 | about 45,000 (5%) |

If your other projects need more room, set `CASCADE_DAILY_LIVE_RUNS` to `1`. To save the most storage writes, remove the `crons` entry from `vercel.json`. Look at **Usage** in the dashboard after the first week.

## Would another free host suit it better?

Vercel needs no code changes, so start there. The others, as their documentation reads today:

| Host, free plan | Fit |
|---|---|
| Cloudflare Workers | No. 10 ms of processor time per request; one live run used about 1.3 seconds |
| Netlify | Poor. 300 credits a month is a hard limit that pauses all your sites, scheduled functions stop at 30 seconds, and the functions would have to move |
| Render | The one that keeps Cascade away from your Vercel allowance. But it sleeps after 15 idle minutes and takes about a minute to wake, has no lasting disk (saved runs are lost), charges for cron jobs, includes 5 GB of traffic a month, and `tools/serve.mjs` would need a small change to accept outside connections |
