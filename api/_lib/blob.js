// SPDX-License-Identifier: Apache-2.0
// A count kept in private Blob storage and changed by many requests at once: today's spend and today's live runs.
// Reading the text and then asking for its ETag is not enough: a write in between would pair an old total with a
// new ETag and be overwritten. So the ETag is asked for before and after the read, and the two must agree.
import { get, put, head } from "@vercel/blob";
import { bounded } from "./io.js";

export async function readState(name) {
  const file = await get(name, { access: "private", useCache: false, abortSignal: AbortSignal.timeout(6000) });
  if (!file || file.statusCode !== 200) return null;
  return JSON.parse(await bounded(file.stream, 1_000_000));
}
// The strong ETag a write can be guarded with, or null when there is no file yet.
const tagOf = (name) =>
  head(name, { abortSignal: AbortSignal.timeout(6000) }).then(
    (h) => h?.etag || null,
    () => null,
  );

// Requests in one instance take turns, so they do not collide with each other.
const queues = new Map();
function inTurn(name, fn) {
  const next = (queues.get(name) || Promise.resolve()).then(fn);
  queues.set(name, next.catch(() => {}));
  return next;
}

/**
 * Reads the count, lets `edit` change it, and saves it only over the version that was read.
 * Returns null once saved, the refusal `edit` returned, or undefined if it could not be saved.
 */
export const updateShared = (name, edit, initial, attempts = 10) =>
  inTurn(name, async () => {
    for (let i = 0; i < attempts; i++) {
      try {
        const before = await tagOf(name);
        const value = await readState(name);
        const state = value ?? (await initial());
        const refused = edit(state);
        if (refused) return refused;
        let etag = null;
        if (value !== null) {
          etag = await tagOf(name);
          if (!etag || etag !== before) throw Error("Changed during read");
        }
        await put(name, JSON.stringify(state), {
          access: "private",
          contentType: "application/json",
          allowOverwrite: Boolean(etag),
          ...(etag ? { ifMatch: etag } : {}),
          abortSignal: AbortSignal.timeout(12000),
        });
        return null;
      } catch {
        await new Promise((r) => setTimeout(r, Math.random() * 40 * (i + 1)));
      }
    }
    return undefined;
  });
