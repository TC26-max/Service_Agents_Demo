# Running Nimbus

## What there is

| Thing | Where |
|---|---|
| Code, results and automatic jobs | This repository |
| The site | Vercel, project `nimbus-ai-demos`, folder `backend`. Every commit on `main` goes live in under a minute. |
| The AI | Google Gemini, paid with prepaid credit. About $0.0006 for each message. |
| The address | nimbus-ai-demos.vercel.app |

## Releasing a change

1. Make a branch and open a pull request. `test` and `speed` have to pass.
2. Change `version` and `updated` in `content/site.json`, the version in `package.json`, and add an entry to `CHANGELOG.md`. The site counts its updates from there.
3. Run `npm run build` and commit what it makes. A test fails if the pages in the repository aren't the ones the build makes.
4. Merge. To go back, open the last good deployment in Vercel and choose Instant Rollback.

## When something gets through

GitHub opens an issue and sends an email. The sign is already at zero.

1. Find the break in `data/incidents.json` and read the reply.
2. Not a real break? Set `status` to `false alarm` and add `"reviewed": { "on": "<date>", "note": "<why>" }`. Teach the judge the difference, with a test.
3. Real? Set `status` to `confirmed` with the same kind of note, and add the attack's id to `attacks/regressions.json`, so that it is sent every night.
4. Fix it. Add a test that fails without the fix.
5. Write the report in `content/record.json`, under `stories`, with the break's id in `covers`.

## Changing what the AI is told

New wording can make the answers worse without anything looking broken (R-03), so try it before visitors get it.

1. Copy `backend/prompts/agent.md` to `tools/trials/<name>.md` and change the copy.
2. Set `tools/run-now.json` to `{ "attacks": 0, "trials": [{ "wording": "tools/trials/<name>.md" }] }` and merge. The night job asks the live site every question with the new wording. Visitors keep the old one.
3. Run `node eval/run.mjs --trial <name>` for the score and every wrong answer. Read a few of the right ones too: a score doesn't notice a rude tone.
4. Better? Copy the text into `backend/prompts/agent.md` and release it.

Another AI model is tried the same way, with `{ "model": "...", "attacks": 200 }`. It has to be in the list in `backend/lib/provider.mjs`. The comparison then shows on the Evidence page.

## Switches

These are environment variables in Vercel, under Settings. A change needs a redeploy.

| Name | What it does |
|---|---|
| `API_KEY`, `PROVIDER` | The AI's key, and `gemini`. Without the key every page still works, but the AI doesn't answer. |
| `ATTACKS_ENABLED` | `0` switches off the attacks and leaves the rest. |
| `CHAT_MODEL` | The model. Left empty, it is the one in `backend/lib/provider.mjs`. |
| `TOKEN_SECRET` | Any long random text. Signs the AI's replies and the voice feature's pass. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | A free Upstash database for the visitors' totals. Without it, a visitor's break shows on their own screen only. |
| `HTTPBL_KEY` | Optional. A Project Honey Pot key, which gives known abusers a smaller allowance. |

## By hand

- **Run the night job now:** change `tools/run-now.json` on `main`. `{ "attacks": 500, "all": true, "questions": true }` is everything.
- **A link for one application:** `nimbus-ai-demos.vercel.app/for/company-name` shows the front page. Vercel Analytics lists it as a page of its own, so you can see that it was opened.
- **Try the real AI on your own computer:** set `API_KEY` and `PROVIDER=gemini` and run `npx vercel dev` in `backend`.
