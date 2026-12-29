// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// ASX-listed company directory (code, name, GICS industry group, market capitalisation) and name matching.
// A name found in text is a lead to check with a primary source, never a relationship by itself.
import { readFileSync } from "node:fs";

const dir = JSON.parse(readFileSync(new URL("./asx-companies.json", import.meta.url), "utf8"));
const SUFFIX =
  /\b(limited|ltd|group|holdings?|corporation|corp|company|co|australia|australian|plc|inc|nl|trust|fund|reit|the|of)\b\.?/g;
/** A name without "Limited", "Group", "Australia" and the like, so two ways of writing one company match. */
export const core = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/[’'.]/g, "")
    .replace(/&/g, " and ")
    .replace(SUFFIX, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
// Short or generic cores collide with ordinary words in headlines.
const GENERIC = new Set(
  "global capital resources energy gold minerals metals mining health digital data group bank first one star west east north south pacific asia new nova life care cloud media home". split(
    " ",
  ),
);

export const COMPANIES = dir.companies.map(([code, name, industry, cap]) => ({ code, name, industry, cap, core: core(name) }));
const byCode = new Map(COMPANIES.map((c) => [c.code, c]));
const byCore = new Map(COMPANIES.map((c) => [c.core, c]));
// Common trading names that differ from the registered name.
const ALIASES = {
  coles: "COL",
  woolworths: "WOW",
  bunnings: "WES",
  kmart: "WES",
  officeworks: "WES",
  wesfarmers: "WES",
  nab: "NAB",
  "national australia bank": "NAB",
  commbank: "CBA",
  "commonwealth bank": "CBA",
  westpac: "WBC",
  anz: "ANZ",
  telstra: "TLS",
  qantas: "QAN",
  "endeavour group": "EDV",
  endeavour: "EDV",
  "dan murphys": "EDV",
  bws: "EDV",
  inghams: "ING",
  metcash: "MTS",
  iga: "MTS",
  kathmandu: "KMD",
  "rip curl": "KMD",
  "kmd brands": "KMD",
  "beacon lighting": "BLX",
  praemium: "PPS",
  "harvey norman": "HVN",
  "jb hi fi": "JBH",
  "super retail": "SUL",
  "treasury wine": "TWE",
  "a2 milk": "A2M",
  medibank: "MPL",
  "qube": "QUB",
  "aurizon": "AZJ",
  "nextdc": "NXT",
  "xero": "XRO",
};

// One-word trading names that are also ordinary words. In text they count only with the fuller registered name.
const ORDINARY = new Set("accent agricultural arena block count credit finance insurance objective region shape tower".split(" "));
function fullerName(name) {
  const short = name.replace(/\b(limited|ltd|plc|inc|nl|group|holdings?)\b\.?/gi, " ").replace(/\s+/g, " ").trim();
  return short.includes(" ") ? short : name.replace(/\.$/, "");
}

/**
 * Whole-word search for a company name or ticker, so "NAB" is never found in "unable". A name is written with
 * capitals in text, and one of three letters or fewer (NAB, ANZ, IGA) only counts in capitals.
 */
export function hasName(text, name) {
  const re = new RegExp(`(?<![A-Za-z0-9])${String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9])`, "gi");
  return [...String(text || "").matchAll(re)].some(([hit]) => (name.length <= 3 ? hit === hit.toUpperCase() : hit !== hit.toLowerCase()));
}

export const company = (code) => byCode.get(String(code || "").toUpperCase()) || null;

/** Whether a share code, as a miner gives it, is the organisation's own: by its trading name, or the registered name. */
export function owns(name, code, registered = company(code)?.name) {
  return listed(name)?.code === code || (!!core(name) && core(name) === core(registered));
}

/** Best ASX match for an organisation name, or null. Exact core or alias only: no fuzzy guesses. */
export function listed(name) {
  const c = core(name);
  if (!c) return null;
  if (ALIASES[c]) return company(ALIASES[c]);
  const hit = byCore.get(c);
  return hit && !GENERIC.has(c) && c.length >= 4 ? hit : null;
}

/**
 * Whether ASX's directory holds any company a name could mean. Looser than `listed`, which must be sure which company:
 * a short or ordinary name (AMP, CSL) and the start of a registered name (Domino's Pizza) count.
 */
export function inDirectory(name) {
  const c = core(name);
  return !!c && (!!ALIASES[c] || COMPANIES.some((x) => x.core === c || x.core.startsWith(`${c} `)));
}

/** ASX companies named in a piece of text: whole words, written with capitals. */
export function mentions(text, { minCap = 300_000_000 } = {}) {
  const t = String(text || "");
  const found = new Map();
  const tryName = (label, code) => {
    const c = company(code);
    if (!c || found.has(c.code)) return;
    if (hasName(t, label)) found.set(c.code, { ...c, matched: label });
  };
  for (const [alias, code] of Object.entries(ALIASES)) if (alias.length >= 3) tryName(alias, code);
  for (const c of COMPANIES) {
    if (c.cap < minCap || GENERIC.has(c.core) || c.core.length < 5 || c.core.split(" ").length > 3) continue;
    // Require the trading name in title case in the original text to avoid matching ordinary words.
    const title = c.core.replace(/\b[a-z]/g, (m) => m.toUpperCase());
    if (ORDINARY.has(c.core)) tryName(fullerName(c.name), c.code);
    else if (t.includes(title)) tryName(title, c.code);
  }
  return [...found.values()];
}

export const directoryMeta = { source: dir.source, fetched: dir.fetched, count: COMPANIES.length };
