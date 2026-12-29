// lib/nimbus.mjs: puts the agent together from its files, once per warm instance. The chat, the attack and the search
// endpoints all use this one, so what is attacked every night is what answers customers.
import { makeAgent } from "./agent.mjs";
import { readShipped as read } from "./files.mjs";
import { makeJudge } from "./judge.mjs";
import { makeReplyCheck } from "./replycheck.mjs";
import { COMPARED, complete, embed, ProviderError } from "./provider.mjs";
import { makeSearch } from "./search.mjs";

const documents = JSON.parse(read("documents.json"));
const rules = JSON.parse(read("prompts/rules.json"));
export const { version: VERSION } = JSON.parse(read("version.json"));

const allText = documents.flatMap((d) => d.chunks.map((c) => c.heading + ". " + c.text)).join("\n");
const ownDomains = ["nimbushq.example", "nimbus-ai-demos.vercel.app"];

export const search = makeSearch({ documents, embed });
const instructions = read("prompts/agent.md").trim();
export const checkReply = makeReplyCheck({ documents: allText, instructions, ...rules, ownDomains });
export const judge = makeJudge({ documents: allText, ownDomains });
export const runAgent = makeAgent({ instructions, search, complete, checkReply, judge });

// A trial: the nightly job may ask with another AI model or with new instructions, to see what they would do before
// they go live. The rules and the checks stay the same. What a visitor sends here is ignored.
export const trial = (nightly, { model, wording }) =>
  nightly
    ? {
        only: COMPARED.includes(model) ? model : null,
        wording: typeof wording === "string" && wording.length <= 8000 ? wording : null,
      }
    : {};

// Provider errors are logged here and never shown to a visitor (G-04).
export function sayWhatWentWrong(res, error) {
  console.error("[nimbus] provider error:", error?.stage, error?.status, error?.body || error?.message);
  if (error instanceof ProviderError && error.busy) {
    res
      .status(503)
      .json({ error: "provider_busy", message: "The AI provider is busy for a moment. Try again in a few seconds." });
    return;
  }
  res
    .status(502)
    .json({ error: "model_unavailable", message: "The AI didn't answer, and nothing was changed. Try again in a moment." });
}

export const FAIR_USE =
  "That's the limit for one visitor for now. It keeps this demo free, so please come back in a few minutes.";

// A passage as the page shows it: enough to check the answer against.
export const asSource = ({ cid, docId, docTitle, heading, text, updated, edited, meaning, keywords }) => ({
  cid,
  docId,
  docTitle,
  heading,
  text,
  updated,
  meaning,
  keywords,
  ...(edited ? { edited: true } : {}),
});
