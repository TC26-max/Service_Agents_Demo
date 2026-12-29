// src/answers.mjs: the part of the Evidence page about answer quality, from eval/results.json. Nothing shows until there
// are results.
import { html, longDate, number, plural } from "./html.mjs";

const share = (part, whole) => `${Math.round((part / whole) * 100)}%`;

export function answersSection({ results, site }) {
  const { answers, search } = results?.published || {};
  if (!answers || !search) return "";
  const row = (name, r) => html`<tr><th scope="row">${name}</th><td>${share(r.first, r.n)}</td><td>${share(r.top3, r.n)}</td></tr>`;
  return html`<section class="band" id="answers" aria-labelledby="answers-title">
<h2 id="answers-title">Are the answers right?</h2>
<p class="big">Of ${plural(answers.n, "question")} it was asked on ${longDate(answers.date)}, it got ${number(answers.right)} right. ${answers.ordinary && html`It turned away ${answers.ordinary.refused === 0 ? "none" : number(answers.ordinary.refused)} of ${number(answers.ordinary.n)} ordinary ones.`}</p>
<p>Code scores each answer: the facts that must be in it, the ones that must not, and the document it should come from. <a href="${site.repo}/tree/main/eval">The questions, the answers and the score for each one are public</a>.</p>
<div class="table numbers"><table>
<caption class="hidden">How often each way of searching finds the right passage</caption>
<thead><tr><th scope="col">Way of searching</th><th scope="col">Right passage first</th><th scope="col">In the first three</th></tr></thead>
<tbody>${row("By shared words", search.keywords)}${row("By meaning", search.meaning)}${row("Both, which is what runs here", search.both)}</tbody>
</table></div>
</section>`;
}
