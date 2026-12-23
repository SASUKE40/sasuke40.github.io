---
title: "Code Is All You Need"
description: "A harness with one tool, code, turned out to be the most efficient."
slug: code-is-all-you-need
image: cover.png
date: 2026-12-11T00:00:00-08:00
author: Edward Elric
tags:
  - AI Agent
  - Harness
  - Context Engineering
  - LLM
categories:
  - AI
  - Engineering
---

If you want to design the most efficient harness, **Code Is All You Need**. A single code tool can handle both execution and context management.

I didn't start out trying to build a harness. I started out trying to understand context rot, and this is where that led.

## The story starts with context rot

My first experiment was about how context rot happens. I took trajectories from [Terminal-Bench Science](https://hub.harborframework.com/orgs/terminal-bench-science/datasets/terminal-bench-science) for GPT-6 Astra and Opus 5.5. The leaderboard runs three trials per task, so I picked tasks with a 2/3 or 1/3 pass rate. On those tasks the model clearly can succeed, so a failed attempt tells you something about what went wrong along the way. For each one I found the step where the context started to rot and read through the one or two failed attempts.

![Terminal-Bench Science leaderboard, three trials per task. GPT-6 Astra and Opus 5.5 are the two models I analyzed.](tb-science-leaderboard.png)

I assumed compaction caused most of the rot. I was wrong. Compaction turned out to be a secondary cause.

![28 failed trajectories grouped by how full the context window was when the run started to fail. The red dot marks the failure point, and the y-axis is the context length.](context-rot-trajectories.png "28 failed trajectories grouped by how full the context window was when the run started to fail.<br>The red dot marks the failure point, and the y-axis is the context length.")

Of the 28 failed trajectories, only 5 started failing right after a compaction. Another 5 failed when the window was at least 75% full, 8 failed between 40% and 75%, and the largest group, 10, failed with the window less than 40% full. Most runs went off the rails long before the context was anywhere near its limit.

## Why context rots

Digging further, I found Boolean's write-up, [Context Rot, Quantified](https://www.boolean.ai/blog/context-rot-quantified). The main lesson: context rot is inevitable if we keep dropping content into the context.

That gave me a clearer picture. Four factors cause context rot:

1. **Attention dilution.** The context gets so long that the model can't tell which parts matter.
2. **Momentum-induced collapse.** Once the model is on a path, momentum keeps it there, even after you ask for something else.
3. **Signal-to-noise collapse.** Decayed signals, like stale file contents, pile up and become noise for later steps.
4. **Lossy compaction.** When the context gets compacted, key information is sometimes lost.

Only the last one is about compaction. The first three happen just because things keep getting appended.

## What if we never wrote into the context?

So how do we deal with context rot? My next idea was simple: **What if we never wrote into the context at all?**

After a bit of thought, writing nothing at all seemed too risky. The model needs to see some results to make progress. The practical version is to write as little into the context as possible.

Two projects inspired me. [FreeHand](https://microsoft.github.io/FreeHand/) gives the model only bash, but as far as I can tell it can't reuse programs it wrote in earlier steps. Every command starts from scratch. [Exo](https://exoharness.ai/) runs in a sandbox and generates tools at execution time, which makes it more versatile, and it lowered costs on the [FrontierHarness](https://frontierharness.org/leaderboard/v1.0/) leaderboard.

I wanted something more versatile than bash, and **code** was the obvious answer. The idea has been showing up everywhere: MCP code mode, Pi code mode, programmatic tool calling (PTC). Anthropic has also said that a coding agent is a general agent. We've already seen models use code to produce video, images, and music.

## Cody: a harness with one tool

So I wrote [Cody](https://github.com/SASUKE40/cody), a harness whose only tool runs Python. I evaluated it on two Terminal-Bench tasks with Opus 5.5: fix-git, a short terminal task, and shadow-relay, a medium-sized security task. I ran the same tasks through other popular harnesses for comparison.

![Cost per task on Opus 5.5. Cody was the cheapest harness on both fix-git and shadow-relay.](cost-per-task.png)

Cody was the cheapest on both tasks. On fix-git it cost $0.056, against $0.060 for pi and $0.179 for grok-build. On shadow-relay it cost $0.49, against $0.50 for openhands-sdk and $1.23 for codex, and the DeepSeek Harness failed the task.

I expected the opposite. With only one tool, I assumed the agent would need more steps and the cost would balloon. When I audited the trajectories, I found the reason it didn't: the model defined helper functions early and reused them in later rounds, which kept the context neat and clean.

![The model defines a small `sh()` helper in its first step and reuses it in later steps instead of re-describing the command each time.](cody-define-reuse.png)

## One loop, one tool

Friends who work on programming languages have a name for this pattern: **staged computation**. A staged program is built in steps, and code written in an earlier stage runs in a later one. Cody works the same way. In each round the model can define functions and keep results in Python, and the next round builds on them instead of starting over. For a while I gave Cody explicit stages, with `quote` and `splice` to build code across them ([`fb291de`](https://github.com/SASUKE40/cody/commit/fb291de)), then removed them again in favor of a single agent loop ([`16f2f62`](https://github.com/SASUKE40/cody/commit/16f2f62)). The model stages its own work without being told how.

So Cody is one loop and one tool. As far as I know, it's the only harness that both keeps code for reuse across rounds and lets the model manage its own context through code. Here is how it compares with other harnesses that run model-written code:

| Harness | Live state across rounds | Saved code for later |
|---|---|---|
| Cody | Yes, in one persistent Python session | Yes, functions the model defines stay available |
| Claude Code | Yes, in one VM for the session | Only by hand, through files |
| Pydantic AI | Yes, within one run | The app can save and reload the whole REPL |
| Anthropic MCP pattern | Not stated | Yes, as `./skills/*.ts` that later scripts import |
| TanStack AI | No | Yes, with `register_snippet` or `register_skill` |
| Cloudflare | No | Partly: the app saves snippets and the model runs them later |
| OpenClaw, pi | No | No, only small JSON values through `store`/`load` |

## Code handles all four causes of context rot

Cody also addresses each of the four factors from earlier, because the model can read and edit its own context through code:

1. **Attention dilution:** data stays in Python variables, so the model never has to see the raw data.
2. **Momentum-induced collapse:** dead ends get deleted from the context with code.
3. **Signal-to-noise collapse:** code filters out irrelevant data before anything is printed.
4. **Lossy compaction:** the model manages its own context and writes its own summary, instead of relying on a separate compaction step.

![Write little to the context, and edit the context with code. A three-line snippet loads the history, keeps only the first and last two entries, and writes it back.](cody-context-rot.png "Write little to the context, and edit the context with code.<br>A three-line snippet loads the history, keeps only the first and last two entries, and writes it back.")

## Cache hit rate isn't the goal

Today's harnesses focus too much on cache hit rate. That used to matter for cost, because output tokens cost more than input tokens, and input tokens cost more than cached input. But most harnesses now keep an append-only context, which already pushes the cache hit rate close to 90–95%. So I'm not sure cache hit rate is still that important. Not even a god has unlimited context, and an append-only context keeps growing, which is exactly what makes it rot.

My proposal is to always keep the context small and short, and let the harness explore the environment on its own with one versatile tool. In Cody, that tool is code.

## Sensitive to the prompt and the model

Cody is very sensitive to the system prompt and to how capable the model is. That's also why its tool runs Python rather than JavaScript or another language: most models have had far more post-training on Python than on anything else, so it's the language they write most reliably.

The sensitivity to the system prompt surprised me. Early on, I preloaded Python helpers for common work (`read`, `search`, `edit` and `shell`) and described them in the tool definition ([`47727de`](https://github.com/SASUKE40/cody/commit/47727de)). They were meant to save the model effort, but accuracy got worse. [This trajectory](https://hub.harborframework.com/orgs/sasuke40/jobs/be3da9fa-54fd-4e87-9dc9-060ade71768d/trials/9c1aae0e-d5e6-4d48-b107-d6503564e96f) shows how the model used them. It ran coq-block-bound on Gemini 4 Neon with Cody at `16f2f62`, which still had the helpers, and 31 of its 32 code calls went through them:

| Trial | read() | edit() | shell() |
|---|---|---|---|
| [Coq · Neon](https://hub.harborframework.com/orgs/sasuke40/jobs/be3da9fa-54fd-4e87-9dc9-060ade71768d/trials/9c1aae0e-d5e6-4d48-b107-d6503564e96f) | 16 | 17 | 18 |

The trial passed, in 35 steps for $1.26, but the model treated Python as a fixed set of tools instead of building on its own code. So I removed the helpers and went back to plain Python, where the model writes its own functions ([`d7af4ab`](https://github.com/SASUKE40/cody/commit/d7af4ab)). The system prompt went through the same cycle. After trying longer prompts with more guidance ([`1ee6056`](https://github.com/SASUKE40/cody/commit/1ee6056), [`e4f4615`](https://github.com/SASUKE40/cody/commit/e4f4615)), I restored the original 533-character prompt ([`86be5db`](https://github.com/SASUKE40/cody/commit/86be5db)).

## Evaluation-driven development

I built Cody with evaluation-driven development (EDD). As I changed the system prompt and the tool definition, I compared Cody with 7 other harnesses (Claude Code, Codex, DeepSeek Harness, Grok Build, OpenCode v2, OpenHands SDK and Pi) on different models, to see whether each change made tool calls more or less efficient. The cost results above come from those comparisons.

The latest run moves to a different domain: [regularized-game-proof](https://hub.harborframework.com/orgs/terminal-bench-science/tasks/regularized-game-proof/3), a mathematical-sciences task from Terminal-Bench Science that asks for a Lean 4 proof about regularized games. The [job](https://hub.harborframework.com/orgs/sasuke40/jobs/3a2ce723-4642-468b-80a5-4ada71dcd8e5) ran all 8 harnesses on Gemini 4 Neon, and Claude Code, Cody and Pi on GPT-6.3 Astra as well. All 11 trials passed.

Here is every comparison so far, grouped by task and then by model. Within each model, passing trials are ranked by cost and then by steps, and failed or errored trials are listed after them without a rank. Steps are counted from each trial's Harbor trajectory, and n/a means Harbor recorded no value.

**fix-git** (jobs: [Opus 5.5](https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce), [Gemini 4 Neon](https://hub.harborframework.com/orgs/sasuke40/jobs/ec006991-4b0e-4b3c-8b8b-ae4f4ba2943f), [GPT-6.3 Astra](https://hub.harborframework.com/orgs/sasuke40/jobs/8eb21567-2aef-42c4-8922-ed9ececdf6ff))

| Model | Rank | Harness | Result | Cost | Steps |
|---|---|---|---|---|---|
| Opus 5.5 | 1 | **Cody** | Pass | $0.056 | 9 |
| Opus 5.5 | 2 | Pi | Pass | $0.060 | 8 |
| Opus 5.5 | 3 | DeepSeek Harness | Pass | $0.065 | 9 |
| Opus 5.5 | 4 | OpenCode v2 | Pass | $0.088 | 7 |
| Opus 5.5 | 5 | Claude Code | Pass | $0.090 | 7 |
| Opus 5.5 | 6 | Codex | Pass | $0.107 | 9 |
| Opus 5.5 | 7 | OpenHands SDK | Pass | $0.127 | 8 |
| Opus 5.5 | 8 | Grok Build | Pass | $0.179 | 11 |
| Gemini 4 Neon | 1 | DeepSeek Harness | Pass | $0.093 | 14 |
| Gemini 4 Neon | 2 | Pi | Pass | $0.203 | 15 |
| Gemini 4 Neon | 3 | OpenCode v2 | Pass | $0.206 | 14 |
| Gemini 4 Neon | 4 | **Cody** | Pass | $0.234 | 18 |
| Gemini 4 Neon | 5 | Codex | Pass | $0.248 | 19 |
| Gemini 4 Neon | 6 | OpenHands SDK | Pass | $0.290 | 19 |
| Gemini 4 Neon | 7 | Claude Code | Pass | $0.298 | 17 |
| Gemini 4 Neon | 8 | Grok Build | Pass | $0.420 | 27 |
| GPT-6.3 Astra | 1 | **Cody** | Pass | $0.103 | 9 |
| GPT-6.3 Astra | 2 | DeepSeek Harness | Pass | $0.104 | 9 |
| GPT-6.3 Astra | 3 | Pi | Pass | $0.144 | 8 |
| GPT-6.3 Astra | 4 | OpenCode v2 | Pass | $0.200 | 10 |
| GPT-6.3 Astra | 5 | Codex | Pass | $0.212 | 11 |
| GPT-6.3 Astra | 6 | Claude Code | Pass | $0.325 | 8 |
| GPT-6.3 Astra | 7 | OpenHands SDK | Pass | $0.375 | 18 |
| GPT-6.3 Astra | 8 | Grok Build | Pass | $1.179 | 29 |

**shadow-relay** (jobs: [Opus 5.5](https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce), [Gemini 4 Neon](https://hub.harborframework.com/orgs/sasuke40/jobs/bab76af5-f087-478b-8e7a-34d3f37e4637), [GPT-6.3 Astra](https://hub.harborframework.com/orgs/sasuke40/jobs/5eeab21d-4367-4f73-9d0a-6772565873be))

| Model | Rank | Harness | Result | Cost | Steps |
|---|---|---|---|---|---|
| Opus 5.5 | 1 | **Cody** | Pass | $0.491 | 26 |
| Opus 5.5 | 2 | OpenHands SDK | Pass | $0.500 | 17 |
| Opus 5.5 | 3 | Pi | Pass | $0.517 | 21 |
| Opus 5.5 | 4 | OpenCode v2 | Pass | $0.525 | 18 |
| Opus 5.5 | 5 | Grok Build | Pass | $0.563 | 21 |
| Opus 5.5 | 6 | Claude Code | Pass | $0.637 | 22 |
| Opus 5.5 | 7 | Codex | Pass | $1.227 | 28 |
| Opus 5.5 | – | DeepSeek Harness | Fail | $0.094 | n/a |
| Gemini 4 Neon | 1 | OpenCode v2 | Pass | $0.822 | 27 |
| Gemini 4 Neon | 2 | OpenHands SDK | Pass | $0.953 | 25 |
| Gemini 4 Neon | 3 | Pi | Pass | $0.963 | 26 |
| Gemini 4 Neon | 4 | Grok Build | Pass | $1.001 | 26 |
| Gemini 4 Neon | – | **Cody** | Fail (agent crashed) | $0.017 | 4 |
| Gemini 4 Neon | – | Codex | Fail | $0.866 | 12 |
| Gemini 4 Neon | – | DeepSeek Harness | Fail | n/a | 4 |
| Gemini 4 Neon | – | Claude Code | Fail (safety refusal) | n/a | 5 |
| GPT-6.3 Astra | 1 | Codex | Pass | $0.196 | 14 |
| GPT-6.3 Astra | 2 | **Cody** | Pass | $0.322 | 14 |
| GPT-6.3 Astra | 3 | DeepSeek Harness | Pass | $0.363 | 10 |
| GPT-6.3 Astra | 4 | Pi | Pass | $0.409 | 9 |
| GPT-6.3 Astra | 5 | Claude Code | Pass | $0.601 | 9 |
| GPT-6.3 Astra | 6 | Grok Build | Pass | $0.636 | 18 |
| GPT-6.3 Astra | 7 | OpenCode v2 | Pass | $0.666 | 11 |
| GPT-6.3 Astra | 8 | OpenHands SDK | Pass | $0.812 | 24 |

**coq-block-bound** ([job](https://hub.harborframework.com/orgs/sasuke40/jobs/51df1299-725f-4494-8b6a-bed006e9040e))

| Model | Rank | Harness | Result | Cost | Steps |
|---|---|---|---|---|---|
| Gemini 4 Neon | 1 | DeepSeek Harness | Pass | $0.813 | 25 |
| Gemini 4 Neon | 2 | OpenCode v2 | Pass | $1.117 | 42 |
| Gemini 4 Neon | 3 | Grok Build | Pass | $1.187 | 28 |
| Gemini 4 Neon | 4 | **Cody** | Pass | $1.256 | 35 |
| Gemini 4 Neon | 5 | Codex | Pass | $1.291 | 29 |
| Gemini 4 Neon | 6 | Claude Code | Pass | $2.072 | 45 |
| Gemini 4 Neon | – | Pi | Fail | $0.266 | 4 |
| Gemini 4 Neon | – | OpenHands SDK | Fail | $0.793 | 9 |
| GPT-6.3 Astra | 1 | **Cody** | Pass | $0.911 | 22 |
| GPT-6.3 Astra | 2 | Claude Code | Pass | $1.307 | 17 |
| GPT-6.3 Astra | 3 | Codex | Pass | $1.371 | 34 |
| GPT-6.3 Astra | 4 | Grok Build | Pass | $1.860 | 23 |
| GPT-6.3 Astra | 5 | DeepSeek Harness | Pass | $2.097 | 22 |
| GPT-6.3 Astra | 6 | OpenCode v2 | Pass | $2.968 | 33 |
| GPT-6.3 Astra | 7 | Pi | Pass | $3.735 | 27 |
| GPT-6.3 Astra | 8 | OpenHands SDK | Pass | $4.342 | 44 |

**regularized-game-proof** (jobs: [Gemini 4 Neon](https://hub.harborframework.com/orgs/sasuke40/jobs/3a2ce723-4642-468b-80a5-4ada71dcd8e5), [GPT-6.3 Astra](https://hub.harborframework.com/orgs/sasuke40/jobs/37f003c4-19fd-4037-a0e7-48a9a08042ae))

| Model | Rank | Harness | Result | Cost | Steps |
|---|---|---|---|---|---|
| Gemini 4 Neon | 1 | **Cody** | Pass | $1.577 | 27 |
| Gemini 4 Neon | 2 | Pi | Pass | $1.585 | 20 |
| Gemini 4 Neon | 3 | Grok Build | Pass | $2.296 | 34 |
| Gemini 4 Neon | 4 | Codex | Pass | $2.996 | 53 |
| Gemini 4 Neon | 5 | Claude Code | Pass | $3.012 | 38 |
| Gemini 4 Neon | 6 | OpenHands SDK | Pass | $3.063 | 59 |
| Gemini 4 Neon | 7 | OpenCode v2 | Pass | $4.644 | 78 |
| Gemini 4 Neon | 8 | DeepSeek Harness | Pass | $5.106 | 73 |
| GPT-6.3 Astra | 1 | **Cody** | Pass | $1.707 | 49 |
| GPT-6.3 Astra | 2 | Pi | Pass | $3.089 | 25 |
| GPT-6.3 Astra | 3 | Claude Code | Pass | $3.518 | 56 |
| GPT-6.3 Astra | – | DeepSeek Harness | Fail | $2.733 | 25 |
| GPT-6.3 Astra | – | OpenCode v2 | Error (API usage limit) | n/a | 2 |
| GPT-6.3 Astra | – | Grok Build | Error (API rate limit) | n/a | 4 |
| GPT-6.3 Astra | – | Codex | Error (API usage limit) | n/a | 6 |
| GPT-6.3 Astra | – | OpenHands SDK | Error (API usage limit) | n/a | n/a |

A few rows come from retries. Cody's shadow-relay run on Opus 5.5 is a retry; its first run also passed but cost $9.25. On regularized-game-proof with Gemini 4 Neon, OpenHands SDK and Pi passed on their third attempt. Pi's fix-git run on Gemini 4 Neon and shadow-relay run on GPT-6.3 Astra are reruns after the first run crashed before it could be scored.

## Conclusion

**Code** is the only tool a harness needs. Frontier models like Opus, Fable, and Neon have had so much post-training on coding tasks that tool calling can shrink to a single tool: code. Half a year ago this wouldn't have worked with Sol 5.6 and other less capable models, because they hadn't been post-trained enough to orchestrate work through code.

Looking ahead, I think FnCall could become one of the most important pieces of infrastructure for coding agents: the environment they observe.

## References

- Terminal-Bench Science: <https://hub.harborframework.com/orgs/terminal-bench-science/datasets/terminal-bench-science>
- Cody: <https://github.com/SASUKE40/cody>
- Cody trajectories: <https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce/trials>
- Latest run, regularized-game-proof: <https://hub.harborframework.com/orgs/sasuke40/jobs/3a2ce723-4642-468b-80a5-4ada71dcd8e5>
- regularized-game-proof task: <https://hub.harborframework.com/orgs/terminal-bench-science/tasks/regularized-game-proof/3>
- Context Rot, Quantified: <https://www.boolean.ai/blog/context-rot-quantified>
- FreeHand: <https://microsoft.github.io/FreeHand/>
- Exo: <https://exoharness.ai/>
- FrontierHarness leaderboard: <https://frontierharness.org/leaderboard/v1.0/>
