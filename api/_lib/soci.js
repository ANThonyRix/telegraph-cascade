// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// The critical infrastructure sectors, named as the Act names them (s 8D, compilation of 4 June 2026).
import { INCIDENTS } from "./records.js";

export const SOCI_ACT = {
  name: "Security of Critical Infrastructure Act 2018",
  section: "s 8D",
  url: "https://www.legislation.gov.au/C2018A00029/latest/text",
};

export const ACT_SECTORS = [
  { id: "communications", name: "Communications" },
  { id: "data-cloud", name: "Data storage or processing" },
  { id: "financial", name: "Financial services and markets" },
  { id: "water", name: "Water and sewerage" },
  { id: "energy", name: "Energy" },
  { id: "health", name: "Health care and medical" },
  { id: "research", name: "Higher education and research" },
  { id: "food-grocery", name: "Food and grocery" },
  { id: "transport", name: "Transport" },
  { id: "space", name: "Space technology" },
  { id: "defence", name: "Defence industry" },
];

/** What choosing a sector means here: a pointer to the Act, never a finding that it applies. */
export function sociView(ids = []) {
  const chosen = ACT_SECTORS.filter((s) => Array.isArray(ids) && ids.includes(s.id));
  if (!chosen.length) return null;
  const wanted = new Set(chosen.map((s) => s.id));
  return {
    sectors: chosen.map((s) => s.name),
    act: SOCI_ACT,
    duties: "Duties under this Act may apply to you. They depend on the assets you own, operate or hold an interest in, not on your sector alone.",
    disclaimer: "This is not legal advice. Read the Act or ask a lawyer whether it applies to you.",
    sameSector: INCIDENTS.filter((i) => i.sociSectors.some((s) => wanted.has(s))).map((i) => ({ incidentId: i.id, organisation: i.organisation })),
  };
}
