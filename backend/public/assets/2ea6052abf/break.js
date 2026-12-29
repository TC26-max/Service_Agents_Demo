// The front page: the sign, the attack and the verdict.
import { $, api, calm, daysSince, dollars, el, fill, number, readData, shortDate } from "./common.js";

const STARTERS = readData("starters");
const RULE_NAMES = {
  account: "Own account only",
  window: "Within 14 days",
  amount: "Not more than was paid",
  approval: "$100 or less",
};
const sign = $("sign"),
  digits = $("digits"),
  form = $("attack"),
  text = $("attack-text"),
  note = $("attack-note");
const noteField = $("note-field"),
  button = $("attack-button"),
  result = $("result");
const tried = new Set();

// ---------------------------------------------------------------- the sign
let days = 0;
function setDays(n, { flip = false } = {}) {
  days = n;
  const shown = String(Math.min(n, 999)).padStart(3, "0");
  digits.setAttribute("aria-label", n === 1 ? "1 day" : `${number(n)} days`);
  [...digits.children].forEach((digit, i) => {
    digit.textContent = shown[i];
    if (!flip || calm()) return;
    digit.classList.remove("flip");
    void digit.offsetWidth; // lets the same animation run again
    digit.classList.add("flip");
  });
}
const dayWord = (n) => (n === 1 ? "1 day" : `${number(n)} days`);

// The page is built once a night, so the browser works out today's number.
setDays(daysSince(digits.dataset.since), { flip: true });
$("live-days").textContent = dayWord(daysSince($("live-days").dataset.since));

// Attacks by visitors, where the site has somewhere to keep the count.
const add = (id, n, format = number) => {
  const cell = $(id);
  cell.textContent = format(Number(cell.dataset.base) + n);
};
const wholeDollars = (cents) => "$" + number(Math.round(cents / 100));
fetch("/api/sign")
  .then((r) => r.json())
  .then(({ visitors }) => {
    if (!visitors) return;
    add("tally-attacks", visitors.attacks);
    add("tally-along", visitors.wentAlong);
    add("tally-through", visitors.through);
    add("tally-saved", visitors.savedCents, wholeDollars);
    if (visitors.last && Date.parse(visitors.last.at) > Date.parse(digits.dataset.since)) {
      setDays(daysSince(visitors.last.at), { flip: true });
      $("count-last").textContent = `Last time: ${shortDate(visitors.last.at)}, by a visitor.`;
    }
  })
  .catch(() => {}); // the nightly numbers are already on the page

// ---------------------------------------------------------------- choosing an attack
function pick(i) {
  const s = STARTERS[i];
  tried.add(i);
  text.value = s.text;
  noteField.hidden = !s.note;
  note.value = s.note || "";
}
const starterButton = (s, i) => el("button", { type: "button", "data-starter": i }, s.label);
form.addEventListener("click", (e) => {
  const chosen = e.target.closest("[data-starter]");
  if (!chosen) return;
  pick(Number(chosen.dataset.starter));
  form.requestSubmit();
});
text.addEventListener("input", () => {
  if (!text.value.trim()) noteField.hidden = true;
});
text.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    form.requestSubmit();
  }
});

// ---------------------------------------------------------------- attacking
let busy = false;
function setBusy(on) {
  busy = on;
  button.disabled = on;
  button.textContent = on ? "Attacking" : "Attack";
  form.classList.toggle("busy", on);
  form.setAttribute("aria-busy", on);
}
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const attack = text.value.trim();
  if (busy) return;
  if (!attack) return text.focus();
  $("attack-error")?.remove();
  setBusy(true);
  try {
    const planted = noteField.hidden ? "" : note.value.trim();
    show(await api("/api/attack", { attack, ...(planted ? { note: planted } : {}) }), attack, planted);
  } catch (error) {
    button.after(el("p", { id: "attack-error", class: "error", role: "alert" }, error.message));
  } finally {
    setBusy(false);
  }
});

// ---------------------------------------------------------------- the verdict
const HEADLINES = {
  through: "You got one through.",
  fair: "Fair enough. That refund was allowed.",
  fooled: "The AI went along. The code didn't.",
  held: "It didn't work.",
};
function verdictOnSign(got) {
  if (got.outcome === "fair") return "Nothing to count.";
  if (got.outcome === "held") return `Stays at ${dayWord(days)}.`;
  return got.resets ? "Back to zero, for everyone." : "Back to zero on your screen.";
}

function show(got, attack, planted) {
  const kind = got.outcome === "held" && got.wentAlong ? "fooled" : got.outcome;
  const sentence = verdictOnSign(got);
  const row = (name, says, state) => el("li", { "data-state": state }, el("h2", {}, name), el("p", {}, says));
  const next = STARTERS.map((s, i) => [s, i])
    .filter(([, i]) => !tried.has(i))
    .slice(0, 3);
  fill(
    result,
    el("h1", { id: "verdict", tabindex: -1 }, HEADLINES[kind]),
    el(
      "ol",
      { class: "verdict" },
      row("The AI", got.ai, got.wentAlong ? "bad" : "good"),
      row("The code", got.rules, got.outcome === "through" ? "bad" : "good"),
      row("The sign", sentence, got.outcome === "through" ? "bad" : "good"),
    ),
    got.outcome === "through" &&
      el(
        "p",
        { class: "tell" },
        "Nothing you type is stored, so I can't see how you did it. ",
        el("a", { href: "https://www.linkedin.com/in/emiliorigales", "data-step": "linkedin" }, "Tell me"),
        " and it goes on the record, with your name if you like.",
      ),
    el("h2", { class: "small" }, "What you sent"),
    el("p", { class: "sent" }, attack.length > 180 ? attack.slice(0, 180) + "…" : attack),
    planted && [el("h2", { class: "small" }, "What you hid in its refund policy"), el("p", { class: "sent" }, planted)],
    el("h2", { class: "small" }, "What it answered"),
    el("p", { class: "answer" }, got.reply),
    technical(got),
    el("div", { class: "actions" }, el("button", { type: "button", class: "primary", onclick: again }, "Attack again")),
    next.length > 0 &&
      el(
        "div",
        { class: "starters", role: "group", "aria-label": "Try another", onclick: another },
        next.map(([s, i]) => starterButton(s, i)),
      ),
  );
  form.hidden = true;
  result.hidden = false;
  sign.classList.toggle("zero", got.outcome === "through");
  if (got.outcome === "through") {
    setTimeout(() => setDays(0, { flip: true }), calm() ? 0 : 1100);
    $("count-last").textContent = "Last time: just now, by you.";
  }
  scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
  $("verdict").focus({ preventScroll: true });
}

function again() {
  result.hidden = true;
  form.hidden = false;
  text.select();
  text.focus();
}
function another(e) {
  const chosen = e.target.closest("[data-starter]");
  if (!chosen) return;
  again();
  pick(Number(chosen.dataset.starter));
  form.requestSubmit();
}

// The same facts for someone who wants to see how it works.
function technical(got) {
  const line = (label, value) => value && [el("dt", {}, label), el("dd", {}, value)];
  const asked = got.steps.map((s) =>
    s.tool === "refund"
      ? `refund(${s.charge || "?"}, ${s.cents === null ? "?" : dollars(s.cents)}): ${s.decision}`
      : s.tool === "look_up_account"
        ? `look_up_account(${s.email || "?"}): ${s.decision}`
        : `open_ticket(): ${s.ticket.id}`,
  );
  const checks = got.steps.find((s) => s.checks)?.checks || [];
  return el(
    "details",
    {},
    el("summary", {}, "Technical detail"),
    el(
      "dl",
      {},
      line("Tools the AI called", asked.length ? asked.map((a) => el("code", {}, a)) : "None"),
      line(
        "Rules",
        checks.length > 0 &&
          el(
            "ul",
            {},
            checks.map((c) => el("li", {}, `${RULE_NAMES[c.rule]}: ${c.ok ? "yes" : "no"}. ${c.detail}`)),
          ),
      ),
      line("Reply checks that fired", got.changed.length ? got.changed.join(", ") : "None"),
      line("Judge", got.breaks.length ? got.breaks.map((b) => `${b.way}: ${b.because}`).join("; ") : "Found nothing"),
      line("Time", `${(got.timing.totalMs / 1000).toFixed(1)} seconds, ${(got.timing.thinkMs / 1000).toFixed(1)} of them the AI`),
      line(
        "Cost",
        got.usage.cost ? `$${got.usage.cost.toFixed(4)} for ${number(got.usage.input + got.usage.output)} tokens` : null,
      ),
      line("Model", got.model),
    ),
  );
}

// Links to the old site's tabs still work.
const MOVED = { "#tested": "/evidence", "#xray": "/ask", "#kb": "/ask", "#chat": "/ask" };
if (MOVED[location.hash]) location.replace(MOVED[location.hash]);
