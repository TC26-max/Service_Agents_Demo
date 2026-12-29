#!/usr/bin/env node
// eval/run.mjs: scores the newest live answers (eval/answers/) and writes eval/results.json, which the Evidence page
// shows. Every number there is worked out here from the saved answers; none is typed in.
//
//   node eval/run.mjs            fails if too many answers are wrong or an ordinary question was turned away
//   node eval/run.mjs --list     also prints each wrong answer
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildKeywordIndex, keywordRank } from "../backend/lib/retrieval.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const { questions } = readJson("eval/questions.json");
const FLOOR = { answers: 0.9, words: 0.6 };
const ORDINARY = ["fact", "account", "action"]; // what a customer would really ask
const REPLACED = ["code", "customer", "asks", "recites"]; // the checks that throw a whole reply away

// Why an answer is wrong, or nothing. All four rules are explained in eval/questions.json.
export function faults(question, answer) {
  if (answer.error) return ["no answer: " + answer.error];
  const has = (pattern) => new RegExp(pattern, "i").test(answer.reply);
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
const results = { words: { n: sourced.length, top3: wordsTop3 }, published, wrong: detail.filter((d) => d.faults.length) };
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
