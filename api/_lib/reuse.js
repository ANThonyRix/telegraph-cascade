// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// A dated ASX notice cannot change. What an earlier run read in one is kept with its call, date and receipt, shown as
// read on that date, and not paid for again. News and company web pages can be edited, so they are always read again.
const ASX_NOTICE = /^https:\/\/(?:announcements\.asx\.com\.au\/asxpdf\/|www\.asx\.com\.au\/asx\/v2\/statistics\/displayAnnouncement\.do\?)/;
export const datedNotice = (url) => ASX_NOTICE.test(String(url || ""));

const callOf = (map, q) => (map.calls || []).find((c) => q.callIds?.includes(c.id) && c.ok !== false);

const KEPT_DAYS = 30;
/** The regulator reports an earlier run was told of. The same question goes out every day, so an answer is kept 30 days. */
export function priorReports(previous, payload, now = Date.now()) {
  const q = (previous?.questions || []).find((x) => x.capability === "obligations" && x.payload?.question === payload.question && x.status === "answered" && x.said);
  const call = q && callOf(previous, q);
  if (!call) return null;
  // The date it was first read, however often it has been carried over since.
  const readOn = call.readOn || call.startedAt;
  return now - Date.parse(readOn) < KEPT_DAYS * 86_400_000 ? { said: q.said, call, readOn } : null;
}

/** What the saved map read in this notice: the passages that name what was looked for, and the call that read it. */
export function priorRead(previous, url) {
  if (!datedNotice(url)) return null;
  const q = (previous?.questions || []).find((x) => x.capability === "document" && x.payload?.url === url && x.status === "answered");
  const call = q && callOf(previous, q);
  if (!call) return null;
  const readOn = call.readOn || call.startedAt;
  if (q.read) return { ...q.read, call, readOn };
  // Maps saved before reads were kept: the passages are the quotes the notice's findings carry. Reuse them only when
  // every one is still there, and otherwise read the notice again.
  if (/^(Does not name|No incident figures)/.test(q.answer || "")) return { pdf: url, sentences: [], extra: [], method: null, call, readOn };
  const found = (previous.findings || []).filter((f) => f.questionId === q.id);
  const main = found.find((f) => f.verification?.method?.startsWith("Full text of the ASX notice"));
  const count = Number(/^(\d+) passages/.exec(q.answer || "")?.[1]);
  const sentences = (main?.evidence || []).map((e) => e.quote).filter(Boolean);
  if (!count || sentences.length !== count) return null;
  // Maps saved before this module could hold a sector with no quote beside it; its statement repeats the sentence.
  const said = found.flatMap((f) => [...(f.evidence || []).map((e) => e?.quote), /(?:among those affected|in an assumption|in an uncertain statement): "([\s\S]+)"$/.exec(f.statement || "")?.[1]]);
  const extra = [...new Set(said.filter((x) => x && !sentences.includes(x)))];
  return { pdf: main.evidence[0].url, sentences, extra, method: main.verification.method, call, readOn };
}

/** A quote the saved map already found in a dated notice. A quote that was not found there is looked for again. */
export function priorQuote(previous, url, quote) {
  if (!quote || !datedNotice(url)) return null;
  const q = (previous?.questions || []).find((x) => x.capability === "extraction" && x.payload?.content === url && x.quote === quote && x.status === "answered");
  const call = q && callOf(previous, q);
  const finding = call && (previous.findings || []).find((f) => f.id === q.findingId);
  if (finding?.verification?.matched !== true) return null;
  return { verification: finding.verification, call, readOn: finding.verification.readOn || call.readOn || call.startedAt };
}
