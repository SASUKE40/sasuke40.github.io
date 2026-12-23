---
title: "步骤，才是改进 Harness 的关键"
description: "老练的水管工用更少的步骤就能修好漏水。好的 Harness 也一样，而且它的步骤可以学。"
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

[上一篇文章](/zh-cn/p/code-is-all-you-need/)里，我介绍了只有一个工具的 Harness：Cody。在那之后，我一直在想一个更普遍的问题：如果你已经有了一个 Harness，怎么让它变得更好？

你可以重写系统提示词，加一个工具，删一个工具，或者改变上下文的管理方式。每个改动都可能有用，也都可能帮倒忙。你需要证据来告诉你下一步该改什么，而我的证据来自步骤。

## What：步骤是关键

一步就是 Agent 循环里的一轮：模型读取上下文，然后调用工具，或者结束。一次运行就是一串步骤。从这串步骤里，你能看出 Harness 告诉了模型什么，又有什么是模型只能自己去找的。

步骤不等于命令。模型可以把六条命令放进一步里，这样就少跑五轮循环，但要做的事情并没有变少。

{{< viz name="loop" title="一步一步看一次真实运行" note="Cody 用 Opus 5.5 运行 fix-git 任务。" >}}
| 步骤 | 做了什么 | 读取的 Token | 命令 |
|---|---|---|---|
| 1 | 找到仓库 | 930 | `pwd; ls; ls ~; find / -name .git ...` |
| 2 | 查看分支、reflog 和 stash | 1,250 | `git status; git branch -a; git log; git reflog; git stash list` |
| 3 | 检查丢失的提交 | 1,680 | `git show --stat c499730; git diff ... --stat` |
| 4 | 把它存到分支上，尝试合并 | 2,050 | `git branch recovered-stanford c499730; git merge recovered-stanford` |
| 5 | 对比冲突的两边 | 3,100 | `git diff ... -- _includes/about.md` |
| 6 | 解决冲突、提交并检查 | 4,470 | `git checkout --theirs _includes/about.md && git add ... && git commit` |
| 7 | 回复 | 4,970 | 无 |
{{< /viz >}}

**找一个你的 Harness 已经能通过的任务，逐步看一遍，问问自己：哪些步骤其实是不需要的？**

通过率告诉你 Harness 能不能用，步骤告诉你该修哪里。

## Why：老手需要的步骤更少

同一处漏水，叫来两个水管工。新手先检查水槽，回车上拿扳手，拧错了阀门，再试一次，最后修好了。老手关掉一个阀门，换掉一个垫圈，就走了。

两个人都修好了漏水。如果你只看水龙头还滴不滴水，他们看起来一样好。差别都在步骤里。

多余的步骤对 Agent 来说代价更大。模型每走一步都要重新读一遍上下文，而多余步骤的输出会一直留在上下文里，之后的每一步都要为它买单。你付费的输入量，大致等于步骤数乘以上下文的平均大小。这两样都值得优化。

{{< viz name="simulator" title="步骤的成本是怎么累积的" note="这是推算，不是实测数据。假设每一步增加的 Token 数相同，并且缓存从不失效。" >}}
{{< /viz >}}

把第一个滑块从 30 拖到 60：步骤数翻了一倍，总输入却涨到了将近四倍。而缓存命中率几乎没动，只从 94% 变成了 97%。

[FreeHand](https://microsoft.github.io/FreeHand/) 是微软做的一个基于 bash 的 Harness，它的网站给出了一个很清楚的例子。在 Terminal-Bench 4 的一个任务上，mini-swe-agent 会在 30 秒后中断每条命令，模型只好不断轮询一个耗时很长的任务。403 次调用里有 334 次是轮询，整次运行花了 $71.45。FreeHand 让模型自己设置超时时间，同一个任务只用了 42 次调用，花费 $2.47。FreeHand 的网站统计的是调用次数，和我说的步骤不一定完全对应。

{{< viz name="polling" title="一个超时设置，带来了大部分调用" note="来源：[FreeHand](https://microsoft.github.io/FreeHand/)，Terminal-Bench 4，ctr-optimization。" >}}
| Harness | 调用次数 | 轮询次数 | 成本 |
|---|---|---|---|
| mini-swe-agent | 403 | 334 | $71.45 |
| FreeHand | 42 | 未公布 | $2.47 |
{{< /viz >}}

我自己的运行也是这样。我用 3 个模型、4 个任务评测过 8 个 Harness，这次取出其中通过的试验，把同一模型、同一任务下的 Harness 两两配对。其中有 191 对的成本和步骤数都不相同，而在 139 对（73%）里，步骤更少的 Harness 也更便宜。

### 缓存命中率已经拉不开差距

过去，提高缓存命中率是让 Harness 更便宜的办法。现在大多数 Harness 都已经吃到了这份红利。11 月，我在 Runta 发布了 [FrontierHarness Eval v1.1](https://runta.com/blog/introducing-frontierharness-eval-v1-1/)，用 5 个模型、62 个任务测试了 22 种 Harness 配置。在通过的试验里，每种配置的平均命中率都在 87.0% 到 95.7% 之间，其中 18 种达到了 91% 或更高。

原因就是只追加（append-only）的上下文。每一步只在末尾添加内容，前面的部分保持不变，所以服务商几乎可以从缓存里读出整个请求。以 Pi 的一次运行为例，第 9 次请求发送了 16,351 个 Token，其中 15,936 个来自缓存。

既然大家的命中率都很高，命中率就解释不了为什么有的 Harness 更贵。我们拿四个因素和每次通过的成本做了对比：

{{< viz name="factors" title="四个因素里，步骤和成本的关系最明显" note="来源：[FrontierHarness Eval v1.1](https://runta.com/blog/introducing-frontierharness-eval-v1-1/)，5 个模型的平均值。缓存命中率和步骤数只统计通过的试验。缓存命中率的横轴从 86% 开始。" >}}
| Harness | 首次请求（Token） | 工具数 | 缓存命中率 | 每次通过的步骤数 | 每次通过的成本 |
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

选择一个因素，看看它和成本的关系。步骤数与每次通过成本的秩相关系数是 +0.51，另外三个都在 −0.03 到 +0.02 之间。不过样本只有 22 个 Harness，+0.51 只是个粗略的数字：我做了重采样，95% 的结果大约落在 +0.1 到 +0.8 之间。这个关系也有一部分是必然的，因为每多一步就多一次付费请求。命中率的范围只有 87.0% 到 95.7%，而步骤数从 24.8 到 73.5 不等。

缓存命中的 Token 很便宜，但不是免费的，而且每一步都要把整个上下文重新发送一遍。在所有试验里，缓存输入占了成本的 42%，比输出和未缓存的输入都高。想降低这部分成本，就要少发几次上下文，并且让它保持精简。

命中率低仍然会吃亏。在 DeepSeek 上，Cline CLI 有 86% 的输入来自缓存，OpenCode v1 是 97%。Cline CLI 发送的输入也多了一倍，每个任务的成本是后者的 5 倍。所以，别无意中破坏了缓存。

但也不要盯着某个固定的命中率。第一次请求没有缓存可读，所以哪怕缓存完全正常，步骤少的运行命中率也会偏低。按上面滑块的默认值，6 步的运行命中率是 74%，20 步是 91%。Cody 那次 fix-git 运行的命中率只有 73%，却是 8 个 Harness 里最便宜的。你要确认的是，每次请求都从缓存里读到了上一次请求的内容。如果没问题，就去优化步骤。

### 更少的步骤来自模型的训练

老手修得快，靠的是多年的练习。模型的练习则来自后训练。前沿模型在写代码和运行命令上接受了大量训练，早就知道怎么在一步里做好几件事。**好的 Harness 会充分利用这些训练，并且不去碍事。**

FreeHand 的网站展示了 Harness 碍事时会怎样。在 OSWorld 2.1 的一个任务上，用的是 GPT-6 Astra，Codex 提供了 20 多个 GUI 工具，模型每做一个动作、每截一张图都要单独调用一次。它一共调用了 430 次，花了 $57.45，最后还是没订到票。在 FreeHand 里，同一个模型写脚本一次执行很多动作，只花 $9.95 就订到了票。

我在 Cody 上犯过同样的错误。为了帮模型省事，我预置了 `read`、`search`、`edit` 和 `shell` 这几个辅助函数。在其中一次运行里，32 次代码调用有 31 次都用到了它们。模型把 Python 当成了一组固定的工具，不再自己写函数。后来我删掉了这些辅助函数，现在 Cody 只给模型纯 Python。

该帮多少忙，取决于模型。FreeHand 的作者在 Terminal-Bench 4 上对比了 FreeHand 和 Claude Code，只更换模型。用 Claude Opus 5.5 时，FreeHand 高出 7.0 分。用 Claude Sonnet 5.5 时，它低了 6.7 分。图里的六个模型都符合这个规律：在官方 Harness 得分最低的三个模型上，FreeHand 落后；在另外三个上，它领先。其中最小的领先只有 2.5 分，可能只是噪声。我的理解是，能力弱一些的模型仍然需要 Harness 的引导。随着模型变强，我预计这些引导会越来越多地变成多余的步骤。

{{< viz name="lead" title="哪个 Harness 更好，取决于模型" note="Terminal-Bench 4 得分之差，单位为分。来源：[FreeHand](https://microsoft.github.io/FreeHand/)，5 轮平均值。" >}}
| 模型 | 官方 Harness | 官方 Harness 得分（%） | FreeHand 得分（%） |
|---|---|---|---|
| GPT-6 Sol | Codex | 34.9 | 29.2 |
| Claude Sonnet 5.5 | Claude Code | 41.6 | 34.9 |
| DeepSeek V4.1 Flash | DeepSeek Harness | 28.9 | 23.8 |
| GPT-6 Astra | Codex | 54.6 | 57.1 |
| Claude Opus 5.5 | Claude Code | 54.9 | 61.9 |
| Gemini 4 Carbon | Gemini CLI | 49.5 | 57.1 |
{{< /viz >}}

### 有些步骤值得花钱

步骤更少，不一定就更便宜。我把同一模型上的同一任务算作一组，在 10 组里，只有 2 组是步骤最少的 Harness 最便宜。在 FrontierHarness 里，MiniMax Code 每次通过用的步骤最多（73.5 步），成本却是 22 个里第 9 低的。每一步的大小同样重要：读 18,000 个 Token 的一步，比读 1,000 个 Token 的一步更贵。

还有些步骤能保证结果。跑测试的那一步要花 Token，但它能在运行结束前发现错误。

老手离开之前，也会打开水龙头试一试。去掉没有用的步骤，留下检查结果的步骤。

## How：向老练的 Harness 学习

新手水管工靠看老手干活来进步。你也可以这样研究老练的 Harness，因为每次运行都会留下步骤记录。

{{< viz name="cycle" title="改进循环" >}}
{{< /viz >}}

### 1. 准备可靠的任务和评分器

选一个接近你实际工作的任务。写一个检查结果的评分器，不要相信 Agent 自己的说法。没有评分器的话，第一步就放弃的 Harness 看起来反而最高效。

所有 Harness 的步骤都要用同一种方式来数。我一开始就数错了：我把轨迹里的每条记录都算作一步，而这些记录包括系统提示词和用户消息。Claude Code 的轨迹开头有一条这样的记录，Grok Build 有四条。按这种数法，Opus 5.5 上的 fix-git 用了 7 到 11 步。如果只数模型的轮次，8 个 Harness 都是 6 步或 7 步。

本文里的 73% 用的是修正后的数字，前提是每个 Harness 每次运行多出的记录数都一样。FrontierHarness 目前统计的仍然是轨迹记录数。

### 2. 用其他 Harness 跑同一个任务

任务、模型和推理强度都保持不变，只换 Harness。如果连模型也换了，你就分不清差别是谁带来的。

每个 Harness 都有自己的安装方式、API 格式和配置，手动搭建很慢。为此，我在 [Runta](https://dashboard.runta.com) 里做了一套评测系统，目前是预览版。你选好数据集、模型和推理强度，再勾选要对比的 Harness，就可以一起启动。你也可以跑自己的 Harness。

![在 Runta 中新建评测：一个数据集、一个模型，选中了 40 个 Harness。](runta-evaluation.png)

Runta 会列出每次试验的得分、耗时和成本。你可以对比各个 Harness 在同一个任务上的表现，再打开任意一次运行查看。

![Runta 中的一个作业，许多 Harness 在跑同一个 kv-store-grpc 任务。](runta-rollouts.webp)

对比之前，先检查有没有报错。在这个作业里，有 834 次试验以报错结束。一个根本没启动起来的 Harness，它的步骤说明不了任何问题。

### 3. 把步骤并排对比

打开一次运行，阅读它的轨迹。每一步都会显示模型的推理、命令、Token 数和成本。

![Runta 中 Pi 的一条轨迹。第 1 条记录是用户消息，所以列出的 9 步实际是 8 轮模型调用。](runta-trajectory.webp)

找一个比你的 Harness 用了更少步骤的，把两次运行对齐。我对比了 [Cody](https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce/trials/9bc9107b-384e-4120-9236-d5684e1385b9) 和 [Claude Code](https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce/trials/ed400f26-9608-4e00-9a9f-4f2a9bca417b) 在 fix-git 上的运行。这个任务要求 Agent 找回一个丢失的提交，并把它合并到 master。

{{< viz name="trace" title="同一个任务，逐步对齐" note="点击一行可以展开或收起命令。两次运行都使用 Opus 5.5。" >}}
| 这一步做什么 | Cody | Cody 的命令 | Cody 的 Token | Claude Code | Claude Code 的命令 | Claude Code 的 Token |
|---|---|---|---|---|---|---|
| 找到仓库 | 第 1 步 | `pwd; ls; ls ~; find / -name .git ...` | 930 | 无 | 无 | 无 |
| 查看分支、reflog 和 stash | 第 2 步 | `git status; git branch -a; git log; git reflog; git stash list` | 1,250 | 第 1 步 | `git branch -a && git reflog -20 && git stash list && git status` | 17,500 |
| 检查丢失的提交 | 第 3 步 | `git show --stat c499730; git diff ... --stat` | 1,680 | 第 2 步 | `git show --stat c499730 && git log --graph ... && git diff ... --stat` | 17,800 |
| 把它存到分支上，尝试合并 | 第 4 步 | `git branch recovered-stanford c499730; git merge recovered-stanford` | 2,050 | 第 3 步 | `git branch move-to-stanford c499730 && git merge move-to-stanford` | 18,300 |
| 对比冲突的两边 | 第 5 步 | `git diff ... -- _includes/about.md` | 3,100 | 第 4 步 | `git diff; git diff ... -- _includes/about.md` | 18,600 |
| 解决冲突、提交并检查 | 第 6 步 | `git checkout --theirs _includes/about.md && git add ... && git commit` | 4,470 | 第 5 步 | `git checkout --theirs _includes/about.md && git add ... && git commit` | 20,400 |
| 回复 | 第 7 步 | 最终消息 | 4,970 | 第 6 步 | 最终消息 | 20,900 |
{{< /viz >}}

两个 Harness 做的事情和顺序都一样，只差一步。Cody 先跑了 `pwd`、`ls`，又用 `find` 去找 `.git`。Claude Code 一上来就查看分支和 reflog。

这种对比可以交给 Agent 来做，上面的对比就是我让 Agent 做的。把两条轨迹和你的 Harness 源码一起交给它，可以从这段提示词开始：

```text
这里有同一个模型、同一个任务的两条轨迹。一条来自我的 Harness，
另一条来自步骤更少的 Harness。

1. 只统计模型的轮次，把两边的步骤对齐。
2. 列出只有我的 Harness 才需要的步骤，并引用每一步的原文。
3. 在我的 Harness 代码里，找出导致每个多余步骤的地方。
4. 给出能去掉它的最小改动。

保留用来检查结果的步骤。
```

一定要附上轨迹。没有轨迹，Agent 就只能猜你的 Harness 哪里有问题。

### 4. 把这一步搬进自己的代码

想一想，老练的 Harness 为什么可以跳过这一步。两次运行用的是同一个模型，所以先从 Harness 上找原因。在沙箱模式之外，Cody 的系统提示词没有告诉模型当前的工作目录，模型只好自己去找。Grok Build 则在最开始的消息里就给出了工作区路径，它的第一条命令直接进入了仓库。

所以 Cody 要测试的改动只有一行：把工作目录告诉模型。我还没有测过，而且每个 Harness 只跑了一次，证明不了它一定有用。Grok Build 虽然跳过了寻找仓库这一步，但同样用了 7 步，和 Cody 一样多。轨迹能告诉你具体该测试什么改动，但不会告诉你结果。

加代码之前，先看看模型是不是本来就会做这一步。它可能只是缺一条信息，也可能需要你删掉某个把一个动作拆成五步的工具。

学的是这一步，不是整个 Harness。在这个任务上，Cody 仍然更便宜：$0.056 对 $0.090。Cody 第一步读了大约 900 个 Token，Claude Code 第一步读了 17,500 个。Cody 虽然多走一步，但总共只读了 18,500 个输入 Token，而 Claude Code 读了 113,500 个。我想要的是 Claude Code 的第一步，而不是它庞大的上下文。

### 5. 在其他任务上测试改动

每次只改一处，再把同样的任务跑一遍，有用才保留。然后，换一批调优时没用过的任务再跑。

单个基准上的小幅提升可能只是噪声。模型每次走的步骤都不完全一样，所以就算 Harness 没变，分数也会波动。每个任务多跑几次，再相信你看到的差别。

只背熟了一栋房子的新手，修不好下一栋。

### Harness 不能无限地自我改进

最近有些论文让 Agent 反复改写自己的 Harness。我在这篇文章里没有拿它们的结果当依据。

[RRSI](https://arxiv.org/abs/2609.24972) 正好说明了最主要的风险：过拟合。不加限制时，Agent 在调优任务上提高了 3.4 分，在没见过的基准上只提高了 0.6 分。RRSI 给每次改动加上了限制，论文报告在没见过的基准上提高了 3.9 分。但我仍然不认为加限制就能解决过拟合，因为 Agent 决定要不要保留一个改动，看的还是它在同一组任务上的得分。

[Harness²](https://arxiv.org/abs/2610.14224) 的做法不同。它针对每个任务改进 Harness，而且看不到分数。但即使是最小的配置，每个任务也要跑四次，所以我分不清有多少提升其实来自多跑的那几次。它还会把经验留给之后的任务，我怀疑这些经验只是贴合了这个基准。作者把一个基准上的经验搬到另一个基准，只多了 0.5 到 2.9 分。在我看来，这么小的提升更像是噪声。

我不相信不改变模型权重就能实现递归自我改进（RSI）。能力在权重里。Harness 可以浪费这份能力，也可以帮模型把它用好，但替代不了更好的模型。等多余的步骤都去掉了，下一次大的提升只能来自权重。

这也是我向其他 Harness 学习的原因：它们让我看到，同一个模型本来就可以跳过哪些步骤。

## 结论

想改进 Harness，就去研究它的步骤：

1. 准备一个你信得过的任务和评分器。
2. 用其他 Harness 跑这个任务。
3. 让 Agent 找出只有你的 Harness 才需要的步骤。
4. 修改导致这些步骤的代码。
5. 在新的任务上测试改动。

缓存能带来的好处，大多数 Harness 都已经拿到了。我预计下一波提升会来自更少的步骤和更小的上下文，而模型在训练中已经学会了其中的大部分本领。向老练的 Harness 学习，然后放手让模型发挥它已经会的东西。

## 参考资料

- [Introducing FrontierHarness Eval v1.1](https://runta.com/blog/introducing-frontierharness-eval-v1-1/)
- [FreeHand 源码](https://github.com/microsoft/FreeHand)
- [Cody 源码](https://github.com/SASUKE40/cody)
- [Opus 5.5 上的 fix-git 和 shadow-relay 运行](https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce)
