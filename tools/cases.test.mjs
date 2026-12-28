// SPDX-License-Identifier: Apache-2.0
// Best, baseline and worst case for a person's own situation: only their own figures are counted, and the chain comes from the miners' words.
import test from "node:test";
import assert from "node:assert/strict";
import { furtherBack, startCase, workOut, allCases, caseMap, leaning, tidy } from "../public/cases.js";
import { combine, readAnswer } from "../api/_lib/situation.js";

const row = (kind, what, behind) => ({ kind, what, who: [], behind, if_lost: "l" });
const read = (needs, serves = []) => readAnswer({ answer: JSON.stringify({ needs, serves }) });
const result = {
  ...combine([
    { miner: "A", read: read([row("power", "fridge", "gas and wind"), row("payments", "card reader", "internet and banks"), row("connection", "phone", "electricity"), row("weather", "dry days", "season")], [row("customers", "passing drivers", "families")]) },
    { miner: "B", read: read([row("water", "washing", "pumps run on power")]) },
  ]),
  place: null,
};
const base = startCase("power");

test("best stops one thing, baseline what leans on it directly, worst the whole chain", () => {
  const [best, mid, worst] = allCases(result, base);
  assert.deepEqual(best.also, []);
  assert.deepEqual(mid.also.map((x) => x.kind).sort(), ["connection", "water"]);
  assert.deepEqual(worst.also.map((x) => [x.kind, x.step]).sort(), [["connection", 1], ["payments", 2], ["water", 1]]);
  assert.ok(!worst.also.some((x) => x.kind === "weather"), "nothing the miners did not link is stopped");
});
test("each link carries the miner's name and its own words", () => {
  assert.deepEqual(leaning(result.needs, "power").find((x) => x.kind === "water"), { kind: "water", label: "Water", miner: "B", words: "pumps run on power" });
});
test("a chain that goes in a circle ends", () => {
  const loop = combine([{ miner: "A", read: read([row("power", "p", "fuel"), row("fuel", "f", "electricity")]) }]);
  assert.deepEqual(workOut(loop, startCase("power"), "worst").also.map((x) => x.kind), ["fuel"]);
});
test("an amount appears only from the person's own figure, and follows days, cover and share", () => {
  assert.equal(workOut(result, base).lost, null);
  const c = workOut(result, { ...base, takings: "400", cover: "1", share: 0.5 }, "baseline");
  assert.deepEqual([c.lasts, c.stopped, c.lost], [3, 2, 400]);
});
test("when what they have in hand lasts longer, they carry on and nobody downstream is counted", () => {
  const c = workOut(result, { ...base, cover: 5, takings: 100 }, "baseline");
  assert.deepEqual([c.stopped, c.lost, c.notice.length], [0, 0, 0]);
  const you = caseMap(result, { ...base, cover: 5 }).nodes.find((n) => n.id === "you");
  assert.equal(you.standing, "possible");
});
test("typed nonsense never breaks the sum", () => {
  const t = tidy({ thing: "power", days: { best: "", baseline: "-4", worst: "1e99" }, cover: "abc", share: 9, takings: "" });
  assert.deepEqual([t.days, t.cover, t.share, t.takings], [{ best: 1, baseline: 0, worst: 365 }, 0, 1, null]);
  assert.equal(workOut(result, startCase("rules")), null, "a thing that is not in the answer has no case");
});
test("the map holds every need once, redraws by case, and marks what is not stopped as possible only", () => {
  const maps = ["best", "worst"].map((k) => caseMap(result, { ...base, case: k }));
  for (const g of maps) {
    assert.equal(new Set(g.nodes.map((n) => n.id)).size, g.nodes.length);
    assert.equal(new Set(g.links.map((l) => l.id)).size, g.links.length);
    for (const l of g.links) for (const end of [l.from, l.to]) assert.ok(g.nodes.some((n) => n.id === end), end);
    for (const n of g.nodes) assert.ok(n.status === "simulated" || n.standing === "possible", `${n.name} is never shown as fact`);
  }
  const stopped = (g) => g.nodes.filter((n) => n.status === "simulated").length;
  assert.ok(stopped(maps[1]) > stopped(maps[0]));
});
test("something further back can stop too, and reaches the person only through what relies on it", () => {
  assert.deepEqual(furtherBack(result.needs).map((x) => x.kind), ["fuel"]);
  const [best, , worst] = allCases(result, startCase("fuel"));
  assert.deepEqual(best.also.map((x) => x.kind), ["power"]);
  assert.ok(worst.also.length > best.also.length);
  const g = caseMap(result, startCase("fuel"));
  assert.ok(!g.links.some((l) => l.from === "mine:fuel" && l.to === "you"));
});
test("a sourced delay replaces only the days backed by a miner, and a not-checked delay leaves editable defaults", () => {
  const port = startCase("transport", { status: "checked", days: { baseline: 2 } });
  assert.deepEqual(port.days, { best: 1, baseline: 2, worst: 14 });
  assert.deepEqual(port.sourced, ["baseline"]);

  const multi = startCase("power", { status: "checked", days: { best: 1, baseline: 2, worst: 5 } });
  assert.deepEqual(multi.days, { best: 1, baseline: 2, worst: 5 });
  assert.deepEqual(multi.sourced, ["best", "baseline", "worst"]);

  const missing = startCase("transport", { status: "not-checked", reason: "it did not answer" });
  assert.deepEqual(missing.days, { best: 1, baseline: 3, worst: 14 });
  assert.deepEqual(missing.sourced, []);
});
