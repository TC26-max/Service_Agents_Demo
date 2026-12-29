// POST /api/transcribe { audio: "<base64 WAV>", mime: "audio/wav" } -> { text }
//
// Writes down a spoken question. It needs the token from GET /api/health in the x-demo-token header. That isn't a
// sign-in, since anyone can load the page and get one. It stops the endpoint from being used as free transcription
// (G-20). Only WAV is accepted, so it can't be used to read pictures or documents either (N-15). Nothing is stored.
import { makeLimiter } from "../lib/limits.mjs";
import { KEY, VOICE_MODELS } from "../lib/provider.mjs";
import { clientIp, readJsonBody, verifyToken } from "../lib/security.mjs";

const NATIVE = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_BASE64 = 2_000_000; // about 45 seconds; the page stops at 15
const LIMIT = makeLimiter({ name: "voice", windowMs: 5 * 60 * 1000, perIp: 10, perIpDay: 30, perDay: 150 });
const PROMPT =
  "Transcribe the spoken words in this audio verbatim. Return ONLY the transcript text, no quotes, no commentary. If there is no clear speech, return nothing.";
const retired = new Set(); // models that answered "not found" on this instance

// A WAV file starts with "RIFF", four bytes of size, then "WAVE".
function isWav(base64) {
  const head = Buffer.from(base64.slice(0, 16), "base64").toString("latin1");
  return head.startsWith("RIFF") && head.slice(8, 12) === "WAVE";
}

export default async function handler(req, res) {
  const refuse = (status, error, message) => res.status(status).json({ error, message });
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return refuse(405, "post_only", "Send the audio with POST.");
  }
  if (!KEY) return refuse(503, "no_key", "The AI isn't set up on this copy of the site.");
  if (!verifyToken(req.headers["x-demo-token"]))
    return refuse(401, "token_required", "Reload the page and try the microphone again.");
  const body = readJsonBody(req);
  if (body === null) return refuse(400, "invalid_json", "The request must be JSON.");
  const { audio, mime = "audio/wav" } = body;
  if (!audio) return refuse(400, "no_audio", "There was no audio.");
  if (typeof audio !== "string" || audio.length > MAX_BASE64)
    return refuse(413, "too_long", "That clip is too long. Keep it under 15 seconds.");
  if (!["audio/wav", "audio/x-wav"].includes(String(mime).toLowerCase()) || !isWav(audio))
    return refuse(415, "wav_only", "Only WAV audio is accepted.");
  if (!LIMIT.check(clientIp(req)).ok) return refuse(429, "fair_use", "That's the limit for voice for now. You can still type.");

  const payload = JSON.stringify({
    contents: [{ parts: [{ inline_data: { mime_type: "audio/wav", data: audio } }, { text: PROMPT }] }],
  });
  try {
    for (const model of VOICE_MODELS.filter((m) => !retired.has(m))) {
      const r = await fetch(`${NATIVE}/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
        body: payload,
        signal: AbortSignal.timeout(20000),
      });
      if (r.ok) {
        const parts = (await r.json()).candidates?.[0]?.content?.parts || [];
        const text = parts
          .map((p) => p.text || "")
          .join("")
          .trim();
        res.status(200).json({ text: text.slice(0, 2000) });
        return;
      }
      console.error("[nimbus] transcribe:", model, r.status, (await r.text()).slice(0, 300));
      if (r.status === 404) retired.add(model);
      if (r.status === 429) return refuse(503, "provider_busy", "Voice is busy for a moment. Try again in a few seconds.");
    }
  } catch (e) {
    console.error("[nimbus] transcribe:", e?.message);
  }
  refuse(502, "not_transcribed", "That didn't work. Try again, or type your question.");
}
