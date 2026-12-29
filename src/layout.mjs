// src/layout.mjs: what every page shares: the head, the bar at the top and the footer.
import { html, monthYear } from "./html.mjs";

const NAV = [
  ["/", "Break it"],
  ["/ask", "Ask"],
  ["/evidence", "Evidence"],
];

export function layout({ site, assets, path, title, description, scripts = [], body, footer = true, bodyClass = "" }) {
  const address = site.url + (path === "/" ? "/" : path);
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${address}">
<meta name="author" content="${site.author}">
<meta name="theme-color" content="#000000">
<meta property="og:type" content="website">
<meta property="og:url" content="${address}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${site.url}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="627">
<meta property="og:image:alt" content="A yellow safety sign: days since an attack got through, with question marks for the number.">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32">
<link rel="preload" href="/fonts/archivo-6.0.1.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/overpass-6.0.1.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${assets}/site.css">
${scripts.map(
  (s) => html`<script type="module" src="${assets}/${s}"></script>
`,
)}<script defer src="/_vercel/insights/script.js"></script>
</head>
<body${bodyClass && html` class="${bodyClass}"`}>
<a class="skip" href="#main">Skip to the content</a>
<header class="bar">
<a class="wordmark" href="/">Nimbus</a>
<nav aria-label="Site"><ul>${NAV.map(([href, label]) => html`<li><a href="${href}"${href === path ? html` aria-current="page"` : ""}>${label}</a></li>`)}</ul></nav>
<p class="maker"><span>Built by <b>${site.author}</b></span> <a href="${site.linkedin}" data-step="linkedin">LinkedIn</a> <a href="${site.repo}" data-step="github">GitHub</a></p>
</header>
${body}
${
  footer &&
  html`<footer class="foot">
<p><b>Nimbus is a made-up company.</b> The accounts and the money are pretend, and nothing you type is stored. Your words go to Google Gemini to write the answer, so leave out anything personal.</p>
<p>Built by ${site.author}, live since ${monthYear(site.liveSince)}. <a href="${site.linkedin}" data-step="linkedin">LinkedIn</a> <a href="${site.repo}" data-step="github">GitHub</a> <a href="${site.trustCenter}">Nimbus Trust Center</a> <a href="/security">Security</a></p>
<p class="quiet">Version ${site.version}</p>
</footer>`
}
</body>
</html>
`;
}
