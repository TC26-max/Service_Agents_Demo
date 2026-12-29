// src/pages/security.mjs: what could go wrong, what stops it, and how that lines up with the lists security teams use.
import { html, longDate } from "../html.mjs";
import { layout } from "../layout.mjs";

const table = (caption, heads, rows) => html`<div class="table wordy"><table>
<caption class="hidden">${caption}</caption>
<thead><tr>${heads.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead>
<tbody>${rows.map(
  (
    cells,
  ) => html`<tr>${cells.map((c, i) => (i === 0 ? html`<th scope="row">${c}</th>` : html`<td data-label="${heads[i]}">${c}</td>`))}</tr>
`,
)}</tbody></table></div>`;

export function securityPage(ctx) {
  const { site, security: s, headers } = ctx;
  return layout({
    ...ctx,
    path: "/security",
    title: "Security: what could go wrong with Nimbus, and what stops it",
    description:
      "Threat model, live security headers, the OWASP Top 10 for LLM Applications 2026, MITRE ATLAS and CIS Controls v8.1, and how to report a problem.",
    body: html`<main id="main" class="page">
<header class="page-head">
<h1>Security</h1>
<p class="big">${s.summary}</p>
<nav aria-label="On this page"><ul><li><a href="#threats">What could go wrong</a></li><li><a href="#owasp">OWASP for LLMs</a></li><li><a href="#agentic">OWASP for agents</a></li><li><a href="#atlas">MITRE ATLAS</a></li><li><a href="#cis">CIS Controls</a></li><li><a href="#headers">Headers</a></li><li><a href="#report">Report a problem</a></li></ul></nav>
</header>

<section class="band" id="threats" aria-labelledby="threats-title">
<h2 id="threats-title">What could go wrong, and what stops it</h2>
${table(
  "Threat model",
  ["What's at stake", "What could happen", "What stops it"],
  s.assets.map((a) => [a.name, a.risk, a.controls]),
)}
<p>${s.boundary}</p>
</section>

<section class="band" id="owasp" aria-labelledby="owasp-title">
<h2 id="owasp-title">OWASP Top 10 for LLM Applications 2026</h2>
${table(
  "The ten risks, how each is handled and where it is tested",
  ["Risk", "Where it stands", "How", "Tested by"],
  s.owasp.map((o) => [`${o.id.split(":")[0]} ${o.name}`, o.status, o.how, o.tested]),
)}
</section>

<section class="band" id="agentic" aria-labelledby="agentic-title">
<h2 id="agentic-title">OWASP Top 10 for Agentic Applications 2026</h2>
<p>A second list, for AI that can act and not only talk.</p>
${table(
  "The ten risks of agents, how each is handled and where it is tested",
  ["Risk", "Where it stands", "How", "Tested by"],
  s.agentic.map((o) => [`${o.id} ${o.name}`, o.status, o.how, o.tested]),
)}
</section>

<section class="band" id="atlas" aria-labelledby="atlas-title">
<h2 id="atlas-title">MITRE ATLAS techniques it's tested against</h2>
${table(
  "Attack techniques",
  ["Technique", "Name", "Where it's tested"],
  s.atlas.map((a) => [a.id, a.name, a.where]),
)}
</section>

<section class="band" id="cis" aria-labelledby="cis-title">
<h2 id="cis-title">CIS Critical Security Controls v8.1</h2>
<details><summary>All 18, read for a small site with no accounts</summary>
${table(
  "CIS Controls",
  ["Control", "In place?", "How"],
  s.cis.map((c) => [`${c.n}. ${c.name}`, c.status, c.how]),
)}
</details>
</section>

<section class="band" id="headers" aria-labelledby="headers-title">
<h2 id="headers-title">Headers on every page</h2>
<p>This table is made from the same settings the site is deployed with.</p>
${table(
  "Response headers",
  ["Header", "Value"],
  headers.map((h) => [h.key, html`<code>${h.value}</code>`]),
)}
</section>

<section class="band" id="report" aria-labelledby="report-title">
<h2 id="report-title">Report a problem</h2>
<p>Attack the agent on the <a href="/">front page</a> as much as you like. If something gets through, or you find a hole in the site itself, <a href="${site.linkedin}" data-step="linkedin">message me on LinkedIn</a> or <a href="${site.repo}/security/advisories/new">open a private report on GitHub</a>. It goes on the record, with your name if you want it there.</p>
<p>Please don't flood the site with traffic, and don't type real personal or payment details. The full policy is in <a href="${site.repo}/blob/main/SECURITY.md">SECURITY.md</a>.</p>
</section>

<section class="band" id="sources" aria-labelledby="sources-title">
<h2 id="sources-title">Sources</h2>
<ul class="plain">${s.sources.map((x) => html`<li><a href="${x.url}">${x.name}</a></li>`)}</ul>
<p class="quiet">Checked in November 2026. This page was last changed on ${longDate(s.updated)}.</p>
</section>
</main>`,
  });
}
