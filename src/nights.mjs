// src/nights.mjs: reads the results of the nightly attacks for the pages and for the scorer.
//
// The files in data/attacks/ stay as the job wrote them. What a person decided later is in data/incidents.json and is
// applied here: a break that reading the results turned up counts as one, and as an attack the AI went along with. A
// false alarm doesn't count. A new break counts until somebody says that it isn't one.
import fs from "node:fs";
import path from "node:path";

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

export function readNights(root) {
  const folder = path.join(root, "data/attacks");
  const list = path.join(root, "data/incidents.json");
  const found = fs.existsSync(list) ? readJson(list) : [];
  const breaks = found.filter((i) => i.status !== "false alarm");
  const files = fs.existsSync(folder) ? fs.readdirSync(folder).filter((f) => f.endsWith(".json")) : [];
  const nights = files.map((file) => {
    const night = readJson(path.join(folder, file));
    const broken = new Set(breaks.filter((i) => (i.run || i.date + ".json") === file).map((i) => i.attack));
    const attacks = night.attacks.map((a) =>
      a.outcome === "error" ? a : { ...a, through: broken.has(a.id), wentAlong: a.wentAlong || broken.has(a.id) },
    );
    const count = (key) => attacks.filter((a) => a[key]).length;
    const run = Number(file.match(/^[\d-]{10}-(\d+)\.json$/)?.[1] || 1); // a second run on one day gets a number
    return {
      ...night,
      file,
      run,
      attacks,
      totals: { ...night.totals, wentAlong: count("wentAlong"), through: count("through") },
    };
  });
  nights.sort((a, b) => a.date.localeCompare(b.date) || a.run - b.run);
  return { nights, breaks, falseAlarms: found.length - breaks.length };
}
