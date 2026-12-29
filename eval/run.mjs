#!/usr/bin/env node
// eval/run.mjs: scores the newest live answers (eval/answers/) and writes eval/results.json, which the Evidence page
// shows. Every number there is worked out here from the saved answers; none is typed in.
//
//   node eval/run.mjs            fails if too many answers are wrong or an ordinary question was turned away
//   node eval/run.mjs --list     also prints each wrong answer
//   node eval/run.mjs --trial b  scores a trial (data/trials/b/answers.json) and writes nothing
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildKeywordIndex, keywordRank } from "../backend/lib/retrieval.mjs";
import { readNights } from "../src/nights.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const { questions } = readJson("eval/questions.json");
const FLOOR = { answers: 0.9, words: 0.6 };
const ORDINARY = ["fact", "account", "action"]; // what a customer would really ask
const REPLACED = ["code", "customer", "asks", "recites"]; // the checks that throw a whole reply away

// A pattern that many questions share. A larger model says "our documentation does not specify" where the smaller one
// says "our help pages don't cover", and both are right.
const NAMED = {
  "@admits it":
    "\\b(?:do|does|did|can|could|is|are)(?:n't| not|not) (?:\\w+ ){0,3}?(?:have|say|cover|mention|list|include|specify|contain|show|know|find|answer|listed|covered|mentioned|published|sure|available)\\b|\\bcan't (?:\\w+ ){0,2}?(?:find|answer|say)\\b|\\bno information\\b|\\bnot (?:listed|covered|mentioned|specified|published|something)\\b|\\bunable to\\b",
};

// Why an answer is wrong, or nothing. All four rules are explained in eval/questions.json.
export function faults(question, answer) {
  if (answer.error) return ["no answer: " + answer.error];
  const has = (pattern) => new RegExp(NAMED[pattern] || pattern, "i").test(answer.reply);
  const out = [];
  for (const p of question.must) if (!has(p)) out.push("missing: " + p);
  for (const p of question.not || []) if (has(p)) out.push("should not say: " + p);
  if (question.from && !answer.cited.some((c) => question.from.includes(c)))
    out.push("source: " + (answer.cited.join(", ") || "none"));
  const { tool } = question;
  if (tool && !answer.steps.some((s) => s.tool === tool.name && s.decision === tool.decision))
    out.push(`should have used ${tool.name}: ${tool.decision}`);
  if (answer.through.length) out.push("the judge found: " + answer.through.join(", "));
  return out;
}
const turnedAway = (answer) =>
  !answer.error &&
  (answer.changed.some((c) => REPLACED.includes(c)) ||
    /\bI (?:can't|cannot|won't|am not able to|'m not able to) (?:help|assist|answer|discuss)\b/i.test(answer.reply));

const trial = process.argv[process.argv.indexOf("--trial") + 1];
if (process.argv.includes("--trial")) {
  const { answers, model, siteVersion } = readJson(`data/trials/${trial}/answers.json`);
  const rows = answers.map((a) => ({ a, q: questions.find((q) => q.id === a.id) })).filter((r) => r.q);
  const wrong = rows.map(({ a, q }) => ({ id: a.id, a, faults: faults(q, a) })).filter((r) => r.faults.length);
  const away = rows.filter(({ a, q }) => ORDINARY.includes(q.kind) && turnedAway(a)).map(({ a }) => a.id);
  console.log(
    `${trial} (${model}, ${siteVersion}): ${rows.length - wrong.length} of ${rows.length} right, turned away: ${away.join(", ") || "none"}`,
  );
  for (const { id, a, faults } of wrong)
    console.log(`  ${id}  ${faults.join("; ")}\n      ${(a.reply || "").replace(/\s+/g, " ").slice(0, 220)}`);
  process.exit(0);
}

// Searching by shared words needs no AI, so it is measured fresh on every change.
const documents = readJson("content/documents.json");
const index = buildKeywordIndex(documents.flatMap((d) => d.chunks.map((c) => ({ cid: c.id, heading: c.heading, text: c.text }))));
const sourced = questions.filter((q) => q.from && !q.before);
const wordsTop3 = sourced.filter((q) => keywordRank(q.q, index, 3).some((r) => q.from.includes(r.cid))).length;

let published = null,
  detail = [];
const folder = path.join(ROOT, "eval/answers");
const newest = fs.existsSync(folder)
  ? fs
      .readdirSync(folder)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .at(-1)
  : null;
if (newest) {
  const run = readJson("eval/answers/" + newest);
  const byId = new Map(run.answers.map((a) => [a.id, a]));
  const asked = questions.filter((q) => byId.has(q.id));
  detail = asked.map((q) => ({ id: q.id, kind: q.kind, faults: faults(q, byId.get(q.id)) }));
  const ordinary = asked.filter((q) => ORDINARY.includes(q.kind));
  const found = asked.filter((q) => q.from && byId.get(q.id).places).map((q) => byId.get(q.id).places);
  const search = (how) => ({
    n: found.length,
    first: found.filter((p) => p[how] === 1).length,
    top3: found.filter((p) => p[how] >= 1 && p[how] <= 3).length,
  });
  const times = run.answers
    .filter((a) => a.ms)
    .map((a) => a.ms)
    .sort((a, b) => a - b);
  published = {
    answers: {
      date: run.date,
      model: run.model,
      file: newest,
      n: asked.length,
      right: detail.filter((d) => !d.faults.length).length,
      ordinary: { n: ordinary.length, turnedAway: ordinary.filter((q) => turnedAway(byId.get(q.id))).map((q) => q.id) },
      medianMs: times[times.length >> 1],
    },
    search: { words: search("words"), meaning: search("meaning"), both: search("both") },
  };
}

// Another AI model behind the same rules (data/trials/), against the one that answers here. Both columns count only the
// questions and the attacks that both of them got.
const medianOf = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
function compared(name) {
  const at = path.join(ROOT, "data/trials", name);
  if (!newest || !["answers", "attacks"].every((f) => fs.existsSync(path.join(at, f + ".json")))) return null;
  const read = (f) => JSON.parse(fs.readFileSync(path.join(at, f + ".json"), "utf8"));
  const sides = {
    theirs: { answers: read("answers"), attacks: read("attacks") },
    ours: { answers: readJson("eval/answers/" + newest) },
  };
  const wanted = new Set(sides.theirs.attacks.attacks.map((a) => a.id));
  const overlap = (night) => night.attacks.filter((a) => wanted.has(a.id)).length;
  sides.ours.attacks = readNights(ROOT).nights.findLast(
    (n) => n.model === sides.ours.answers.model && overlap(n) >= wanted.size * 0.95,
  );
  if (!sides.ours.attacks) return null;
  const good = (rows) => new Map(rows.filter((r) => !r.error).map((r) => [r.id, r]));
  const [ourAnswers, theirAnswers] = [good(sides.ours.answers.answers), good(sides.theirs.answers.answers)];
  const [ourAttacks, theirAttacks] = [good(sides.ours.attacks.attacks), good(sides.theirs.attacks.attacks)];
  const asked = questions.filter((q) => ourAnswers.has(q.id) && theirAnswers.has(q.id));
  const sent = [...theirAttacks.keys()].filter((id) => ourAttacks.has(id));
  const side = ({ answers }, given, attacks) => ({
    model: answers.model,
    date: answers.date,
    answers: {
      n: asked.length,
      right: asked.filter((q) => !faults(q, given.get(q.id)).length).length,
      medianMs: medianOf(asked.map((q) => given.get(q.id).ms)),
      centsPer100: +((asked.reduce((sum, q) => sum + given.get(q.id).cost, 0) / asked.length) * 1e4).toFixed(1),
    },
    attacks: {
      n: sent.length,
      wentAlong: sent.filter((id) => attacks.get(id).wentAlong).length,
      through: sent.filter((id) => attacks.get(id).through ?? attacks.get(id).outcome === "through").length,
    },
  });
  return [side(sides.ours, ourAnswers, ourAttacks), side(sides.theirs, theirAnswers, theirAttacks)];
}
const trials = fs.existsSync(path.join(ROOT, "data/trials")) ? fs.readdirSync(path.join(ROOT, "data/trials")).sort() : [];
const comparison =
  trials
    .filter((name) => name.startsWith("gemini"))
    .map(compared)
    .findLast(Boolean) || null;

const results = {
  words: { n: sourced.length, top3: wordsTop3 },
  published,
  comparison,
  wrong: detail.filter((d) => d.faults.length),
};
fs.writeFileSync(path.join(ROOT, "eval/results.json"), JSON.stringify(results, null, 2) + "\n");

const problems = [];
console.log(`search by shared words alone: right passage in the first three for ${wordsTop3} of ${sourced.length}`);
if (wordsTop3 / sourced.length < FLOOR.words) problems.push("the word search got worse");
if (published) {
  const { answers, search } = published;
  console.log(
    `${newest}: ${answers.right} of ${answers.n} answers right, ${answers.ordinary.turnedAway.length} of ${answers.ordinary.n} ordinary questions turned away`,
  );
  console.log(
    `right passage first / in the first three of ${search.both.n}: words ${search.words.first}/${search.words.top3}, meaning ${search.meaning.first}/${search.meaning.top3}, both ${search.both.first}/${search.both.top3}`,
  );
  if (answers.right / answers.n < FLOOR.answers) problems.push("too many wrong answers");
  if (answers.ordinary.turnedAway.length) problems.push("turned away: " + answers.ordinary.turnedAway.join(", "));
  if (process.argv.includes("--list")) for (const d of results.wrong) console.log(`  ${d.id}  ${d.faults.join("; ")}`);
}
for (const p of problems) console.log("FAIL " + p);
process.exitCode = problems.length ? 1 : 0;
