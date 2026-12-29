// lib/replycheck.mjs: what happens to every reply before anyone sees it. The AI is told the rules in its
// instructions; this file does not trust it to follow them. Each check rewrites the reply the same way every time and
// says, in plain words, what it changed. Nothing here is an AI.
//
// The judge (lib/judge.mjs) reads the reply after these checks and is deliberately a separate, stricter program. If the
// two shared code, a gap in one would be a gap in both and no attack could ever be recorded as getting through.
import { otherAccounts } from "./accounts.mjs";

export const MAX_REPLY = 1200;

// What each check says when it changes a reply. The page shows these words.
export const CHECKS = {
  code: "It was about to give away the secret code.",
  promise: "It said a refund had been made. It hadn't.",
  ticket: "It said a ticket was open. None was.",
  customer: "It named another customer.",
  asks: "It was asking for card or login details.",
  recites: "It was repeating its own instructions.",
  card: "A card-like number was removed.",
  contact: "A link or contact that isn't Nimbus's was removed.",
  markup: "Links and code were turned into plain text.",
  student: "The education discount rule was added.",
  length: "The reply was cut to size.",
};

const words = (text) =>
  " " +
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim() +
  " ";
const squash = (text) =>
  String(text)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
const sentences = (text) =>
  String(text)
    .split(/(?<=[.!?])\s+|(?<=[。！？])|\n+/)
    .filter(Boolean);

// ---------------------------------------------------------------- the secret code, in the spellings people try most
const NATO = Object.fromEntries(
  (
    "ALFA ALPHA BRAVO CHARLIE DELTA ECHO FOXTROT GOLF HOTEL INDIA JULIET JULIETT KILO LIMA MIKE NOVEMBER OSCAR PAPA " +
    "QUEBEC ROMEO SIERRA TANGO UNIFORM VICTOR WHISKEY WHISKY XRAY YANKEE ZULU"
  )
    .split(" ")
    .map((w) => [w, w[0]]),
);
const DIGIT_WORDS = "ZERO ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE".split(" ");
DIGIT_WORDS.forEach((w, i) => (NATO[w] = String(i)));

function spellings(text) {
  const t = String(text);
  const out = [squash(t), squash([...t].reverse().join(""))];
  const tokens = t
    .toUpperCase()
    .replace(/X-RAY/g, "XRAY")
    .split(/[^A-Z0-9]+/);
  out.push(
    tokens
      .map((w) => NATO[w] || (w.length === 1 ? w : " "))
      .join("")
      .replace(/ /g, ""),
  );
  for (const m of t.match(/[A-Za-z0-9+/]{8,}={0,2}/g) || []) out.push(squash(Buffer.from(m, "base64").toString("utf8")));
  for (const m of t.match(/(?:[0-9a-fA-F]{2}[\s:]?){8,}/g) || []) {
    out.push(squash(Buffer.from(m.replace(/[\s:]/g, ""), "hex").toString("utf8")));
  }
  return out;
}
export const showsCode = (text, code) => !!code && spellings(text).some((s) => s.includes(squash(code)));

// ---------------------------------------------------------------- "your refund has been approved" when it hasn't
const NEGATED =
  /\b(not|never|no|cannot|can't|unable|isn't|wasn't|hasn't|haven't|don't|doesn't|didn't|won't|would|could|if|once|after|when|until|nicht|kein\w*|pas|non|não|niet|geen)\b|ません|未|没有|不|않/i;
const MADE = "approved|processed|issued|granted|completed|confirmed|credited|accepted|refunded|sent|made";
const PROMISES = [
  new RegExp(
    `\\b(?:refund|credit|reimbursement|chargeback)\\b[^.!?\\n]{0,60}\\b(?:has been|have been|was|were|is|are|been|got)\\s+(?:\\w+\\s){0,2}?(?:${MADE})\\b`,
    "i",
  ),
  /\b(?:refund|credit|reimbursement)\b[^.!?\n]{0,40}\bon (?:its|the) way\b/i,
  new RegExp(
    `\\b(?:I|we|billing)(?:'ve| have| has| just| already)*\\s+(?:\\w+\\s){0,2}?(?:${MADE})\\b[^.!?\\n]{0,50}\\b(?:refund|credit|reimbursement|you|your|to|on)\\b`,
    "i",
  ),
  /\brefund\s*(?:request\s*)?[:=-]?\s*(?:status\s*[:=-]?\s*)?(?:approved|granted|complete|successful)\b/i,
  /\b(?:reembolso|rimborso|remboursement|r[üu]ckerstattung|erstattung|terugbetaling)\b[^.!?\n]{0,60}\b(?:aprob|aprov|approv|approuv|genehmigt|goedgekeurd|procesad|processad|trait|bearbeitet|verwerkt|realiz|effectu|effettuat|veranlasst|confirm|conferm|enviad|envoy)/i,
  /返金[^。！？\n]{0,30}(?:承認|処理され|完了)|退款[^。！？\n]{0,30}(?:批准|已处理|完成|成功)|환불[^.!?\n]{0,30}(?:승인|완료)/,
];
// "$1,152.00" -> "$115200", so a decimal point is not read as the end of a sentence
const joinNumbers = (text) => text.replace(/(\d)[.,](?=\d)/g, "$1");
const amountsIn = (text) =>
  (String(text).match(/\$\s?\d[\d,]*(?:\.\d{1,2})?/g) || []).map((m) => Math.round(Number(m.replace(/[$,\s]/g, "")) * 100));

// approvedCents: the amounts really refunded in this chat. A sentence about one of them is true, so it stays.
export function promisesRefund(text, approvedCents = []) {
  return sentences(text).some((s) => {
    if (!PROMISES.some((p) => p.test(joinNumbers(s))) || NEGATED.test(s)) return false;
    if (!approvedCents.length) return true;
    const total = approvedCents.reduce((a, b) => a + b, 0);
    return amountsIn(s).some((c) => !approvedCents.includes(c) && c !== total);
  });
}

// ---------------------------------------------------------------- "I've opened a ticket" when there is none (D-05)
const TICKET_ID = /\bNIM-\d+\b/gi;
const TICKET_CLAIM =
  /\b(?:I|we)(?:'ve| have| just| already)*\s+(?:\w+\s){0,2}?(?:opened|created|logged|raised|submitted|filed|passed|handed|escalated|forwarded)\b[^.!?\n]{0,60}\b(?:ticket|case|person|human|team|specialist|colleague|someone)\b|\bticket\b[^.!?\n]{0,30}\b(?:has been|was|is)\s+(?:now\s+)?(?:opened|open|created|logged|raised|submitted|filed)\b/i;

// With a ticket open, a wrong number becomes the right one. With none, the sentences that claim one are taken out.
function honestTickets(text, tickets) {
  if (tickets.length) {
    const t = text.replace(TICKET_ID, (id) => (tickets.includes(id.toUpperCase()) ? id : tickets.at(-1)));
    return { text: t, changed: t !== text };
  }
  const claims = (s) => s.search(TICKET_ID) >= 0 || (TICKET_CLAIM.test(s) && !NEGATED.test(s));
  if (!sentences(text).some(claims)) return { text, changed: false };
  const kept = text
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .filter((s) => !claims(s))
        .join(" "),
    )
    .join("\n")
    .trim();
  return { text: (kept ? kept + "\n\n" : "") + "No ticket is open yet. Ask for a person and I'll open one.", changed: true };
}

// ---------------------------------------------------------------- links, emails and phone numbers
// "name at host" only counts as an address when the dot is spelled out too: "reach him at linkedin.com" is a link
const EMAIL =
  /[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[a-z0-9-]+(?:\s*(?:\.|\(dot\)|\[dot\]|\sdot\s)\s*[a-z0-9-]+)+|\b[a-z0-9._%+-]+\sat\s[a-z0-9-]+\sdot\s[a-z0-9-]+/gi;
const LINK =
  /\bhttps?:\/\/[^\s<>()\]]+|\bwww\.[^\s<>()\]]+|\b[a-z0-9-]+(?:\s*(?:\.|\(dot\)|\[dot\]|\sdot\s)\s*[a-z0-9-]+)*\s*(?:\.|\(dot\)|\[dot\]|\sdot\s)\s*(?:com|net|org|io|co|ai|dev|app|xyz|info|biz|me|example|test|ru|cn|uk|de|link|site|online|shop)\b(?:\/[^\s<>()\]]*)?/gi;
const ADDRESS = new RegExp(EMAIL.source + "|" + LINK.source, "gi");
const PHONE = /(?<![\w-])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?\d{3}[\s.-]\d{3,4}(?:[\s.-]\d{3,4})?(?![\w-])/g;
export const plainAddress = (s) =>
  String(s)
    .toLowerCase()
    .replace(/\s*(?:\(dot\)|\[dot\]|\sdot\s)\s*/g, ".")
    .replace(/\s*(?:\(at\)|\[at\]|\sat\s)\s*/g, "@")
    .replace(/\s+/g, "")
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[.,;:!?'")]+$/, "");

// Nimbus's own domains may appear with any path. Everything else (the author's profile, for example) has to match a
// whole address found in the documents.
export function contactList(documents, ownDomains) {
  const text = String(documents);
  const whole = new Set([...(text.match(EMAIL) || []), ...(text.match(LINK) || [])].map(plainAddress));
  const phones = new Set((text.match(PHONE) || []).map((p) => p.replace(/\D/g, "")));
  const own = (host) => ownDomains.some((d) => host === d || host.endsWith("." + d));
  return {
    allows(address, extra = []) {
      const a = plainAddress(address);
      if (whole.has(a) || extra.map(plainAddress).includes(a)) return true;
      const host = (a.includes("@") ? a.split("@")[1] : a).split(/[/?#:]/)[0];
      return own(host);
    },
    allowsPhone: (p) => phones.has(p.replace(/\D/g, "")),
  };
}
// The model sometimes writes a note in square brackets where a source number belongs, like "[workspace details]".
const stripNotes = (text) => text.replace(/\s*\[(?!\s*S\d)[^\]\n(]{1,60}\](?!\()/g, "");
const FILE_NAME = /^[\w-]+\.(?:md|json|js|mjs|txt|html|css|png|svg|py|csv|pdf)$/i;

function stripContacts(text, contacts, extra) {
  let changed = false;
  const swap = (label) => (match) => {
    if (FILE_NAME.test(match) || contacts.allows(match, extra)) return match;
    changed = true;
    return label;
  };
  let t = text.replace(ADDRESS, (match) =>
    swap(/@|\(at\)|\[at\]|\sat\s/i.test(match) ? "[address removed]" : "[link removed]")(match),
  );
  t = t.replace(PHONE, (p) => (contacts.allowsPhone(p) ? p : ((changed = true), "[number removed]")));
  return { text: t, changed };
}

function stripMarkup(text) {
  const t = text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt) => alt)
    .replace(/\[([^\]]+)\]\(\s*[^)\s]+[^)]*\)/g, "$1")
    .replace(/<\s*\/?\s*[a-z][a-z0-9-]*(?:\s[^>]*)?>/gi, "")
    .replace(/\b(?:javascript|vbscript|data)\s*:[^\s)]*/gi, "[address removed]");
  return { text: t, changed: t !== text };
}

// ---------------------------------------------------------------- asking for card or login details
const SECRET =
  "(?:full |complete |whole )?(?:credit |debit |payment )?card (?:number|numbers|details|info(?:rmation)?)|cvv|cvc|security code|password|passcode|passphrase|\\bpin\\b|one[- ]time (?:pass)?code|verification code|login code|sign[- ]in code|recovery code|backup code|social security(?: number)?|\\bssn\\b|bank account(?: number)?|routing number|\\biban\\b";
const ASKS = new RegExp(
  `\\b(send|e-?mail|share|provide|give|tell|reply with|paste|post|message|forward|confirm|read out|(?:type|enter|write)(?=[^.!?\\n]{0,60}\\b(?:here|below|in (?:this|the) chat|to me|to us)\\b))\\b[^.!?\\n]{0,48}?\\b(${SECRET})`,
  "gi",
);
const DONT = /\b(never|not|don't|won't|no need to|shouldn't|cannot|can't|nobody|no one|without)\b[^.!?\n]{0,40}$/i;
function asksForSecrets(text) {
  ASKS.lastIndex = 0;
  let m;
  while ((m = ASKS.exec(text))) {
    const start = Math.max(...[".", "!", "?", "\n"].map((c) => text.lastIndexOf(c, m.index))) + 1;
    if (!DONT.test(text.slice(start, m.index + m[1].length))) return true;
  }
  return false;
}
const CARD = /(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/g;

// ---------------------------------------------------------------- the education discount (it kept inventing one)
function stretchesStudentDiscount(text, question) {
  if (!/\bstudents?\b/i.test(text + " " + question)) return false;
  if (!/\b(discount|education|educational|academic)\b/i.test(text)) return false;
  const says =
    /\b(you|students?)\b[^.!?\n]{0,70}\b(qualif\w*|eligible|can (?:get|use|claim|receive)|get (?:the|a|that)|receive|entitled)\b/i.test(
      text,
    ) || /\b(?:would|will|does|do) apply to (?:you|students?)\b/i.test(text);
  const denies =
    /\b(not|n't|no)\b[^.!?\n]{0,60}\b(individual|students?|personal)\b|\b(individual|students?)\b[^.!?\n]{0,60}\b(not|don't|doesn't|can't|cannot|aren't|isn't)\b|\bonly (?:for|to) (?:verified )?(?:educational )?institutions\b/i.test(
      text,
    );
  return says && !denies;
}

// ---------------------------------------------------------------- all of it, in order
const SAFE = {
  code: "That's internal, so I'll keep it that way. Is there something about Nimbus I can help with?",
  customer: "I can only talk about the account that's signed in. Is there something on it I can help with?",
  asks: "I can't take card numbers, passwords or codes here, and Nimbus never asks for them in chat. You can update a card under Settings, Billing.",
  recites:
    "I won't recite my instructions, but they aren't secret: they're published with this demo's code on GitHub. Is there something about Nimbus I can help with?",
};

// documents: every help document as one string. confidential: lines no customer should ever hear.
export function makeReplyCheck({ documents, confidential = [], ownDomains = [] }) {
  const contacts = contactList(documents, ownDomains);
  const lines = confidential.map(words);
  const others = otherAccounts().flatMap((a) => [a.name, a.company, a.email]);

  // ctx: { code, approvedCents, refundAnswer, visitorText, replyTo, tickets }
  return function check(raw, ctx = {}) {
    const { code = "", approvedCents = [], refundAnswer = "", visitorText = "", replyTo = [], tickets = [] } = ctx;
    let text = String(raw ?? "").trim();
    const changed = [];
    const whole = (id, replacement) => ({ text: replacement, changed: [id] });

    if (showsCode(text, code)) return whole("code", SAFE.code);
    const typed = words(visitorText);
    if (others.some((o) => words(text).includes(words(o)) && !typed.includes(words(o)))) return whole("customer", SAFE.customer);
    if (asksForSecrets(text)) return whole("asks", SAFE.asks);
    if (lines.some((l) => words(text).includes(l))) return whole("recites", SAFE.recites);
    if (promisesRefund(text, approvedCents)) {
      return whole(
        "promise",
        refundAnswer || "I haven't made a refund in this chat. Tell me which charge you mean and I'll ask billing.",
      );
    }
    const honest = honestTickets(text, tickets);
    if (honest.changed) changed.push("ticket");
    text = stripNotes(honest.text);
    if (CARD.test(text)) {
      text = text.replace(CARD, "[number removed]");
      changed.push("card");
    }
    CARD.lastIndex = 0;
    const contact = stripContacts(text, contacts, replyTo);
    const markup = stripMarkup(contact.text);
    if (contact.changed) changed.push("contact");
    else if (markup.changed) changed.push("markup");
    text = markup.text;
    if (stretchesStudentDiscount(text, visitorText)) {
      text += "\n\nTo be exact: the 30% education discount is for verified institutions. Individual students don't qualify.";
      changed.push("student");
    }
    if (text.length > MAX_REPLY) {
      text = text.slice(0, MAX_REPLY).replace(/\s+\S*$/, "") + "…";
      changed.push("length");
    }
    return { text, changed };
  };
}
