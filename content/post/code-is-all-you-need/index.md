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

## Code handles all four causes of context rot

Cody also addresses each of the four factors from earlier, because the model can read and edit its own context through code:

1. **Attention dilution:** data stays in Python variables, so the model never has to see the raw data.
2. **Momentum-induced collapse:** dead ends get deleted from the context with code.
3. **Signal-to-noise collapse:** code filters out irrelevant data before anything is printed.
4. **Lossy compaction:** the model manages its own context and writes its own summary, instead of relying on a separate compaction step.

![Write little to the context, and edit the context with code. A three-line snippet loads the history, keeps only the first and last two entries, and writes it back.](cody-context-rot.png "Write little to the context, and edit the context with code.<br>A three-line snippet loads the history, keeps only the first and last two entries, and writes it back.")

## Conclusion

**Code** is the only tool a harness needs. Frontier models like Opus, Fable, and Neon have had so much post-training on coding tasks that tool calling can shrink to a single tool: code. Half a year ago this wouldn't have worked with Sol 5.6 and other less capable models, because they hadn't been post-trained enough to orchestrate work through code.

Looking ahead, I think FnCall could become one of the most important pieces of infrastructure for coding agents: the environment they observe.

## References

- Terminal-Bench Science: <https://hub.harborframework.com/orgs/terminal-bench-science/datasets/terminal-bench-science>
- Cody: <https://github.com/SASUKE40/cody>
- Cody trajectories: <https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce/trials>
- Context Rot, Quantified: <https://www.boolean.ai/blog/context-rot-quantified>
- FreeHand: <https://microsoft.github.io/FreeHand/>
- Exo: <https://exoharness.ai/>
- FrontierHarness leaderboard: <https://frontierharness.org/leaderboard/v1.0/>
