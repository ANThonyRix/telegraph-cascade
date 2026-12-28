// SPDX-License-Identifier: Apache-2.0
// How a power grid region stands now: its wholesale price (#6895) and the storm risk in its capital (#7066). Shown beside
// a simulated loss of supply and never used to decide who is exposed: neither says that supply will fail.
// The simulation itself is free. These two are paid for, so each answer is kept in private storage and shared by every
// server until it is old, with the time it was read. When today's paid calls are used up they are left out, and the
// result says so. A storm forecast only looks ahead, so it never goes into a saved map or Replay.
import { ask } from "./telegraph.js";
import { MINERS, readGridPrice, readStorm } from "./capabilities.js";
import { GRID_NAMES, capitalOf } from "./grid.js";
import { readState, updateShared } from "./blob.js";
import { COST, withBudget } from "./budget.js";

const HOURS = 48;
const HOUR = 3_600_000;
// How long an answer is used before it is asked for again, and how old it may be when it cannot be asked for.
const FRESH = { price: HOUR, storm: 3 * HOUR };
const OLDEST = 6 * HOUR;

const memory = new Map();
const file = (region) => `cascade/conditions/${region}.json`;
async function load(region, env) {
  if (!env.BLOB_READ_WRITE_TOKEN) return memory.get(region) || {};
  return (await readState(file(region)).catch(() => null)) || {};
}
async function keep(region, found, env) {
  if (!Object.keys(found).length) return;
  if (!env.BLOB_READ_WRITE_TOKEN) return void memory.set(region, { ...memory.get(region), ...found });
  await updateShared(file(region), (state) => void Object.assign(state, found) ?? null, () => ({}), 3).catch(() => {});
}
export const forget = () => memory.clear();

function questions(region) {
  const { city, state } = capitalOf(region);
  return {
    price: [MINERS.gridPrice, { node_or_zone: region }, `What is the wholesale electricity price in ${GRID_NAMES[region]} now?`, (data) => readGridPrice(data, region)],
    storm: [MINERS.storm, { location: `${city}, ${state}`, window_hours: HOURS }, `What is the storm risk in ${city} over the next ${HOURS} hours?`, readStorm],
  };
}

/** Adds `now` to a simulated grid loss. Never throws and never holds the simulation back. */
export async function addConditions(graph, env = process.env, options = {}, now = Date.now()) {
  const region = /^grid:(\w+)$/.exec(graph.target?.id || "")?.[1].toUpperCase();
  if (!GRID_NAMES[region]) return graph;
  const { city } = capitalOf(region);
  const asks = questions(region);
  const saved = await load(region, env);
  const age = (k) => now - Date.parse(saved[k]?.readAt || 0);
  const due = Object.keys(asks).filter((k) => !(age(k) < FRESH[k]));
  const found = {};
  let limited = null;
  if (due.length) {
    const done = await withBudget(COST.conditions, () =>
      Promise.all(due.map(async (k) => {
        const [miner, payload, question, read] = asks[k];
        const r = await ask(miner, payload, { question, env, timeout: 20_000, useCache: false });
        const value = r.ok ? read(r.data) : null;
        graph.calls.push(r.provenance);
        if (value) found[k] = { value, readAt: new Date().toISOString(), call: r.provenance };
      })), env, options).catch(() => ({ ran: false, message: "The check could not be made." }));
    if (!done.ran) limited = done.message;
    await keep(region, found, env);
  }
  const use = {};
  for (const k of Object.keys(asks)) {
    if (found[k]) use[k] = found[k];
    else if (age(k) < OLDEST) {
      use[k] = saved[k];
      if (saved[k].call) graph.calls.push({ ...saved[k].call, cached: true });
    }
  }
  const shown = (k) => (use[k] ? { ...use[k].value, readAt: use[k].readAt } : null);
  graph.stats.calls = graph.calls.length;
  graph.now = { city, hours: HOURS, price: shown("price"), storm: shown("storm"), note: "These describe the region at the time each was read. They do not change the simulation." };
  if (limited && !use.price && !use.storm) graph.openQuestions.push("The electricity price and storm risk now: not checked, because today's paid calls are used up or paused. The simulation does not need them.");
  else {
    if (!use.price) graph.openQuestions.push(`The electricity price in ${GRID_NAMES[region]} now: no usable answer, so none is shown.`);
    if (!use.storm) graph.openQuestions.push(`Storm risk in ${city}: no usable answer, so it is unknown, not low.`);
  }
  return graph;
}
/** Whether a simulation can run without paying anyone: a grid target with no contract to read. */
export const isFree = (target, contract) => /^grid:| power grid$/i.test(String(target || "")) && !String(contract || "").trim();
