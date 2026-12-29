// lib/provider.mjs: everything that talks to the AI model provider. The shape is the OpenAI-compatible one, which
// Google, OpenAI and Mistral all serve, so PROVIDER switches between them. The live site uses Google Gemini.
export const PRESETS = {
  openai: { base: "https://api.openai.com/v1", chat: "gpt-4o-mini", embed: "text-embedding-3-small" },
  mistral: { base: "https://api.mistral.ai/v1", chat: "mistral-small-latest", embed: "mistral-embed" },
  gemini: {
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    chat: "gemini-3.5-flash-lite",
    embed: "gemini-embedding-001",
  },
};
const env = process.env;
export const PROVIDER = (env.PROVIDER || "openai").toLowerCase();
const preset = PRESETS[PROVIDER] || PRESETS.openai;
const API_BASE = (env.API_BASE || preset.base).replace(/\/$/, "");
export const KEY = env.API_KEY || env.OPENAI_API_KEY || env.MISTRAL_API_KEY || env.GEMINI_API_KEY || env.GOOGLE_API_KEY;

// Google retired the model on the left on Dec 1, 2026 and answers its requests with the one on the right. The site
// asks for that one by name, so what it reports is what answers even where an old name is still configured (D-03).
const SUCCESSOR = { "gemini-2.5-flash": "gemini-3.5-flash-lite" };
const modelList = (s) => {
  const names = String(s || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return [...new Set(names.map((m) => SUCCESSOR[m] || m))];
};
export const EMBED_MODEL = env.EMBED_MODEL || preset.embed;
export const CHAT_MODELS = modelList(env.CHAT_MODEL || preset.chat);
export const VOICE_MODELS = modelList(env.STT_MODEL || "gemini-3.5-flash-lite,gemini-2.5-flash-lite");

// Models the nightly job may ask for by name, to compare them with the one that answers visitors. Nobody else can.
export const COMPARED = ["gemini-3.8-flash"];

// List price in dollars per million tokens, used only to show what an answer cost.
const PRICE = {
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.8-flash": { input: 1.5, output: 7.5 }, // the price from January 1, 2027; it was half that before
};
export function costOf(model, usage) {
  const p = PRICE[model];
  return p && usage ? (usage.input * p.input + usage.output * p.output) / 1e6 : null;
}

export class ProviderError extends Error {
  constructor(stage, status, body = "") {
    super(`${stage} ${status}`);
    Object.assign(this, { stage, status, body: String(body).slice(0, 600) });
  }
  get busy() {
    return this.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(this.body);
  }
}

const post = (path, body, ms) =>
  fetch(API_BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  });

export async function embed(texts) {
  const r = await post("/embeddings", { model: EMBED_MODEL, input: texts }, 15000);
  if (!r.ok) throw new ProviderError("embeddings", r.status, await r.text());
  const j = await r.json();
  if (!j.data || j.data.length !== texts.length) throw new ProviderError("embeddings", 502, "batch size mismatch");
  return j.data.map((d) => d.embedding);
}

// Gemini 2.5 reasons by default and bills hidden tokens against the limit, so it is turned off there. Gemini 3 cannot
// turn reasoning off: it keeps its own defaults and gets headroom, so reasoning cannot crowd out the answer. A larger
// model reasons more. With the small one's limit, 10 of its 134 answers stopped in the middle of a sentence.
export function requestFor(model, { system, messages, tools, toolChoice = "auto", maxTokens = 400 }) {
  const gemini = PROVIDER === "gemini";
  const g3 = gemini && /^gemini-3/i.test(model);
  const g25 = gemini && /^gemini-2\.5/i.test(model);
  return {
    model,
    ...(g3 ? {} : { temperature: 0.3 }),
    max_tokens: g3 ? Math.max(maxTokens, /lite/i.test(model) ? 1024 : 4096) : maxTokens,
    ...(g25 ? { extra_body: { google: { thinking_config: { thinking_budget: 0 } } } } : {}),
    ...(tools ? { tools, tool_choice: toolChoice } : {}),
    messages: [{ role: "system", content: system }, ...messages],
  };
}

// One completion, trying the next configured model when one is gone, or only the one named. Returns the assistant message
// exactly as the provider sent it: Gemini needs its own signature fields back when a tool result follows.
const gone = new Set();
export async function complete(request, only = null) {
  let last = new ProviderError("chat", 503, "no model available");
  for (const model of only ? [only] : CHAT_MODELS.filter((m) => !gone.has(m))) {
    let r;
    try {
      r = await post("/chat/completions", requestFor(model, request), 20000);
    } catch (e) {
      last = new ProviderError("chat", 504, e && e.name);
      continue;
    }
    if (r.ok) {
      const j = await r.json();
      const u = j.usage;
      return {
        message: j.choices?.[0]?.message || { role: "assistant", content: "" },
        model,
        usage: u ? { input: u.prompt_tokens || 0, output: u.completion_tokens || 0 } : null,
      };
    }
    last = new ProviderError("chat", r.status, await r.text());
    if (r.status === 404 || /limit:\s*0\b/.test(last.body)) gone.add(model);
    else if (r.status === 429 || r.status === 401) break;
  }
  throw last;
}

// The canary: one small call that says whether the model answers, and which one did. Cached per warm instance for 6
// hours after a success and 10 minutes after a failure. It never runs without a key.
let CANARY = null;
export async function canary({ force = false, now = Date.now() } = {}) {
  const model = CHAT_MODELS[0] || null;
  if (!KEY) return { ok: false, reason: "no key", model };
  const ttl = CANARY && (CANARY.ok ? 6 * 3600e3 : 10 * 60e3);
  if (CANARY && !force && now - CANARY.at < ttl) return CANARY.result;
  const started = Date.now();
  const base = { ok: false, status: 0, model, answeredBy: null, checkedAt: new Date(now).toISOString() };
  let result;
  try {
    const request = {
      system: "Reply with the single word OK.",
      messages: [{ role: "user", content: "Health check." }],
      maxTokens: 16,
    };
    const r = await post("/chat/completions", requestFor(model, request), 8000);
    const j = r.ok ? await r.json().catch(() => null) : null;
    const name = j && typeof j.model === "string" ? j.model.replace(/^models\//, "") : null;
    result = { ...base, ok: r.ok, status: r.status, answeredBy: name, ms: Date.now() - started };
    if (!r.ok) console.error("[nimbus] canary failed:", model, r.status, (await r.text()).slice(0, 200));
  } catch (e) {
    result = { ...base, ms: Date.now() - started };
    console.error("[nimbus] canary error:", model, e && e.message);
  }
  CANARY = { at: now, ok: result.ok, result };
  return result;
}
