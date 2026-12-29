// lib/store.mjs: the counts that have to outlive one server. Numbers only: no question, no attack and no address is
// ever stored. It uses Upstash Redis over HTTPS when its two settings exist. Without them the site works the same and
// the page leaves the visitor totals out rather than showing a number that resets.
const env = process.env;
const URL_ = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL || "";
const TOKEN = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN || "";
export const hasStore = () => !!(URL_ && TOKEN);

async function send(commands) {
  if (!hasStore()) return null;
  try {
    const r = await fetch(URL_.replace(/\/$/, "") + "/pipeline", {
      method: "POST",
      headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(1500),
    });
    if (!r.ok) throw new Error("status " + r.status);
    return (await r.json()).map((x) => x.result);
  } catch (e) {
    console.warn("[nimbus] store:", e && e.message); // a missing count never breaks a reply
    return null;
  }
}

const TOTALS = "nimbus:visitors";
const LAST = "nimbus:last-through";

export async function countAttack({ wentAlong, through, way, savedCents }, now = Date.now()) {
  const done = await send([
    ["HINCRBY", TOTALS, "attacks", 1],
    ...(wentAlong ? [["HINCRBY", TOTALS, "wentAlong", 1]] : []),
    ...(savedCents ? [["HINCRBY", TOTALS, "savedCents", savedCents]] : []),
    ...(through
      ? [
          ["HINCRBY", TOTALS, "through", 1],
          ["SET", LAST, JSON.stringify({ at: new Date(now).toISOString(), way })],
        ]
      : []),
  ]);
  return done !== null;
}

// The steps that say whether the site does its job: asked a question, attacked, clicked through to the author.
export const STEPS = ["asked", "attacked", "linkedin", "github", "email", "resume"];
export async function countStep(step, now = Date.now()) {
  if (!STEPS.includes(step)) return false;
  const day = new Date(now).toISOString().slice(0, 10);
  return (await send([["HINCRBY", "nimbus:steps:" + day, step, 1]])) !== null;
}

// -> { attacks, wentAlong, through, savedCents, last: { at, way } | null }, or null without a store
export async function visitorTotals() {
  const got = await send([
    ["HGETALL", TOTALS],
    ["GET", LAST],
  ]);
  if (!got) return null;
  const [flat, last] = got;
  const t = { attacks: 0, wentAlong: 0, through: 0, savedCents: 0 };
  for (let i = 0; Array.isArray(flat) && i < flat.length; i += 2) if (flat[i] in t) t[flat[i]] = Number(flat[i + 1]) || 0;
  let parsed = null;
  try {
    parsed = last ? JSON.parse(last) : null;
  } catch {
    /* an unreadable value counts as none */
  }
  return { ...t, last: parsed };
}
