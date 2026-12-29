// GET /api/health -> { ok, version, model, models, token }. ?deep=1 adds the canary.
//
// The plain call never touches the AI provider. It also hands out the short-lived token the voice endpoint asks for.
// The deep call runs the model canary (lib/provider.mjs), at most six times an hour per visitor. A daily workflow
// calls it and compares the models named here with Google's deprecation page (tools/model-watch.mjs).
import { readShipped } from "../lib/files.mjs";
import { makeLimiter } from "../lib/limits.mjs";
import { canary, CHAT_MODELS, EMBED_MODEL, KEY, PROVIDER, VOICE_MODELS } from "../lib/provider.mjs";
import { clientIp, issueToken } from "../lib/security.mjs";

const { version } = JSON.parse(readShipped("version.json"));
const DEEP = makeLimiter({ name: "canary", windowMs: 60 * 60 * 1000, perIp: 6, perIpDay: 24, perDay: 500 });

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({ error: "get_only" });
    return;
  }
  let check = null;
  if (KEY && /[?&]deep=1(?:&|$)/.test(String(req.url || ""))) {
    if (!DEEP.check(clientIp(req)).ok) {
      res.status(429).json({ error: "deep health checks are limited; try again later" });
      return;
    }
    check = await canary();
  }
  res.status(200).json({
    ok: !!KEY && (check ? check.ok : true),
    version,
    provider: PROVIDER,
    model: CHAT_MODELS[0] || null,
    models: { chat: CHAT_MODELS, voice: VOICE_MODELS[0] || null, embeddings: EMBED_MODEL || null },
    canary: check,
    token: KEY ? issueToken() : null,
  });
}
