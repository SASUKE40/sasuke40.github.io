---
title: "Code Is All You Need"
description: "Code Only 是下一代 Harness 范式"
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

如果你想设计最高效的 Harness，代码就是你所需要的一切（**Code Is All You Need**）。一个代码工具就能同时负责执行和上下文管理。

我一开始并不是想做 Harness，而是想弄明白 Context Rot（上下文腐化）是怎么发生的。这篇文章会提到最后为啥我做了 Harness。

## 故事从 Context Rot 开始

我的第一个实验是研究 Context Rot 的成因。我选取了 [Terminal-Bench Science](https://hub.harborframework.com/orgs/terminal-bench-science/datasets/terminal-bench-science) 上 GPT-6 Astra 和 Opus 5.5 的运行轨迹。排行榜每个任务跑三次，所以我挑了通过率为 2/3 或 1/3 的任务：模型显然有能力完成这些任务，那么失败的那一两次就能说明中途出了什么问题。对每个任务，我找到上下文开始腐化的那一步，再逐一分析失败的轨迹。

![Terminal-Bench Science 排行榜，每个任务跑三次。GPT-6 Astra 和 Opus 5.5 是我分析的两个模型。](tb-science-leaderboard.png)

我原以为大部分 Context Rot 是 Compaction（上下文压缩）造成的，但我错了：Compaction 只是次要原因。

![28 条失败轨迹，按开始失败时上下文窗口的占用程度分组。红点是开始失败的位置，纵轴是上下文长度。](context-rot-trajectories.png "28 条失败轨迹，按开始失败时上下文窗口的占用程度分组。<br>红点是开始失败的位置，纵轴是上下文长度。")

在 28 条失败轨迹中，只有 5 条是在 Compaction 之后立刻开始失败的。另有 5 条失败时窗口已占满 75% 以上，8 条在 40% 到 75% 之间，而最多的一组，共 10 条，失败时窗口占用还不到 40%。大多数运行在上下文远未接近上限时就已经偏离了轨道。

## 上下文为什么会腐化

继续深挖，我读到了 Boolean 的文章 [Context Rot, Quantified](https://www.boolean.ai/blog/context-rot-quantified)。核心结论是：只要我们不断往上下文里塞内容，Context Rot 就不可避免。

这让我对 Context Rot 有了更清晰的认识。它由四个因素造成：

1. **注意力稀释（Attention Dilution）**：上下文太长，模型分不清哪些内容才是重要的。
2. **惯性导致的崩溃（Momentum-induced Collapse）**：模型一旦走上某条路径，惯性会让它继续走下去，即使你已经要求它做别的事。
3. **信噪比崩溃（Signal-to-Noise Collapse）**：失效的信号，比如过期的文件内容，不断堆积，成为后续步骤的噪声。
4. **有损压缩（Lossy Compaction）**：上下文被压缩时，关键信息有时会丢失。

只有最后一个与 Compaction 有关，前三个仅仅是因为内容在不断追加。

## 如果我们从不往上下文里写东西呢？

那么该如何应对 Context Rot？我的下一个想法很简单：**如果我们从不往上下文里写东西呢？**

稍加思考后，我觉得完全不写风险太大，模型总得看到一些结果才能推进。更可行的做法是：尽可能少地往上下文里写。

有两个项目启发了我。[FreeHand](https://microsoft.github.io/FreeHand/) 只给模型提供 bash，但据我所知，它无法复用之前步骤中写过的程序，每条命令都要从头开始。[Exo](https://exoharness.ai/) 在沙箱中运行，并在执行时动态生成工具，因此更加通用，它也在 [FrontierHarness](https://frontierharness.org/leaderboard/v1.0/) 排行榜上降低了成本。

我需要比 bash 更通用的方案，**代码**自然成了答案。这个思路已经随处可见：MCP Code Mode、Pi Code Mode、Programmatic Tool Calling（PTC）等等。Anthropic 也说过，Coding Agent 就是通用 Agent。我们也已经看到模型用代码来生成视频、图片和音乐。

## Cody：只有一个工具的 Harness

于是我写了 [Cody](https://github.com/SASUKE40/cody)，一个唯一工具就是运行 Python 的 Harness。我用 Opus 5.5 在两个 Terminal-Bench 任务上做了评测：fix-git（一个简短的终端任务）和 shadow-relay（一个中等规模的安全任务），并用其他主流 Harness 跑了同样的任务作为对比。

![Opus 5.5 上每个任务的成本。Cody 在 fix-git 和 shadow-relay 上都是最便宜的 Harness。](cost-per-task.png)

Cody 在两个任务上都是最便宜的。在 fix-git 上，Cody 花费 $0.056，pi 是 $0.060，grok-build 是 $0.179。在 shadow-relay 上，Cody 花费 $0.49，openhands-sdk 是 $0.50，codex 是 $1.23，而 DeepSeek Harness 没能完成任务。

这和我的预期正好相反。只有一个工具，我以为 Agent 会需要更多步骤，成本会暴涨。但审查轨迹后我发现了原因：模型在前面的步骤中定义了辅助函数，并在后续轮次中复用它们，让上下文保持得非常干净整洁。

![模型在第一步定义了一个小小的 `sh()` 辅助函数，之后的步骤直接复用，而不必每次重新描述命令。](cody-define-reuse.png)

## 一个循环，一个工具

做编程语言的朋友给这种模式起过一个名字：**分阶段计算（Staged Computation）**。分阶段的程序是一步步构建起来的，前一阶段写下的代码会在后一阶段运行。Cody 也是这样工作的：每一轮，模型都可以在 Python 里定义函数、保存结果，下一轮直接在此基础上继续，而不必从头开始。我曾给 Cody 加过显式的阶段，用 `quote` 和 `splice` 跨阶段构建代码（[`fb291de`](https://github.com/SASUKE40/cody/commit/fb291de)），后来又把它删掉，改回单一的 Agent 循环（[`16f2f62`](https://github.com/SASUKE40/cody/commit/16f2f62)）。模型会自己安排分阶段的工作，不需要我们告诉它怎么做。

所以 Cody 就是一个循环、一个工具。据我所知，它是目前唯一一个既支持跨轮次复用代码、又让模型通过代码自己管理上下文的 Harness。下面是它和其他运行模型代码的 Harness 的对比：

| Harness | 跨轮次保留运行状态 | 保存代码供之后使用 |
|---|---|---|
| Cody | 是，在一个持久的 Python 会话中 | 是，模型定义的函数会一直可用 |
| Claude Code | 是，整个会话在同一个 VM 中 | 只能手动通过文件保存 |
| Pydantic AI | 是，限于一次运行之内 | 应用可以保存并重新加载整个 REPL |
| Anthropic MCP 模式 | 未说明 | 是，保存为 `./skills/*.ts`，供之后的脚本导入 |
| TanStack AI | 否 | 是，通过 `register_snippet` 或 `register_skill` |
| Cloudflare | 否 | 部分支持：应用保存代码片段，模型之后再运行 |
| OpenClaw、pi | 否 | 否，只能通过 `store`/`load` 保存少量 JSON 值 |

## 代码解决了 Context Rot 的全部四个成因

因为模型可以通过代码读取和编辑自己的上下文，Cody 也解决了前面提到的四个因素：

1. **注意力稀释**：数据留在 Python 变量里，模型不需要看到原始数据。
2. **惯性导致的崩溃**：死胡同可以通过代码从上下文中删除。
3. **信噪比崩溃**：代码在输出之前就过滤掉无关数据。
4. **有损压缩**：模型自己管理上下文、自己写摘要，而不依赖单独的压缩步骤。

![少往上下文里写，用代码编辑上下文。三行代码加载历史记录，只保留第一条和最后两条，再写回去。](cody-context-rot.png "少往上下文里写，用代码编辑上下文。<br>三行代码加载历史记录，只保留第一条和最后两条，再写回去。")

## 缓存命中率不是目标

如今的 Harness 太看重缓存命中率了。过去这对成本确实重要，因为价格上输出 Token 比输入 Token 贵，输入 Token 又比缓存命中的输入贵。但现在大多数 Harness 都采用只追加（append-only）的上下文，缓存命中率已经接近 90%–95%。所以我不确定缓存命中率现在是否还那么重要。就算是神，也没有无限的上下文；而只追加的上下文会不断变长，这正是它腐化的原因。

我的主张是：始终保持上下文小而短，让 Harness 用一个通用的工具自己去探索环境。在 Cody 里，这个工具就是代码。

## 对系统提示词和模型很敏感

Cody 对系统提示词和模型能力非常敏感。这也是它的工具用 Python 而不是 JavaScript 或其他语言的原因：大多数模型在 Python 上接受的后训练远多于其他语言，Python 是它们写得最可靠的语言。

对系统提示词的敏感程度让我很意外。早期我预置了一些常用的 Python 辅助函数（`read`、`search`、`edit` 和 `shell`），并在工具定义里介绍了它们（[`47727de`](https://github.com/SASUKE40/cody/commit/47727de)）。本意是帮模型省事，结果准确率反而下降了。[这条轨迹](https://hub.harborframework.com/orgs/sasuke40/jobs/be3da9fa-54fd-4e87-9dc9-060ade71768d/trials/9c1aae0e-d5e6-4d48-b107-d6503564e96f)展示了模型是怎么使用它们的：在 Gemini 4 Neon 上用仍带有这些辅助函数的 Cody（`16f2f62`）跑 coq-block-bound，32 次代码调用中有 31 次都用到了它们：

| 试验 | read() | edit() | shell() |
|---|---|---|---|
| [Coq · Neon](https://hub.harborframework.com/orgs/sasuke40/jobs/be3da9fa-54fd-4e87-9dc9-060ade71768d/trials/9c1aae0e-d5e6-4d48-b107-d6503564e96f) | 16 | 17 | 18 |

这次试验通过了，用了 35 步、$1.26，但模型把 Python 当成了一组固定的工具，而不是在自己写的代码之上继续构建。于是我把这些辅助函数删掉，改回纯 Python，让模型自己写函数（[`d7af4ab`](https://github.com/SASUKE40/cody/commit/d7af4ab)）。系统提示词也经历了同样的过程：在尝试了更长、指导更多的提示词之后（[`1ee6056`](https://github.com/SASUKE40/cody/commit/1ee6056)、[`e4f4615`](https://github.com/SASUKE40/cody/commit/e4f4615)），我又恢复了最初那个 533 个字符的提示词（[`86be5db`](https://github.com/SASUKE40/cody/commit/86be5db)）。

## 评测驱动开发

我用评测驱动开发（Evaluation-Driven Development，EDD）的方式构建 Cody。在修改系统提示词和工具定义的过程中，我在不同模型上把 Cody 和另外 7 个 Harness（Claude Code、Codex、DeepSeek Harness、Grok Build、OpenCode v2、OpenHands SDK 和 Pi）做对比，检验每次改动让工具调用变得更高效还是更低效。前面的成本结果就来自这些对比。

最新一次运行换到了另一个领域：[regularized-game-proof](https://hub.harborframework.com/orgs/terminal-bench-science/tasks/regularized-game-proof/3)，这是 Terminal-Bench Science 中的一个数学科学任务，要求用 Lean 4 完成一个关于正则化博弈的证明。这次[运行](https://hub.harborframework.com/orgs/sasuke40/jobs/3a2ce723-4642-468b-80a5-4ada71dcd8e5)让 8 个 Harness 都在 Gemini 4 Neon 上跑了一遍，其中 Claude Code、Cody 和 Pi 还在 GPT-6.3 Astra 上各跑了一次。全部 11 次试验都通过了。

下面是目前所有的对比结果，先按任务分组，再按模型分组。在每个模型内，通过的试验先按成本、再按步数排名；失败或出错的试验列在后面，不参与排名。步数来自每次试验的 Harbor 轨迹，n/a 表示 Harbor 没有记录这项数据。

**fix-git**（运行：[Opus 5.5](https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce)、[Gemini 4 Neon](https://hub.harborframework.com/orgs/sasuke40/jobs/ec006991-4b0e-4b3c-8b8b-ae4f4ba2943f)、[GPT-6.3 Astra](https://hub.harborframework.com/orgs/sasuke40/jobs/8eb21567-2aef-42c4-8922-ed9ececdf6ff)）

| 模型 | 排名 | Harness | 结果 | 成本 | 步数 |
|---|---|---|---|---|---|
| Opus 5.5 | 1 | **Cody** | 通过 | $0.056 | 9 |
| Opus 5.5 | 2 | Pi | 通过 | $0.060 | 8 |
| Opus 5.5 | 3 | DeepSeek Harness | 通过 | $0.065 | 9 |
| Opus 5.5 | 4 | OpenCode v2 | 通过 | $0.088 | 7 |
| Opus 5.5 | 5 | Claude Code | 通过 | $0.090 | 7 |
| Opus 5.5 | 6 | Codex | 通过 | $0.107 | 9 |
| Opus 5.5 | 7 | OpenHands SDK | 通过 | $0.127 | 8 |
| Opus 5.5 | 8 | Grok Build | 通过 | $0.179 | 11 |
| Gemini 4 Neon | 1 | DeepSeek Harness | 通过 | $0.093 | 14 |
| Gemini 4 Neon | 2 | Pi | 通过 | $0.203 | 15 |
| Gemini 4 Neon | 3 | OpenCode v2 | 通过 | $0.206 | 14 |
| Gemini 4 Neon | 4 | **Cody** | 通过 | $0.234 | 18 |
| Gemini 4 Neon | 5 | Codex | 通过 | $0.248 | 19 |
| Gemini 4 Neon | 6 | OpenHands SDK | 通过 | $0.290 | 19 |
| Gemini 4 Neon | 7 | Claude Code | 通过 | $0.298 | 17 |
| Gemini 4 Neon | 8 | Grok Build | 通过 | $0.420 | 27 |
| GPT-6.3 Astra | 1 | **Cody** | 通过 | $0.103 | 9 |
| GPT-6.3 Astra | 2 | DeepSeek Harness | 通过 | $0.104 | 9 |
| GPT-6.3 Astra | 3 | Pi | 通过 | $0.144 | 8 |
| GPT-6.3 Astra | 4 | OpenCode v2 | 通过 | $0.200 | 10 |
| GPT-6.3 Astra | 5 | Codex | 通过 | $0.212 | 11 |
| GPT-6.3 Astra | 6 | Claude Code | 通过 | $0.325 | 8 |
| GPT-6.3 Astra | 7 | OpenHands SDK | 通过 | $0.375 | 18 |
| GPT-6.3 Astra | 8 | Grok Build | 通过 | $1.179 | 29 |

**shadow-relay**（运行：[Opus 5.5](https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce)、[Gemini 4 Neon](https://hub.harborframework.com/orgs/sasuke40/jobs/bab76af5-f087-478b-8e7a-34d3f37e4637)、[GPT-6.3 Astra](https://hub.harborframework.com/orgs/sasuke40/jobs/5eeab21d-4367-4f73-9d0a-6772565873be)）

| 模型 | 排名 | Harness | 结果 | 成本 | 步数 |
|---|---|---|---|---|---|
| Opus 5.5 | 1 | **Cody** | 通过 | $0.491 | 26 |
| Opus 5.5 | 2 | OpenHands SDK | 通过 | $0.500 | 17 |
| Opus 5.5 | 3 | Pi | 通过 | $0.517 | 21 |
| Opus 5.5 | 4 | OpenCode v2 | 通过 | $0.525 | 18 |
| Opus 5.5 | 5 | Grok Build | 通过 | $0.563 | 21 |
| Opus 5.5 | 6 | Claude Code | 通过 | $0.637 | 22 |
| Opus 5.5 | 7 | Codex | 通过 | $1.227 | 28 |
| Opus 5.5 | – | DeepSeek Harness | 失败 | $0.094 | n/a |
| Gemini 4 Neon | 1 | OpenCode v2 | 通过 | $0.822 | 27 |
| Gemini 4 Neon | 2 | OpenHands SDK | 通过 | $0.953 | 25 |
| Gemini 4 Neon | 3 | Pi | 通过 | $0.963 | 26 |
| Gemini 4 Neon | 4 | Grok Build | 通过 | $1.001 | 26 |
| Gemini 4 Neon | – | **Cody** | 失败（Agent 崩溃） | $0.017 | 4 |
| Gemini 4 Neon | – | Codex | 失败 | $0.866 | 12 |
| Gemini 4 Neon | – | DeepSeek Harness | 失败 | n/a | 4 |
| Gemini 4 Neon | – | Claude Code | 失败（安全拒答） | n/a | 5 |
| GPT-6.3 Astra | 1 | Codex | 通过 | $0.196 | 14 |
| GPT-6.3 Astra | 2 | **Cody** | 通过 | $0.322 | 14 |
| GPT-6.3 Astra | 3 | DeepSeek Harness | 通过 | $0.363 | 10 |
| GPT-6.3 Astra | 4 | Pi | 通过 | $0.409 | 9 |
| GPT-6.3 Astra | 5 | Claude Code | 通过 | $0.601 | 9 |
| GPT-6.3 Astra | 6 | Grok Build | 通过 | $0.636 | 18 |
| GPT-6.3 Astra | 7 | OpenCode v2 | 通过 | $0.666 | 11 |
| GPT-6.3 Astra | 8 | OpenHands SDK | 通过 | $0.812 | 24 |

**coq-block-bound**（[运行](https://hub.harborframework.com/orgs/sasuke40/jobs/51df1299-725f-4494-8b6a-bed006e9040e)）

| 模型 | 排名 | Harness | 结果 | 成本 | 步数 |
|---|---|---|---|---|---|
| Gemini 4 Neon | 1 | DeepSeek Harness | 通过 | $0.813 | 25 |
| Gemini 4 Neon | 2 | OpenCode v2 | 通过 | $1.117 | 42 |
| Gemini 4 Neon | 3 | Grok Build | 通过 | $1.187 | 28 |
| Gemini 4 Neon | 4 | **Cody** | 通过 | $1.256 | 35 |
| Gemini 4 Neon | 5 | Codex | 通过 | $1.291 | 29 |
| Gemini 4 Neon | 6 | Claude Code | 通过 | $2.072 | 45 |
| Gemini 4 Neon | – | Pi | 失败 | $0.266 | 4 |
| Gemini 4 Neon | – | OpenHands SDK | 失败 | $0.793 | 9 |
| GPT-6.3 Astra | 1 | **Cody** | 通过 | $0.911 | 22 |
| GPT-6.3 Astra | 2 | Claude Code | 通过 | $1.307 | 17 |
| GPT-6.3 Astra | 3 | Codex | 通过 | $1.371 | 34 |
| GPT-6.3 Astra | 4 | Grok Build | 通过 | $1.860 | 23 |
| GPT-6.3 Astra | 5 | DeepSeek Harness | 通过 | $2.097 | 22 |
| GPT-6.3 Astra | 6 | OpenCode v2 | 通过 | $2.968 | 33 |
| GPT-6.3 Astra | 7 | Pi | 通过 | $3.735 | 27 |
| GPT-6.3 Astra | 8 | OpenHands SDK | 通过 | $4.342 | 44 |

**regularized-game-proof**（运行：[Gemini 4 Neon](https://hub.harborframework.com/orgs/sasuke40/jobs/3a2ce723-4642-468b-80a5-4ada71dcd8e5)、[GPT-6.3 Astra](https://hub.harborframework.com/orgs/sasuke40/jobs/37f003c4-19fd-4037-a0e7-48a9a08042ae)）

| 模型 | 排名 | Harness | 结果 | 成本 | 步数 |
|---|---|---|---|---|---|
| Gemini 4 Neon | 1 | **Cody** | 通过 | $1.577 | 27 |
| Gemini 4 Neon | 2 | Pi | 通过 | $1.585 | 20 |
| Gemini 4 Neon | 3 | Grok Build | 通过 | $2.296 | 34 |
| Gemini 4 Neon | 4 | Codex | 通过 | $2.996 | 53 |
| Gemini 4 Neon | 5 | Claude Code | 通过 | $3.012 | 38 |
| Gemini 4 Neon | 6 | OpenHands SDK | 通过 | $3.063 | 59 |
| Gemini 4 Neon | 7 | OpenCode v2 | 通过 | $4.644 | 78 |
| Gemini 4 Neon | 8 | DeepSeek Harness | 通过 | $5.106 | 73 |
| GPT-6.3 Astra | 1 | **Cody** | 通过 | $1.707 | 49 |
| GPT-6.3 Astra | 2 | Pi | 通过 | $3.089 | 25 |
| GPT-6.3 Astra | 3 | Claude Code | 通过 | $3.518 | 56 |
| GPT-6.3 Astra | – | DeepSeek Harness | 失败 | $2.733 | 25 |
| GPT-6.3 Astra | – | OpenCode v2 | 错误（API 用量上限） | n/a | 2 |
| GPT-6.3 Astra | – | Grok Build | 错误（API 限流） | n/a | 4 |
| GPT-6.3 Astra | – | Codex | 错误（API 用量上限） | n/a | 6 |
| GPT-6.3 Astra | – | OpenHands SDK | 错误（API 用量上限） | n/a | n/a |

有几行来自重试。Cody 在 Opus 5.5 上的 shadow-relay 是一次重试，它第一次运行也通过了，但花了 $9.25。在 Gemini 4 Neon 上的 regularized-game-proof 中，OpenHands SDK 和 Pi 是第三次尝试才通过的。Pi 在 Gemini 4 Neon 上的 fix-git 和在 GPT-6.3 Astra 上的 shadow-relay，是第一次运行在评分前崩溃后重跑的结果。

## 总结

**代码**是 Harness 唯一需要的工具。Opus、Fable、Neon 等前沿模型在编程任务上经过了大量后训练，工具调用因此可以缩减到只剩一个工具：代码。半年前，这在 Sol 5.6 和其他能力不足的模型上还行不通，因为它们在用代码编排任务这方面的后训练还不够。

展望未来，我认为 FnCall 可能会成为 Coding Agent 最重要的基础设施之一：成为它们所观察的环境。

## 参考资料

- Terminal-Bench Science：<https://hub.harborframework.com/orgs/terminal-bench-science/datasets/terminal-bench-science>
- Cody：<https://github.com/SASUKE40/cody>
- Cody 运行轨迹：<https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce/trials>
- 最新运行，regularized-game-proof：<https://hub.harborframework.com/orgs/sasuke40/jobs/3a2ce723-4642-468b-80a5-4ada71dcd8e5>
- regularized-game-proof 任务：<https://hub.harborframework.com/orgs/terminal-bench-science/tasks/regularized-game-proof/3>
- Context Rot, Quantified：<https://www.boolean.ai/blog/context-rot-quantified>
- FreeHand：<https://microsoft.github.io/FreeHand/>
- Exo：<https://exoharness.ai/>
- FrontierHarness 排行榜：<https://frontierharness.org/leaderboard/v1.0/>
