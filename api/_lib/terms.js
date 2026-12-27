// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// Published service agreements that say what is owed for an outage, so its length changes something. Each was read
// on the provider's own page on 27 December 2026 and quoted word for word. A provider with no entry has none that
// was read, and Detonate says length changes nothing for it.
export const READ_ON = "2026-12-27";
const MONTH_HOURS = 720; // a 30-day month

export const TERMS = [
  {
    provider: "Amazon",
    service: /Web Services hosting/,
    covers: "EC2 hosting, the commitment for a region run across two or more zones",
    regional: true,
    title: "Amazon Compute Service Level Agreement",
    url: "https://aws.amazon.com/compute/sla/",
    updated: "2022-05-25",
    quote: "AWS will use commercially reasonable efforts to make Amazon EC2 available for each AWS region with a Monthly Uptime Percentage of at least 99.99%",
    credit: "of that month's EC2 charges in the region",
    tiers: [[99.99, "none"], [99, "10%"], [95, "30%"], [0, "100%"]],
  },
  {
    provider: "Amazon",
    service: /CloudFront/,
    covers: "CloudFront content delivery",
    title: "Amazon CloudFront Service Level Agreement",
    url: "https://aws.amazon.com/cloudfront/sla/",
    updated: "2022-05-05",
    quote: "AWS will use commercially reasonable efforts to make Amazon CloudFront available with a Monthly Uptime Percentage",
    credit: "of that month's CloudFront charges",
    tiers: [[99.9, "none"], [99, "10%"], [95, "25%"], [0, "100%"]],
  },
  {
    provider: "Amazon",
    service: /Route 53/,
    covers: "Route 53 name servers",
    title: "Amazon Route 53 Service Level Agreement",
    url: "https://aws.amazon.com/route53/sla/",
    updated: "2025-04-16",
    quote: "AWS will use commercially reasonable efforts to make each Amazon Route 53 Hosted Zone available with the Monthly Uptime Percentages set forth in the table below",
    credit: "of that month's query charges for the zone",
    tiers: [[100, "none"], [99.99, "10%"], [99.95, "25%"], [0, "100%"]],
  },
  {
    provider: "Google",
    service: /Google Workspace/,
    covers: "Google Workspace",
    title: "Google Workspace Service Level Agreement",
    url: "https://workspace.google.com/terms/sla.html",
    updated: "2026-08-31",
    quote: "the Monthly Uptime Percentage will be at least 99.9% in any calendar month",
    credit: "of service added to the term, or their value",
    tiers: [[99.9, "none"], [99, "3 days"], [95, "7 days"], [0, "15 days"]],
  },
  {
    provider: "Cloudflare",
    service: /Cloudflare/,
    covers: "Cloudflare's Business plan; which plan an organisation is on is not known",
    title: "Cloudflare Business Service Level Agreement",
    url: "https://www.cloudflare.com/business-sla/",
    updated: null,
    quote: "The Service will serve Customer Content 100% of the time without qualification",
    credit: "of the monthly fee, if every visitor is affected",
    // Outage minutes over the month's minutes, times the share of visitors affected.
    share: true,
  },
  {
    provider: "Microsoft",
    service: /Microsoft 365/,
    covers: "Exchange Online, the email in Microsoft 365, if every user loses it. Azure and Dynamics figures differ by product, which public DNS does not show",
    title: "Service Level Agreement for Microsoft Online Services, Exchange Online",
    url: "https://www.microsoft.com/licensing/docs/view/Service-Level-Agreements-SLA-for-Online-Services",
    updated: "2026-12-01",
    quote: "Any period of time when users are unable to send or receive email with Outlook Web Access.",
    credit: "of that calendar month's fees for the service, on an approved claim",
    tiers: [[99.9, "none"], [99, "25%"], [95, "50%"], [0, "100%"]],
  },
];

// Providers whose terms were read and tie nothing public to outage length, said in their own words where there are some.
export const NOTHING_OWED = {
  Akamai: {
    said: "Akamai's service terms say each agreement is in its customer portal or the customer's contract, so none is public",
    url: "https://www.akamai.com/site/en/documents/corporate/2024/akamai-services-terms-of-use.pdf",
    quote: "Customer's use of a Service is subject to the corresponding SLA, which is available in the Akamai customer portal or otherwise incorporated into Customer's Agreement.",
  },
  Shopify: {
    said: "Shopify's terms of service (updated 20 October 2026) promise no uptime",
    url: "https://www.shopify.com/legal/terms",
    quote: "Shopify does not warrant that the Services will be uninterrupted, timely, secure, or error-free.",
  },
};

export const uptime = (hours) => 100 * (1 - Math.min(hours, MONTH_HOURS) / MONTH_HOURS);
export function owed(term, hours) {
  if (term.share) return `${Number(((Math.min(hours, MONTH_HOURS) / MONTH_HOURS) * 100).toFixed(1))}%`;
  const up = uptime(hours);
  return term.tiers.find(([least]) => up >= least)[1];
}

/**
 * The agreements that bear on a provider outage: only for a service public DNS shows one of the dependants using.
 * `uses` is [organisation name, the services seen] for that provider. A regional outage uses regional terms only.
 */
export function termsFor(provider, uses, hours, { region = null } = {}) {
  return TERMS.filter((t) => t.provider === provider && (!region || t.regional))
    .map((t) => ({ t, seen: [...new Set(uses.filter(([, services]) => t.service.test(services)).map(([name]) => name))] }))
    .filter((x) => x.seen.length)
    .map(({ t, seen }) => ({
      covers: t.covers,
      seen,
      owed: `${owed(t, hours)} ${t.credit}`,
      byLength: { "24 hours": owed(t, 24), "7 days": owed(t, 168), "30 days": owed(t, 720) },
      uptime: `${Number(uptime(hours).toFixed(2))}%`,
      title: t.title,
      url: t.url,
      updated: t.updated,
      quote: t.quote,
      readOn: READ_ON,
    }));
}
