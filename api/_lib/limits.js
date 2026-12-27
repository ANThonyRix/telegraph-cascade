// SPDX-License-Identifier: Apache-2.0
// Live runs are the costly part of Cascade, so they are capped: so many a day in total, and so many per visitor.
// The count is kept in Blob storage, where every server instance sees it. A deployment on Vercel without that
// storage cannot count across instances, so live runs are off there. A count that cannot be read or written refuses.
//   CASCADE_DAILY_LIVE_RUNS    default 5, 0 turns live runs off
//   CASCADE_VISITOR_LIVE_RUNS  default 2
import { createHash } from "node:crypto";
import { get, put, head } from "@vercel/blob";
import { bounded } from "./io.js";

const whole = (value, fallback) => (/^\d{1,5}$/.test(String(value ?? "").trim()) ? Number(value) : fallback);
export const liveLimits = (env = process.env) => ({ daily: whole(env.CASCADE_DAILY_LIVE_RUNS, 5), visitor: whole(env.CASCADE_VISITOR_LIVE_RUNS, 2) });

const RESET = "Counts reset at 00:00 UTC.";
const memory = new Map();

// Only a salted hash of the address is kept, and only for the day.
function visitorOf(req, day, env) {
  const h = req?.headers || {};
  const address = String(h["x-real-ip"] || h["x-forwarded-for"] || req?.socket?.remoteAddress || "unknown").split(",")[0].trim();
  return createHash("sha256").update(`${day}|${env.CRON_SECRET || "cascade"}|${address}`).digest("hex").slice(0, 16);
}

function count(usage, visitor, limits) {
  if (usage.total >= limits.daily) return `Today's limit of ${limits.daily} live runs has been reached. ${RESET}`;
  if ((usage.visitors[visitor] || 0) >= limits.visitor) return `You have used your ${limits.visitor} live runs for today. ${RESET}`;
  usage.total++;
  usage.visitors[visitor] = (usage.visitors[visitor] || 0) + 1;
  return null;
}

async function countInStorage(day, visitor, limits) {
  const name = `cascade/usage/${day}.json`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const file = await get(name, { access: "private", useCache: false, abortSignal: AbortSignal.timeout(6000) });
      const usage = file?.statusCode === 200 ? JSON.parse(await bounded(file.stream, 1_000_000)) : { total: 0, visitors: {} };
      const refused = count(usage, visitor, limits);
      if (refused) return refused;
      // Write only over the version that was read, so two runs starting together are both counted.
      const etag = file ? (await head(name, { abortSignal: AbortSignal.timeout(6000) }))?.etag : null;
      await put(name, JSON.stringify(usage), {
        access: "private",
        contentType: "application/json",
        allowOverwrite: Boolean(etag),
        ...(etag ? { ifMatch: etag } : {}),
        abortSignal: AbortSignal.timeout(12000),
      });
      return null;
    } catch {}
  }
  return "Live runs are paused: today's run count could not be saved.";
}

/** Claims one live run. Returns { ok: true }, or { ok: false, message } saying why it may not start. */
export async function takeRun(req, env = process.env) {
  const limits = liveLimits(env);
  if (!limits.daily || !limits.visitor) return { ok: false, message: "Live runs are turned off on this deployment." };
  const day = new Date().toISOString().slice(0, 10);
  const visitor = visitorOf(req, day, env);
  let message;
  if (env.BLOB_READ_WRITE_TOKEN) message = await countInStorage(day, visitor, limits);
  else if (env.VERCEL) message = "Live runs are off on this deployment: it has no storage to count them.";
  else {
    if (!memory.has(day)) memory.clear(), memory.set(day, { total: 0, visitors: {} });
    message = count(memory.get(day), visitor, limits);
  }
  return message ? { ok: false, message } : { ok: true };
}
