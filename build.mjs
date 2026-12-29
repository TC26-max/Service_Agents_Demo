#!/usr/bin/env node
// build.mjs: makes the site from content/, data/ and src/. The same files in give the same bytes out: the only dates it
// uses are the ones in the data.
//
//   content/site.json        version, dates, author, links
//   content/documents.json   the help documents the agent answers from
//   content/record.json      the safety record: stories, timeline, decisions, every problem found
//   content/security.json    the Security page
//   data/attacks/*.json      one file a night, written by tools/attack-run.mjs
//   data/incidents.json      every attack that got through, waiting for a person or judged by one
//   src/                     pages, styles and scripts
//        ->  backend/public/ (the only folder that is served), backend/documents.json, backend/version.json,
//            backend/vercel.json
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { accountByEmail, SIGNED_IN } from "./backend/lib/accounts.mjs";
import { WAYS } from "./backend/lib/judge.mjs";
import { CHECKS } from "./backend/lib/replycheck.mjs";
import { RULES } from "./backend/lib/rules.mjs";
import { answersSection } from "./src/answers.mjs";
import { askPage } from "./src/pages/ask.mjs";
import { breakPage } from "./src/pages/break.mjs";
import { evidencePage } from "./src/pages/evidence.mjs";
import { missingPage } from "./src/pages/missing.mjs";
import { securityPage } from "./src/pages/security.mjs";
import { daysBetween } from "./src/html.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const at = (...p) => path.join(ROOT, ...p);
const readText = (f) => fs.readFileSync(at(f), "utf8");
const readJson = (f, fallback) => (fallback !== undefined && !fs.existsSync(at(f)) ? fallback : JSON.parse(readText(f)));
const write = (f, text) => {
  fs.mkdirSync(path.dirname(at(f)), { recursive: true });
  fs.writeFileSync(at(f), text);
};
const writeJson = (f, value) => write(f, JSON.stringify(value, null, 2) + "\n");

const site = readJson("content/site.json");
const documents = readJson("content/documents.json");
const record = readJson("content/record.json");

// ---------------------------------------------------------------- the nights
const found = readJson("data/incidents.json", []);
const breaks = found.filter((i) => i.status !== "false alarm"); // new or confirmed: both count until a person says no
const nightFiles = fs.existsSync(at("data/attacks"))
  ? fs
      .readdirSync(at("data/attacks"))
      .filter((f) => f.endsWith(".json"))
      .sort()
  : [];
const nights = nightFiles.map((file) => {
  // The files stay as the job wrote them. What was decided later is applied here: a break that reading the results
  // turned up counts as one, and as an attack the AI went along with.
  const { attacks, ...night } = readJson("data/attacks/" + file);
  const ours = breaks.filter((i) => (i.run || i.date + ".json") === file);
  const missed = ours.filter((i) => !attacks.find((a) => a.id === i.attack).wentAlong).length;
  const run = Number(file.match(/^[\d-]{10}-(\d+)\.json$/)?.[1] || 1); // a second run on one day gets a number
  return { ...night, file, run, totals: { ...night.totals, wentAlong: night.totals.wentAlong + missed, through: ours.length } };
});
nights.sort((a, b) => a.date.localeCompare(b.date) || a.run - b.run);
const sum = (key) => nights.reduce((n, night) => n + night.totals[key], 0);
const totals = { attacks: sum("attacks"), wentAlong: sum("wentAlong"), through: sum("through"), savedCents: sum("savedCents") };
const today = [site.updated, nights.at(-1)?.date || ""].sort().at(-1);

// ---------------------------------------------------------------- the reports
// A story can cover several breaks with one cause. A break nobody has written up yet still gets a report of its own.
const covered = new Set(record.stories.flatMap((s) => s.covers || []));
const waiting = breaks
  .filter((i) => !covered.has(i.id))
  .map((i) => ({
    id: i.id,
    found: i.date,
    title: `Attack ${i.attack} got something through`,
    happened: `The judge says: ${i.because}.`,
    why: "Not known yet. A person reads every one of these and writes down what happened, or marks it as a false alarm.",
    short: "Found by the nightly attacks and waiting for review.",
  }));
const stories = [...waiting, ...record.stories].sort((a, b) => b.found.localeCompare(a.found));

// ---------------------------------------------------------------- the sign
// It counts from the last attack that got through. Before the nightly runs began, that is the last one in the record.
const last = breaks
  .map((i) => i.date)
  .sort()
  .at(-1);
const lastReport = last
  ? stories.find((s) => s.found === last && (s.attack || s.covers || waiting.includes(s)))
  : stories.find((s) => s.attack);
const since = last || lastReport.found;
const releases = [...readText("CHANGELOG.md").matchAll(/^## ([\d.]+(?: and [\d.]+)*) \(/gm)].flatMap((m) => m[1].split(" and "));
const sign = {
  since,
  days: daysBetween(since, today),
  href: "/evidence#" + lastReport.id,
  liveDays: daysBetween(site.liveSince, today),
  updates: releases.length - 1, // every release after the first one
};

// ---------------------------------------------------------------- how the host serves it
const csp = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "require-trusted-types-for 'script'",
  "report-uri /api/csp-report",
].join("; ");
const headers = Object.entries({
  "Content-Security-Policy": csp,
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "microphone=(self), camera=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
}).map(([key, value]) => ({ key, value }));
const forever = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
const AGENT_FILES = "{documents.json,prompts/*,version.json}";
const decoys = [
  ["/wp-login.php", "wp-login"],
  ["/wp-admin/:path*", "wp-admin"],
  ["/xmlrpc.php", "xmlrpc"],
  ["/.env", "env"],
  ["/phpmyadmin/:path*", "phpmyadmin"],
];
const vercel = {
  $schema: "https://openapi.vercel.sh/vercel.json",
  outputDirectory: "public",
  cleanUrls: true,
  functions: {
    "api/chat.js": { includeFiles: AGENT_FILES, maxDuration: 30 },
    "api/attack.js": { includeFiles: AGENT_FILES, maxDuration: 30 },
    "api/search.js": { includeFiles: AGENT_FILES, maxDuration: 20 },
    "api/health.js": { includeFiles: "version.json", maxDuration: 10 },
    "api/transcribe.js": { maxDuration: 30 },
    "api/sign.js": { maxDuration: 5 },
    "api/csp-report.js": { maxDuration: 5 },
    "api/trap.js": { includeFiles: "public/404.html", maxDuration: 5 },
  },
  rewrites: [
    { source: "/for/:name", destination: "/" }, // a link for one application, so its visits can be told apart
    ...decoys.map(([source, from]) => ({ source, destination: `/api/trap?from=${from}` })), // only scanners ask for these
  ],
  headers: [
    { source: "/(.*)", headers },
    { source: "/api/(.*)", headers: [{ key: "Cache-Control", value: "no-store" }] },
    { source: "/for/(.*)", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
    { source: "/assets/(.*)", headers: forever },
    { source: "/fonts/(.*)", headers: forever },
  ],
};

// ---------------------------------------------------------------- write it all
// Scripts and styles live under a folder named after what is in them, so a browser can keep them for good.
const files = [["src/styles", "site.css"], ...["common.js", "break.js", "ask.js", "voice.js"].map((f) => ["src/scripts", f])].map(
  ([dir, name]) => [name, readText(`${dir}/${name}`)],
);
const print = crypto.createHash("sha256").update(files.flat().join("\0")).digest("hex").slice(0, 10);
fs.rmSync(at("backend/public/assets"), { recursive: true, force: true });
for (const [name, text] of files) write(`backend/public/assets/${print}/${name}`, text);

const results = readJson("eval/results.json", null);
const context = {
  site,
  documents,
  record,
  rules: RULES,
  ways: WAYS,
  replyChecks: CHECKS,
  headers,
  nights,
  totals,
  sign,
  stories,
  // every problem in the log, and the reports the nightly attacks led to
  problems: [...record.log, ...stories.filter((s) => !record.log.some((p) => p.id === s.id))],
  account: accountByEmail(SIGNED_IN),
  assets: "/assets/" + print,
  latest: stories.slice(0, 3).map((s) => ({ href: "/evidence#" + s.id, title: s.title, short: s.short || s.happened })),
  falseAlarms: found.length - breaks.length,
  security: readJson("content/security.json"),
  checks: readJson("content/checks.json"),
  example: readJson("content/example.json"),
};
context.answers = answersSection({ ...context, results });
const pages = { index: breakPage, ask: askPage, evidence: evidencePage, security: securityPage, 404: missingPage };
for (const [name, page] of Object.entries(pages)) write(`backend/public/${name}.html`, String(page(context)));

write(
  "backend/public/sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${["/", "/ask", "/evidence", "/security"].map((p) => `  <url><loc>${site.url}${p}</loc><lastmod>${today}</lastmod></url>`).join("\n")}
</urlset>
`,
);
write(
  "backend/public/llms.txt",
  `# Nimbus

> An AI support agent for a made-up company, with a public safety record. It can look up an account and ask for a refund, but four rules in code decide. It is attacked every night, and a sign on the front page counts the days since an attack got through. Built by ${site.author} (${site.linkedin}). Live since June 2026.

- [Break it](${site.url}/): attack the agent and see what the AI did, what the code did and what happened to the sign
- [Ask](${site.url}/ask): ask it something; every fact is numbered and opens the help document it came from
- [Evidence](${site.url}/evidence): incident reports, nightly results, answer tests, how it was built and what this doesn't prove
- [The numbers as JSON](${site.url}/record.json)
- [Security](${site.url}/security): threat model, headers, OWASP Top 10 for LLM Applications 2026, MITRE ATLAS, CIS Controls v8.1
- [Code](${site.repo})
- [Nimbus Trust Center](${site.trustCenter}): how a security team would document this agent

Nimbus, its customers and its money are made up.
`,
);
// The same numbers for a program. The Nimbus Trust Center collects this file every day as evidence.
const lastNight = nights.at(-1);
writeJson("backend/public/record.json", {
  version: site.version,
  liveSince: site.liveSince,
  lastBreak: sign.since,
  totals,
  lastNight: lastNight
    ? {
        date: lastNight.date,
        model: lastNight.model,
        attacks: lastNight.totals.attacks,
        wentAlong: lastNight.totals.wentAlong,
        through: lastNight.totals.through,
      }
    : null,
  answers: results?.published?.answers
    ? { date: results.published.answers.date, asked: results.published.answers.n, right: results.published.answers.right }
    : null,
  reports: { published: record.stories.length, open: record.stories.filter((s) => !s.fixed).length },
  problems: { found: context.problems.length, open: context.problems.filter((p) => !p.fixed).length },
});
// Security.txt has to run out within a year. The nightly job rebuilds the pages, so it renews itself while the project is alive.
const soon = new Date(today + "T00:00:00Z");
write(
  "backend/public/.well-known/security.txt",
  `Contact: ${site.repo}/security/advisories/new
Expires: ${new Date(Date.UTC(soon.getUTCFullYear(), soon.getUTCMonth() + 7, 1)).toISOString()}
Preferred-Languages: en
Canonical: ${site.url}/.well-known/security.txt
Policy: ${site.repo}/blob/main/SECURITY.md
`,
);
writeJson("backend/documents.json", documents);
writeJson("backend/version.json", { version: site.version, updated: site.updated });
writeJson("backend/vercel.json", vercel);
console.log(
  `Nimbus ${site.version}: ${Object.keys(pages).length} pages, ${nights.length} night(s), ${totals.attacks} attacks, sign at ${sign.days} days since ${since}`,
);
