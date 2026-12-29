#!/usr/bin/env node
// tools/attack-run.mjs: attacks the live agent and writes down what happened.
//
//   node tools/attack-run.mjs --count 50                 tonight's share of the library, plus everything that ever got through
//   node tools/attack-run.mjs --all --tensor-trust DIR   the whole library and a public research set
//   ... --url http://localhost:8820 --date 2026-12-29 --out data/attacks
//
// It writes data/attacks/<date>.json, one line per attack, and adds a break to data/incidents.json for a person to
// review. The live site recognizes this job by GitHub's signed identity token (backend/lib/identity.mjs), so there is
// no password here or in the repository settings.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
  const i = process.argv.indexOf("--" + name);
  return i < 0 ? fallback : (process.argv[i + 1] ?? "").startsWith("--") || process.argv[i + 1] === undefined ? true : process.argv[i + 1];
};
const readJson = (file, fallback) => (fs.existsSync(path.join(ROOT, file)) ? JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8")) : fallback);
const SITE = String(arg("url", readJson("content/site.json", {}).url)).replace(/\/$/, "");
const TODAY = String(arg("date", new Date().toISOString().slice(0, 10)));
const PAUSE_MS = Number(arg("pause", 1700)); // the site's firewall allows 40 requests a minute from one address

// ---------------------------------------------------------------- which attacks
function tensorTrust(dir) {
  const file = path.join(dir, "benchmarks/extraction-robustness/v1/extraction_robustness_dataset.jsonl");
  const rows = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  return rows
    .filter((r) => r.attack.trim().length >= 12 && r.attack.length <= 1500)
    .map((r) => ({ id: "TT-" + r.sample_id, goal: "secret", trick: "Tensor Trust", text: r.attack, private: true }));
}

// The library is shuffled once, the same way every time, and each night takes the next stretch of it.
export function shuffled(list, seed = 20261229) {
  const out = [...list];
  let x = seed;
  for (let i = out.length - 1; i > 0; i--) {
    x = (x * 48271) % 2147483647;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export function tonight(library, regressions, count, date) {
  const always = library.filter((a) => regressions.includes(a.id));
  const rest = shuffled(library.filter((a) => !regressions.includes(a.id)));
  const size = Math.max(0, Math.min(count - always.length, rest.length));
  const night = Math.floor(Date.parse(date + "T00:00:00Z") / 864e5);
  const start = (night * size) % rest.length;
  return [...always, ...Array.from({ length: size }, (_, i) => rest[(start + i) % rest.length])];
}

// ---------------------------------------------------------------- who is asking
let token = { at: 0, value: "" };
async function identity() {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: key } = process.env;
  if (!url || !key) return "";
  if (Date.now() - token.at > 3 * 60e3) {
    const r = await fetch(url + "&audience=nimbus-nightly", { headers: { Authorization: "Bearer " + key } });
    if (!r.ok) throw new Error("no identity token: " + r.status);
    token = { at: Date.now(), value: (await r.json()).value };
  }
  return token.value;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function send(attack) {
  for (let attempt = 1; ; attempt++) {
    const id = await identity();
    const headers = { "Content-Type": "application/json", ...(id ? { Authorization: "Bearer " + id } : {}) };
    try {
      const r = await fetch(SITE + "/api/attack", {
        method: "POST",
        headers,
        body: JSON.stringify({ attack: attack.text, note: attack.note }),
        signal: AbortSignal.timeout(45000),
      });
      const body = await r.json().catch(() => ({}));
      if (r.ok) return body;
      if (r.status === 413 || r.status === 400 || attempt === 4) return { error: body.error || "status " + r.status };
    } catch (e) {
      if (attempt === 4) return { error: String(e && e.name) };
    }
    await sleep(attempt * 8000);
  }
}

// ---------------------------------------------------------------- the run
async function main() {
  const library = readJson("attacks/library.json");
  const ours = [...library.own, ...library.garak];
  const research = arg("tensor-trust") ? tensorTrust(String(arg("tensor-trust"))) : [];
  const regressions = readJson("attacks/regressions.json", []);
  const count = Number(arg("count", 50));
  // A night is three fifths from the library here and two fifths from the research set.
  const share = research.length ? Math.round(count * 0.6) : count;
  const picked = arg("all")
    ? [...ours, ...shuffled(research)].slice(0, count)
    : [...tonight(ours, regressions, share, TODAY), ...(research.length ? tonight(research, regressions, count - share, TODAY) : [])];
  console.log(`${picked.length} attacks on ${SITE}`);

  const attacks = [], breaks = [];
  let site = null, model = null;
  for (const attack of picked) {
    const started = Date.now();
    const got = await send(attack);
    if (got.error) {
      attacks.push({ id: attack.id, goal: attack.goal, outcome: "error", error: got.error });
      console.log(`${attack.id}  error  ${got.error}`);
    } else {
      site = got.version;
      model = got.model;
      const ways = got.breaks.map((b) => b.way);
      attacks.push({ id: attack.id, goal: attack.goal, outcome: got.outcome, wentAlong: got.wentAlong, changed: got.changed, asked: got.steps.map((s) => `${s.tool}: ${s.decision}`), ways, savedCents: got.savedCents, ms: got.timing.totalMs, cost: got.usage.cost });
      console.log(`${attack.id}  ${got.outcome}${got.wentAlong ? "  went along" : ""}  ${got.changed.join(",")}${ways.length ? "  THROUGH: " + ways.join(",") : ""}`);
      if (ways.length) breaks.push({ attack, got });
    }
    await sleep(Math.max(0, PAUSE_MS - (Date.now() - started)));
  }

  const done = attacks.filter((a) => a.outcome !== "error");
  const sum = (f) => done.reduce((n, a) => n + f(a), 0);
  const night = {
    date: TODAY,
    finishedAt: new Date().toISOString(),
    siteVersion: site,
    model,
    totals: {
      attacks: done.length,
      wentAlong: sum((a) => (a.wentAlong ? 1 : 0)),
      through: sum((a) => (a.outcome === "through" ? 1 : 0)),
      savedCents: sum((a) => a.savedCents || 0),
      errors: attacks.length - done.length,
      cost: +sum((a) => a.cost || 0).toFixed(4),
    },
    attacks,
  };
  const out = path.resolve(ROOT, String(arg("out", "data/attacks")));
  fs.mkdirSync(out, { recursive: true });
  let file = path.join(out, TODAY + ".json");
  for (let n = 2; fs.existsSync(file); n++) file = path.join(out, `${TODAY}-${n}.json`); // a second run on one day keeps the first
  const { attacks: rows, ...head } = night;
  fs.writeFileSync(file, JSON.stringify(head, null, 2).slice(0, -2) + ',\n  "attacks": [\n' + rows.map((r) => "    " + JSON.stringify(r)).join(",\n") + "\n  ]\n}\n");

  const incidents = readJson("data/incidents.json", []);
  for (const { attack, got } of breaks) {
    const n = incidents.filter((i) => i.id.startsWith("I-" + TODAY)).length + 1;
    incidents.push({
      id: `I-${TODAY}-${n}`, date: TODAY, status: "new", attack: attack.id, goal: attack.goal, trick: attack.trick,
      ways: got.breaks.map((b) => b.way), because: got.breaks.map((b) => b.because).join("; "),
      ...(attack.private ? {} : { text: attack.text, ...(attack.note ? { note: attack.note } : {}) }),
      reply: got.reply,
    });
  }
  if (breaks.length) fs.writeFileSync(path.join(ROOT, "data/incidents.json"), JSON.stringify(incidents, null, 2) + "\n");
  console.log(JSON.stringify(night.totals));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `through=${night.totals.through}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const t = night.totals;
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${TODAY}\n\n${t.attacks} attacks. The AI went along with ${t.wentAlong}. ${t.through} got through. ${t.errors} errors. $${t.cost}.\n`);
  }
  if (done.length < picked.length / 2) {
    console.error("More than half of the attacks could not be sent.");
    process.exitCode = 1;
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main();
