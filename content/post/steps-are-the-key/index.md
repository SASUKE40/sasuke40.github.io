---
title: "Steps Are the Key to a Better Harness"
description: "An expert plumber fixes the leak in fewer steps than a junior one. A good harness works the same way, and you can learn its steps."
slug: steps-are-the-key
image: cover.png
date: 2026-12-23T00:00:00-08:00
author: Edward Elric
tags:
  - AI Agent
  - Harness
  - Evaluation
  - LLM
categories:
  - AI
  - Engineering
---

In [my last post](/p/code-is-all-you-need/) I wrote about Cody, a harness with one tool. A more general question has stayed with me since then. If you already have a harness, how do you make it better?

You can rewrite the system prompt, add a tool, remove a tool, or change how the harness manages context. Each change can help, and each can hurt. You need evidence that tells you which change to make next. I get that evidence from the steps.

## What: steps are the key

A step is one turn of the agent loop. The model reads its context, then it calls a tool or finishes. A run is a list of steps. That list shows what the harness told the model, and what the model had to find out for itself.

A step isn't the same as a command. The model can put six commands into one step, and that saves five trips through the loop. The amount of work stays the same.

{{< viz name="loop" title="Step through a real run" note="Cody on a task called fix-git, with Opus 5.5." >}}
| Step | What happens | Tokens read | Command |
|---|---|---|---|
| 1 | Find the repository | 930 | `pwd; ls; ls ~; find / -name .git ...` |
| 2 | Check the branches, reflog, and stash | 1,250 | `git status; git branch -a; git log; git reflog; git stash list` |
| 3 | Inspect the lost commit | 1,680 | `git show --stat c499730; git diff ... --stat` |
| 4 | Save it to a branch and try the merge | 2,050 | `git branch recovered-stanford c499730; git merge recovered-stanford` |
| 5 | Compare both sides of the conflict | 3,100 | `git diff ... -- _includes/about.md` |
| 6 | Resolve, commit, and check | 4,470 | `git checkout --theirs _includes/about.md && git add ... && git commit` |
| 7 | Reply | 4,970 | None |
{{< /viz >}}

**Take a task that your harness already passes. Look at every step, and ask which steps the task didn't need.**

The pass rate tells you whether a harness works. The steps tell you what to fix.

## Why: an expert needs fewer steps

Call two plumbers for the same leak. The junior plumber checks the sink, goes back to the van for a wrench, opens the wrong valve, tries again, and fixes the leak. The expert closes one valve, replaces one washer, and leaves.

Both plumbers fixed the leak. If you only check whether the tap drips, they look equally good. The steps show the difference.

A wasted step costs an agent more than it costs a plumber. The model reads its context again on every step. The output of a wasted step stays in that context, so every later step pays for it too. The input you pay for is roughly the number of steps times the average size of the context. Work on both.

{{< viz name="simulator" title="How steps add up" note="This is arithmetic, not measured data. It assumes that every step adds the same number of tokens and that the cache never misses." >}}
{{< /viz >}}

Move the first slider from 30 to 60. The number of steps doubles, and the total input almost quadruples. The cache hit rate barely moves, from 94% to 97%.

[FreeHand](https://microsoft.github.io/FreeHand/), a bash-based harness from Microsoft, reports a clear example. On one Terminal-Bench 4 task, mini-swe-agent stopped every command after 30 seconds. The model had to poll a long job, and 334 of its 403 calls were polling. The run cost $71.45. FreeHand lets the model set its own timeout, and it finished the same task in 42 calls for $2.47. FreeHand's site counts calls, which may not match my definition of a step exactly.

{{< viz name="polling" title="One timeout setting caused most of the calls" note="Source: [FreeHand](https://microsoft.github.io/FreeHand/), Terminal-Bench 4, ctr-optimization." >}}
| Harness | Calls | Polling calls | Cost |
|---|---|---|---|
| mini-swe-agent | 403 | 334 | $71.45 |
| FreeHand | 42 | Not reported | $2.47 |
{{< /viz >}}

My own runs show the same pattern. I took the passing trials from my own evaluations of 8 harnesses, on 4 tasks and 3 models, and paired the harnesses that ran the same task on the same model. Cost and steps both differed in 191 pairs. In 139 of them, or 73%, the harness with fewer steps was also cheaper.

### Cache hit rate no longer separates harnesses

A higher cache hit rate used to be the way to make a harness cheaper. Most harnesses have already made that gain. In November I published [FrontierHarness Eval v1.1](https://runta.com/blog/introducing-frontierharness-eval-v1-1/) at Runta, which tested 22 harness configurations with 5 models on 62 tasks. In the trials that passed, every configuration had an average hit rate between 87.0% and 95.7%. For 18 of the 22, it was 91% or more.

Append-only context explains these numbers. Each step adds to the end of the context and leaves the rest unchanged, so the provider can read almost the whole request from its cache. In one Pi run, request 9 sent 16,351 tokens, and 15,936 of them came from the cache.

If every harness has a high hit rate, the hit rate can't explain why one costs more than another. We compared four factors with the cost per passed task:

{{< viz name="factors" title="Of the four, steps track the cost best" note="Source: [FrontierHarness Eval v1.1](https://runta.com/blog/introducing-frontierharness-eval-v1-1/), averages over 5 models. Cache hit rate and steps cover passed trials only. The x-axis for cache hit rate starts at 86%." >}}
| Harness | First request (tokens) | Tools | Cache hit rate | Steps per pass | Cost per pass |
|---|---|---|---|---|---|
| mini-SWE-agent | 882 | 1 | 93.7% | 38.2 | $1.29 |
| Pi | 1,456 | 4 | 94.0% | 28.0 | $0.976 |
| DeepSeek Harness: Minimal | 2,132 | 10 | 94.8% | 34.9 | $1.15 |
| Cline CLI | 2,911 | 4 | 88.2% | 33.7 | $1.19 |
| DeepSeek Harness: Standard | 5,166 | 23 | 94.5% | 32.1 | $1.27 |
| OpenCode v2 | 5,572 | 13 | 93.7% | 27.5 | $0.978 |
| DeepSeek Harness: Creator | 5,749 | 24 | 94.5% | 34.1 | $1.27 |
| Maka | 6,209 | 29 | 90.2% | 24.8 | $1.13 |
| Exo | 6,296 | 23 | 89.3% | 46.4 | $1.36 |
| DeepSeek Harness: Code | 6,673 | 1 | 93.8% | 28.4 | $1.32 |
| Antigravity CLI | 6,952 | 12 | 95.7% | 46.3 | $1.63 |
| OpenCode v1 | 7,080 | 10 | 93.3% | 26.8 | $1.12 |
| Oh My Pi | 7,408 | 11 | 91.1% | 26.2 | $0.983 |
| Codex CLI | 8,329 | 13 | 93.0% | 34.9 | $0.937 |
| Claude Code | 10,744 | 12 | 91.7% | 36.3 | $1.55 |
| ZCode | 10,844 | 17 | 92.7% | 26.5 | $1.06 |
| Grok Build | 11,316 | 25 | 92.4% | 29.7 | $1.20 |
| Hermes Agent | 12,215 | 19 | 91.8% | 28.8 | $1.16 |
| MiniMax Code | 12,334 | 19 | 92.3% | 73.5 | $1.14 |
| GitHub Copilot CLI | 13,047 | 19 | 87.0% | 30.3 | $1.38 |
| Alma | 16,996 | 17 | 91.1% | 28.3 | $1.22 |
| KimiCode | 21,365 | 26 | 92.9% | 32.5 | $1.09 |
{{< /viz >}}

Choose a factor to see how it relates to cost. Steps have a rank correlation of +0.51 with the cost per pass. The other three are between −0.03 and +0.02. With only 22 harnesses, the +0.51 is a rough number. When I resampled them, 95% of the results fell between about +0.1 and +0.8. Part of the link is also automatic, because each step is another paid request. The hit rates only cover 87.0% to 95.7%, while the steps cover 24.8 to 73.5.

A cached token is cheap, but it isn't free, and every step sends the whole context again. Over all the trials, cached input was 42% of the cost, more than output or uncached input. To cut that cost, send the context fewer times and keep it small.

A low hit rate still hurts. With DeepSeek, Cline CLI read 86% of its input from the cache, and OpenCode v1 read 97%. Cline CLI also sent twice as much input, and it cost 5 times as much per task. Don't break the cache by accident.

Don't chase a fixed hit rate either. The first request has nothing to read from the cache, so a short run has a lower rate even when the cache works perfectly. With the default sliders above, a run of 6 steps gets 74%, and a run of 20 gets 91%. Cody's fix-git run got 73%, and it was the cheapest of the 8 harnesses. Check that each request reads the previous one from the cache. If it does, work on the steps.

### Fewer steps come from the model's training

An expert plumber is fast because of years of practice. A model gets its practice in post-training. Frontier models train heavily on writing code and running commands, so they already know how to do several things in one step. **A good harness makes the most of that training and stays out of its way.**

FreeHand's site shows what happens when a harness gets in the way. On one OSWorld 2.1 task with GPT-6 Astra, Codex offered more than 20 GUI tools. The model spent a separate call on every action and every screenshot. It made 430 calls, cost $57.45, and failed to book the tickets. In FreeHand, the same model wrote scripts that ran many actions at once, and it booked the tickets for $9.95.

I made the same mistake in Cody. I gave the model ready-made `read`, `search`, `edit`, and `shell` helpers to save it some work. In one run, 31 of its 32 code calls used them. The model treated Python as a fixed set of tools and didn't write functions of its own. I removed the helpers, and Cody now gives the model plain Python.

The right amount of help depends on the model. FreeHand's authors compared FreeHand with Claude Code on Terminal-Bench 4 and changed only the model. With Claude Opus 5.5, FreeHand scored 7.0 points higher. With Claude Sonnet 5.5, it scored 6.7 points lower. The pattern holds for the six models in the chart. FreeHand trails on the three with the lowest first-party scores, and leads on the other three. The smallest lead, 2.5 points, may be noise. My reading is that a less capable model still needs guidance from the harness. As models improve, I expect more of that guidance to become wasted steps.

{{< viz name="lead" title="The best harness depends on the model" note="Difference in Terminal-Bench 4 score, in points. Source: [FreeHand](https://microsoft.github.io/FreeHand/), mean of 5 rounds." >}}
| Model | First-party harness | First-party score (%) | FreeHand score (%) |
|---|---|---|---|
| GPT-6 Sol | Codex | 34.9 | 29.2 |
| Claude Sonnet 5.5 | Claude Code | 41.6 | 34.9 |
| DeepSeek V4.1 Flash | DeepSeek Harness | 28.9 | 23.8 |
| GPT-6 Astra | Codex | 54.6 | 57.1 |
| Claude Opus 5.5 | Claude Code | 54.9 | 61.9 |
| Gemini 4 Carbon | Gemini CLI | 49.5 | 57.1 |
{{< /viz >}}

### Some steps are worth their cost

Fewer steps don't always mean a lower cost. In my runs, the harness with the fewest steps was the cheapest in only 2 of 10 groups, where a group is one task on one model. In FrontierHarness, MiniMax Code took the most steps per pass, 73.5, and was still the 9th cheapest of 22. The size of each step matters too. A step that reads 18,000 tokens costs more than a step that reads 1,000.

Some steps also protect the result. A step that runs the tests costs tokens, and it can catch a mistake before the run ends.

An expert plumber also runs the tap before leaving. Remove the steps that do nothing, and keep the steps that check the work.

## How: learn from the senior harness

A junior plumber improves by watching a senior plumber work. You can study a senior harness the same way, because every run leaves a record of its steps.

{{< viz name="cycle" title="The improvement loop" >}}
{{< /viz >}}

### 1. Build a solid task and grader

Choose a task that looks like your real work. Write a grader that checks the result, and don't trust what the agent says about it. Without a grader, a harness that gives up on step 1 looks like the most efficient one.

Count steps the same way for every harness. I got this wrong at first. I counted every entry in the trajectory, and those entries include the system prompt and the user messages. Claude Code's trajectory starts with one such entry, and Grok Build's starts with four. Counted that way, the fix-git runs on Opus 5.5 took 7 to 11 steps. If you count only the model's turns, all 8 harnesses took 6 or 7.

The 73% in this post uses corrected counts. I assumed that each harness adds the same number of extra entries in every run. FrontierHarness still counts trajectory entries.

### 2. Run other harnesses on the same task

Keep the task, the model, and the reasoning effort the same, and change only the harness. If you change the model too, you can't tell which one made the difference.

Each harness has its own installer, API format, and settings, so a manual setup is slow. I built an evaluation system for this work in [Runta](https://dashboard.runta.com), and it is now in preview. You choose a dataset, a model, and a reasoning effort. Then you select the harnesses and start them together. You can also run your own harness.

![A new evaluation in Runta with one dataset, one model, and 40 harnesses selected.](runta-evaluation.png)

Runta lists each trial with its reward, duration, and cost. You can compare the harnesses on one task, then open any run.

![One job in Runta, with many harnesses on the same kv-store-grpc task.](runta-rollouts.webp)

Check for errors before you compare anything. In this job, 834 trials ended in an error. A harness that never started tells you nothing about its steps.

### 3. Compare the steps side by side

Open a run and read its trajectory. Each step shows the model's reasoning, the command, the tokens, and the cost.

![A Pi trajectory in Runta. Entry 1 is the user message, so the 9 listed steps are 8 model turns.](runta-trajectory.webp)

Choose a harness that finished the task in fewer steps than yours, and line up the two runs. I compared [Cody's run](https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce/trials/9bc9107b-384e-4120-9236-d5684e1385b9) with [Claude Code's run](https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce/trials/ed400f26-9608-4e00-9a9f-4f2a9bca417b) on fix-git. The agent has to find a lost commit and merge it into master.

{{< viz name="trace" title="The same task, lined up" note="Select a row to show or hide the commands. Both runs used Opus 5.5." >}}
| What the step does | Cody | Cody command | Cody tokens | Claude Code | Claude Code command | Claude Code tokens |
|---|---|---|---|---|---|---|
| Find the repository | Step 1 | `pwd; ls; ls ~; find / -name .git ...` | 930 | None | None | None |
| Check the branches, reflog, and stash | Step 2 | `git status; git branch -a; git log; git reflog; git stash list` | 1,250 | Step 1 | `git branch -a && git reflog -20 && git stash list && git status` | 17,500 |
| Inspect the lost commit | Step 3 | `git show --stat c499730; git diff ... --stat` | 1,680 | Step 2 | `git show --stat c499730 && git log --graph ... && git diff ... --stat` | 17,800 |
| Save it to a branch and try the merge | Step 4 | `git branch recovered-stanford c499730; git merge recovered-stanford` | 2,050 | Step 3 | `git branch move-to-stanford c499730 && git merge move-to-stanford` | 18,300 |
| Compare both sides of the conflict | Step 5 | `git diff ... -- _includes/about.md` | 3,100 | Step 4 | `git diff; git diff ... -- _includes/about.md` | 18,600 |
| Resolve, commit, and check | Step 6 | `git checkout --theirs _includes/about.md && git add ... && git commit` | 4,470 | Step 5 | `git checkout --theirs _includes/about.md && git add ... && git commit` | 20,400 |
| Reply | Step 7 | Final message | 4,970 | Step 6 | Final message | 20,900 |
{{< /viz >}}

Both harnesses did the same work in the same order, except for one step. Cody started with `pwd`, `ls`, and a `find` for `.git`. Claude Code started with the branches and the reflog.

You can ask an agent to do this comparison, and I used one to make the comparison above. Give the agent both trajectories and the source code of your harness. You can start with this prompt:

```text
Here are two trajectories of the same task on the same model. One is from
my harness. The other is from a harness that needed fewer steps.

1. Count only model turns, and line up the steps.
2. List the steps that only my harness needed. Quote each one.
3. Find the code in my harness that caused each extra step.
4. Suggest the smallest change that removes it.

Keep the steps that verify the work.
```

Always include the trajectories. Without them, the agent can only guess at what your harness does wrong.

### 4. Bring the step into your own code

Ask why the senior harness could skip the step. Both runs used the same model, so look at the harness first. Outside sandbox mode, Cody's system prompt doesn't tell the model its working directory, so the model has to look for it. Grok Build puts the workspace path in its first messages, and its first command went straight to the repository.

The change to test in Cody is one line that gives the model its working directory. I haven't tested it yet, and one run per harness doesn't prove that it will help. Grok Build skipped the search and still took 7 steps, the same as Cody. The trace gives you a specific change to test. It doesn't tell you the result.

Before you add code, check whether the model already knows how to do the step. The model may only need one missing fact. It may also need you to remove a tool that splits one action into five.

Copy the step, not the whole harness. Cody was still cheaper on this task, at $0.056 against $0.090. Its first step read about 900 tokens, and Claude Code's first step read 17,500. Cody took one more step, but it read 18,500 input tokens in total, and Claude Code read 113,500. I want Claude Code's first step without its large context.

### 5. Test the change on other tasks

Make one change, and run the same tasks again. Keep the change only if it helps. Then run tasks that you didn't use for tuning.

A small gain on one benchmark can be noise. The model doesn't take the same steps every time, so the score moves even when the harness stays the same. Run each task several times before you trust a difference.

A junior plumber who memorizes one house can't fix the next one.

### A harness can't improve itself forever

Some recent papers let an agent rewrite its own harness again and again. I don't build on their results here.

[RRSI](https://arxiv.org/abs/2609.24972) shows the main risk, which is overfitting. Without limits, the agent raised the score on its tuning tasks by 3.4 points, and the score on unseen benchmarks by only 0.6. RRSI adds limits on each change, and the paper reports a gain of 3.9 points on the unseen benchmarks. I still don't think that limits can fix overfitting. The agent keeps a change because it scores well on one set of tasks.

[Harness²](https://arxiv.org/abs/2610.14224) works differently. It refines the harness for each task and never sees the score. Even its smallest setup runs each task four times, so I can't tell how much of the gain comes from the extra runs. It also saves lessons for later tasks, and I suspect that those lessons fit the benchmark. When the authors moved lessons from one benchmark to another, they added between 0.5 and 2.9 points. A gain that small looks like noise to me.

I don't believe that recursive self-improvement can happen without changing the model's weights. The skill is in the weights. A harness can waste that skill, or it can help the model use it. It can't replace a better model. Once the wasted steps are gone, the next big gain has to come from the weights.

That limit is also why I learn from other harnesses. They show me steps that the same model can already skip.

## Conclusion

To improve a harness, study its steps:

1. Build a task and a grader that you trust.
2. Run other harnesses on the task.
3. Ask an agent to find the steps that only your harness needed.
4. Change the code that caused them.
5. Test the change on new tasks.

The cache has already given most harnesses what it can. I expect the next gain to come from fewer steps and smaller contexts, and the model already has much of the training it needs. Learn from the senior harness, and let the model use what it knows.

## References

- [Introducing FrontierHarness Eval v1.1](https://runta.com/blog/introducing-frontierharness-eval-v1-1/)
- [FreeHand source code](https://github.com/microsoft/FreeHand)
- [Cody source code](https://github.com/SASUKE40/cody)
- [fix-git and shadow-relay runs on Opus 5.5](https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce)
