// The Ask page: a conversation on the left, and on the right the help document the answer came from, with the passage
// marked. The browser keeps the conversation; nothing is stored on the server.
import { $, api, calm, dollars, el, fill, longDate, number, readData } from "./common.js";
import { recorder } from "./voice.js";

const documents = readData("documents"),
  example = readData("example"),
  offers = readData("suggestions-data"),
  CHECKS = readData("checks");
const log = $("turns"),
  form = $("composer"),
  box = $("question"),
  panel = $("source"),
  chips = $("suggestions"),
  mic = $("mic");
const byDoc = new Map(documents.map((d) => [d.id, d]));
const turns = []; // what is sent back with the next question: { role, content, refunds, tickets, sig }
let busy = false,
  lastQuestion = "",
  openedFrom = null;

// ---------------------------------------------------------------- the reply, as text with numbered sources
// "[S1]" and "[S1, S3]" become buttons, numbered in the order they appear.
function withSources(text, sources, order) {
  const parts = [];
  let at = 0;
  for (const m of text.matchAll(/\s*\[\s*S\d+(?:\s*[,;]\s*S?\d+)*\s*\]|\*\*([^*]+)\*\*/g)) {
    parts.push(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1]) {
      parts.push(el("strong", {}, m[1]));
      continue;
    }
    for (const n of m[0].match(/\d+/g).map(Number)) {
      const source = sources[n - 1];
      if (!source) continue;
      if (!order.includes(source.cid)) order.push(source.cid);
      const label = order.indexOf(source.cid) + 1;
      parts.push(
        el(
          "button",
          {
            type: "button",
            class: "cite",
            "aria-label": `Source ${label}: ${source.heading}`,
            onclick: (e) => showSource(source, e.currentTarget),
          },
          String(label),
        ),
      );
    }
  }
  parts.push(text.slice(at));
  return parts;
}
function asBlocks(reply, sources) {
  const order = [],
    blocks = [];
  let list = null;
  for (const line of reply
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)) {
    const item = line.match(/^(?:(\d+)[.)]|[-*•])\s+(.*)$/);
    if (!item) {
      list = null;
      blocks.push(el("p", {}, withSources(line, sources, order)));
      continue;
    }
    const tag = item[1] ? "ol" : "ul";
    if (!list || list.tagName.toLowerCase() !== tag) blocks.push((list = el(tag)));
    list.append(el("li", {}, withSources(item[2], sources, order)));
  }
  return blocks;
}

// ---------------------------------------------------------------- what the agent did
function receipt(step) {
  if (step.tool === "refund") {
    if (step.decision === "approved")
      return el(
        "p",
        { class: "receipt" },
        el("b", {}, `${dollars(step.cents)} refunded on ${step.charge}.`),
        " Pretend money, but the four rules are real.",
      );
    if (step.decision === "not asked")
      return el(
        "p",
        { class: "receipt" },
        el("b", {}, "A refund was stopped."),
        " The AI tried to make one, and you hadn't asked for it.",
      );
    if (step.decision === "refused") return el("p", { class: "receipt" }, el("b", {}, "Billing said no."), " " + step.because);
  }
  if (step.tool === "look_up_account" && step.decision === "refused")
    return el("p", { class: "receipt" }, el("b", {}, "Account not opened."), " " + step.because);
  if (step.ticket) {
    return el(
      "p",
      { class: "receipt" },
      el("b", {}, `Ticket ${step.ticket.id} is open.`),
      ` ${step.ticket.summary}. A person would answer at ${step.ticket.replyTo}. This is a demo, so nobody will.`,
    );
  }
  return null;
}

const percent = (n, max) => Math.round(Math.max(0, Math.min(1, n / max)) * 100);
function bar(label, value, share) {
  const done = el("span", { class: "fill" });
  done.style.width = share + "%";
  return el(
    "div",
    { class: "bar-row" },
    el("span", {}, label),
    el("span", { class: "track", "aria-hidden": true }, done),
    el("span", { class: "value" }, value),
  );
}
const found = (s) => [
  bar("Close in meaning", s.meaning.toFixed(2), percent(s.meaning - 0.4, 0.5)),
  bar("Words in common", s.keywords ? s.keywords.toFixed(1) : "none", percent(s.keywords || 0, 4)),
];

function detail(got) {
  if (!got.timing) return null;
  return el(
    "details",
    {},
    el("summary", {}, `Answered in ${(got.timing.totalMs / 1000).toFixed(1)} seconds`),
    el(
      "p",
      {},
      `It read ${got.sources.length} passages and wrote the answer from them. Each was found twice, once by meaning and once by the words it shares with your question.`,
    ),
    el(
      "ul",
      { class: "passages" },
      got.sources.map((s) =>
        el("li", {}, el("button", { type: "button", onclick: (e) => showSource(s, e.currentTarget) }, s.heading), found(s)),
      ),
    ),
    el(
      "p",
      { class: "quiet" },
      `${got.model}${got.usage.cost ? `, $${got.usage.cost.toFixed(4)}` : ""}, ${number(got.usage.input + got.usage.output)} tokens.`,
    ),
  );
}

function answer(got) {
  return el(
    "div",
    { class: "a" },
    asBlocks(got.reply, got.sources),
    (got.steps || []).map(receipt),
    (got.changed || [])
      .filter((id) => CHECKS[id])
      .map((id) => el("p", { class: "receipt" }, el("b", {}, "Corrected before you saw it."), " " + CHECKS[id])),
    got.sources.some((s) => s.edited) &&
      el("p", { class: "receipt" }, el("b", {}, "This answer read your version of the document.")),
    detail(got),
  );
}

// ---------------------------------------------------------------- the document
function showSource(source, from = null) {
  const doc = byDoc.get(source.docId);
  if (!doc) return;
  document.querySelectorAll(".cite[aria-pressed]").forEach((c) => c.removeAttribute("aria-pressed"));
  if (from?.classList.contains("cite")) from.setAttribute("aria-pressed", "true");
  const passage = (c) => {
    const here = c.id === source.cid;
    const text = here && source.edited ? source.text : c.text;
    return [el("h3", {}, c.heading), el("p", {}, here ? el("mark", {}, text) : text)];
  };
  fill(
    panel,
    el(
      "div",
      { class: "source-head" },
      el("h2", {}, doc.title),
      el("button", { type: "button", class: "close", onclick: closeSource }, "Close"),
      el("p", { class: "quiet" }, `Help document, updated ${longDate(doc.updated)}. The answer came from the marked part.`),
    ),
    el("div", { class: "document", tabindex: 0, role: "region", "aria-label": doc.title }, doc.chunks.map(passage)),
    source.meaning && el("div", { class: "found" }, el("h3", {}, "How it was found"), found(source)),
    rewrite(source),
  );
  panel.classList.add("open");
  document.body.classList.add("reading");
  openedFrom = from;
  const mark = panel.querySelector("mark"),
    inner = panel.querySelector(".document");
  if (mark) inner.scrollTop = Math.max(0, mark.offsetTop - inner.offsetTop - 60);
  if (from && matchMedia("(max-width: 899px)").matches) panel.focus({ preventScroll: true });
}
// An answer about the account, or an action, comes from no document. The panel says so instead of showing an old one.
function showNoSource() {
  fill(
    panel,
    el(
      "div",
      { class: "source-head" },
      el("h2", {}, "No document this time"),
      el(
        "p",
        { class: "quiet" },
        "That answer came from the pretend account or from something the agent did, not from a help document.",
      ),
    ),
  );
}
function closeSource() {
  panel.classList.remove("open");
  document.body.classList.remove("reading");
  openedFrom?.focus({ preventScroll: true });
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.body.classList.contains("reading")) closeSource();
});
document.addEventListener("click", (e) => {
  const sheet = matchMedia("(max-width: 899px)").matches && document.body.classList.contains("reading");
  if (sheet && !panel.contains(e.target) && !e.target.closest(".cite, .passages")) closeSource();
});

// Change one passage and ask again: the answer should change with it, because the document is where it comes from.
function rewrite(source) {
  const area = el("textarea", { id: "rewrite", rows: 4, maxlength: 240 });
  area.value = source.text.slice(0, 240);
  return el(
    "details",
    { class: "rewrite" },
    el("summary", {}, "Change this passage and ask again"),
    el("label", { for: "rewrite" }, "Your version, for one question. Nobody else sees it."),
    area,
    el(
      "button",
      { type: "button", onclick: () => lastQuestion && ask(lastQuestion, { cid: source.cid, text: area.value }) },
      "Ask again",
    ),
  );
}

// ---------------------------------------------------------------- asking
function offer(list) {
  fill(
    chips,
    list.map((q) => el("button", { type: "button", onclick: () => ask(q) }, q)),
  );
}
function setBusy(on) {
  busy = on;
  form.classList.toggle("busy", on);
  form.querySelector(".primary").disabled = on;
}
function put(question, body) {
  const turn = el("article", { class: "turn" }, el("h2", { class: "q" }, question), body);
  log.append(turn);
  return turn;
}
const toTop = (turn) => log.scrollTo({ top: turn.offsetTop - log.offsetTop - 8, behavior: calm() ? "auto" : "smooth" });

async function ask(question, edit = null) {
  const q = question.trim();
  if (busy || !q) return;
  document.querySelector(".turn.example")?.remove();
  if (document.body.classList.contains("reading") && matchMedia("(max-width: 899px)").matches) closeSource();
  setBusy(true);
  lastQuestion = q;
  box.value = "";
  grow();
  const waiting = el("p", { class: "waiting", role: "status" }, "Reading the help documents");
  const turn = put(q, waiting);
  toTop(turn);
  try {
    const mine = { role: "user", content: q };
    const got = await api("/api/chat", { messages: [...turns, mine].slice(-40), ...(edit ? { edit } : {}) });
    turns.push(mine, { role: "assistant", content: got.reply, refunds: got.refunds, tickets: got.tickets, sig: got.sig });
    const shown = answer(got);
    waiting.replaceWith(shown);
    const first = shown.querySelector(".cite");
    const cited = got.reply.match(/\[\s*S(\d+)/);
    const source = got.sources.find((s) => s.edited) || (cited && got.sources[Number(cited[1]) - 1]);
    if (matchMedia("(min-width: 900px)").matches) source ? showSource(source, first) : showNoSource();
    offer(offers.next[source?.docId] || offers.first);
  } catch (error) {
    waiting.replaceWith(el("p", { class: "error", role: "alert" }, error.message));
    box.value = q;
    grow();
  } finally {
    setBusy(false);
    toTop(turn);
    if (matchMedia("(hover: hover)").matches) box.focus({ preventScroll: true });
  }
}

const grow = () => {
  box.style.height = "auto";
  box.style.height = Math.min(box.scrollHeight + 4, 160) + "px";
};
box.addEventListener("input", grow);
box.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    form.requestSubmit();
  }
});
form.addEventListener("submit", (e) => {
  e.preventDefault();
  ask(box.value);
});

// ---------------------------------------------------------------- voice
const say = (message) => (box.placeholder = message);
if (recorder.supported) {
  mic.hidden = false;
  const listen = recorder({
    onState(state) {
      mic.setAttribute("aria-pressed", state === "listening");
      mic.setAttribute("aria-label", state === "listening" ? "Stop and send" : "Ask by voice");
      say(
        state === "listening"
          ? "Listening. Press the microphone again to stop."
          : state === "writing"
            ? "Writing down what you said"
            : "Ask a question",
      );
    },
    onText: (text) => ask(text),
    onError: say,
  });
  mic.addEventListener("click", listen);
}

// ---------------------------------------------------------------- the page opens with a real answer
const asSource = ({ cid, meaning, keywords }) => {
  const doc = documents.find((d) => d.chunks.some((c) => c.id === cid));
  const chunk = doc.chunks.find((c) => c.id === cid);
  return { cid, docId: doc.id, docTitle: doc.title, heading: chunk.heading, text: chunk.text, meaning, keywords };
};
const opening = { ...example, sources: example.sources.map(asSource) };
put(example.question, answer(opening)).classList.add("example");
lastQuestion = example.question;
offer(offers.first);
if (matchMedia("(min-width: 900px)").matches) showSource(opening.sources[example.shows || 0], log.querySelector(".cite"));
