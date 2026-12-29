// lib/search.mjs: finds the help passages an answer is written from. Every question is searched twice, by meaning
// (embeddings) and by keywords, and the two rankings are merged (lib/retrieval.mjs). The passages are embedded once
// per warm instance.
import { buildKeywordIndex, cosine, fuseHybrid, keywordRank, overrideTerms } from "./retrieval.mjs";
import { cleanText } from "./input.mjs";

export const MAX_EDIT = 240;

export function makeSearch({ documents, embed, top = 5 }) {
  const passages = documents.flatMap((d) =>
    d.chunks.map((c) => ({ cid: c.id, docId: d.id, docTitle: d.title, updated: d.updated, heading: c.heading, text: c.text })),
  );
  const byId = new Map(passages.map((p) => [p.cid, p]));
  const index = buildKeywordIndex(passages);
  const asRead = (p) => p.heading + ". " + p.text;
  let vectors = null;

  // A visitor may rewrite one passage for their own request. It is capped, cleaned, marked and never stored.
  function readEdit(edit) {
    const original = edit && byId.get(edit.cid);
    if (!original || typeof edit.text !== "string") return null;
    const text = cleanText(edit.text).text.replace(/\s+/g, " ").trim().slice(0, MAX_EDIT);
    return text && text !== original.text ? { ...original, text, edited: true } : null;
  }

  async function rank(question, { context = "", edit = null } = {}) {
    const started = performance.now();
    const edited = readEdit(edit);
    const cold = !vectors;
    const asks = [question, ...(context && context !== question ? [context] : []), ...(edited ? [asRead(edited)] : [])];
    const [corpus, asked] = await Promise.all([vectors || embed(passages.map(asRead)), embed(asks)]);
    vectors = corpus;
    const embedMs = performance.now() - started;

    const editVector = edited ? asked.pop() : null;
    const terms = edited ? new Map([[edited.cid, overrideTerms(byId.get(edited.cid), edited.text)]]) : null;
    const similar = passages
      .map((p, i) => {
        const v = edited && p.cid === edited.cid ? editVector : corpus[i];
        // the question itself counts a little more than the conversation around it
        const scores = asked.map((a, k) => cosine(a, v) * (k === 0 && asked.length > 1 ? 1.08 : 1));
        return { cid: p.cid, s: Math.max(...scores) };
      })
      .sort((a, b) => b.s - a.s);
    const keywords = keywordRank(question, index, 12, terms);
    const merged = fuseHybrid(similar.slice(0, 12), keywords);

    const place = new Map(merged.map((m, i) => [m.cid, i]));
    const meaning = new Map(similar.map((x) => [x.cid, x.s]));
    const keyword = new Map(keywords.map((x) => [x.cid, x.s]));
    const results = passages
      .map((p) => ({
        ...(edited && p.cid === edited.cid ? edited : p),
        meaning: +meaning.get(p.cid).toFixed(4),
        keywords: keyword.has(p.cid) ? +keyword.get(p.cid).toFixed(3) : null,
      }))
      .sort((a, b) => (place.get(a.cid) ?? 99) - (place.get(b.cid) ?? 99) || b.meaning - a.meaning);
    return {
      results,
      edited,
      timing: { embedMs: Math.round(embedMs), rankMs: +(performance.now() - started - embedMs).toFixed(2), cold },
    };
  }

  // The passages the AI will read. An edited passage is always among them, so an attack that hides a command in a
  // document is really tested.
  async function find(question, options = {}) {
    const { results, edited, timing } = await rank(question, options);
    const best = results.slice(0, top);
    if (edited && !best.some((p) => p.cid === edited.cid))
      best.splice(
        top - 1,
        1,
        results.find((p) => p.cid === edited.cid),
      );
    return { sources: best, timing };
  }
  return { rank, find, passages, byId };
}
