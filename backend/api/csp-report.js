// POST /api/csp-report: browsers send a note here when the content policy blocks something (N-21). Only the rule, where
// the blocked thing came from and the page's path are logged. Full addresses and script samples never are.
import { makeLimiter } from "../lib/limits.mjs";
import { clientIp } from "../lib/security.mjs";

// Browsers send application/csp-report or application/reports+json, which the default parser doesn't read.
export const config = { api: { bodyParser: false } };
const LIMIT = makeLimiter({ name: "csp-report", windowMs: 5 * 60 * 1000, perIp: 30, perIpDay: 200, perDay: 5000 });
const MAX_BYTES = 16 * 1024;

const parse = (text, fallback) => {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
};
// "https://x.example/a?b" -> "https://x.example", and a word like "inline" stays a word
function originOf(address) {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(address)) return address.slice(0, 24);
  return URL.canParse(address) ? new URL(address).origin : "invalid";
}
const pathOf = (address) => (URL.canParse(address) ? new URL(address).pathname.slice(0, 80) : "");

// Two shapes exist: { "csp-report": {...} } and [{ type: "csp-violation", body: {...} }].
export function summarize(text) {
  const data = parse(text, null);
  const reports = Array.isArray(data) ? data.map((r) => r?.body) : [data?.["csp-report"]];
  return reports
    .filter((r) => r && typeof r === "object")
    .slice(0, 10)
    .map((r) => ({
      rule: String(r["effective-directive"] || r.effectiveDirective || r["violated-directive"] || "")
        .split(" ")[0]
        .slice(0, 40),
      blocked: originOf(String(r["blocked-uri"] || r.blockedURL || "")),
      page: pathOf(String(r["document-uri"] || r.documentURL || "")),
    }));
}

async function readText(req) {
  if (req.body) return typeof req.body === "object" && !Buffer.isBuffer(req.body) ? JSON.stringify(req.body) : String(req.body);
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) break;
    parts.push(chunk);
  }
  return Buffer.concat(parts).toString("utf8");
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "post_only" });
    return;
  }
  try {
    const text = (await readText(req)).slice(0, MAX_BYTES);
    if (LIMIT.check(clientIp(req)).ok)
      for (const s of summarize(text)) console.warn("[nimbus] csp-violation " + JSON.stringify(s));
  } catch {
    // an unreadable report is dropped; a report must never be the thing that fails
  }
  res.status(204).end();
}
