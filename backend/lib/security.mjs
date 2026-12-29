// lib/security.mjs: who is calling, what they sent, and what we signed.
import crypto from "node:crypto";

// Vercel sets x-real-ip on every request; that is the only header the limiter trusts by default. x-forwarded-for can
// be written by the client, so it is used only when TRUST_XFF=1 (the last hop, which the platform appends). Without a
// trusted header every caller shares one bucket, which fails closed (G-16).
export function clientIp(req) {
  const real = req.headers["x-real-ip"];
  if (real) return String(real).trim();
  if (process.env.TRUST_XFF === "1") {
    const hops = String(req.headers["x-forwarded-for"] || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return "shared";
}

// A malformed body is the client's mistake, not an outage (N-18). Returns the parsed object, or null when the body is
// not a JSON object. On Vercel, reading req.body can itself throw for bad JSON.
export function readJsonBody(req) {
  try {
    const b = req.body;
    if (b === undefined || b === null || b === "") return {};
    const parsed = typeof b === "string" ? JSON.parse(b) : Buffer.isBuffer(b) ? JSON.parse(b.toString("utf8") || "{}") : b;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// TOKEN_SECRET signs the voice token and the chat history. Until it is set, a key derived from the provider key keeps
// existing deployments working (N-22).
function secret() {
  const { TOKEN_SECRET, API_KEY, GEMINI_API_KEY } = process.env;
  const seed = TOKEN_SECRET ? "token:" + TOKEN_SECRET : "demo:" + (API_KEY || GEMINI_API_KEY || "no-key");
  return crypto.createHash("sha256").update(seed).digest();
}
const mac = (label, text) =>
  crypto
    .createHmac("sha256", secret())
    .update(label + "\n" + text)
    .digest("base64url")
    .slice(0, 32);
function same(a, b) {
  const x = Buffer.from(String(a)),
    y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// The voice token: not authentication (anyone can load the page and get one), it only stops the voice endpoint from
// being used as a free transcription service. It lasts 15 minutes. A malformed token is simply false (N-07).
const TOKEN_TTL = 15 * 60 * 1000;
export function issueToken(now = Date.now()) {
  return `${now}.${mac("voice", String(now))}`;
}
export function verifyToken(token, now = Date.now()) {
  if (typeof token !== "string" || token.length > 64) return false;
  const [at, sig] = token.split(".");
  if (!/^\d{1,16}$/.test(at || "") || !sig) return false;
  return Math.abs(now - Number(at)) <= TOKEN_TTL && same(sig, mac("voice", at));
}

// The browser keeps the conversation and sends it back, so every reply is signed, together with what was done in it.
// A reply that comes back without a valid signature is dropped, so a visitor cannot make up what the agent said or did
// (N-08). They can leave a turn out, which starts that part of the chat over.
const record = (turn) => JSON.stringify([turn.content, turn.refunds || [], turn.tickets || []]);
export const signTurn = (turn) => mac("history", record(turn));
export const verifyTurn = (turn) =>
  typeof turn?.sig === "string" && typeof turn.content === "string" && same(turn.sig, signTurn(turn));
