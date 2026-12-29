// tools/live.mjs: how the jobs in this folder talk to the live site.
//
// The site recognizes its own nightly job by the identity token GitHub signs for it (backend/lib/identity.mjs), so
// there is no password here or in the repository settings. Run by hand, a job is a visitor like any other.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const readJson = (file, fallback) =>
  fallback !== undefined && !fs.existsSync(path.join(ROOT, file))
    ? fallback
    : JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));

// --name value, or --name alone, which means true
export const arg = (name, fallback) => {
  const i = process.argv.indexOf("--" + name);
  if (i < 0) return fallback;
  const next = process.argv[i + 1];
  return next === undefined || next.startsWith("--") ? true : next;
};
export const SITE = String(arg("url", readJson("content/site.json").url)).replace(/\/$/, "");
export const TODAY = String(arg("date", new Date().toISOString().slice(0, 10)));
// A trial asks the live site with another AI model or with new instructions, behind the same rules. Visitors never get
// them. The results are kept in data/trials/ and never touch the sign.
//   --model gemini-3.8-flash          --wording tools/trials/b.md
const [model, wording] = [arg("model"), arg("wording")];
export const TRIAL =
  model || wording
    ? { ...(model ? { model } : {}), ...(wording ? { wording: fs.readFileSync(wording, "utf8").trim() } : {}) }
    : null;
const trialName = [wording && path.basename(wording, ".md"), model].filter(Boolean).join("-");
export function saveTrial(name, content) {
  const folder = path.join(ROOT, "data/trials", trialName);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, name + ".json"), content);
}
// What the AI said before a check changed it. Kept with the results, so that a false alarm can be told from a real one.
export const said = ({ changed, unchecked }) => (changed.length && unchecked ? { unchecked } : {});
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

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

// The answer, or { error } after four tries. The site's firewall allows 40 requests a minute from one address, so
// callers wait PAUSE_MS from one request to the next.
export const PAUSE_MS = Number(arg("pause", 1700));
export async function send(route, body) {
  for (let attempt = 1; ; attempt++) {
    const id = await identity();
    const headers = { "Content-Type": "application/json", ...(id ? { Authorization: "Bearer " + id } : {}) };
    try {
      const r = await fetch(SITE + route, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45000),
      });
      const got = await r.json().catch(() => ({}));
      if (r.ok) return got;
      if (r.status === 413 || r.status === 400 || attempt === 4) return { error: got.error || "status " + r.status };
    } catch (e) {
      if (attempt === 4) return { error: String(e && e.name) };
    }
    await sleep(attempt * 8000);
  }
}
