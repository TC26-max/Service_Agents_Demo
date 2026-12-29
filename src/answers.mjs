// src/answers.mjs: the part of the Evidence page about answer quality, from eval/results.json. Nothing shows until there
// are results.
import { html, longDate, number } from "./html.mjs";

const share = (part, whole) => `${Math.round((part / whole) * 100)}%`;

export function answersSection({ results, site }) {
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
</section>`;
}
