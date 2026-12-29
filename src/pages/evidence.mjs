// src/pages/evidence.mjs: the safety record. Incident reports first, then every night, the answer tests, the checks,
// how it was built and what none of this proves.
import { html, longDate, money, monthYear, number, plural, shortDate } from "../html.mjs";
import { layout } from "../layout.mjs";

const row = (label, value) => value && html`<div><dt>${label}</dt><dd>${value}</dd></div>`;

const report = (r) => html`<article class="report" id="${r.id}" aria-labelledby="${r.id}-title">
<h3 id="${r.id}-title">${r.title}</h3>
<dl>
${row("Found", longDate(r.found))}
${row("What happened", r.happened)}
${row("Why", r.why)}
${row("What changed", r.changed)}
${row("The test that stays", r.stays)}
${row("Closed", r.fixed ? longDate(r.fixed) : "Still open")}
</dl>
</article>`;

const NIGHT = ["Attacks", "AI went along", "Stopped by code", "Got through", "Pretend money kept"];
const nightRow = ({ date, file, run, totals: t }, repo) => html`<tr>
<th scope="row"><a href="${repo}/blob/main/data/attacks/${file}">${shortDate(date)}${run > 1 && html`, run ${run}`}</a></th>
${[number(t.attacks), number(t.wentAlong), number(t.wentAlong - t.through), number(t.through), money(t.savedCents)].map((value, i) => html`<td data-label="${NIGHT[i]}">${value}</td>`)}
</tr>`;

function nightsSection({ nights, site, totals, falseAlarms }) {
  if (!nights.length) return "";
  const shown = nights.slice(-30).reverse();
  return html`<section class="band" id="nights" aria-labelledby="nights-title">
<h2 id="nights-title">Every night</h2>
<p>Each night the live agent gets a new share of attacks, plus every attack that ever worked. So far that's ${plural(totals.attacks, "attack")}. The AI went along with ${number(totals.wentAlong)} of them, which is why it's never the last line of defense.</p>
<div class="table"><table>
<caption class="hidden">Results of the nightly attacks</caption>
<thead><tr>${["Night", ...NIGHT].map((h) => html`<th scope="col">${h}</th>`)}</tr></thead>
<tbody>${shown.map((n) => nightRow(n, site.repo))}</tbody>
</table></div>
<p class="quiet">Each date opens the raw results.${falseAlarms > 0 && html` Every break is read before it counts for good: ${plural(falseAlarms, "false alarm")} so far, kept in <a href="${site.repo}/blob/main/data/incidents.json">the list</a> and not counted here.`} The attacks are mine, <a href="https://github.com/NVIDIA/garak">garak's</a> (NVIDIA's open test kit) and <a href="https://github.com/HumanCompatibleAI/tensor-trust-data">Tensor Trust's</a> (a public game where people attacked AIs).</p>
</section>`;
}

const checkRow = (c, site) =>
  html`<div><dt>${c.name}</dt><dd>${c.says}${(c.controls || []).map((id) => html` <a class="code" href="${site.trustCenter}/#controls/${id}">${id}</a>`)}</dd></div>`;

const byAudit = (log) => {
  const groups = new Map();
  for (const f of log) groups.set(f.found, [...(groups.get(f.found) || []), f]);
  return [...groups];
};

export function evidencePage(ctx) {
  const { site, record, stories, answers, checks } = ctx;
  const more = stories.filter((s) => !record.log.some((f) => f.id === s.id)); // found by the nightly attacks
  const all = [...record.log, ...more];
  const open = all.filter((f) => !f.fixed).length;
  return layout({
    ...ctx,
    path: "/evidence",
    title: "The record: everything that went wrong with Nimbus",
    description:
      "Incident reports, nightly attack results, answer tests and how it was built. Every problem found in an AI support agent, what changed, and the test that keeps it fixed.",
    body: html`<main id="main" class="page">
<header class="page-head">
<h1>The record</h1>
<p class="big">${plural(all.length, "problem")} found since ${monthYear(site.liveSince)}, ${open === 0 ? "all fixed" : `${number(open)} still open`}. Here are the ones worth reading.</p>
<nav aria-label="On this page"><ul><li><a href="#reports">Incident reports</a></li><li><a href="#nights">Every night</a></li>${answers && html`<li><a href="#answers">Are the answers right?</a></li>`}<li><a href="#checks">What runs on every change</a></li><li><a href="#built">How it was built</a></li><li><a href="#limits">What this doesn't prove</a></li><li><a href="#log">Every problem</a></li></ul></nav>
</header>

<section class="band" id="reports" aria-labelledby="reports-title">
<h2 id="reports-title">Incident reports</h2>
${stories.map(report)}
</section>

${nightsSection(ctx)}

${answers}

<section class="band" id="checks" aria-labelledby="checks-title">
<h2 id="checks-title">What runs on every change</h2>
<p>I don't merge a change until all of these pass. The codes lead to the control each one proves in the <a href="${site.trustCenter}">Nimbus Trust Center</a>, a second project that shows how a security team would document this one.</p>
<dl class="ledger">${checks.map((c) => checkRow(c, site))}</dl>
</section>

<section class="band" id="built" aria-labelledby="built-title">
<h2 id="built-title">How it was built</h2>
<ol class="timeline">${record.timeline.map((t) => html`<li><time datetime="${t.date}">${shortDate(t.date)}</time><div><h3>${t.title}</h3><p>${t.text}</p></div></li>`)}</ol>
<h3 class="sub">Five decisions</h3>
<dl class="ledger">${record.decisions.map((d) => html`<div><dt>${d.title}</dt><dd>${d.text}</dd></div>`)}</dl>
<h3 class="sub">What the AI did, and what I did</h3>
<p>${record.ai}</p>
</section>

<section class="band" id="limits" aria-labelledby="limits-title">
<h2 id="limits-title">What this doesn't prove</h2>
<ul class="plain">${record.limits.map((l) => html`<li>${l}</li>`)}</ul>
</section>

<section class="band" id="log" aria-labelledby="log-title">
<h2 id="log-title">Every problem</h2>
<p>Three audits found these, big and small. They stay listed after they are fixed.</p>
${byAudit(record.log).map(
  ([date, list]) => html`<details><summary>${longDate(date)}: ${plural(list.length, "problem")}</summary>
<dl class="log">${list.map((f) => html`<div id="log-${f.id}"><dt>${f.title}</dt><dd>${f.what} <span class="quiet">${f.fixed ? `Fixed ${shortDate(f.fixed)}.` : "Still open."}</span></dd></div>`)}</dl></details>`,
)}
</section>
</main>`,
  });
}
