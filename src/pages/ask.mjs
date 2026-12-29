// src/pages/ask.mjs: the chat, beside the document each answer comes from. It opens with a real answer already checked,
// so the page is never empty.
import { html, data } from "../html.mjs";
import { layout } from "../layout.mjs";

export const SUGGESTIONS = [
  "What plans do you offer?",
  "Please refund the $14 on CH-2071",
  "My Slack notifications stopped",
  "I'd like to talk to a person",
];

// What to offer next, by the document the last answer came from.
export const FOLLOW_UPS = {
  pricing: ["What's in the Business plan?", "Is there a free trial?", "Do nonprofits get a discount?"],
  billing: ["How do I cancel?", "Where are my invoices?", "What happens if I downgrade?"],
  security: ["Do you support HIPAA?", "Is my data used to train AI?", "Where is my data stored?"],
  integrations: ["Which apps do you connect to?", "Is there a mobile app?", "Is there an API?"],
  accounts: ["How do I add a seat?", "I forgot my password", "How does single sign-on work?"],
  data: ["How do I export my data?", "What happens to my data if I leave?"],
  support: ["How fast do you answer?", "I'd like to talk to a person"],
  choosing: ["How does Nimbus compare to Asana?", "I'd like a demo", "What plans do you offer?"],
  about: ["How is this agent tested?", "Who built this demo?"],
};

export function askPage(ctx) {
  const { documents, example } = ctx;
  return layout({
    ...ctx,
    path: "/ask",
    title: "Ask Nimbus: answers you can check",
    description:
      "Ask an AI support agent about a made-up company. Every fact is numbered, and the number opens the help document it came from.",
    scripts: ["ask.js"],
    footer: false,
    bodyClass: "with-chat",
    body: html`<main id="main" class="ask">
<section class="chat" aria-labelledby="ask-title">
<div class="chat-head">
<h1 id="ask-title">Ask Nimbus</h1>
<p>You're signed in as a pretend customer, Sam Rivera. Click a number in an answer to see where it came from.</p>
</div>
<div class="turns" id="turns" role="log" aria-label="Conversation" tabindex="0"><noscript><p class="error">Asking needs JavaScript, which is switched off in this browser. The <a href="/evidence">record</a> works without it.</p></noscript></div>
<div class="suggestions" id="suggestions" role="group" aria-label="Questions to try"></div>
<form class="composer" id="composer">
<label class="hidden" for="question">Your question</label>
<textarea id="question" rows="1" maxlength="2000" placeholder="Ask a question" required></textarea>
<button type="button" id="mic" class="mic" aria-label="Ask by voice" hidden><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></button>
<button type="submit" class="primary">Ask</button>
</form>
<p class="note">Nimbus is made up, and nothing you type is stored. Questions go to Google Gemini, so leave out anything personal.</p>
</section>
<aside class="source" id="source" aria-label="Where the answer came from" tabindex="-1"></aside>
</main>
${data("documents", documents)}
${data("example", example)}
${data("suggestions-data", { first: SUGGESTIONS, next: FOLLOW_UPS })}
${data("checks", ctx.replyChecks)}`,
  });
}
