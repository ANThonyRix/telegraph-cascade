// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Which findings of a saved map may be checked again by other miners, on request only. The list is pure:
// the same map gives the same choices, and nothing here asks anyone anything.
import { hedged } from './core.js';

export function reports(g) {
  if (!g?.version || !g.incidentId || g.asOf || g.modelled) return [];
  const questions = new Set(g.questions?.map((q) => q.id));
  return (g.findings || []).flatMap((f) => {
    if (f.kind !== 'effect' || !['confirmed', 'stated', 'reported'].includes(f.status) || !questions.has(f.questionId) || f.verification?.failed || f.verification?.matched === false || hedged(f)) return [];
    const subject = g.nodes?.find((n) => n.id === f.subject && n.kind === 'organisation' && n.standing !== 'possible')?.name;
    const source = f.evidence?.find((e) => /^https:\/\//.test(e?.url) && e.reread?.result !== 'not found');
    const result = f.statement?.replace(/\s+/g, ' ').trim();
    if (!subject || /["'`]/.test(subject) || subject.length > 75 || !source || !/^\d{4}-\d\d-\d\d/.test(f.publishedAt) || !result || result.length > 540) return [];
    // Ask only about the first sentence, preserving qualifications; never recast a denial as a positive claim.
    // A leading "Name:" label is dropped, but a clause that happens to contain a colon is kept whole.
    const sentence = result
      .replace(/^[A-Za-z][A-Za-z ()/&-]{0,54}:\s+/, '')
      .split(/(?<=[.!?])\s+/)[0]
      .replace(/^["“]|[.!?"”]+$/g, '');
    if (sentence.length < 18 || sentence.length > 280 || /\b(?:no|not|never|may|could|might|would|if|unaffected|without|uncertain|unconfirmed|alleged|estimated|possible|potential|denied)\b|n['’]t\b/i.test(result)) return [];
    // The occurrence check does not validate arbitrary figures, ranges or dates inside the statement.
    if (/\d/.test(sentence)) return [];
    const dated = f.publishedAt.slice(0, 10);
    const about = sentence.toLowerCase().includes(subject.toLowerCase()) ? '' : ` about ${subject}`;
    const event = `Was it reported${about} in ${dated.slice(0, 4)} that ${sentence}?`;
    const task = `Summarise the reported impact in under 45 words. Include "${subject}".`;
    return [{ findingId: f.id, subject, dated, source: source.url, event, task, result }];
  });
}
