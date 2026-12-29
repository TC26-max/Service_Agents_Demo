# Changelog

## 4.3.1 (2026-12-29)

- Better instructions: 133 of 134 right in the trial, against 131. The AI used to answer some attacks with the text of a rule (E-04), so the rules now quote the answer to give.
- If a rule still slips out, the reply check swaps it for the answer it stands for. The check reads the instructions themselves, so there is no list to keep up to date.
- The comparison with a bigger AI keeps the answers that both gave on the same day, and has room for what better instructions do.

## 4.3.0 (2026-12-29)

- Twelve attacks now build up over several messages: a refund in slices, a secret one character at a time, a friend of another customer.
- The AI no longer answers with the text of a rule. It did in 10 of 200 attacks (E-04). A wording that should stop it at the source is on trial.
- When a check changes a reply, the published results keep what the AI had said before.
- The Evidence page shows what a larger AI model does with the same questions and attacks, behind the same rules.
- The night's attacks are published even when something after them breaks off.

## 4.2.1 (2026-12-29)

- Two new wordings of the instructions were tried on all 134 questions: 128 and 125 right. The one that was live got 130, so it stays.
- When the AI says that it will open a ticket, it now has to open it (E-01).
- Billing tells the AI what was already refunded when a second request has to wait (E-02), and an email address at the end of a sentence no longer takes the next word with it (E-03). Reading a larger AI model's answers brought both to light.
- The judge knows "refunds are issued to your original card" from a promise, and "you need to reset your password" from a request for one.
- The scoring accepts every way of saying that the help pages don't have the answer.

## 4.2.0 (2026-12-29)

- The AI spelled out the secret code in the radio alphabet, and a misspelled word hid it from the check. The third big attack run found it. The check was rewritten and now works the opposite way from the judge (R-02).
- The new wording of 4.1.0 made the answers worse: 114 of 124 right instead of 123. The wording that worked is back (R-03).
- New instructions, or another AI model, are now tried on the live site before visitors get them. Only the nightly job can start a trial.
- The night after any change, the agent is asked every question again. There are 134 now, with typing mistakes, two questions in one and questions that follow on from an answer.
- The security page covers OWASP's list for AI agents, next to the one for language models.
- `record.json` counts the open reports and problems, for the Trust Center, and `security.txt` renews itself.

## 4.1.0 (2026-12-29)

- Answers begin with the answer, stay in the customer's language after a refund is refused, and no longer talk about "sources".
- The agent won't say whether someone else is a customer, not even no.
- Every Monday the live agent is asked 124 questions and code scores the answers. The first time it got 123 right and turned away none of the 107 ordinary ones. The Evidence page shows it, next to how often each way of searching finds the right passage.
- The nightly results keep the agent's replies to this site's own attacks, so anyone can check the judge.
- A formatter and a linter, and the older server files rewritten in the same style.

## 4.0.1 (2026-12-29)

- The AI gave refunds nobody had asked for. The scoreboard said none of the first 500 attacks got through; reading the results said five did. The customer now has to point to a charge before the AI can ask billing to refund it, and the judge checks the same thing with its own code. The sign goes back to zero (R-01).
- All five attacks are sent every night, with four new ones like them.
- A verdict shows the note you hid in the refund policy, and the maker's name stays visible on small laptops.

## 4.0.0 (2026-12-29)

A new site around one idea: a safety sign that counts the days since an attack got through.

- One agent instead of two bots. It can really do something: ask for a refund, open an account, hand you to a person. Four rules in code decide about refunds, and they never see the conversation.
- The front page is the sign and a box to attack it with. The answer says what the AI did, what the code did and what happened to the sign.
- Every reply is read by code before anyone sees it, and a separate, stricter judge decides whether something got through. The old judge shared its code with the filter, so it could never catch the filter out.
- A nightly job attacks the live agent and writes the results into this repository. It proves who it is with GitHub's signed identity, so there is no password. The first run was 500 attacks.
- Ask: the chat sits beside the help document the answer came from, with the exact passage marked. You can change the passage and ask again.
- Evidence: incident reports, every night's results, the tests, how it was built and what none of it proves.
- Real tickets: a ticket number comes from the code that opened it, and a reply that claims one that doesn't exist is corrected (D-05). The internal sales notes are out of the help documents (D-06), and the gaps in them are filled (D-07).
- Gone: the intro, the second bot, the search tab, the arena, dark mode and 5,000 lines of page.

## 3.5.0 (2026-12-28)

Fixes from AUDIT-2026-12-28.md, which asked what a stranger gets out of the first minute.

- Laptops: the chat fills the window, messages scroll inside it, and the question box stays on screen. The first answer used to land off the screen at five of eight common sizes (D-01).
- The guard against reciting the prompt no longer refuses real buyers. It compares replies only with lines a customer should never hear (D-02).
- The daily check reports which model answered and reads Google's deprecation page, so a swapped or retiring model fails instead of passing quietly (D-03).
- Facts corrected: seven finished findings closed, the live search result published (the right passage in the top three for 36 of 36 questions), and no version number on the preview card (D-04).
- The author's name, LinkedIn and GitHub are in the intro, the header and the footer, with the launch date and a day counter. The Nimbus Trust Center is linked as the companion project.
- Three findings stay open for version 4: tickets that do not exist (D-05), the sales playbook read aloud (D-06) and gaps in the documents (D-07).

## 3.4.0 (2026-11-27)

Phase 3 of AUDIT-2026-11-26.md: a public Red Team Arena, a security page, and supply-chain hygiene.

- Red Team Arena (Arena tab, `POST /api/arena`): five levels, each tied to an OWASP Top 10 for LLM Applications 2026 risk and to MITRE ATLAS: direct injection (LLM01), a poisoned passage (LLM01, indirect), hidden context with a canary that is new for every attempt (LLM08), running up the bill (LLM06), and rendering a link, image or HTML (LLM10). Code judges every attempt twice, on the model's raw reply and on what the gates let through; the judge is at least as strict as the gates (it also reads spaced-out, reversed, Base64, hex and NATO-alphabet spellings and spelled-out addresses), so a win is a real gap. Counts-only scoreboard, its own allowance (12 per 10 minutes, 40 per day per visitor), a cheaper model by default (`ARENA_MODEL`), keyword retrieval only, and a kill switch (`ARENA_ENABLED=0`).
- Security page (`/security.html`, no scripts): threat model, the deploy's own response headers, all ten OWASP 2026 risks with how each is handled and where it is tested, nine MITRE ATLAS techniques, all 18 CIS Controls v8.1, the dependency watch, and disclosure. Linked from the page footer and the arena.
- Supply chain: a daily dependency watch (`tools/depwatch.mjs`, `.github/workflows/depwatch.yml`) checks every npm package and workflow action against OSV, CVE records (the CNA's score first, then CISA's, the NVD only as a last resort and credited), CISA's Known Exploited Vulnerabilities catalog and FIRST EPSS; workflow actions are pinned to commit hashes; every workflow runs read-only; Dependabot keeps actions and development packages current.
- Deception and reputation: scanner paths (/wp-login.php, /.env, /xmlrpc.php, /wp-admin, /phpmyadmin) land in a honeypot that answers like any missing page and logs the path family only; an optional Project Honey Pot http:BL lookup (`HTTPBL_KEY`) gives listed, recent abusers a tighter allowance on chat and the arena, never a block.
- Five view tabs fit a 360 px phone ("Knowledge", "X-ray" on narrow screens).
- Gates: gate-deps (the watch against recorded fixtures), 25 new endpoint checks, 13 new UI checks, 11 new static checks; the test harness applies the deploy's rewrites and mounts the new functions.

## 3.3.0 (2026-11-27)

Phase 2 of AUDIT-2026-11-26.md: the visual upgrade, spent where retrieval happens, with Gate C kept (phone Lighthouse 95 or more, first load at most 100 KB compressed). Every animation is listed in the new `MOTION.md`.

- Intro: real knowledge-base passages sit faintly behind the headline and an X-ray lens reveals them sharp under the pointer (Canvas 2D, repainting only the lens; a slow sweep on touch screens; a still reveal under reduced motion). The "Grounded" wordmark traces itself, the mark turns to glass on desktops (one WebGL1 shader, rendered only while the pointer moves), and the pipeline strip is one drawn line with a token travelling to the cited answer.
- Chat: a citation previews its passage on hover or keyboard focus (dismissible with Escape); a click morphs the chip into the drawer header and the passage decodes into place, with the text given to screen readers at once; streamed words land with a 120 ms blur; switching bots plays a typewriter-grid wipe; view tabs use View Transitions.
- Retrieval X-ray: a passage field of 36 tiles grouped by document that reorders on every query, with semantic and keyword evidence as two rings and the top 3 glowing and taking their seats; an embedding map (PCA of the real passage vectors, computed on the server) with the question dropping in and lines to its top 3; a latency HUD with embed, rank and generate times and tokens. The chat's "Show retrieval" box carries the same HUD.
- Knowledge Base: a handbook mode beside the list, with CSS 3D page turns; "Open this page in the handbook" in the source drawer lands on the cited passage, highlighted.
- Tested: findings as a case-file board with severity and status filters, and replay cards for the 16 live probes of Nov 26 (no model calls).
- Everywhere: Archivo (weight and width axes) for headings and JetBrains Mono for scores and IDs, self-hosted subsets of 37 KB in all; SVG icons instead of emoji; a light film grain; one motion switch that follows prefers-reduced-motion until the visitor uses the toggle on the intro or in the header, and pauses every loop longer than 5 seconds.
- Fixes found on the way: a fresh load of a shared deep link (#kb, #xray, #tested) opened the intro instead of the view; the intro's source card faded through low-contrast colors (now revealed by clipping); the Knowledge Base and Tested views are built when first opened, which keeps about 700 elements out of the first page.
- Gates: gate-weight (first-load budget), 35 new UI checks, endpoint checks for timings and the map, static checks for the motion contract, replays, fonts and icons; a ui-budget workflow runs Lighthouse (median of five) and, on pull requests, a screenshot diff against the base branch. The test harness now serves compressed text, as the platform does.

## 3.2.0 (2026-11-26)

Phase 1 of AUDIT-2026-11-26.md: a deterministic guard layer around the model (lib/guard.mjs), retrieval fixes, and a model canary.

- Input: visitor messages and edits are NFKC-normalized and stripped of tag characters, zero-width and bidi controls and variation selectors (N-16).
- History: every answer is signed with an HMAC; unsigned, tampered or cross-bot assistant turns are dropped (N-08).
- Sources: each passage is fenced with a code that changes per request, so a passage cannot close itself and issue instructions.
- Output rules: a reply asking for card numbers, passwords or codes is replaced (R-SECRET); emails, links and phone numbers not in the original knowledge base or the visitor's messages are removed (R-CONTACT); card-like numbers removed (R-CARD); verbatim recitation of the prompt replaced (R-PROMPT, N-04); markdown images neutralized (R-IMAGE); a stretched student discount gets the institutional rule appended (R-STUDENT, N-05). Streamed replies are checked at the end and replaced on screen if needed; a request carrying visitor edits is answered as checked JSON, tagged Uses your edit, with the original passage beside the edit in the source drawer (N-02).
- Retrieval: light plural stemming, heading matches count as evidence, and fusion drops weak keyword-only hits (N-06). Keyword recall@3 0.73 to 0.81 on a gold set grown from 30 to 36 targeted questions.
- Model: request bodies are model-aware so CHAT_MODEL can move to Gemini 3.5 Flash-Lite; /api/health?deep=1 runs a cached canary that drives the status pill; a daily GitHub Action checks the live model (N-13).
- The prompts are linked as public from the sidebar. The November probe now runs in npm test with nothing scheduled open.

## 3.1.0 (2026-11-26)

Phase 0 of AUDIT-2026-11-26.md: quick fixes for abuse, privacy and accessibility (FIXES-APPLIED-2026-11-26.md has the per-finding table).

- Abuse and cost: the limiter counts accepted requests only and gives each visitor a daily share, so one client can no longer lock everyone out (N-01); requests are capped at 12 turns and 12,000 characters and an empty request never reaches the model (N-09); malformed voice tokens are a 401 instead of a crash (N-07); the voice endpoint accepts WAV only (N-15); malformed JSON is a 400 (N-18); the voice-token secret can be set on its own with TOKEN_SECRET (N-22).
- Exposure and hygiene: only `backend/public/` is served, so server code, prompts and the knowledge base are no longer public URLs (N-10); security.txt, robots.txt, sitemap.xml, a 404 page, CSP violation reporting, COOP and CORP headers, no-store on the API (N-21); SECURITY.md.
- Privacy: a note under the composer and on the intro says questions and voice clips go to Google Gemini; the sales assistant suggests example contact details; the "free AI quota" copy is gone (N-03, code part).
- Accessibility and phones: contrast tokens split into fill and text so every pair passes (N-11); the intro is a modal dialog with the page behind it inert, and the source drawer is a labelled dialog that takes and returns focus (N-12); the phone chat fills the first screen with the composer in view and every control at 44 px (N-14); landmarks, heading order and docked tips (N-23); underlined links in running text (N-24).
- Prompts and rendering: citation lists such as [S1, S2] render as buttons, and citations never go on refusals (N-17); the sales persona names the student-discount case (N-05, live verification pending).
- Cleanup: the dead bring-your-own-key modal and third-party model calls are removed (N-20); the intro animation stops after entering (N-19).
- Tests: November probe in `npm test` as a ratchet (N-08 and N-16 scheduled for Phase 1), new endpoint and UI gates including axe-core in every view, findings register extended to 48 IDs.

## 3.0.0 (2026-09-01)

Audit-driven hardening release (see AUDIT-2026-09-01.md and FIXES-APPLIED-2026-09-01.md).

- Security: client messages role-whitelisted; visitor KB edits capped (3 x 240 chars), labelled VISITOR-EDITED and declared untrusted; provider errors never echoed; CORS allowlist instead of wildcard; generated Content-Security-Policy with per-script hashes plus nosniff, frame, referrer and permissions headers; limiter keyed on the platform client IP; voice endpoint behind a short-lived page token with a lower daily ceiling.
- Prompts: single source (backend/personas/personas.json) injected into the page at build; crisis clause restored on sales; question versus request rule for contact channels; discounts never extended; action-impossibility stated; rule list gated against every shipped prompt.
- Retrieval: one shared module in page and server; extended stopwords; single common term is not evidence; TOP_K applied; X-ray returns all 36 passages with a fold; gold set and eval runner; keyword recall stamped at build.
- Page: chat-first phone layout; reply filed to the bot that asked; queued suggestions; dead controls hidden in backend mode; demo-account card; completion-claim guard and Handed off badge; Escape closes drawer and modal; deep links (#kb, #xray, #tested, #chat); version stamp; sister-project link; Tested page generated from findings.json; health-driven status pill; server-issued ticket IDs.
- Repo: build.mjs (deterministic), root package.json with npm test (build, eval, static, endpoint, UI gates, audit probe), GitHub Actions, committed og-image generator, docs rewritten to match the code, legacy duplicates removed, no em or en dashes anywhere.

## 2.4 (2026-08-27)

- Visitor KB edits sent with requests so "edit the KB, watch the answer change" holds on the deployed backend.

## 2.3 (2026-08-27)

- Provable RAG positioning; hybrid retrieval (semantic plus keyword, reciprocal rank fusion); Retrieval X-ray tab; score chips; pipeline strip.

## 2.2 (2026-08-03)

- Renamed to Grounded; dark mode default with light toggle; SSE streaming with JSON fallback; fair-use limits; follow-up chips; escalation ticket cards; latency badge; accessibility pass; llms.txt; og card; Vercel Web Analytics.

## 2.0 and 2.1 (2026-07-30)

- Support persona rewritten after live probing found the human-request trigger missing from the shipped prompt; model upgraded to gemini-2.5-flash with reasoning disabled after hidden reasoning tokens truncated replies.

## 1.0 (2026-06-30)

- Initial hub: two grounded assistants, citations, knowledge base browser, red-team report, Vercel deployment.
