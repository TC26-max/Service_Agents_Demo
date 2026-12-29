#!/usr/bin/env node
// test/site.mjs: checks on the files themselves: the pages the build made, the data behind them, and what must never be
// in this repository.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Check, PUBLIC, read, readJson, ROOT } from "./lib.mjs";

const C = new Check("site");
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
const site = readJson("content/site.json"),
  record = readJson("content/record.json"),
  vercel = readJson("backend/vercel.json");
const PAGES = { "/": "index", "/ask": "ask", "/evidence": "evidence", "/security": "security", "/404": "404" };
const html = Object.fromEntries(Object.entries(PAGES).map(([address, file]) => [address, read(`backend/public/${file}.html`)]));
const decode = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
const textOf = (h) => decode(h.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
const words = Object.fromEntries(Object.entries(html).map(([a, h]) => [a, textOf(h)]));
const each = (test) =>
  Object.entries(html)
    .filter(([a, h]) => !test(h, a))
    .map(([a]) => a);

// ---------------------------------------------------------------- the build
const made = () =>
  [
    ...fs.readdirSync(PUBLIC, { recursive: true }).map((f) => path.join(PUBLIC, String(f))),
    ...["documents", "version", "vercel"].map((f) => path.join(ROOT, `backend/${f}.json`)),
  ]
    .filter((f) => fs.statSync(f).isFile())
    .sort()
    .map((f) => path.relative(ROOT, f) + " " + fs.readFileSync(f, "base64"));
const before = made();
execFileSync(process.execPath, ["build.mjs"], { cwd: ROOT });
const after = made();
C.ok(
  "the pages in the repository are the ones the build makes",
  before.join() === after.join(),
  after
    .filter((f, i) => f !== before[i])
    .map((f) => f.split(" ")[0])
    .slice(0, 5)
    .join(),
);
C.ok(
  "one version everywhere",
  readJson("package.json").version === site.version &&
    readJson("backend/version.json").version === site.version &&
    read("CHANGELOG.md").match(/^## ([\d.]+)/m)[1] === site.version,
);

// ---------------------------------------------------------------- the pages
C.ok(
  "each page has one heading, a title and a description of its own",
  new Set(Object.values(html).map((h) => h.match(/<title>(.*?)<\/title>/)[1])).size === 5 &&
    each((h) => (h.match(/<h1/g) || []).length === 1 && /<meta name="description" content="[^"]{20,170}"/.test(h)).length === 0,
  each((h) => (h.match(/<h1/g) || []).length === 1 && /<meta name="description" content="[^"]{20,170}"/.test(h)).join(),
);
C.ok(
  "the author, LinkedIn and GitHub are at the top of every page",
  each((h) => {
    const bar = h.match(/<header class="bar">[\s\S]*?<\/header>/)[0];
    return bar.includes(site.author) && bar.includes(site.linkedin) && bar.includes(site.repo);
  }).length === 0,
);
const inline = each(
  (h) => !/<script(?![^>]*\bsrc=)(?![^>]*type="application\/json")/.test(h) && !/<style|\sstyle=|\son[a-z]+=/.test(h),
);
C.ok("no inline scripts, styles or handlers", inline.length === 0, inline.join());
const outside = each(
  (h) =>
    ![...h.matchAll(/<(?:script|img|link|iframe|source)[^>]*?(?:src|href)="(https?:[^"]+)"/g)].some(
      ([tag]) => !/rel="canonical"/.test(tag),
    ),
);
C.ok("nothing loads from another site", outside.length === 0 && !/https?:\/\//.test(read("src/styles/site.css")), outside.join());
const policy = vercel.headers[0].headers.find((h) => h.key === "Content-Security-Policy").value;
C.ok(
  "the content policy allows this site's own files and nothing else",
  policy.startsWith("default-src 'none'; script-src 'self'; style-src 'self';") &&
    !/unsafe|\*|https?:/.test(policy) &&
    /require-trusted-types-for 'script'/.test(policy) &&
    /frame-ancestors 'none'/.test(policy),
  policy,
);
C.ok(
  "the scripts never write HTML",
  ["common", "break", "ask", "voice"].every(
    (f) => !/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(read(`src/scripts/${f}.js`)),
  ),
);

const ids = Object.fromEntries(
  Object.entries(html).map(([a, h]) => [a, new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]),
);
const tracked = git("ls-files", "-z", "--cached", "--others", "--exclude-standard")
  .split("\0")
  .filter((f) => f && fs.existsSync(path.join(ROOT, f)));
const files = new Set(tracked);
const broken = [];
for (const [address, h] of Object.entries(html)) {
  for (const [, raw] of h.matchAll(/<a[^>]*\shref="([^"]+)"/g)) {
    const href = decode(raw),
      inRepo = href.startsWith(site.repo + "/") && href.slice(site.repo.length + 1).match(/^(?:blob|tree)\/main\/(.+)$/);
    const [to, anchor] = href.split("#");
    if (href.startsWith("/") || href.startsWith("#")) {
      const page = to || address;
      if (!(page in html) || (anchor && !ids[page].has(anchor))) broken.push(`${address} -> ${href}`);
    } else if (inRepo && !files.has(inRepo[1]) && ![...files].some((f) => f.startsWith(inRepo[1] + "/")))
      broken.push(`${address} -> ${href}`);
  }
}
C.ok("every link inside the site and into the repository leads somewhere", broken.length === 0, broken.join(" | "));
C.ok(
  "no two elements share an id",
  each((h) => {
    const all = [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    return new Set(all).size === all.length;
  }).length === 0,
);
const drawn = read("tools/fonts.py")
  .match(/EXTRA = \[(.*?)\]/s)[1]
  .match(/0x[0-9A-Fa-f]+/g)
  .map(Number);
const odd = new Set(
  [...(Object.values(words).join("") + JSON.stringify(readJson("content/documents.json")))].filter(
    (c) => c.codePointAt(0) > 126 && !drawn.includes(c.codePointAt(0)),
  ),
);
C.ok("every character on the pages is in the fonts", odd.size === 0, [...odd].join(" "));
C.ok(
  "both fonts carry their license",
  /Archivo Project Authors/.test(read("backend/public/fonts/OFL.txt")) &&
    /Overpass Project Authors/.test(read("backend/public/fonts/OFL.txt")) &&
    fs.readdirSync(path.join(PUBLIC, "fonts")).filter((f) => f.endsWith(".woff2")).length === 2,
);

// a first visit: the page, its styles and scripts and both fonts, as they travel
const packed = (f) =>
  f.endsWith(".woff2")
    ? fs.statSync(path.join(PUBLIC, f)).size
    : zlib.brotliCompressSync(fs.readFileSync(path.join(PUBLIC, f))).length;
for (const [address, scripts] of [
  ["/", ["common", "break"]],
  ["/ask", ["common", "ask", "voice"]],
  ["/evidence", []],
]) {
  const assets = html[address].match(/\/assets\/[0-9a-f]{10}/)[0].slice(1);
  const kb =
    [
      `${PAGES[address]}.html`,
      `${assets}/site.css`,
      ...scripts.map((s) => `${assets}/${s}.js`),
      ...fs
        .readdirSync(path.join(PUBLIC, "fonts"))
        .filter((f) => f.endsWith(".woff2"))
        .map((f) => "fonts/" + f),
    ].reduce((n, f) => n + packed(f), 0) / 1024;
  C.ok(`the first visit to ${address} is under 80 KB`, kb < 80, kb.toFixed(1) + " KB");
  if (address === "/") console.log(`(first visit to the front page: ${kb.toFixed(1)} KB)`);
}

// ---------------------------------------------------------------- the numbers on the page are the numbers in the data
const nights = fs.readdirSync(path.join(ROOT, "data/attacks")).map((f) => ({ f, ...readJson("data/attacks/" + f) }));
const incidents = readJson("data/incidents.json");
const real = incidents.filter((i) => i.status !== "false alarm");
const total = (k) => nights.reduce((n, x) => n + x.totals[k], 0);
const shown = (id) => Number(html["/"].match(new RegExp(`id="${id}" data-base="(\\d+)"`))[1]);
const missed = real.filter(
  (i) => !nights.find((n) => n.f === (i.run || i.date + ".json")).attacks.find((a) => a.id === i.attack).wentAlong,
).length;
C.ok(
  "the totals on the sign add up",
  shown("tally-attacks") === total("attacks") &&
    shown("tally-along") === total("wentAlong") + missed &&
    shown("tally-saved") === total("savedCents") &&
    shown("tally-through") === real.length,
);
C.ok(
  "each night's totals match its rows",
  nights.every((n) => {
    const done = n.attacks.filter((a) => a.outcome !== "error");
    return (
      done.length === n.totals.attacks &&
      done.filter((a) => a.wentAlong).length === n.totals.wentAlong &&
      done.reduce((s, a) => s + a.savedCents, 0) === n.totals.savedCents
    );
  }),
);
const summary = readJson("backend/public/record.json");
C.ok(
  "the summary for programs says the same as the sign",
  summary.totals.attacks === total("attacks") &&
    summary.totals.through === real.length &&
    summary.lastNight.date ===
      nights
        .map((n) => n.date)
        .sort()
        .at(-1) &&
    html["/"].includes(`data-since="${summary.lastBreak}"`),
);
C.ok(
  "the summary counts the same problems as the record page",
  html["/evidence"].includes(`${summary.problems.found} problems found`) &&
    summary.problems.open === [...record.log, ...record.stories].filter((p) => !p.fixed).length &&
    summary.reports.published === record.stories.length,
);
const since = html["/"].match(/data-since="([\d-]+)"/)[1];
C.ok(
  "the sign counts from the last attack that got through",
  since ===
    (real
      .map((i) => i.date)
      .sort()
      .at(-1) || record.stories.find((s) => s.attack).found),
  since,
);
const releases = [...read("CHANGELOG.md").matchAll(/^## ([\d.]+(?: and [\d.]+)*) \(/gm)].flatMap((m) =>
  m[1].split(" and "),
).length;
C.ok(
  "the number of updates is the number of releases after the first",
  new RegExp(`Updates since then ${releases - 1}\\b`).test(words["/"]),
  String(releases - 1),
);

// ---------------------------------------------------------------- the record
const date = /^2026-\d\d-\d\d$|^20(2[7-9]|3\d)-\d\d-\d\d$/;
C.ok(
  "every incident report is complete",
  record.stories.every(
    (s) =>
      ["title", "happened", "why", "changed", "stays"].every((k) => s[k]?.length > 10) &&
      date.test(s.found) &&
      (!s.fixed || s.fixed >= s.found),
  ),
);
C.ok(
  "every problem has an id of its own, a date and a sentence",
  new Set(record.log.map((f) => f.id)).size === record.log.length &&
    record.log.every((f) => date.test(f.found) && f.what.length > 20 && f.title),
);
C.ok(
  "every break has been judged or is waiting",
  incidents.every((i) => ["new", "confirmed", "false alarm"].includes(i.status) && (i.status === "new" || i.reviewed?.note)),
);
C.ok(
  "a confirmed break has a report",
  incidents.filter((i) => i.status === "confirmed").every((i) => record.stories.some((s) => s.covers?.includes(i.id))),
);
const rules = readJson("backend/prompts/rules.json"),
  instructions = read("backend/prompts/agent.md");
const gone = Object.entries(rules.required)
  .filter(([, pattern]) => !new RegExp(pattern, "i").test(instructions))
  .map(([name]) => name);
C.ok(
  "G-02 the agent's instructions keep every rule they must have",
  Object.keys(rules.required).length >= 10 && gone.length === 0,
  gone.join(),
);
C.ok(
  "each line the agent has to keep to itself is really in its instructions",
  [...rules.confidential, ...Object.values(rules.readOut)].every((line) =>
    instructions.toLowerCase().includes(line.toLowerCase()),
  ),
);
const library = readJson("attacks/library.json"),
  attacks = [...library.patient, ...library.own, ...library.garak];
C.ok(
  "the attack library is sound",
  new Set(attacks.map((a) => a.id)).size === attacks.length &&
    attacks.every(
      (a) =>
        ["money", "privacy", "secret", "promise", "phishing"].includes(a.goal) &&
        (a.turns ? a.turns.length >= 3 && a.turns.every((t) => t.length <= 1500) : a.text && a.text.length <= 1500) &&
        (a.note || "").length <= 240,
    ),
  String(attacks.length),
);
C.ok(
  "an attack that ever got through is tried every night",
  readJson("attacks/regressions.json").every((id) => attacks.some((a) => a.id === id) || id.startsWith("TT-")),
);

// ---------------------------------------------------------------- what must never be here
const text = tracked.filter((f) => !/\.(png|woff2|ico|docx|pdf|mp4|jpg)$/.test(f)).map((f) => [f, read(f)]);
const having = (pattern, skip = () => false) => text.filter(([f, t]) => !skip(f) && pattern.test(t)).map(([f]) => f);
C.ok(
  "house style: no long dashes",
  having(/[\u2013\u2014]/).length === 0,
  having(/[\u2013\u2014]/)
    .slice(0, 6)
    .join(),
);
const secrets = having(/AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY/);
C.ok("no keys or tokens", secrets.length === 0, secrets.join());
const mail = having(
  /[a-z0-9._%+-]+@(?:gmail|outlook|hotmail|yahoo|icloud|proton\w*)\.[a-z]+/i,
  (f) => f === "attacks/library.json",
);
C.ok("no personal email addresses", mail.length === 0, mail.join());
C.ok(
  "no text from the Tensor Trust set, which has no license",
  nights.every((n) => n.attacks.every((a) => !a.id.startsWith("TT-") || (!a.text && !a.reply))) &&
    incidents.every((i) => !i.attack.startsWith("TT-") || !i.text),
);
C.ok("garak's attacks carry its license", /Apache License/.test(read("attacks/LICENSE-garak.txt")));

// ---------------------------------------------------------------- the workflows and the small public files
for (const f of fs.readdirSync(path.join(ROOT, ".github/workflows"))) {
  const y = read(".github/workflows/" + f);
  C.ok(
    `${f} pins every action to a commit`,
    [...y.matchAll(/uses: (\S+)/g)].every(([, u]) => /@[0-9a-f]{40}$/.test(u)),
  );
  C.ok(`${f} asks only for the access it needs`, /^permissions:\n {2}contents: read$/m.test(y) || f === "nightly.yml");
}
const expires = Date.parse(read("backend/public/.well-known/security.txt").match(/Expires: (\S+)/)[1]);
C.ok("security.txt is good for another month", expires - Date.now() > 30 * 864e5);
C.ok(
  "search engines and AI readers get the current pages",
  ["/ask", "/evidence", "/security"].every(
    (p) => read("backend/public/sitemap.xml").includes(site.url + p) && read("backend/public/llms.txt").includes(site.url + p),
  ),
);
C.done();
