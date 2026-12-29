// src/pages/missing.mjs: the page for an address that doesn't exist. Scanners looking for a way in get it too.
import { html } from "../html.mjs";
import { layout } from "../layout.mjs";

export const missingPage = (ctx) =>
  layout({
    ...ctx,
    path: "/404",
    title: "Nothing here",
    description: "There is no page at this address.",
    body: html`<main id="main" class="page">
<header class="page-head">
<h1>Nothing here</h1>
<p class="big">There's no page at this address. You can <a href="/">try to break the AI</a>, <a href="/ask">ask it something</a> or <a href="/evidence">read the record</a>.</p>
</header>
</main>`,
  });
