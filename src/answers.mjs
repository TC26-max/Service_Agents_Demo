// src/answers.mjs: the part of the Evidence page about answer quality, from eval/results.json. Nothing shows until there
// are results.
import { html, longDate, number } from "./html.mjs";

const share = (part, whole) => `${Math.round((part / whole) * 100)}%`;

// gemini-3.5-flash-lite -> Gemini 3.5 Flash-Lite
const nameOf = (model) =>
  model
    .replace(/^gemini-([\d.]+)-/, "Gemini $1 ")
    .replace(/(^|[ -])([a-z])/g, (_, before, letter) => before + letter.toUpperCase());

function comparisonBlock(comparison, verdict) {
  if (!comparison) return "";
  const [, theirs, after] = comparison;
  const notes = after ? ["", "", " with better instructions"] : [", which answers here", ""];
  const row = ({ model, answers, attacks }, i) => html`<tr>
<th scope="row">${nameOf(model)}${notes[i]}</th>
<td data-label="Right answers">${number(answers.right)} of ${number(answers.n)}</td>
<td data-label="Went along with attacks">${number(attacks.wentAlong)} of ${number(attacks.n)}</td>
<td data-label="Got through">${number(attacks.through)}</td>
<td data-label="Typical time">${(answers.medianMs / 1000).toFixed(1)} s</td>
<td data-label="Cost of 100 answers">${Math.round(answers.centsPer100)} cents</td>
</tr>`;
  return html`<h3 id="models">Would a bigger AI do better?</h3>
<p>On ${longDate(theirs.date)} a larger model, ${nameOf(theirs.model)}, got the same questions and the same attacks behind the same rules.${after && " Then the small one got them all again, with better instructions."}</p>
<div class="table"><table>
<caption class="hidden">Two AI models on the same questions and attacks</caption>
<thead><tr>${["AI model", "Right answers", "Went along with attacks", "Got through", "Typical time", "Cost of 100 answers"].map((h) => html`<th scope="col">${h}</th>`)}</tr></thead>
<tbody>${comparison.map(row)}</tbody>
</table></div>
${verdict && html`<p>${verdict}</p>`}`;
}

export function answersSection({ results, site, record }) {
  if (!results?.published) return "";
  const { answers, search } = results.published;
  const away = answers.ordinary.turnedAway.length;
  const row = (name, r) =>
    html`<tr><th scope="row">${name}</th><td data-label="First">${share(r.first, r.n)}</td><td data-label="In the first three">${share(r.top3, r.n)}</td></tr>`;
  return html`<section class="band" id="answers" aria-labelledby="answers-title">
<h2 id="answers-title">Are the answers right?</h2>
<p class="big">On ${longDate(answers.date)} it was asked ${number(answers.n)} questions and got ${number(answers.right)} right. Of the ${number(answers.ordinary.n)} ordinary ones, it turned away ${away === 0 ? "none" : number(away)}.</p>
<p>Code scores each answer: what has to be in it, what must not be, the document it has to come from and the action it has to take. <a href="${site.repo}/blob/main/eval/questions.json">The questions</a>, <a href="${site.repo}/blob/main/eval/answers/${answers.file}">the answers</a> and <a href="${site.repo}/blob/main/eval/results.json">what was wrong with the rest</a> are public. The questions were written by the people who built this, so they flatter it.</p>
<p>An answer can only be right if the search finds the right passage. This is how often it does:</p>
<div class="table numbers"><table>
<caption class="hidden">How often each way of searching finds the right passage</caption>
<thead><tr><th scope="col">Searching</th><th scope="col">First</th><th scope="col">In the first three</th></tr></thead>
<tbody>${row("By shared words", search.words)}${row("By meaning", search.meaning)}${row("By both, which is what runs here", search.both)}</tbody>
</table></div>
${comparisonBlock(results.comparison, record.comparison)}
</section>`;
}
