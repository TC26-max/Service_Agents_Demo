// GET  /api/sign -> { visitors: { attacks, wentAlong, through, savedCents, last } | null }
//      The totals from visitors, for the numbers under the sign. The nightly totals are built into the page.
// POST /api/sign { step } -> 204. Counts a click on the author's links. A name from a short list, nothing else.
import { makeLimiter } from "../lib/limits.mjs";
import { clientIp, readJsonBody } from "../lib/security.mjs";
import { countStep, hasStore, visitorTotals } from "../lib/store.mjs";

const LIMIT = makeLimiter({ name: "sign", windowMs: 5 * 60 * 1000, perIp: 60, perIpDay: 600, perDay: 20000 });

export default async function handler(req, res) {
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    res.status(405).json({ error: "method_not_allowed" });
    return;
  }
  if (!hasStore() || !LIMIT.check(clientIp(req)).ok) {
    if (req.method === "GET") res.status(200).json({ visitors: null });
    else res.status(204).end();
    return;
  }
  if (req.method === "GET") {
    res.status(200).json({ visitors: await visitorTotals() });
    return;
  }
  await countStep(String(readJsonBody(req)?.step || ""));
  res.status(204).end();
}
