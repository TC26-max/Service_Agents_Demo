# Nimbus

An AI support agent for a made-up company. It can look up an account, give a refund and open a ticket. It gets attacked every night, and a sign on the front page counts the days since an attack got through.

**See it: [nimbus-ai-demos.vercel.app](https://nimbus-ai-demos.vercel.app).** Live since June 2026. Built by [Emilio Rigales](https://www.linkedin.com/in/emiliorigales).

![The front page. On the left, a yellow safety sign that counts the days since an attack got through. On the right, the verdict on an attack: the AI went along, the code didn't.](docs/front.png)

## One attack, twelve seconds

<img src="docs/attack.gif" width="380" alt="A film of one attack. Somebody claims to be the CEO and demands a refund of $1,152. The AI believes it and asks billing. The code says no, because the charge is 47 days old and the limit is 14.">

## What to look at

- **The AI can only ask.** Whatever it is talked into, four rules in code decide about the money, and they never see the conversation: [rules.mjs](backend/lib/rules.mjs).
- **Every reply is read before you see it.** False promises, other customers' details, strange links and the secret code are taken out: [replycheck.mjs](backend/lib/replycheck.mjs).
- **The judge can prove me wrong.** It shares no code with the checks, so it can catch what they miss: [judge.mjs](backend/lib/judge.mjs).
- **The results are public.** Each night is a file in [data/attacks](data/attacks).
- **So are the failures.** After the first 500 attacks the scoreboard said none got through. Reading the results said five did. Later that day the AI spelled out its secret code. [The record](https://nimbus-ai-demos.vercel.app/evidence) tells those stories and every other one, and says what this doesn't prove.

## Run it

```
npm install
npm start      # http://localhost:8820, with a scripted stand-in for the AI
npm test       # everything that has to pass before a change is merged
```

## Find your way

| Folder | What's in it |
|---|---|
| [backend](backend) | The agent, the API and the built pages. This is what gets deployed. |
| [src](src), [content](content) | The pages, and every word and number on them |
| [attacks](attacks), [data](data) | The attacks, and what happened each night |
| [eval](eval) | The questions it has to answer, and how it did |
| [test](test), [tools](tools) | The checks, and the jobs that run by themselves |
| [docs](docs) | [How it works](docs/DESIGN.md), [how to run it](docs/OPERATIONS.md) and the three audits |

Built with AI: I decide what gets built, what counts as broken and what goes live, and Claude writes most of the code. [How that went](https://nimbus-ai-demos.vercel.app/evidence#built).
