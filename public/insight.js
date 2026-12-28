// SPDX-License-Identifier: Apache-2.0
// What could happen next in a hack, how such forecasts have done, and where two providers can be compared.
// Everything is counted from the saved map and the forecast ledger. Nothing here asks a provider again.
import { onceEach } from "./answers.js";
import { el, div, span, date, details } from "./ui.js";
import { quoteCounts } from "./core.js";
import { chip, section } from "./panels.js";

const percent = (p) => `${Math.round(p * 100)}%`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

// ---------- forecasts ----------
/** How settled forecasts did: which way each leaned, beside assuming nothing would change. */
export function trackRecord(rows) {
  const done = rows.filter((r) => r.outcome != null && r.probability != null);
  const leaned = (p, outcome) => (p === 0.5 ? "even" : (p > 0.5) === Boolean(outcome) ? "right" : "wrong");
  const tally = (key) => done.reduce((t, r) => ((t[leaned(r[key], r.outcome)] += 1), t), { right: 0, wrong: 0, even: 0 });
  return { settled: done.length, ours: tally("probability"), same: tally("baseline") };
}
function recordLine(rows) {
  const { settled, ours, same } = trackRecord(rows);
  if (!settled) return el("p", "muted", "None of these has been settled yet, so there is no track record to go by.");
  const rest = [ours.wrong ? `${ours.wrong} the wrong way` : null, ours.even ? `${ours.even} could have gone either way` : null].filter(Boolean);
  const verdict = same.right > ours.right ? "The simple guess has done better so far, so treat these as a guide only." : same.right < ours.right ? "That is better than the simple guess so far." : "The two have done equally well so far.";
  return el("p", "muted", `Track record: of ${plural(settled, "past forecast")}, ${ours.right} leaned the right way${rest.length ? `, ${list(rest)}` : ""}. Guessing that nothing would change was right ${same.right} times. ${verdict}`);
}
const chance = (label, p, note) =>
  div("chance", div("chance-top", span("", label), el("strong", "mono", percent(p))), div("chance-bar", Object.assign(el("i"), { style: `width:${percent(p)}` })), note ? el("small", "muted", note) : null);

/** The open forecasts for one hack in plain words, with why each matters and how earlier ones did. */
export function whatNext(g, ledger = [], scores) {
  const rows = ledger.filter((r) => r.incidentId === g.incidentId);
  const states = rows.filter((r) => r.kind !== "asx-price");
  const shares = rows.filter((r) => r.kind === "asx-price");
  const open = states.filter((r) => r.outcome == null);
  const latest = open.map((r) => r.issuedAt).sort().at(-1);
  const now = open.filter((r) => r.issuedAt === latest);
  const waiting = shares.filter((r) => r.outcome == null).sort((a, b) => a.by.localeCompare(b.by));
  if (!rows.length) return section("What could happen next", el("p", "muted", "Cascade has made no forecast for this hack, so there is no score to show."));
  return section(
    "What could happen next",
    now.length
      ? div(
          "next-block",
          el("strong", "", "Will each state still report gaps on the shelves?"),
          el("p", "muted", "Why it matters: a state that still has gaps has not recovered, so sales there can still be lost."),
          div("chances two", ...now.map((r) => chance(r.region, r.probability))),
          el("small", "muted", `Made on ${date(latest, true)}. Each figure is the share of earlier bulletins that reported gaps in that state. 100% means every one did, not that it is certain. The next full bulletin settles it.`),
          recordLine(states),
        )
      : states.length
        ? div("next-block", el("strong", "", "State bulletins"), recordLine(states))
        : null,
    shares.length
      ? div(
          "next-block",
          el("strong", "", "Will the share price recover?"),
          el("p", "muted", "Why it matters: it shows whether investors are regaining confidence. It does not prove that the hack moved the price."),
          waiting.length ? div("chances", ...waiting.map((r) => chance(`${r.ticker} closes ${r.direction} A$${r.price.toFixed(Number.isInteger(Math.round(r.price * 1000) / 10) ? 2 : 3)} by ${date(r.by, true)}`, r.probability))) : null,
          waiting.length ? el("small", "muted", "Each figure is how often that happened over past stretches of the same length. It does not take the hack into account.") : null,
          recordLine(shares),
        )
      : null,
    scores || null,
  );
}

// ---------- comparisons ----------
// What each provider is asked for, so two that do the same job can be set side by side.
const JOBS = {
  "osuwon-footing": ["Supplier and customer links", "Online services"],
  "moneyowed-supplier-links": ["Supplier and customer links"],
  "countersign-enrich": ["Online services"],
  spillway: ["Where customers went instead"],
  "asx-announcements": ["Notices to the stock exchange"],
  "zk-docgraph": ["Reading the cited pages"],
  txlens: ["Reading the cited pages"],
  "truvian-news-headlines": ["News"],
  "countersign-intel": ["News"],
  "asx-company-facts": ["Company revenue"],
  "sensei-disruption-cost": ["Cost of disruption"],
  "countersign-maritime": ["Ports and shipping"],
};
const NAMES = { txlens: "TxLens" };
const plain = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The facts behind the comparison, kept apart from the drawing so they can be tested. */
export function compareProviders(g) {
  const calls = new Map((g.calls || []).map((c) => [c.id, c]));
  const slug = (f) => calls.get(f.callId)?.miner?.slug || null;

  // Quotes one provider found and another looked up again. "match" uses the same rule as the count of checked quotes.
  const quotes = { match: 0, miss: 0, unread: 0, finders: new Set(), checkers: new Set() };
  for (const f of g.findings || []) {
    const e = (f.evidence || []).filter((x) => x?.quote);
    // Share price sessions and DNS records are not quotes from a company's documents.
    if (!e.length || f.kind === "market" || f.kind === "infrastructure") continue;
    const rereads = e.map((x) => x.reread).filter(Boolean);
    const checked = f.verification?.by && !f.verification.sameReader;
    const by = [...rereads.map((r) => r.by), checked ? f.verification.by : null].filter((x) => x && x !== slug(f));
    if (!by.length) continue;
    const kind = quoteCounts([f]).verifiedQuotes ? "match" : f.verification?.failed || rereads.some((r) => r.result === "not found") ? "miss" : rereads.some((r) => r.result === "page not readable") || (checked && f.verification.matched === false) ? "unread" : null;
    if (!kind) continue;
    quotes[kind] += 1;
    if (slug(f)) quotes.finders.add(slug(f));
    for (const b of by) quotes.checkers.add(b);
  }

  const prices = (g.nodes || [])
    .filter((n) => n.price?.priceAud && n.market?.latest?.close && !n.market.capped)
    .map((n) => ({ code: n.price.code, close: n.market.latest.close, median: n.price.priceAud, sameDay: String(n.price.asOf || "").slice(0, 10) === n.market.latest.date }))
    .map((p) => ({ ...p, gap: Math.abs(p.close - p.median) / p.median }));

  // Two providers searched the news. The same headline from both is one story found twice, not two sources.
  const news = new Map();
  for (const f of (g.findings || []).filter((x) => x.kind === "lead" && slug(x))) {
    const set = news.get(slug(f)) || new Set();
    set.add(plain(f.statement));
    news.set(slug(f), set);
  }
  const [a, b] = [...news.values()];
  const both = a && b ? [...a].filter((t) => b.has(t)).length : 0;

  const table = new Map();
  for (const c of onceEach(g.calls)) {
    if (!c.miner?.slug) continue;
    const row = table.get(c.miner.slug) || { slug: c.miner.slug, id: c.miner.id, asked: 0, ok: 0, facts: 0, times: [] };
    row.asked += 1;
    if (c.ok !== false) {
      row.ok += 1;
      if (c.latencyMs > 0) row.times.push(c.latencyMs);
    }
    table.set(c.miner.slug, row);
  }
  for (const f of g.findings || []) if (table.has(slug(f))) table.get(slug(f)).facts += 1;
  const rows = [...table.values()].map(({ times, ...r }) => ({ ...r, ms: times.length ? times.sort((x, y) => x - y)[Math.floor(times.length / 2)] : null })).sort((x, y) => y.facts - x.facts || y.ok - x.ok);

  const jobs = new Map();
  for (const s of [...rows.filter((r) => r.ok).map((r) => r.slug), ...quotes.checkers]) for (const j of JOBS[s] || []) jobs.set(j, (jobs.get(j) || new Set()).add(s));
  const alone = [...jobs].filter(([, s]) => s.size === 1).map(([job, s]) => ({ job, slug: [...s][0] }));
  return { quotes, prices, news: { counts: [...news].map(([s, t]) => ({ slug: s, found: t.size })), both }, rows, alone };
}

const verdict = (text, tone) => chip(text, tone);
const comparison = (title, mark, ...body) => div("compare", div("compare-top", el("strong", "", title), mark), ...body);

/** Where two providers gave the same answer, where they did not, and what only one of them can say. */
export function providerComparison(g, capabilities = []) {
  const c = compareProviders(g);
  const name = (s) => NAMES[s] || capabilities.find((x) => x.slug === s)?.name || s;
  const names = (set) => list([...set].map(name));
  const { match, miss, unread } = c.quotes;
  const total = match + miss + unread;
  const compared = [
    total
      ? comparison(
          "Quotes from company documents",
          verdict(match === total ? "All match" : `${match} of ${total} match`, match === total ? "agree" : "part"),
          el("p", "", `${names(c.quotes.finders) || "The case record"} supplied ${plural(total, "quote")}. ${names(c.quotes.checkers)} opened the same pages again to look for them.`),
          miss || unread ? el("small", "muted", [miss ? `${miss} not found on the page` : null, unread ? `${unread} could not be checked, because the page would not open` : null].filter(Boolean).join(". ") + ".") : null,
        )
      : null,
    c.news.counts.length > 1
      ? comparison(
          "News",
          verdict(c.news.both ? `${plural(c.news.both, "story", "stories")} in both` : "Different stories", c.news.both ? "agree" : ""),
          el("p", "", `${list(c.news.counts.map((x) => `${name(x.slug)} found ${x.found}`))}.`),
          el("small", "muted", c.news.both ? "The same headline from both is one story, not two sources." : "Neither repeated the other, so asking both gives a wider view. Headlines are leads, not proof."),
        )
      : null,
    c.prices.length
      ? comparison(
          "Share prices",
          verdict(c.prices.every((p) => p.gap < 0.01) ? "Same price" : "Some differ", c.prices.every((p) => p.gap < 0.01) ? "agree" : "part"),
          div("table price-table", div("trow th", span("", "Company"), span("", "Daily close"), span("", name("truvian-asx-price"))), ...c.prices.map((p) => div("trow", span("", p.code), span("mono", `A$${p.close.toFixed(2)}`), span("mono", `A$${p.median.toFixed(2)}${p.sameDay ? "" : " *"}`)))),
          el("small", "muted", `They draw on some of the same price feeds, so this shows the price was read correctly. It is not a second source.${c.prices.some((p) => !p.sameDay) ? " * Read on a different day." : ""}`),
        )
      : null,
  ].filter(Boolean);
  if (!c.rows.length) return null;
  return section(
    "Do the providers agree?",
    compared.length ? el("p", "muted", "Where two providers looked at the same thing, this is how their answers compare.") : el("p", "muted", "No two providers looked at the same thing for this hack, so there is nothing to compare yet."),
    ...compared,
    c.alone.length
      ? comparison("Only one provider covers", verdict("No second opinion", ""), el("ul", "plain", ...c.alone.map((x) => el("li", "", `${x.job}: ${name(x.slug)}`))), el("small", "muted", "A second provider for any of these would let Cascade check the answer."))
      : null,
    details(
      "Compare them side by side",
      div(
        "table side-table",
        div("trow th", span("", "Provider"), span("", "Answered"), span("", "Facts here"), span("", "Usual time")),
        ...c.rows.map((r) => div("trow", span("", name(r.slug)), span("mono", `${r.ok} of ${r.asked}`), span("mono", String(r.facts)), span("mono", r.ms == null ? "–" : r.ms < 100 ? "under 0.1s" : r.ms < 1000 ? `${(r.ms / 1000).toFixed(1)}s` : `${Math.round(r.ms / 1000)}s`))),
      ),
      el("small", "muted", "Counted from this map when it was made. More facts does not mean better ones: some providers only check what others found."),
    ),
  );
}
