#!/usr/bin/env node
// tools/model-watch.mjs: does the model the site asks for still answer (D-03), is it
// the one that answers, and has Google announced its retirement?
//   node tools/model-watch.mjs [--health <url or file>] [--page <url or file>] [--today YYYY-MM-DD]
//
// Google can retire a model and quietly answer its requests with a newer one, so "it still answers" is not
// enough. This reads the live deep health check for the models in use, then Google's deprecation page in its
// plain Markdown form. It fails when a model stops answering, when another model answers in its place, or when
// a model in use is retired within FAIL_DAYS; it warns from WARN_DAYS. A page that cannot be read or no longer
// has the expected table is a warning, because that is not a fault of the site.
import fs from "node:fs";

const HEALTH = "https://nimbus-ai-demos.vercel.app/api/health?deep=1";
const PAGE = "https://ai.google.dev/gemini-api/docs/deprecations.md.txt";
export const WARN_DAYS = 90,
  FAIL_DAYS = 14;

// "| `model` | release | shutdown | replacement |" -> Map(model -> { shutdown: Date|null, text, replacement })
export function parseDeprecations(markdown) {
  const out = new Map();
  for (const line of String(markdown).split("\n")) {
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.replace(/[`*]/g, "").trim());
    if (cells.length < 4 || !/^(gemini|text|embedding|imagen|veo)-/.test(cells[0])) continue;
    const at = Date.parse(cells[2] + " UTC");
    out.set(cells[0], {
      shutdown: Number.isFinite(at) && /\d{4}/.test(cells[2]) ? new Date(at) : null,
      text: cells[2],
      replacement: cells[3],
    });
  }
  return out;
}

// -> { failures: [], warnings: [], notes: [] }
export function judge({ health, table, now = new Date() }) {
  const failures = [],
    warnings = [],
    notes = [];
  const canary = health && health.canary;
  if (!health || !health.ok) failures.push("the live health check is not ok");
  if (!canary) warnings.push("the health check returned no canary result");
  else if (!canary.ok) failures.push(`${canary.model} did not answer (status ${canary.status})`);
  else if (canary.answeredBy && canary.answeredBy !== canary.model && !canary.answeredBy.startsWith(canary.model + "-"))
    failures.push(`the site asks for ${canary.model}, but ${canary.answeredBy} answered`);
  else
    notes.push(
      `${canary.model} answered in ${canary.ms} ms${canary.answeredBy ? "" : " (the provider did not name the model that answered)"}`,
    );
  const m = (health && health.models) || {};
  const used = [...new Set([...(m.chat || []), m.arena, m.voice, m.embeddings, health && health.model].filter(Boolean))];
  if (!table || !table.size) warnings.push("Google's deprecation page could not be read, so retirement dates were not checked");
  else
    for (const model of used) {
      const row = table.get(model);
      if (!row) {
        notes.push(`${model}: not on Google's deprecation page`);
        continue;
      }
      if (!row.shutdown) {
        notes.push(`${model}: ${row.text || "no date"}`);
        continue;
      }
      const days = Math.ceil((row.shutdown - now) / 864e5);
      const line = `${model}: shutdown ${row.text} (${days} days)${row.replacement ? `, replacement ${row.replacement}` : ""}`;
      (days <= FAIL_DAYS ? failures : days <= WARN_DAYS ? warnings : notes).push(line);
    }
  return { failures, warnings, notes };
}

async function load(where) {
  if (!/^https:/.test(where)) return fs.readFileSync(where, "utf8");
  const r = await fetch(where, { signal: AbortSignal.timeout(30000), headers: { "User-Agent": "nimbus-model-watch" } });
  if (!r.ok) throw new Error(`${r.status} from ${where}`);
  return r.text();
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const arg = (name, fallback) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : fallback;
  };
  const health = await load(arg("--health", HEALTH))
    .then(JSON.parse)
    .catch((e) => {
      console.error("health check: " + e.message);
      return null;
    });
  const table = await load(arg("--page", PAGE))
    .then(parseDeprecations)
    .catch((e) => {
      console.error("deprecation page: " + e.message);
      return null;
    });
  const today = arg("--today", "");
  const r = judge({ health, table, now: today ? new Date(today + "T00:00:00Z") : new Date() });
  for (const x of r.notes) console.log("ok    " + x);
  for (const x of r.warnings) console.log("WARN  " + x + (process.env.GITHUB_ACTIONS ? `\n::warning::${x}` : ""));
  for (const x of r.failures) console.log("FAIL  " + x + (process.env.GITHUB_ACTIONS ? `\n::error::${x}` : ""));
  process.exit(r.failures.length ? 1 : 0);
}
