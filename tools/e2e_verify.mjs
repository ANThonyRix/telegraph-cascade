#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Headless Chrome: every route at phone, tablet, laptop and desktop sizes in both themes under the production CSP,
// with accessibility checks and the core journeys (select, scenario, replay, layout, search, detonate, footprint).
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";
import { start, HEADERS } from "./serve.mjs";

const srv = await start(0);
const base = process.env.CASCADE_BASE || `http://127.0.0.1:${srv.address().port}`;
const chromeBin = ["/usr/bin/google-chrome", process.env.CHROME_PATH].find((p) => p && fs.existsSync(p));
const browser = await chromium.launch({ executablePath: chromeBin });
const routes = ["/live", "/detonate", "/replay", "/money", "/footprint", "/calibration", "/developers"];
const viewports = [
  [360, 640, true],
  [834, 1112, true],
  [1280, 800, false],
  [1920, 1080, false],
];
const axe = fs.readFileSync("node_modules/axe-core/axe.min.js", "utf8");
const nodes = (page) => page.locator(".stage .node").count();
const settle = (page) => page.waitForFunction(() => document.querySelectorAll(".stage .node").length > 3, null, { timeout: 20000 });

// A recorded live run played back to the page, so no miner is called. The screen must end on the result.
const saved = JSON.parse(fs.readFileSync("public/data/cascades/au-woolworths-dc.json", "utf8"));
const drawn = saved.nodes.filter((n) => n.kind !== "provider").length;
const sse = (type, data) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
const recording = [
  sse("hello", { transport: "direct-endpoint" }),
  ...saved.nodes.slice(0, 6).map((node) => sse("node", { node })),
  ...saved.links.slice(0, 4).map((link) => sse("link", { link })),
  sse("result", { graph: { ...saved, version: "feedfacecafe" }, change: { addedNodes: [], statusChanges: [], newFindings: [] } }),
].join("");
async function liveRun(page) {
  await page.route(/\/api\/cascade\?.*live=1/, (route) => route.fulfill({ status: 200, contentType: "text/event-stream", body: recording }));
  await page.goto(`${base}/live?id=au-woolworths-dc`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await page.getByRole("button", { name: "Investigate now" }).click();
  await page.waitForTimeout(1500);
  assert.match(await page.locator(".panel.right").innerText(), /feedfacecafe/i, "the result is still on screen after the run");
  assert.equal(await nodes(page), drawn, "every node of the result is drawn");
  assert.equal(await page.locator(".stage .node.label-off").count(), 0, "every node is named");
  await page.unroute(/\/api\/cascade\?.*live=1/);
}
// Pairs of node names that cover each other.
const clashes = (page) =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll(".stage .node .label")].map((e) => e.getBoundingClientRect());
    return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4)).length;
  });

try {
  for (const theme of ["dark", "light"]) {
    for (const [w, h, mobile] of viewports) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, isMobile: mobile, hasTouch: mobile });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
      page.on("console", (m) => m.type() === "error" && !/net::ERR|Failed to load resource/.test(m.text()) && errors.push(`console: ${m.text()}`));
      for (const rt of routes) {
        const resp = await page.goto(base + rt, { waitUntil: "domcontentloaded" });
        if (!process.env.CASCADE_BASE) assert.equal(resp.headers()["content-security-policy"], HEADERS["Content-Security-Policy"]);
        await page.waitForSelector(".panel.right h1, .panel.right h2", { timeout: 25000, state: "attached" });
        if (!["/calibration", "/developers"].includes(rt)) await settle(page);
        const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, theme: document.documentElement.dataset.theme }));
        assert.ok(dims.sw <= dims.iw, `horizontal overflow on ${rt} at ${w}x${h}`);
        assert.equal(dims.theme, theme, "theme applied before first paint");
        if (w === 1280 && !process.env.CASCADE_BASE) {
          await page.evaluate(axe);
          const issues = await page.evaluate(async () =>
            (await window.axe.run(document)).violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target.join(" "))]),
          );
          assert.deepEqual(issues, [], `${rt} ${theme}: ${JSON.stringify(issues)}`);
        }
      }

      if (w === 1280 && theme === "dark") {
        await page.goto(`${base}/live?id=au-woolworths-dc`, { waitUntil: "domcontentloaded" });
        await settle(page);
        const all = await nodes(page);
        assert.ok(all >= 15, `cascade has ${all} nodes`);
        // Select a node: the inspector shows its evidence chain and the map keeps it on screen.
        await page.locator('.node[data-id="org:inghams"]').click();
        await page.waitForSelector(".insp-head h1");
        assert.equal(await page.locator(".insp-head h1").innerText(), "Inghams");
        assert.match(await page.locator(".inspector").innerText(), /how it connects to the origin/i);
        assert.ok(await page.locator('.node[data-id="org:inghams"].selected').count());
        assert.match(page.url(), /node=org%3Ainghams|node=org:inghams/);
        await page.keyboard.press("Escape");
        await page.waitForSelector(".brief .stats");
        // Scenarios change which unconfirmed consequences count, never the confirmed facts.
        const facts = await page.locator(".summary").innerText();
        await page.getByRole("button", { name: "Best case" }).click();
        const best = await page.locator(".stage .node.dim").count();
        await page.getByRole("button", { name: "Worst case" }).click();
        const worst = await page.locator(".stage .node.dim").count();
        assert.ok(best > worst, `best case dims more (${best}) than worst (${worst})`);
        assert.equal(await page.locator(".summary").innerText(), facts);
        // Order depth filter: H1 dims deeper consequences; All restores.
        await page.getByRole("button", { name: "H1 hops only" }).click();
        const ord1Dim = await page.locator(".stage .node.dim").count();
        assert.ok(ord1Dim > worst, `1st-order filter dims deeper nodes (${ord1Dim} > ${worst})`);
        assert.ok(await page.locator(".depth-btn span").first().isVisible(), "the depth buttons show their words");
        await page.getByRole("button", { name: "All hops" }).click();
        assert.equal(await page.locator(".stage .node.dim").count(), worst, "All restores depth view");
        // Layout morph and back.
        await page.getByRole("button", { name: "Rings", exact: true }).click();
        await page.waitForFunction(() => document.querySelector(".stage").dataset.layout === "rings");
        await page.getByRole("button", { name: "Map", exact: true }).click();
        await page.waitForFunction(() => document.querySelector(".stage").dataset.layout === "geo");
        // Search palette.
        await page.keyboard.press("Control+k");
        await page.locator("#palette input").fill("Coles");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".insp-head h1");
        assert.equal(await page.locator(".insp-head h1").innerText(), "Coles");
        await page.keyboard.press("Escape");
        // Timeline: an early date shows fewer nodes and switches to Replay.
        await page.locator("#timeline input[type=range]").fill("3");
        await page.waitForFunction(() => location.pathname === "/replay");
        await page.waitForTimeout(600);
        assert.ok((await nodes(page)) < all, "replay hides later consequences");
        assert.doesNotMatch(await page.locator(".panel.right").innerText(), /\$180M|Inghams reported/);
        // The incident list shows nothing from after the chosen day: no current status or counts, no later incident.
        assert.equal(await page.locator(".panel.left .case .status, .panel.left .case-stats").count(), 0, "replay list shows today's status");
        assert.equal(await page.locator(".panel.left .case", { hasText: "Bunnings" }).count(), 0, "replay lists an incident reported later");
        // Detonate: a longer, worse disruption reaches more organisations.
        await page.goto(`${base}/detonate`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector(".brief.sim");
        await page.locator(".panel.left select").selectOption("org:telstra");
        await page.getByRole("button", { name: "24 hours" }).click();
        await page.getByRole("button", { name: "Best" }).click();
        await page.waitForFunction(() => /24 hours · Best case/.test(document.querySelector(".brief.sim .eyebrow")?.textContent || ""), null, { timeout: 30000 });
        const short = Number(await page.locator(".brief.sim .stat .value").first().innerText());
        await page.getByRole("button", { name: "30 days" }).click();
        await page.getByRole("button", { name: "Worst" }).click();
        await page.waitForFunction(() => /30 days · Worst case/.test(document.querySelector(".brief.sim .eyebrow")?.textContent || ""), null, { timeout: 30000 });
        const long = Number(await page.locator(".brief.sim .stat .value").first().innerText());
        assert.ok(long > short, `30 days worst (${long}) exposes more than 24 hours best (${short})`);
        assert.ok(await page.locator(".sim-banner:not([hidden])").count());
        // Footprint: a named supplier traces a route through a cascade.
        await page.goto(`${base}/footprint`, { waitUntil: "domcontentloaded" });
        await page.locator('input[aria-label="Suppliers and providers"]').fill("Inghams");
        await page.locator('input[aria-label="Suppliers and providers"]').dispatchEvent("change");
        await page.getByRole("button", { name: "Find my exposure" }).click();
        await page.waitForSelector(".route", { timeout: 45000 });
        assert.match(await page.locator(".panel.right").innerText(), /Inghams, which you named as a supplier/);
        // Reduced motion: no running animations on the stage.
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(`${base}/live`, { waitUntil: "domcontentloaded" });
        await settle(page);
        await page.waitForTimeout(300);
        const running = await page.evaluate(() => document.querySelector(".stage").getAnimations({ subtree: true }).filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity).length);
        assert.equal(running, 0, "no looping motion with reduced motion");
        // Theme persists.
        await page.click("#theme-toggle");
        await page.reload({ waitUntil: "domcontentloaded" });
        assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
        await liveRun(page);
        assert.equal(await clashes(page), 0, "names do not cover each other");
      }
      if (w === 360 && theme === "light") {
        await page.goto(`${base}/live`, { waitUntil: "domcontentloaded" });
        await settle(page);
        // The sheet sits below the map; tabs switch between incidents and the brief.
        const sheet = await page.locator("#sheet").boundingBox();
        assert.ok(sheet.y > h * 0.5, "the map keeps most of the screen");
        await page.getByRole("tab", { name: "Incidents" }).click();
        await page.locator(".case", { hasText: "Yotpo" }).click();
        await page.waitForFunction(() => /Yotpo/.test(document.querySelector(".panel.right h1")?.textContent || ""), null, { timeout: 20000 });
        await page.locator(".sheet-grip").click();
        await page.waitForTimeout(700);
        assert.ok((await page.locator("#sheet").boundingBox()).height > sheet.height, "tapping the grip opens the sheet");
        await page.reload({ waitUntil: "domcontentloaded" });
        await liveRun(page);
      }
      assert.deepEqual(errors, [], `${w}x${h} ${theme}: ${errors.join("; ")}`);
      await ctx.close();
    }
  }
  // A browser that kept a Footprint profile with a sector must still load the app.
  {
    const ctx = await browser.newContext();
    await ctx.addInitScript(() => localStorage.setItem("cascade-footprint-v3", JSON.stringify({ sociSectors: ["food-grocery"], suppliers: ["Inghams"] })));
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/live", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    assert.deepEqual(errors, [], "a saved sector does not stop the app");
    await settle(page);
    await ctx.close();
  }
  // A Footprint route is exposure: "your organisation" is never drawn with a consequence order.
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(base + "/footprint", { waitUntil: "domcontentloaded" });
    const box = page.locator('input[aria-label="Suppliers and providers"]');
    await box.fill("Inghams");
    await box.dispatchEvent("change");
    await page.getByRole("button", { name: "Find my exposure" }).click();
    const you = page.locator('.stage .node[data-id="you"]');
    await you.waitFor({ state: "attached", timeout: 45000 });
    assert.match(await you.getAttribute("aria-label"), /Possible exposure/);
    assert.doesNotMatch(await you.getAttribute("aria-label"), /Order \d/);
    await ctx.close();
  }
  console.log("Headless Chrome E2E (4 viewports x 2 themes x 7 routes, CSP, axe, journeys, reduced motion): ALL PASSED");
} finally {
  await browser.close();
  srv.close();
}
