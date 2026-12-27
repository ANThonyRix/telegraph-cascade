# Turning on calls through Telegraph

Cascade is ready for it, and has only been tested with a fake key. No paid call has been made. Without a key every miner is asked at the miner's own endpoint, free.

## What Ahmed must provide

One of these, not both:

1. **A Telegraph account API key** (it starts with `tgk_`, or the older Anjoman prefix). Calls are paid by that account.
2. **The private key of a wallet made only for this app** (`0x` followed by 64 hex characters), with Telegraph escrow funded on the network the node uses (the project notes say Sepolia). Fund it with `npx -y @telegraphprotocol/telegraph-protocol-mcp fund`. Never a personal wallet, and never the Osuwon wallet.

Also confirm the two spending limits below, or accept the defaults.

## Where you enter it

1. Open Vercel, then the project `telegraph-cascade-community`, then Settings, then Environment Variables.
2. Add `TELEGRAPH_API_KEY` (option 1) or `TELEGRAPH_PRIVATE_KEY` (option 2). Choose Production only and mark it Sensitive.
3. Optional: `CASCADE_MAX_ASK_USD` (most for one call, default 0.05) and `CASCADE_DAILY_LIMIT_USD` (most for one day, default 2).
4. Redeploy the latest deployment so the new values are read.

Do not send the key in a chat, and do not put it in a file in the repository.

## What starts spending

- The daily job, every day, from the first run after the redeploy.
- Each live run a visitor starts (3 a day at most by default).

The daily limit is counted by each server instance, so it is not a hard total. Put into the wallet or account only what you are prepared to spend.

A request that may already have been charged is not retried when it times out. Free requests are retried once.

## Checking it worked

Run one investigation. The run summary then says how many calls went through Telegraph, and each call record shows the transport and any receipt.
