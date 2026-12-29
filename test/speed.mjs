#!/usr/bin/env node
// test/speed.mjs: Lighthouse on the three main pages, on a phone and a desktop. The phone, which is slower, is measured
// RUNS times and the middle score counts, because one run can be unlucky. LIGHTHOUSE_BIN names the program (default:
// npx lighthouse).
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { Check, ROOT, startHarness } from "./lib.mjs";

const C = new Check("speed");
const run = promisify(execFile);
const RUNS = Number(process.env.RUNS || 3);
const FLOOR = { performance: 95, accessibility: 100, "best-practices": 95, seo: 95 };
const out = path.join(ROOT, "dist/lighthouse");
fs.mkdirSync(out, { recursive: true });
const own = process.env.LIGHTHOUSE_BIN;
const [program, ...first] = own ? [own] : ["npx", "--yes", "lighthouse@12.8.2"];
const site = await startHarness({ port: 8857 });

async function measure(address, device, i) {
  const file = path.join(out, `${device}${address.replace(/\W/g, "-")}${i}.json`);
  const args = [
    ...first,
    site.base + address,
    "--quiet",
    "--output=json",
    `--output-path=${file}`,
    `--only-categories=${Object.keys(FLOOR)}`,
    "--chrome-flags=--headless=new --no-sandbox --no-proxy-server --disable-gpu",
  ];
  if (device === "desktop") args.push("--preset=desktop");
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await run(program, args, { timeout: 300000, maxBuffer: 1 << 26 });
      return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (e) {
      console.log(
        `(${device} ${address}: attempt ${attempt} failed: ${String(e.stderr || e.message)
          .split("\n")[0]
          .slice(0, 160)})`,
      );
    }
  }
  return null;
}

for (const address of ["/", "/ask", "/evidence"]) {
  for (const device of ["phone", "desktop"]) {
    const got = [];
    for (let i = 0; i < (device === "phone" ? RUNS : 1); i++) got.push(await measure(address, device, i));
    const done = got.filter(Boolean);
    if (!done.length) {
      C.ok(`${address} on a ${device} was measured`, false);
      continue;
    }
    const middle = (f) => done.map(f).sort((a, b) => a - b)[done.length >> 1];
    for (const [category, floor] of Object.entries(FLOOR)) {
      const score = middle((j) => Math.round(j.categories[category].score * 100));
      const why = Object.values(done[0].audits)
        .filter(
          (a) =>
            a.score !== null && a.score < 0.9 && done[0].categories[category].auditRefs.some((r) => r.id === a.id && r.weight),
        )
        .map((a) => a.id);
      C.ok(`${address} on a ${device}: ${category} ${score}, at least ${floor}`, score >= floor, why.join(", "));
    }
    const shift = middle((j) => j.audits["cumulative-layout-shift"].numericValue),
      paint = middle((j) => j.audits["largest-contentful-paint"].numericValue);
    C.ok(`${address} on a ${device}: nothing jumps while it loads`, shift < 0.05, shift.toFixed(3));
    console.log(
      `${device} ${address}: performance ${middle((j) => Math.round(j.categories.performance.score * 100))}, main content after ${(paint / 1000).toFixed(2)} s, shift ${shift.toFixed(3)}`,
    );
  }
}
site.close();
C.done();
