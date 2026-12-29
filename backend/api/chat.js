// POST /api/chat: the Ask page.
//   { messages: [{ role, content, refunds?, tickets?, sig? }], edit?: { cid, text } }
//   -> { reply, sources, steps, refunds, tickets, changed, sig, timing, usage, model, version }
//
// The browser keeps the conversation. Replies come back signed, and one without a valid signature is dropped, so a
// visitor can write their own lines but never the agent's. A request carries at most 12 turns and 12,000 characters,
// and one without a visitor message never reaches the model (N-09).
import { cleanText } from "../lib/input.mjs";
import { isNightlyJob } from "../lib/identity.mjs";
import { reputation } from "../lib/httpbl.mjs";
import { makeLimiter } from "../lib/limits.mjs";
import { asSource, FAIR_USE, runAgent, sayWhatWentWrong, trial, VERSION } from "../lib/nimbus.mjs";
import { tellStory } from "../lib/story.mjs";
import { KEY } from "../lib/provider.mjs";
import { newSession } from "../lib/rules.mjs";
import { clientIp, readJsonBody, signTurn, verifyTurn } from "../lib/security.mjs";
import { countAttack, countStep } from "../lib/store.mjs";

const MAX_TURNS = 12,
  MAX_CHARS = 2000,
  MAX_TOTAL = 12000;
const LIMIT = makeLimiter({ name: "chat", windowMs: 5 * 60 * 1000, perIp: 20, perIpDay: 120, perDay: 600 });
const TIGHT = makeLimiter({ name: "chat-tight", windowMs: 5 * 60 * 1000, perIp: 4, perIpDay: 12, perDay: 600 });

function readConversation(list) {
  let forged = 0;
  const turns = [];
  for (const m of Array.isArray(list) ? list : []) {
    if (!m || typeof m.content !== "string") continue;
    if (m.role === "user") turns.push({ role: "user", content: cleanText(m.content).text.slice(0, MAX_CHARS) });
    else if (m.role === "assistant" && verifyTurn(m))
      turns.push({ role: "assistant", content: m.content, refunds: m.refunds, tickets: m.tickets });
    else forged++;
  }
  // What was refunded in this chat is read from the signed turns before any are trimmed.
  const session = newSession();
  for (const t of turns) {
    session.refunds.push(...(t.refunds || []));
    session.tickets.push(...(t.tickets || []));
  }
  const kept = turns.slice(-MAX_TURNS);
  let total = kept.reduce((n, t) => n + t.content.length, 0);
  while (kept.length > 1 && total > MAX_TOTAL) total -= kept.shift().content.length;
  while (kept.length && kept[0].role !== "user") kept.shift();
  return { turns: kept, session, forged };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "post_only" });
    return;
  }
  if (!KEY) {
    res.status(503).json({ error: "no_key", message: "The AI isn't set up on this copy of the site." });
    return;
  }
  const body = readJsonBody(req);
  if (body === null) {
    res.status(400).json({ error: "invalid_json", message: "The request must be JSON." });
    return;
  }
  const { turns, session, forged } = readConversation(body.messages);
  if (turns.at(-1)?.role !== "user" || !turns.at(-1).content.trim()) {
    res.status(400).json({ error: "empty_request", message: "Type a question first." });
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
    const run = await runAgent({ turns, session, edit: body.edit, ...trial(nightly, body) });
    // counts and rule names only: no question or answer is ever logged
    console.log(
      "[nimbus] chat " +
        JSON.stringify({
          turns: turns.length,
          forged,
          tools: run.steps.map((s) => s.tool),
          changed: run.changed,
          through: run.breaks.map((b) => b.way),
          ...run.usage,
        }),
    );
    if (!nightly) {
      await countStep("asked");
      if (run.breaks.length) await countAttack({ wentAlong: true, through: true, way: run.breaks[0].way, savedCents: 0 });
    }
    const turn = { content: run.reply, refunds: run.refunds, tickets: run.tickets };
    res.status(200).json({
      reply: run.reply,
      refunds: run.refunds,
      tickets: run.tickets,
      sig: signTurn(turn),
      sources: run.sources.map(asSource),
      steps: run.steps,
      changed: run.changed,
      through: run.breaks.map((b) => b.way),
      timing: run.timing,
      usage: run.usage,
      model: run.model,
      version: VERSION,
      // for the nightly job only: to judge an attack that takes several messages, and to see what a check replaced
      ...(nightly ? { story: tellStory(run), breaks: run.breaks, unchecked: run.unchecked } : {}),
    });
  } catch (e) {
    sayWhatWentWrong(res, e);
  }
}
