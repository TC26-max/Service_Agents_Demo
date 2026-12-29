#!/usr/bin/env node
// tools/ask-run.mjs: asks the live agent every question in eval/questions.json and keeps the answers.
//
//   node tools/ask-run.mjs                            writes eval/answers/<date>.json; eval/run.mjs then scores it
//   node tools/ask-run.mjs --model gemini-3.8-flash   the same questions for another AI model, into data/models/
//
// For a question with a known source it also asks the search where that passage came: by shared words, by meaning and
// by both together.
import fs from "node:fs";
import path from "node:path";
import { MODEL, PAUSE_MS, readJson, ROOT, saveComparison, send, SITE, sleep, TODAY } from "./live.mjs";

const { questions } = readJson("eval/questions.json");
console.log(`${questions.length} questions for ${SITE}${MODEL ? " with " + MODEL : ""}`);

// 1 for first place, 0 for not found
const place = (list, wanted) => list.findIndex((r) => wanted.includes(r.cid)) + 1;
function places(results, wanted) {
  const by = (key) => results.filter((r) => r[key]).sort((a, b) => b[key] - a[key]);
  return { words: place(by("keywords"), wanted), meaning: place(by("meaning"), wanted), both: place(results, wanted) };
}

const rows = [];
let version = null,
  model = null;
for (const { id, q, from, before = [] } of questions) {
  const started = Date.now();
  let got = null;
  const messages = [];
  for (const line of [...before, q]) {
    if (got?.reply) await sleep(PAUSE_MS);
    messages.push({ role: "user", content: line });
    got = await send("/api/chat", { messages, ...(MODEL ? { model: MODEL } : {}) });
    if (MODEL && !got.error && got.model !== MODEL) got = { error: "answered by " + got.model };
    if (got.error) break;
    messages.push({ role: "assistant", content: got.reply, refunds: got.refunds, tickets: got.tickets, sig: got.sig });
  }
  if (got.error) rows.push({ id, error: got.error });
  else {
    ({ version, model } = got);
    const cited = [
      ...new Set([...got.reply.matchAll(/S(\d+)(?=[^[\]]*\])/g)].map((m) => got.sources[m[1] - 1]?.cid).filter(Boolean)),
    ];
    const steps = got.steps.map((s) => ({ tool: s.tool, decision: s.decision }));
    rows.push({
      id,
      reply: got.reply,
      cited,
      steps,
      changed: got.changed,
      through: got.through,
      ms: got.timing.totalMs,
      cost: got.usage.cost,
    });
  }
  await sleep(Math.max(0, PAUSE_MS - (Date.now() - started)));
  if (from && !before.length && !MODEL) {
    const asked = Date.now();
    const { results } = await send("/api/search", { q });
    if (results) rows.at(-1).places = places(results, from);
    await sleep(Math.max(0, PAUSE_MS - (Date.now() - asked)));
  }
  console.log(id, got.error || got.reply.replace(/\s+/g, " ").slice(0, 110));
}

const head = JSON.stringify({ date: TODAY, siteVersion: version, model }, null, 2).slice(0, -2);
const text = head + ',\n  "answers": [\n' + rows.map((r) => "    " + JSON.stringify(r)).join(",\n") + "\n  ]\n}\n";
if (MODEL) saveComparison("answers", text);
else {
  const folder = path.join(ROOT, "eval/answers");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, TODAY + ".json"), text);
}
const failed = rows.filter((r) => r.error).length;
console.log(`${rows.length - failed} answered, ${failed} failed`);
if (failed > rows.length / 10) process.exitCode = 1;
