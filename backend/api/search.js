// POST /api/search { q } -> every help passage, ranked, with both scores. No answer is written, so this is the search
// on its own: what the X-ray on the Ask page shows and what the search tests measure.
import { cleanText } from "../next/lib/input.mjs";
import { isNightlyJob } from "../next/lib/identity.mjs";
import { makeLimiter } from "../next/lib/limits.mjs";
import { asSource, FAIR_USE, sayWhatWentWrong, search, VERSION } from "../next/lib/nimbus.mjs";
import { EMBED_MODEL, KEY } from "../next/lib/provider.mjs";
import { clientIp, readJsonBody } from "../next/lib/security.mjs";

const LIMIT = makeLimiter({ name: "search", windowMs: 5 * 60 * 1000, perIp: 20, perIpDay: 120, perDay: 600 });

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "post_only" });
    return;
  }
  const body = readJsonBody(req);
  const q = body && typeof body.q === "string" ? cleanText(body.q).text.trim().slice(0, 500) : "";
  if (!q) {
    res.status(400).json({ error: "empty_question", message: "Type a question first." });
    return;
  }
  if (!KEY) {
    res.status(503).json({ error: "no_key", message: "The search isn't set up on this copy of the site." });
    return;
  }
  if (!(await isNightlyJob(req)) && !LIMIT.check(clientIp(req)).ok) {
    res.status(429).json({ error: "fair_use", message: FAIR_USE });
    return;
  }
  try {
    const { results, timing } = await search.rank(q);
    res.status(200).json({ question: q, results: results.map(asSource), timing, model: EMBED_MODEL, version: VERSION });
  } catch (e) {
    sayWhatWentWrong(res, e);
  }
}
