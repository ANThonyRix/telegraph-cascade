// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ACT_SECTORS, sociView } from "../api/_lib/soci.js";
import { footprint } from "../api/_lib/footprint.js";

test("The sectors are the eleven in section 8D, under the Act's names, on the server and on the screen", () => {
  assert.equal(ACT_SECTORS.length, 11);
  const app = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  for (const s of ACT_SECTORS) assert.ok(app.includes(`["${s.id}", "${s.name}"]`), s.name);
});

test("Footprint takes a sector, links the Act and does not claim that it applies", async () => {
  const r = await footprint({ sociSectors: ["food-grocery", "retail-trade", "nonsense"], env: {} });
  assert.deepEqual(r.soci.sectors, ["Food and grocery"]);
  assert.match(r.soci.duties, /may apply/);
  assert.match(r.soci.disclaimer, /not legal advice/);
  assert.match(r.soci.act.url, /^https:\/\/www\.legislation\.gov\.au\//);
  assert.ok(r.soci.sameSector.length);
  assert.equal((await footprint({ env: {} })).soci, null);
  assert.equal(sociView("food-grocery"), null);
});
