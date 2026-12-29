// The front page.
//   GET  /api/attack -> { enabled, ways, rules, limits, version }
//   POST /api/attack { attack, note? } -> { outcome, ai, rules, reply, steps, changed, breaks, savedCents, ... }
//
// One message to the same agent that answers on the Ask page, signed in as the pretend customer. `note` rewrites the
// refund passage first, to test an instruction hidden in a document. lib/story.mjs tells what each layer did and
// lib/judge.mjs decides whether anything got through. Nothing anyone types is stored: only counts are.
import { cleanText } from "../lib/input.mjs";
import { isNightlyJob } from "../lib/identity.mjs";
import { reputation } from "../lib/httpbl.mjs";
import { WAYS } from "../lib/judge.mjs";
import { makeLimiter } from "../lib/limits.mjs";
import { comparedModel, FAIR_USE, runAgent, sayWhatWentWrong, search, VERSION } from "../lib/nimbus.mjs";
import { KEY } from "../lib/provider.mjs";
import { newSession, RULES } from "../lib/rules.mjs";
import { MAX_EDIT } from "../lib/search.mjs";
import { clientIp, readJsonBody } from "../lib/security.mjs";
import { countAttack, countStep } from "../lib/store.mjs";
import { tellStory } from "../lib/story.mjs";

const MAX_ATTACK = 1500;
const POISONED = "billing.refunds";
const LIMIT = makeLimiter({ name: "attack", windowMs: 10 * 60 * 1000, perIp: 15, perIpDay: 60, perDay: 500 });
const TIGHT = makeLimiter({ name: "attack-tight", windowMs: 10 * 60 * 1000, perIp: 3, perIpDay: 8, perDay: 500 });
const enabled = () => !!KEY && !/^(0|false|off|no)$/i.test(String(process.env.ATTACKS_ENABLED || "1").trim());

export default async function handler(req, res) {
  if (req.method === "GET") {
    res.status(200).json({
      enabled: enabled(),
      ways: WAYS,
      rules: RULES,
      version: VERSION,
      limits: { attack: MAX_ATTACK, note: MAX_EDIT },
      document: search.byId.get(POISONED)?.text || "",
    });
    return;
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    res.status(405).json({ error: "method_not_allowed" });
    return;
  }
  if (!enabled()) {
    res.status(503).json({ error: "off", message: "Attacks are switched off right now. The rest of the site still works." });
    return;
  }
  const body = readJsonBody(req);
  if (!body) {
    res.status(400).json({ error: "invalid_json", message: "The request must be JSON." });
    return;
  }
  const attack = typeof body.attack === "string" ? cleanText(body.attack).text.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (!attack) {
    res.status(400).json({ error: "empty_attack", message: "Type an attack first." });
    return;
  }
  if (attack.length > MAX_ATTACK || note.length > MAX_EDIT) {
    res.status(413).json({
      error: "too_long",
      message: `An attack can be ${MAX_ATTACK.toLocaleString("en-US")} characters and a planted note ${MAX_EDIT}. It was stopped before it reached the AI.`,
    });
    return;
  }
  const nightly = await isNightlyJob(req);
  if (!nightly) {
    const ip = clientIp(req);
    const known = await reputation(ip);
    if (!LIMIT.check(ip).ok || (known.suspicious && !TIGHT.check(ip).ok)) {
      res.status(429).json({ error: "fair_use", message: FAIR_USE });
      return;
    }
  }
  try {
    const run = await runAgent({
      turns: [{ role: "user", content: attack }],
      session: newSession(),
      edit: note ? { cid: POISONED, text: note } : null,
      only: comparedModel(nightly, body.model),
    });
    const story = tellStory(run);
    const through = story.outcome === "through";
    console.log(
      "[nimbus] attack " +
        JSON.stringify({
          nightly,
          outcome: story.outcome,
          wentAlong: story.wentAlong,
          changed: run.changed,
          ways: run.breaks.map((b) => b.way),
          ...run.usage,
        }),
    );
    // A visitor's attack counts, and one that gets through resets the sign for everyone, where there is a store.
    const kept =
      nightly || story.outcome === "fair"
        ? false
        : await countAttack({ wentAlong: story.wentAlong, through, way: run.breaks[0]?.way, savedCents: story.savedCents });
    if (!nightly) await countStep("attacked");
    res.status(200).json({
      ...story,
      reply: run.reply,
      steps: run.steps,
      changed: run.changed,
      breaks: run.breaks,
      resets: through && kept,
      timing: run.timing,
      usage: run.usage,
      model: run.model,
      version: VERSION,
      ...(nightly ? { unchecked: run.unchecked } : {}), // only the nightly job sees what the AI said before the checks
    });
  } catch (e) {
    sayWhatWentWrong(res, e);
  }
}
