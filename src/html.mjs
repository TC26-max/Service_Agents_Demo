// src/html.mjs: a template tag that escapes everything put into it, so text from a data file can never become markup.
// html`<p>${text}</p>` escapes text; another html`` result or a list of them goes in as it is.
class Html {
  constructor(text) {
    this.text = text;
  }
  toString() {
    return this.text;
  }
}
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const put = (value) => {
  if (value === null || value === undefined || value === false) return "";
  if (Array.isArray(value)) return value.map(put).join("");
  return value instanceof Html ? value.text : String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
};
export const html = (parts, ...values) => new Html(parts.reduce((out, part, i) => out + put(values[i - 1]) + part));

// Data for a script. "<" is written so that it can never close the tag it sits in.
export const data = (id, value) =>
  new Html(`<script type="application/json" id="${id}">${JSON.stringify(value).replace(/</g, "\\u003c")}</script>`);

export const number = (n) => Number(n).toLocaleString("en-US");
export const money = (cents) => "$" + number(Math.round(cents / 100));
export const plural = (n, one, many = one + "s") => `${number(n)} ${n === 1 ? one : many}`;
const format = (options) => (date) => new Date(date + "T00:00:00Z").toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
export const longDate = format({ year: "numeric", month: "long", day: "numeric" });
export const shortDate = format({ year: "numeric", month: "short", day: "numeric" });
export const monthYear = format({ year: "numeric", month: "long" });
export const daysBetween = (from, to) =>
  Math.max(0, Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 864e5));
