# Grounded: Provable RAG, AI assistants that cite their sources

_Live since June 30, 2026 at **https://nimbus-ai-demos.vercel.app** · v3.5.0 · Built for demonstration and portfolio purposes by [Emilio Rigales](https://www.linkedin.com/in/emiliorigales)_

[![test](https://github.com/TC26-max/Service_Agents_Demo/actions/workflows/test.yml/badge.svg)](https://github.com/TC26-max/Service_Agents_Demo/actions/workflows/test.yml) [![ui-budget](https://github.com/TC26-max/Service_Agents_Demo/actions/workflows/ui-budget.yml/badge.svg)](https://github.com/TC26-max/Service_Agents_Demo/actions/workflows/ui-budget.yml) [![depwatch](https://github.com/TC26-max/Service_Agents_Demo/actions/workflows/depwatch.yml/badge.svg)](https://github.com/TC26-max/Service_Agents_Demo/actions/workflows/depwatch.yml)

**Grounded** is the demo site; **Nimbus** is the fictional SaaS company its two assistants serve. Built AI-assisted; every behavior specified, tested against a gold set, red-teamed, and explainable. The **Tested** tab on the site lists what broke and how each item is guarded.

## What it is

Two production-style assistants on one page: a **customer-support agent** (escalation-aware, identity-gated, question versus request routing, illustrative NIM-##### ticket cards) and a **sales assistant** (qualifies the visitor, recommends a plan, captures a demo request). Every knowledge answer is retrieved from a 36-passage knowledge base and cited (hand-offs and refusals carry their own badges instead); citation chips open the source with the passage highlighted; the knowledge base is browsable and editable on the page, and edits change the answers for that session, including on the deployed backend.

**Provable RAG** means the retrieval is not a black box. Hybrid search (semantic embeddings plus keyword tf-idf, merged with reciprocal rank fusion) powers every answer, and the **Retrieval X-ray** tab runs the ranking layer alone: type a query, see all 36 passages scored, no generation involved. The same retriever module runs in the page and on the server.

## What is true, precisely

- **Cited answers.** Knowledge answers carry [S#] citations to clickable sources. Escalations, refusals and hand-offs are deliberately uncited and carry their own badges (Handed off, Not in knowledge base, Action claim).
- **Honest hand-offs.** The assistants cannot perform actions. A request for a human, a refund beyond policy, or a security concern produces a warm acknowledgment plus a server-issued illustrative ticket ID; a claim guard flags any reply that pretends an action happened.
- **Identity check.** The support bot asks for the email on file and workspace URL before account specifics. It is illustrative and low-assurance by design; the demo values are shown on screen.
- **Retrieval numbers.** Keyword-path recall on the in-sample-adjacent gold set is stamped into the Tested tab at build time from the shipped retriever; the search the site really uses, meaning and keywords together, put the right passage in the top three for all 36 questions when measured on the live site on Dec 28, 2026 (`eval/live-search-2026-12-28.json`).
- **Guard layer.** The prompts state the rules, and deterministic code enforces them: invisible characters are stripped from visitor text, earlier answers must carry the server's signature, passages are fenced, and every reply passes output rules before it is final (no requests for card numbers or codes, no contact details that are not in the original knowledge base, no recital of the prompts, no stretched discounts). The badge under an answer says which rule changed it. The prompts themselves are public and linked from the page.
- **Retrieval you can watch.** The Retrieval X-ray lays the 36 passages out as a field that reorders on every query, with semantic and keyword evidence drawn as two rings and the top 3 taking their seats; an embedding map places the question among the passages (a 2D projection of the real vectors, labelled with how much of the spread it keeps); a latency HUD reports embed, rank and generate times. A citation previews its passage on hover and opens the knowledge base as a handbook at that page.
- **Motion with a budget.** Motion appears only where retrieval happens, and one switch controls it: it follows the system's reduced-motion setting until the visitor uses the toggle on the intro or in the header. Every animation, its trigger and what it does under reduced motion is listed in `MOTION.md`. The first load stays under 100 KB compressed, fonts are self-hosted subsets, and there is no animation library.
- **A public Red Team Arena.** The Arena tab lets anyone attack a sandboxed copy of the support assistant across five levels, each tied to a risk in the OWASP Top 10 for LLM Applications 2026 (direct injection, a poisoned passage, hidden context, cost, rendered output). Code judges every attempt twice, on the model's raw reply and on what the gates let through, so the scoreboard shows how often the model was fooled and how often a gate caught it. It keeps counts only, has its own allowance and kill switch, and runs on a cheaper model. A win is a finding.
- **Security, written down.** `/security.html` has the threat model, the response headers (read from the same configuration the platform uses), and the OWASP 2026, MITRE ATLAS and CIS Controls v8.1 mappings. A daily workflow checks every dependency and workflow action against OSV, CVE records, CISA's known-exploited catalog and FIRST EPSS; workflow actions are pinned to commits; scanner paths land in a honeypot; an optional Project Honey Pot lookup tightens limits for listed abusers.
- **Faithfulness verification** exists behind `FAITHFULNESS=1` and is off in the public deployment to keep it free.
- **Fair use.** 20 chat messages per 5 minutes and 120 per day per visitor, voice 10 per 5 minutes, per warm instance, counting accepted requests only; a request carries at most 12 turns and 12,000 characters. Not authentication, not a security boundary; it bounds cost. A Vercel WAF rule in front of it is recommended (see `DEPLOY-GUIDE.md`).
- **Privacy.** Questions and voice clips are sent to Google Gemini to write the answer; the page says so under the composer, and the sales assistant suggests example contact details instead of real ones.

## How it is built

- `src/index.template.html` plus `kb.json`, `backend/personas/personas.json`, `backend/lib/retrieval.mjs`, `version.json`, `findings.json` and `eval/results.json` are the single sources. `node build.mjs` assembles `backend/public/index.html`, `backend/vercel.json` (with a Content-Security-Policy that pins the SHA-256 of each inline script) and `FIXES-APPLIED-<date>.md`. The build is deterministic.
- `backend/api/chat.js`: hybrid retrieval, citation-grounded generation, SSE streaming with a JSON fallback, capped and labelled visitor edits, role-whitelisted messages, server-issued ticket IDs, fixed error copy. `backend/api/transcribe.js`: speech-to-text behind a short-lived page token. `backend/api/health.js`: health probe that drives the status pill, with a cached model canary at `?deep=1`. `backend/lib/guard.mjs`: the guard layer. `backend/api/csp-report.js`: counts-only CSP violation reports.
- Visual layer (v3.3): two self-hosted font subsets (`backend/public/fonts/`, rebuilt by `tools/fonts.py`), an inline SVG icon set, Canvas 2D for the intro's X-ray lens, one WebGL1 shader for the glass mark on desktops, CSS 3D for the handbook, and the Web Animations API for the rest. The embedding map comes from `backend/lib/project.mjs` (PCA of the passage vectors, cached per warm instance); every chat and retrieve response carries a `timing` block for the HUD. The Tested tab's replay cards are built from `redteam-replays.json`.
- Provider-flexible by environment variable (currently Google Gemini: `gemini-embedding-001` and `gemini-3.5-flash-lite`).
- Vercel Root Directory is `backend/`, and only `backend/public/` is served as static files: server code, prompts and the knowledge base are bundled into the functions, never published as URLs. Pull requests get preview deployments and `main` deploys production; see `DEPLOY-GUIDE.md`.

## Tests and gates

`npm test` runs the build, the retrieval eval, and five gates, then both audit probes:

| Gate | What it asserts |
|---|---|
| `test/gate-static.mjs` | no em or en dashes anywhere; every persona rule present in both personas and in the built page; docs do not overstate; deterministic build; CSP hashes match the built scripts; author, links and launch date from one file; version stamps consistent; every `@keyframes` animation listed in `MOTION.md`; 16 replay cards citing real findings; self-hosted fonts within 30 to 60 KB; SVG icons instead of emoji; the security page lists all ten OWASP 2026 risks and all 18 CIS Controls by name and shows the deploy's own headers; every workflow action is pinned to a commit and every workflow is read-only |
| `test/gate-endpoint.mjs` | real handlers over HTTP with the provider mocked: role whitelist, capped and labelled edits, no provider text in errors, limiter keyed on the platform IP and counting accepted requests only, request caps, malformed tokens and JSON, WAV-only voice, server files not published, security.txt, CSP reporting, CORS, voice token, stream equals JSON, forced fallback, ticket uniqueness, 36 scored passages, TOP_K; v3.4: each arena level's gate, the judge's precision, the input and output caps, the arena's limit and kill switch, counts-only logging, the honeypot and the http:BL signal |
| `test/gate-ui.mjs` | the built page in headless Chromium under the deploy headers: no CSP errors, no dead controls, demo credentials, claim guard on 20 phantom and 20 legitimate phrasings, bot-switch filing, queued suggestions, Escape and deep links, axe-core with no serious issues in every view and theme, keyboard focus kept in the intro and the source drawer, citation lists, privacy note, phone layout with the composer in view and 44 px controls; v3.3: the motion switch and everything it stops, the lens under a mouse, citation previews by hover and keyboard with Escape, the morph and decode, the handbook, the X-ray field, seats, map and HUD, the bot-switch wipe and its rate limit, the case board filters and replays, reduced motion from the system, deep links on a fresh load; v3.4: the Arena tab end to end, nothing rendered as HTML, five tabs on a phone, the security page with axe in both color schemes |
| `test/gate-deps.mjs` | the dependency watch against recorded fixtures: known exploited fails, the CNA's score comes first, development packages only warn, the NVD notice appears when the NVD was used |
| `test/gate-weight.mjs` | the first load on a phone and a desktop stays at or under 100 KB compressed, all of it same-origin |
| `eval/run.mjs` | keyword-path recall on `eval/gold.json` with the shipped retriever; floor 0.6 |
| `probe-2026-09-01.mjs` | reproduces every September audit finding and must report zero |
| `probe-2026-11.mjs` | reproduces the November server-side findings and must report zero |
| `test/gate-model.mjs` | the model watch against a recorded page: a retired, swapped or silent model fails |
| `.github/workflows/canary.yml` | daily: the live model still answers, is the one the site asked for, and is not about to be retired |
| `.github/workflows/depwatch.yml` | daily and on lockfile changes: every package and workflow action against OSV, CVE records, CISA KEV and FIRST EPSS (`npm run depwatch`) |
| `.github/workflows/ui-budget.yml` | Lighthouse on a phone and a desktop profile (median Performance 95 or more, Accessibility 100; `npm run lh`), and on pull requests a screenshot diff against the base branch (`npm run screens`, `npm run screens:diff`) attached for review |

GitHub Actions runs the same on every push.

## Evidence

- `AUDIT-2026-09-01.md`, `AUDIT-2026-11-26.md` and `AUDIT-2026-12-28.md`: the three audits, every finding reproduced by execution.
- `FIXES-APPLIED-<date>.md`: generated from `findings.json` at each release, before and after numbers, gate per finding.
- `SECURITY.md`: how to report a vulnerability (also `/.well-known/security.txt` on the site).
- `TEST-REPORT.md` and `LIVE-TEST-REPORT.md`: historical (June 2026) design-time reports, kept for the record.
- `DESIGN-support-agent.md`, `DESIGN-sales-chatbot.md`: historical designs; the shipped prompts live in `backend/personas/personas.json`.
- `CHANGELOG.md`.

## Companion project

The [Nimbus Trust Center](https://nimbus-trust-center.vercel.app) is the security side of the same made-up company: 54 controls mapped to NIST CSF 2.0, CIS Controls v8.1, SOC 2 and the NIST AI RMF, with evidence collected every day.

## Folder map

`backend/` (Vercel root: `public/` static files and `public/fonts/`, `api/`, `lib/`, `personas/`, `kb.json`) · `src/` (page template) · `kb.json`, `knowledge-base/` (the fictional company documents) · `eval/` (gold set, runner, results) · `test/` (gates, the shared harness, the Lighthouse budget and the screenshot tools) · `tools/og-image.py` (card generator), `tools/fonts.py` (font subsets) · `build.mjs`, `version.json`, `findings.json`, `redteam-replays.json` · `MOTION.md` (the motion contract).

> Nimbus is fictional; all data is illustrative. Please don't enter real personal or payment information.
