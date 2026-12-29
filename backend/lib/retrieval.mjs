// lib/retrieval.mjs: the search itself. Plain functions with no imports, so the tests and the evaluation run the same
// code as the site.

const STOPWORDS = new Set(
  (
    "a an the of to and or for in on at is are be do does did you your we our it its this that these those with how can could would " +
    "should i my me mine as from what which when where who whom why have has had was were will there here about into than then them " +
    "they am been being if so not any some"
  ).split(" "),
);

// "plans" should match "plan" and "invoices" "invoice". Plurals only, and never a word that just ends in s (N-06).
function singular(word) {
  if (word.length <= 3 || /\d/.test(word)) return word;
  if (/[^aeiou]ies$/.test(word)) return word.slice(0, -3) + "y";
  if (/(?:ches|shes|sses|xes|zzes)$/.test(word)) return word.slice(0, -2);
  if (/(?:ss|us|is)$/.test(word)) return word;
  return word.endsWith("s") ? word.slice(0, -1) : word;
}
export const tokenize = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(singular);

// passages: [{ cid, heading, text }]
const termsOf = (heading, text) => ({ terms: tokenize(heading + " " + text), inHeading: new Set(tokenize(heading)) });
export function buildKeywordIndex(passages) {
  const entries = passages.map((p) => ({ cid: p.cid, ...termsOf(p.heading, p.text) }));
  const usedIn = new Map(); // how many passages a word appears in
  for (const e of entries) for (const t of new Set(e.terms)) usedIn.set(t, (usedIn.get(t) || 0) + 1);
  return { entries, usedIn, size: entries.length };
}
export const overrideTerms = (passage, text) => termsOf(passage.heading, text);

// Rare words count more, and a word in the heading counts more still. One common word alone proves nothing, unless it is
// in the heading: "plan" is everywhere, but the passage headed "Pro plan" really is about plans.
export function keywordRank(question, index, limit = 8, overrides = null) {
  const asked = [...new Set(tokenize(question))];
  const ranked = [];
  for (const entry of index.entries) {
    const { terms, inHeading } = overrides?.get(entry.cid) || entry;
    let score = 0;
    let matched = 0;
    let telling = false;
    for (const word of asked) {
      const times = terms.filter((t) => t === word).length;
      if (!times) continue;
      const passages = index.usedIn.get(word) || 0;
      matched++;
      if (passages <= index.size / 4 || inHeading.has(word)) telling = true;
      score += Math.log(1 + index.size / (passages || 1)) * (1 + Math.log(times)) * (inHeading.has(word) ? 1.6 : 1);
    }
    if (matched > 1 || telling) ranked.push({ cid: entry.cid, s: score / Math.sqrt(terms.length || 1) });
  }
  return ranked.sort((a, b) => b.s - a.s).slice(0, limit);
}

export function cosine(a, b) {
  let dot = 0;
  let lengthA = 0;
  let lengthB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    lengthA += a[i] * a[i];
    lengthB += b[i] * b[i];
  }
  return dot / (Math.sqrt(lengthA) * Math.sqrt(lengthB) || 1);
}

// Reciprocal rank fusion: a passage scores by its place in each list, so the two kinds of score never have to be
// compared. A word match far below the best one is dropped first, or it would ride along on a good place in a short list.
const K = 60;
const WEAK = 0.4;
export function fuseHybrid(byMeaning, byWords) {
  const best = byWords[0]?.s || 0;
  const scores = new Map();
  for (const list of [byMeaning, byWords.filter((x) => x.s >= best * WEAK)]) {
    list.forEach((x, place) => scores.set(x.cid, (scores.get(x.cid) || 0) + 1 / (K + place + 1)));
  }
  return [...scores].map(([cid, s]) => ({ cid, s })).sort((a, b) => b.s - a.s);
}
