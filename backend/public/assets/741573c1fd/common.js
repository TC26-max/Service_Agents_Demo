// The small pieces both pages use. Text from the server is only ever set as text, never as HTML.
export const $ = (id) => document.getElementById(id);
export const readData = (id) => JSON.parse($(id).textContent);
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const number = (n) => Number(n).toLocaleString("en-US");
export const dollars = (cents) => "$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 });

// Lists can be nested, and anything empty is left out.
const real = (children) => children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== "");
export const fill = (node, ...children) => node.replaceChildren(...real(children));

// el("p", { class: "quiet" }, "text", otherElement)
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || (value === false && !name.startsWith("aria-"))) continue;
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true && !name.startsWith("aria-") ? "" : value);
  }
  node.append(...real(children));
  return node;
}

// Every failure comes back as a sentence that can be shown as it is.
export async function api(path, body, headers = {}) {
  let r;
  try {
    r = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(40000),
    });
  } catch (e) {
    const late = e.name === "TimeoutError";
    throw new Error(
      late
        ? "That took too long, so it was stopped. Try again."
        : "Your device couldn't reach the site. Check the connection and try again.",
      { cause: e },
    );
  }
  const got = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(got.message || "That didn't work. Try again in a moment.");
  return got;
}

export const DAY = 864e5;
export const daysSince = (date) => Math.max(0, Math.floor(Date.now() / DAY) - Math.floor(Date.parse(date) / DAY));
const inWords = (month) => (date) =>
  new Date(date).toLocaleDateString("en-US", { year: "numeric", month, day: "numeric", timeZone: "UTC" });
export const longDate = inWords("long"),
  shortDate = inWords("short");

// Counts a click through to the author's links. The name of the link is all that is sent.
document.addEventListener("click", (e) => {
  const link = e.target.closest?.("[data-step]");
  if (link)
    navigator.sendBeacon?.("/api/sign", new Blob([JSON.stringify({ step: link.dataset.step })], { type: "application/json" }));
});
