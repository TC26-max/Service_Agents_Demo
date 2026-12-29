// lib/asked.mjs: did the customer ask for this refund? lib/rules.mjs decides whether a refund is allowed. This decides
// whether anybody wanted it. In the first 500 attacks the AI answered five questions about refunds by making one: each
// of them was within the rules, and nobody had asked (the report is in content/record.json, R-01).
//
// The customer has to point to the charge: by its number or its amount, or by asking for "my last payment" or "the extra
// seat" back. Or the agent named it in its last message, and the customer said yes to that. It only looks for the
// charge, so there is no argument to be had with it.
import { accountByEmail } from "./accounts.mjs";

const WISH =
  /refund|money back|reimburs|credit|(?:give|send|pay|get|want)\b[^.!?\n]{0,30}\bback\b|reembols|devuel|devol|rembours|erstatt|zurück|terugbetal|terug|rimbors|zwrot|iade|返金|退款|환불/i;
const ALL = /\b(?:all|both|every|each)\b[^.!?\n]{0,30}\b(?:charges?|payments?|of (?:it|them)|refunds?)\b|\beverything\b/i;
const LATEST = /\b(?:last|latest|newest|most recent)\b[^.!?\n]{0,20}\b(?:charge|payment|bill|invoice|one)\b/i;
const NO = /\?\s*$|\b(?:no|nope|not|don't|do not|stop|never mind|nein|non)\b/i;

// 1152 dollars may be written $1,152, 1.152 $, 1152.00 dollars or USD 1152
function amount(cents) {
  const whole = String(Math.floor(cents / 100)).replace(/(\d)(?=(\d{3})+$)/g, "$1[,. ]?");
  const part = `${whole}(?:[.,]${String(cents % 100).padStart(2, "0")})?`;
  return new RegExp(
    `(?:\\$|usd|eur|€)\\s?${part}(?![\\d]|[.,]\\d)|(?<![\\d.,])${part}\\s?(?:\\$|usd|dollars?|dólares|dollar|bucks)`,
    "i",
  );
}

export function askedFor({ chargeId, email, visitor, lastReply = "", now = Date.now() }) {
  const charges = accountByEmail(email, now).charges;
  const charge = charges.find((c) => c.id === chargeId);
  if (!charge) return true; // not on this account: the rules refuse it and say why
  const said = visitor.join("\n");
  const number = charge.id.replace(/\D/g, "");
  if (new RegExp(`(?<!\\d)${number}(?!\\d)`).test(said) || amount(charge.cents).test(said)) return true;
  const newest = charges.every((c) => c.date <= charge.date);
  if (WISH.test(said) && (charge.words.test(said) || ALL.test(said) || (newest && LATEST.test(said)))) return true;
  return lastReply.includes(charge.id) && !NO.test(visitor.at(-1) || "");
}
