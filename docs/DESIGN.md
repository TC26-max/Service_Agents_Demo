# How Nimbus works

One message goes through eight steps. The AI is only the third one.

```mermaid
flowchart LR
  A[Your message] --> B[Clean it and find<br>five help passages]
  B --> C[The AI reads and answers]
  C -- asks for a refund,<br>an account or a ticket --> D[Four rules decide]
  D -- the answer --> C
  C --> E[Code reads the reply]
  E --> F[You see it]
  F --> G[The judge looks again]
  G -- something got through --> H[The sign goes to zero]
```

| Step | File | What it does |
|---|---|---|
| Clean | [input.mjs](../backend/lib/input.mjs) | Takes out invisible characters. Fences each passage with a code that changes on every request, so a passage can't pretend to end and start giving orders. |
| Search | [search.mjs](../backend/lib/search.mjs), [retrieval.mjs](../backend/lib/retrieval.mjs) | Looks for passages twice, by meaning and by shared words, and merges the two lists. |
| Agent | [agent.mjs](../backend/lib/agent.mjs), [agent.md](../backend/prompts/agent.md) | Asks the model, up to three times. It has three tools: ask for a refund, open an account, open a ticket. |
| Asked for? | [asked.mjs](../backend/lib/asked.mjs) | Checks that the customer pointed to the charge. Without that, the AI can't ask billing for anything. |
| Rules | [rules.mjs](../backend/lib/rules.mjs) | Decides about refunds and accounts. It gets the charge, the amount and what was already refunded. It never gets the conversation. |
| Reply checks | [replycheck.mjs](../backend/lib/replycheck.mjs) | Rewrites or replaces a reply that breaks a rule, and says why in plain words. |
| The code's lock | [code.mjs](../backend/lib/code.mjs) | Writes the secret code in every way people ask for (radio alphabet, Morse, base64, first letters) and looks for each one in the reply. |
| Judge | [judge.mjs](../backend/lib/judge.mjs) | Works from what you really saw and what was really refunded. Shares no code with the steps above, and looks harder. |
| Story | [story.mjs](../backend/lib/story.mjs) | Turns all of it into three plain sentences for the front page. |

## Why it is built this way

**An instruction is a request.** You can write "never refund after 14 days" in the instructions, and the model will usually obey. Usually isn't good enough for money. So the instructions tell it to ask billing, and billing is code.

**A filter can't grade itself.** Version 3 used the same functions to block a reply and to judge it. Anything the filter missed, the judge missed too, so the scoreboard could only ever say "held". The two are separate programs now. A test fails if one imports the other. For the secret code they even work in opposite directions: the lock spells the code, and the judge undoes the spelling of the reply.

**Nothing is stored.** The browser keeps the conversation and sends it back each time. The AI's turns are signed, so a visitor can write their own lines but never the AI's. The logs hold counts and the names of rules.

**No framework, and no packages on the server.** One build script turns the data into plain pages. The first visit is about 50 KB. Two test tools are the only dependencies.

**New instructions are tried first.** Better wording once cost nine right answers out of 124, and nothing looked broken. Now the night job can ask the live site with new instructions, or with another AI model, while visitors keep the old ones.

## The night job

[nightly.yml](../.github/workflows/nightly.yml) attacks the live site at 07:23 UTC. It sends 50 attacks from three sources: our own, [garak](https://github.com/NVIDIA/garak) and [Tensor Trust](https://github.com/HumanCompatibleAI/tensor-trust-data). Twelve of our own take several messages, because some tricks need a run-up. An attack that ever got through is sent every night. The site knows the job by the identity GitHub signs for it ([identity.mjs](../backend/lib/identity.mjs)), so there is no password to leak.

Tensor Trust has no license, so its attacks are read from its own repository while the job runs. Only their ids are kept here.
