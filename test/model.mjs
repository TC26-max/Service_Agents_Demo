#!/usr/bin/env node
// test/model.mjs: the model watch (tools/model-watch.mjs) against a recorded page and made-up health checks.
import fs from "node:fs";
import path from "node:path";
import { Check, ROOT } from "./lib.mjs";
import { parseDeprecations, judge } from "../tools/model-watch.mjs";
const C = new Check("model");
const table = parseDeprecations(fs.readFileSync(path.join(ROOT, "test/fixtures/deprecations.md"), "utf8"));
const now = new Date("2026-12-28T00:00:00Z");
const health = (model, extra = {}, canary = {}) => ({
  ok: true,
  model,
  models: { chat: [model], arena: model, embeddings: "gemini-embedding-001" },
  canary: { ok: true, status: 200, model, answeredBy: model, ms: 500, ...canary },
  ...extra,
});
const run = (h) => judge({ health: h, table, now });

C.ok(
  "the table is read: four models, two without a near date",
  table.size === 4 &&
    table.get("gemini-3.5-flash-lite").shutdown === null &&
    table.get("gemini-embedding-001").shutdown.toISOString().startsWith("2028-05-14"),
);
let r = run(health("gemini-3.5-flash-lite"));
C.ok(
  "a current model passes with no warnings",
  !r.failures.length && !r.warnings.length && r.notes.length === 3,
  JSON.stringify(r),
);
r = run(health("gemini-sample-soon"));
C.ok(
  "a model retired within two weeks fails",
  r.failures.some((x) => /gemini-sample-soon.*8 days/.test(x)),
  JSON.stringify(r),
);
r = run(health("gemini-sample-later"));
C.ok(
  "a model retired within 90 days warns",
  !r.failures.length && r.warnings.some((x) => /gemini-sample-later/.test(x)),
  JSON.stringify(r),
);
r = run(health("gemini-2.5-flash", {}, { answeredBy: "gemini-3.5-flash-lite" }));
C.ok(
  "D-03 another model answering in its place fails",
  r.failures.some((x) => /asks for gemini-2\.5-flash, but gemini-3\.5-flash-lite answered/.test(x)),
  JSON.stringify(r),
);
r = run(health("gemini-3.5-flash-lite", {}, { answeredBy: "gemini-3.5-flash-lite-001" }));
C.ok("a dated version of the same model is the same model", !r.failures.length, JSON.stringify(r));
r = run(health("gemini-3.5-flash-lite", {}, { ok: false, status: 404 }));
C.ok(
  "a model that stops answering fails",
  r.failures.some((x) => /did not answer \(status 404\)/.test(x)),
);
r = judge({ health: health("gemini-3.5-flash-lite"), table: null, now });
C.ok("an unreadable page warns and does not fail", !r.failures.length && r.warnings.length === 1);
C.ok("a dead health check fails", judge({ health: null, table, now }).failures.length === 1);
C.done();
