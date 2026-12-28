// SPDX-License-Identifier: Apache-2.0
// Head offices for organisations whose saved record has none, so the map can put them where they are.
// City level, each with its source, checked 28 December 2026. A head office is not evidence of where an effect occurred.
const wiki = (q) => [`https://www.wikidata.org/wiki/${q}`, "Headquarters (Wikidata P159)"];
const own = (url, basis = "Headquarters (company source)") => [url, basis];
const row = (city, country, lat, lon, [source, basis]) => ({ city, country, lat, lon, region: null, source, basis });

const google = row("Mountain View", "United States", 37.4221, -122.0844, wiki("Q95"));
export const PLACES = {
  "org:google cloud": { ...google, basis: "Headquarters of Google (Wikidata P159)" },
  "org:relex solutions": row("Espoo", "Finland", 60.1841, 24.8301, own("https://www.relexsolutions.com/news/relex-solutions-relocates-headquarters-to-otaniemi/")),
  "org:pine labs": row("Gurugram", "India", 28.4595, 77.0266, own("https://www.pinelabs.com/investor-relations/contacts", "Registered office (company source)")),
  "org:vmware": row("Palo Alto", "United States", 37.4003, -122.145, wiki("Q11407")),
  "org:yotpo": row("New York", "United States", 40.7128, -74.006, own("https://builtin.com/company/yotpo", "Headquarters (company directory)")),
  "org:qantas": row("Mascot", "Australia", -33.929, 151.19, own("https://qantas.com/cn/en/support/contact-us/qantas-corporate-contacts.html")),
  "org:praemium": row("Melbourne", "Australia", -37.8142, 144.9631, own("https://announcements.asx.com.au/asxpdf/20251022/pdf/06qvv9d3kh3m71.pdf", "Registered office (company source)")),
  "org:australian finance group": row("Perth", "Australia", -31.9522, 115.8589, own("https://www.afgonline.com.au/about/office-locations")),
  "org:national emergency management agency": row("Canberra", "Australia", -35.2802, 149.131, own("https://www.nema.gov.au/about-us/contact-us", "Contact address (agency website)")),
  "org:department of industry science and resources": row("Canberra", "Australia", -35.2802, 149.131, own("https://www.industry.gov.au/contact-us", "National office (department website)")),
  "org:babybunting": row("Dandenong South", "Australia", -38.02, 145.21, own("https://au.finance.yahoo.com/quote/BBN.AX/profile", "Headquarters (Yahoo Finance profile)")),
  "org:bondisands": row("Port Melbourne", "Australia", -37.8239, 144.9111, wiki("Q85845553")),
  "org:officeworks": row("Bentleigh East", "Australia", -37.921, 145.067, wiki("Q7079486")),
  "org:beaconlighting": row("Mulgrave", "Australia", -37.928, 145.174, wiki("Q109626941")),
  "org:beginningboutique": row("Brisbane", "Australia", -27.4678, 153.0278, wiki("Q140041388")),
  "org:bonds": row("Wentworthville", "Australia", -33.8067, 150.9678, wiki("Q4941440")),
  "org:davidjones": row("Melbourne", "Australia", -37.8142, 144.9631, wiki("Q5235753")),
  "org:independenceaustralia": row("West Footscray", "Australia", -37.8, 144.876, own("https://www.wikidata.org/wiki/Q142263904", "Based in (Wikidata description)")),
  "org:jag": row("Sydney", "Australia", -33.8678, 151.21, wiki("Q66191011")),
  "org:kathmandu": row("Christchurch", "New Zealand", -43.5311, 172.6361, wiki("Q1736294")),
  "org:kmart": row("Mulgrave", "Australia", -37.928, 145.174, wiki("Q6421682")),
  "org:purebaby": row("Collingwood", "Australia", -37.8019, 144.9881, wiki("Q122431533")),
  "org:ripcurl": row("Torquay", "Australia", -38.3333, 144.3167, wiki("Q2915254")),
  "org:sportscraft": row("Sydney", "Australia", -33.8678, 151.21, wiki("Q7579966")),
  "org:bendigo and adelaide bank": row("Bendigo", "Australia", -36.75, 144.2667, wiki("Q4887077")),
  "org:pepper money": row("North Sydney", "Australia", -33.839, 151.207, own("https://au.finance.yahoo.com/quote/PPM.XA/profile", "Headquarters (Yahoo Finance profile)")),
  "org:bridgit": row("Sydney", "Australia", -33.8678, 151.21, own("https://pitchbook.com/profiles/company/469852-30", "Corporate office (company directory)")),
  "org:maropost": row("Toronto", "Canada", 43.6532, -79.3832, own("https://maropost.com/contact-us")),
  "org:data 3": row("Toowong", "Australia", -27.485, 152.99, own("https://announcements.asx.com.au/asxpdf/20250922/pdf/06phsqgl0y05wg.pdf")),
  "org:sell & parker": row("Banksmeadow", "Australia", -33.956, 151.207, own("https://www2.sellparker.com.au/?p=8", "Head office (company source)")),
  "org:urbanise": row("North Sydney", "Australia", -33.839, 151.207, own("https://announcements.asx.com.au/asxpdf/20230928/pdf/05vd4c5007ffjr.pdf", "Registered office (company source)")),
  "org:bell potter": row("Melbourne", "Australia", -37.8142, 144.9631, own("https://bellpotter.com.au/?p=68", "Main Melbourne office (company source)")),
  "org:jbwere": row("Melbourne", "Australia", -37.8142, 144.9631, own("https://jbwere.com.au/contact/melbourne", "Melbourne office (company source)")),
  "org:euroz hartleys": row("Perth", "Australia", -31.9522, 115.8589, own("https://eurozhartleys.com/contact-us", "Head office (company source)")),
  "org:morgans": row("Brisbane", "Australia", -27.4678, 153.0278, own("https://www.morgans.com.au/contact-us", "Head office (company source)")),
  "org:endeavour group": row("Surry Hills", "Australia", -33.886, 151.211, own("https://modernslaveryregister.gov.au/statements/sLZW7jqoLx9VXqh/pdf", "Registered office (company source)")),
  "org:metcash": row("Macquarie Park", "Australia", -33.777, 151.126, own("https://www.metcash.com/contact", "Registered office (company source)")),
  "org:musclenation org": row("Brisbane", "Australia", -27.4678, 153.0278, own("https://musclenation.org/about-us", "Based in (company source)")),
  "provider:google": google,
  "provider:amazon": row("Seattle", "United States", 47.6227, -122.3362, wiki("Q3884")),
  "provider:microsoft": row("Redmond", "United States", 47.64, -122.1281, wiki("Q2283")),
  "provider:akamai": row("Cambridge", "United States", 42.3643, -71.089, wiki("Q415598")),
  "provider:cloudflare": row("San Francisco", "United States", 37.775, -122.4194, wiki("Q4778915")),
  "provider:telstra": row("Melbourne", "Australia", -37.8099, 144.9698, wiki("Q721162")),
  "provider:proofpoint": row("Sunnyvale", "United States", 37.3689, -122.0369, wiki("Q4047452")),
  "provider:shopify": row("Ottawa", "Canada", 45.4247, -75.695, wiki("Q7501150")),
  "provider:netlify": row("San Francisco", "United States", 37.775, -122.4194, wiki("Q56102498")),
  "provider:imperva": row("San Mateo", "United States", 37.5542, -122.3131, wiki("Q6007092")),
  "provider:ibm": row("Armonk", "United States", 41.1081, -73.7203, wiki("Q37156")),
  "provider:cisco": row("San Jose", "United States", 37.4091, -121.951, wiki("Q173395")),
  "provider:mimecast": row("London", "United Kingdom", 51.5072, -0.1275, wiki("Q16997846")),
  "provider:csc": row("Wilmington", "United States", 39.7612, -75.6232, wiki("Q2997677")),
  "provider:trend-micro": row("Tokyo", "Japan", 35.6909, 139.7061, wiki("Q700974")),
  "provider:digicert": row("Lehi", "United States", 40.3884, -111.8364, wiki("Q3027764")),
};

/** The saved place when it has coordinates, else the head office listed here, else whatever was saved. */
export const placeFor = (n) => (n.place?.lat != null ? n.place : PLACES[n.id] || n.place || null);
