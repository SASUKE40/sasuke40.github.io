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

## 代码解决了 Context Rot 的全部四个成因

因为模型可以通过代码读取和编辑自己的上下文，Cody 也解决了前面提到的四个因素：

1. **注意力稀释**：数据留在 Python 变量里，模型不需要看到原始数据。
2. **惯性导致的崩溃**：死胡同可以通过代码从上下文中删除。
3. **信噪比崩溃**：代码在输出之前就过滤掉无关数据。
4. **有损压缩**：模型自己管理上下文、自己写摘要，而不依赖单独的压缩步骤。

![少往上下文里写，用代码编辑上下文。三行代码加载历史记录，只保留第一条和最后两条，再写回去。](cody-context-rot.png "少往上下文里写，用代码编辑上下文。<br>三行代码加载历史记录，只保留第一条和最后两条，再写回去。")

## 总结

**代码**是 Harness 唯一需要的工具。Opus、Fable、Neon 等前沿模型在编程任务上经过了大量后训练，工具调用因此可以缩减到只剩一个工具：代码。半年前，这在 Sol 5.6 和其他能力不足的模型上还行不通，因为它们在用代码编排任务这方面的后训练还不够。

展望未来，我认为 FnCall 可能会成为 Coding Agent 最重要的基础设施之一：成为它们所观察的环境。

## 参考资料

- Terminal-Bench Science：<https://hub.harborframework.com/orgs/terminal-bench-science/datasets/terminal-bench-science>
- Cody：<https://github.com/SASUKE40/cody>
- Cody 运行轨迹：<https://hub.harborframework.com/orgs/sasuke40/jobs/7a96a36d-8d45-477a-ab75-a0db9977e0ce/trials>
- Context Rot, Quantified：<https://www.boolean.ai/blog/context-rot-quantified>
- FreeHand：<https://microsoft.github.io/FreeHand/>
- Exo：<https://exoharness.ai/>
- FrontierHarness 排行榜：<https://frontierharness.org/leaderboard/v1.0/>
