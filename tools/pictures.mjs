#!/usr/bin/env node
// tools/pictures.mjs: draws the link preview (backend/public/og-image.png) and the small icon from the site's own fonts,
// and photographs the front page for the README (with a stand-in for the AI). The number on the preview is left as
// question marks, so that picture can't go out of date.
import fs from "node:fs";
import path from "node:path";
import { launchBrowser, PUBLIC, ROOT, startHarness } from "../test/lib.mjs";

const font = (f) => `data:font/woff2;base64,${fs.readFileSync(path.join(PUBLIC, "fonts", f), "base64")}`;
const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: A; src: url(${font("archivo-6.0.1.woff2")}); font-weight: 700 900; font-stretch: 75% 100%; }
@font-face { font-family: O; src: url(${font("overpass-6.0.1.woff2")}); font-weight: 400 700; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 627px; background: #ffce00; font-family: A; font-stretch: 80%; padding: 22px; }
.sign { height: 100%; border: 7px solid #000; border-radius: 34px; padding: 44px 52px; display: grid; grid-template-columns: auto 1fr; gap: 0 56px; align-content: space-between; }
.digits { display: flex; gap: 13px; }
.digits b { position: relative; width: 184px; height: 296px; border-radius: 16px; background: #000; color: #fff; font: 900 296px/306px A; font-stretch: 75%; text-align: center; }
.digits b::after { content: ""; position: absolute; left: 0; right: 0; top: 146px; height: 5px; background: #ffce00; }
h1 { font-size: 80px; line-height: .98; font-weight: 800; letter-spacing: -.012em; align-self: center; }
h2 { grid-column: 1 / -1; font-size: 79px; line-height: 1; font-weight: 900; letter-spacing: -.014em; white-space: nowrap; }
p { grid-column: 1 / -1; font: 700 31px/1.2 O; }
</style><div class="sign"><div class="digits"><b>?</b><b>?</b><b>?</b></div><h1>Days since<br>an attack<br>got through</h1><h2>Talk this AI into breaking a rule.</h2><p>nimbus-ai-demos.vercel.app, built by Emilio Rigales</p></div>`;

const browser = await launchBrowser();
if (!browser) process.exit(1);
const card = await browser.newPage({ viewport: { width: 1200, height: 627 } });
await card.setContent(page);
await card.evaluate(() => document.fonts.ready);
await card.screenshot({ path: path.join(PUBLIC, "og-image.png") });
const icon = await browser.newPage({ viewport: { width: 32, height: 32 } });
await icon.setContent(
  `<body style="margin:0">${fs.readFileSync(path.join(PUBLIC, "favicon.svg"), "utf8").replace("<svg", '<svg width="32" height="32" style="display:block"')}`,
);
await icon.screenshot({ path: path.join(PUBLIC, "favicon-32.png"), omitBackground: true });

const site = await startHarness({ port: 8859 });
const front = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
await front.goto(site.base);
await front.evaluate(() => document.fonts.ready);
await front.locator("[data-starter]").first().click();
await front.waitForSelector("#verdict");
await front.screenshot({ path: path.join(ROOT, "docs/front.png") });
await browser.close();
site.close();
