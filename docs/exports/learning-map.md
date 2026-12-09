# AI 产品经理学习地图

自动导出 2026-12-09T16:01:31.337Z：5 层 / 48 节点（必学 43）/ 70 条前置关系 / 44 个 GitHub 资源，其中 20 个节点已写了课。

> 资源里的 star 与推送时间来自 GitHub API 的实时同步；显示「未知」表示还没同步到，不等于 0。

## L1 PM 基本功

- 入口标准：无门槛：愿意从真实用户的问题出发，而不是从功能出发。
- 出口产物：一份能和工程师对齐、能拆成任务的需求文档。

### 竞品拆解方法 `f-competitor`

- 不看功能列表，看它对失败的兜底方式、它对用户预期的管理方式。
- 40 分钟 · 选学 · 入门视图 · 有课
- 前置：`f-role`
- 资源：
  - [aakashg/awesome-ai-pm](https://github.com/aakashg/awesome-ai-pm) — Awesome AI PM：框架、工具、技能、职业路径 · 选读 · 37 ★ · 最近推送 2026-03-03T22:22:16Z

### 指标体系与北极星 `f-metrics`

- AI 功能必须同时有「效果指标」和「业务指标」，只有其中一个都会骗自己。
- 60 分钟 · 必学 · 入门视图 · 有课
- 前置：`f-role`
- 资源：
  - [eugeneyan/applied-ml](https://github.com/eugeneyan/applied-ml) — 生产环境 ML 论文与技术博客合集 · 必读 · 31040 ★ · 最近推送 2024-07-18T22:41:02Z · **可能过时**

### 写一份能落地的 PRD `f-prd`

- 验收标准要可测。写不出可测的验收标准，说明还没想清楚。
- 90 分钟 · 必学 · 入门视图 · 有课
- 前置：`f-problem-framing`、`f-prioritization`、`f-prototype`、`f-metrics`
- 资源：
  - [archlizheng/AIPM-Wiki](https://github.com/archlizheng/AIPM-Wiki) — AIPM Wiki：AI 产品经理入门知识库 · 选读 · 597 ★ · 最近推送 2026-11-06T03:06:35Z
  - [Xander-Xai/X-SuperPlay-AI-Product-Manager-OS](https://github.com/Xander-Xai/X-SuperPlay-AI-Product-Manager-OS) — AI 产品经理 OS：从需求到上线的方法框架 · 必读 · 0 ★ · 最近推送 2026-11-14T14:24:53Z

### 优先级与取舍 `f-prioritization`

- AI 项目的不确定性远高于传统需求，优先级要同时考虑价值和「能不能测出来」。
- 45 分钟 · 必学 · 入门视图 · 有课
- 前置：`f-role`
- 资源：
  - [aakashg/awesome-ai-pm](https://github.com/aakashg/awesome-ai-pm) — Awesome AI PM：框架、工具、技能、职业路径 · 选读 · 37 ★ · 最近推送 2026-03-03T22:22:16Z

### 问题定义与机会判断 `f-problem-framing`

- 把「做个智能客服」拆成「哪类问题、谁在问、现在怎么解决、错一次的代价多大」。
- 50 分钟 · 必学 · 入门视图 · 有课
- 前置：`f-user-research`、`f-competitor`
- 资源：
  - [archlizheng/AIPM-Wiki](https://github.com/archlizheng/AIPM-Wiki) — AIPM Wiki：AI 产品经理入门知识库 · 选读 · 597 ★ · 最近推送 2026-11-06T03:06:35Z
  - [aakashg/awesome-ai-pm](https://github.com/aakashg/awesome-ai-pm) — Awesome AI PM：框架、工具、技能、职业路径 · 必读 · 37 ★ · 最近推送 2026-03-03T22:22:16Z

### 低保真原型与流程图 `f-prototype`

- 能在一天内画出对话流、失败分支和人工接管点，就够和工程师对齐了。
- 50 分钟 · 选学 · 入门视图 · 有课
- 前置：`f-user-research`
- 资源：
  - [ZeroOnehub/aipm-skill-pack](https://github.com/ZeroOnehub/aipm-skill-pack) — AI PM Skill Pack：从想法到 MVP 的八个 Agent Skill · 选读 · 2 ★ · 最近推送 2026-10-30T11:30:45Z

### AI 产品经理到底在做什么 `f-role`

- AI PM 和传统 PM 的职责差异：多了模型能力边界、评测、成本三条线，但用户价值判断没有变。
- 45 分钟 · 必学 · 入门视图 · 有课
- 资源：
  - [AliceDel66/ai-pm-roadmap](https://github.com/AliceDel66/ai-pm-roadmap) — AI 产品经理成长路线（开源课程站点） · 选读 · 89 ★ · 最近推送 2026-11-30T03:34:11Z
  - [archlizheng/AIPM-Wiki](https://github.com/archlizheng/AIPM-Wiki) — AIPM Wiki：AI 产品经理入门知识库 · 必读 · 597 ★ · 最近推送 2026-11-06T03:06:35Z

### 用户访谈与需求挖掘 `f-user-research`

- 从「用户说他想要 AI」里挖出真实任务。访谈要问过去的行为，不问未来的意愿。
- 60 分钟 · 必学 · 入门视图 · 有课
- 前置：`f-role`
- 资源：
  - [aakashg/awesome-ai-pm](https://github.com/aakashg/awesome-ai-pm) — Awesome AI PM：框架、工具、技能、职业路径 · 必读 · 37 ★ · 最近推送 2026-03-03T22:22:16Z

## L2 AI 与 LLM 认知

- 入口标准：能说清一个需求要解决谁的什么问题。
- 出口产物：一份把业务问题翻译成模型能力边界的技术选型说明。

### Agent 与工具调用 `a-agent`

- Agent = 模型 + 工具 + 循环 + 终止条件。最难的不是调用，是知道什么时候停。
- 75 分钟 · 必学 · 入门视图 · 有课
- 前置：`a-prompt`、`a-rag`
- 资源：
  - [datawhalechina/how-agentic](https://github.com/datawhalechina/how-agentic) — How-Agentic：从零开始设计智能体（datawhale 出品） · 选读 · 1156 ★ · 最近推送 2026-12-08T15:22:17Z
  - [e2b-dev/awesome-ai-agents](https://github.com/e2b-dev/awesome-ai-agents) — Awesome AI Agents：自主 Agent 清单 · 选读 · 31249 ★ · 最近推送 2026-12-05T18:29:00Z
  - [humanlayer/12-factor-agents](https://github.com/humanlayer/12-factor-agents) — 12-Factor Agents：能上生产的 Agent 原则 · 必读 · 27606 ★ · 最近推送 2025-09-21T14:37:40Z · **可能过时**
  - [microsoft/ai-agents-for-beginners](https://github.com/microsoft/ai-agents-for-beginners) — AI Agent 入门：18 课 · 必读 · 82508 ★ · 最近推送 2026-12-08T17:04:27Z

### 动手搭一个 Agent：从零到能跑 `a-agent-build`

- 先用原生函数调用把「决策 → 调工具 → 看结果 → 再决策」这个循环亲手跑通一遍，再回头看你用的框架替你决定了什么。没手写过循环，就判断不了框架的取舍。
- 90 分钟 · 必学 · 入门视图 · 有课
- 前置：`a-agent`
- 资源：
  - [fancyboi999/ai-engineering-from-scratch-zh](https://github.com/fancyboi999/ai-engineering-from-scratch-zh) — AI 工程师从零到一（中文全量翻译，20 阶段长路径） · 选读 · 1397 ★ · 最近推送 2026-12-07T03:51:14Z
  - [microsoft/ai-agents-for-beginners](https://github.com/microsoft/ai-agents-for-beginners) — AI Agent 入门：18 课 · 选读 · 82508 ★ · 最近推送 2026-12-08T17:04:27Z
  - [datawhalechina/hello-agents](https://github.com/datawhalechina/hello-agents) — Hello-Agents：从零开始构建智能体（datawhale 出品） · 必读 · 89407 ★ · 最近推送 2026-12-07T04:14:19Z
  - [datawhalechina/how-agentic](https://github.com/datawhalechina/how-agentic) — How-Agentic：从零开始设计智能体（datawhale 出品） · 必读 · 1156 ★ · 最近推送 2026-12-08T15:22:17Z
  - [pguso/ai-agents-from-scratch](https://github.com/pguso/ai-agents-from-scratch) — 从零手写 Agent：function calling / memory / ReAct（no black boxes） · 必读 · 4929 ★ · 最近推送 2026-07-24T15:40:39Z

### 上下文窗口与信息预算 `a-context`

- 上下文是有限的、要花钱的、会被稀释的资源。什么该进、什么该压缩、什么该检索。
- 45 分钟 · 必学 · 入门视图 · 有课
- 前置：`a-llm-intuition`
- 资源：
  - [dair-ai/Prompt-Engineering-Guide](https://github.com/dair-ai/Prompt-Engineering-Guide) — 提示词工程指南（含 RAG 与 Agent） · 必读 · 80648 ★ · 最近推送 2026-03-11T20:09:13Z

### Token 成本与延迟测算 `a-cost`

- 一个功能上线前必须算清：每次调用多少钱、P95 延迟多少、规模化后月成本多少。
- 50 分钟 · 必学 · 入门视图 · 有课
- 前置：`a-model-landscape`
- 资源：
  - [BerriAI/litellm](https://github.com/BerriAI/litellm) — LiteLLM：统一 100+ 模型调用 / 成本追踪 / 限流网关 · 必读 · 64745 ★ · 最近推送 2026-12-08T17:04:36Z
  - [openai/openai-cookbook](https://github.com/openai/openai-cookbook) — OpenAI 官方示例与指南 · 必读 · 77733 ★ · 最近推送 2026-12-08T02:34:39Z

### Embedding 与向量检索直觉 `a-embedding`

- 为什么「语义相近」能被算出来，以及为什么它经常召回错的东西。
- 50 分钟 · 必学 · 入门视图 · 有课
- 前置：`a-llm-intuition`
- 资源：
  - [langchain-ai/rag-from-scratch](https://github.com/langchain-ai/rag-from-scratch) — 从零构建 RAG · 必读 · 10254 ★ · 最近推送 2025-06-26T03:16:10Z · **可能过时**

### 微调 / RAG / Prompt 的选型边界 `a-finetune`

- 大多数「需要微调」的需求，其实是检索没做好或者提示词没写对。
- 60 分钟 · 必学 · 入门视图 · 有课
- 前置：`a-llm-intuition`、`a-rag`
- 资源：
  - [mlabonne/llm-course](https://github.com/mlabonne/llm-course) — LLM 课程：从基础到微调与部署 · 选读 · 85604 ★ · 最近推送 2026-02-05T13:09:26Z
  - [rasbt/LLMs-from-scratch](https://github.com/rasbt/LLMs-from-scratch) — 从零实现一个 ChatGPT 类模型 · 必读 · 109719 ★ · 最近推送 2026-12-05T16:50:06Z

### 术语速查：把名词变成能用的概念 `a-glossary`

- Transformer、注意力、上下文窗口、幻觉、RAG、Agent、MCP、NL2SQL——每个词要能一句话说清，并知道它对应产品里的哪一步。术语查得到，才谈得上和算法同学对话。
- 30 分钟 · 必学 · 入门视图 · 有课
- 前置：`a-llm-intuition`
- 资源：
  - [mlabonne/llm-course](https://github.com/mlabonne/llm-course) — LLM 课程：从基础到微调与部署 · 选读 · 85604 ★ · 最近推送 2026-02-05T13:09:26Z
  - [archlizheng/AIPM-Wiki](https://github.com/archlizheng/AIPM-Wiki) — AIPM Wiki：AI 产品经理入门知识库 · 必读 · 597 ★ · 最近推送 2026-11-06T03:06:35Z

### LLM 到底在做什么 `a-llm-intuition`

- next-token 预测、上下文、温度。建立「它在续写，不是它在查资料」的直觉。
- 60 分钟 · 必学 · 入门视图 · 有课
- 前置：`f-role`
- 资源：
  - [microsoft/AI-For-Beginners](https://github.com/microsoft/AI-For-Beginners) — AI for Beginners：12 周 24 课 · 选读 · 71669 ★ · 最近推送 2026-12-03T03:05:33Z
  - [mlabonne/llm-course](https://github.com/mlabonne/llm-course) — LLM 课程：从基础到微调与部署 · 必读 · 85604 ★ · 最近推送 2026-02-05T13:09:26Z

### 模型版图与选型 `a-model-landscape`

- 闭源旗舰、开源权重、小模型、专用模型。选型的依据是任务和预算，不是榜单。
- 55 分钟 · 必学 · 入门视图 · 有课
- 前置：`a-llm-intuition`
- 资源：
  - [Hannibal046/Awesome-LLM](https://github.com/Hannibal046/Awesome-LLM) — Awesome-LLM：大模型资源总表 · 必读 · 27543 ★ · 最近推送 2025-07-31T02:38:24Z · **可能过时**

### 多模态能力边界 `a-multimodal`

- 图像、语音、视频模型各自擅长什么，代价是什么，什么时候别用。
- 45 分钟 · 选学 · 入门视图 · 有课
- 前置：`a-llm-intuition`
- 资源：
  - [GoogleCloudPlatform/generative-ai](https://github.com/GoogleCloudPlatform/generative-ai) — Google Cloud 生成式 AI 示例与 Notebook · 选读 · 18047 ★ · 最近推送 2026-12-08T10:50:23Z

### 提示词与上下文工程 `a-prompt`

- 从「写一句好提示词」升级到「设计一套稳定的输入结构」。
- 70 分钟 · 必学 · 入门视图 · 有课
- 前置：`a-glossary`、`a-context`
- 资源：
  - [anthropics/claude-cookbooks](https://github.com/anthropics/claude-cookbooks) — Claude 官方 Notebook 合集 · 选读 · 55841 ★ · 最近推送 2026-11-20T22:16:45Z
  - [anthropics/courses](https://github.com/anthropics/courses) — Anthropic 官方课程（仓库已归档，仅存档可读） · 选读 · 23643 ★ · 最近推送 2026-08-28T09:37:03Z · **可能过时**
  - [f/prompts.chat](https://github.com/f/prompts.chat) — Prompts.chat：社区提示词集合 · 选读 · 179538 ★ · 最近推送 2026-12-08T07:19:57Z
  - [dair-ai/Prompt-Engineering-Guide](https://github.com/dair-ai/Prompt-Engineering-Guide) — 提示词工程指南（含 RAG 与 Agent） · 必读 · 80648 ★ · 最近推送 2026-03-11T20:09:13Z

### RAG 的完整链路与失败点 `a-rag`

- 切分、索引、召回、重排、拼装、生成、引用。每个环节都能单独失败。
- 80 分钟 · 必学 · 入门视图 · 有课
- 前置：`a-prompt`、`a-embedding`
- 资源：
  - [Shubhamsaboo/awesome-llm-apps](https://github.com/Shubhamsaboo/awesome-llm-apps) — 100+ LLM 应用与 Agent 实战 · 选读 · 147231 ★ · 最近推送 2026-12-08T15:28:28Z
  - [langchain-ai/rag-from-scratch](https://github.com/langchain-ai/rag-from-scratch) — 从零构建 RAG · 必读 · 10254 ★ · 最近推送 2025-06-26T03:16:10Z · **可能过时**

## L3 AI 产品设计

- 入口标准：知道模型能做什么、不能做什么，以及大概多少钱。
- 出口产物：一个带失败兜底与人在回路设计的 AI 功能 PRD。

### 拆解 5 个真实 AI 产品 `d-case-study`

- 挑对话助手、知识库问答、Copilot、Agent 工作流、图像生成各一个，拆它的失败兜底。
- 90 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`a-rag`、`d-trust`
- 资源：
  - [archlizheng/AIPM-Wiki](https://github.com/archlizheng/AIPM-Wiki) — AIPM Wiki：AI 产品经理入门知识库 · 选读 · 597 ★ · 最近推送 2026-11-06T03:06:35Z
  - [Shubhamsaboo/awesome-llm-apps](https://github.com/Shubhamsaboo/awesome-llm-apps) — 100+ LLM 应用与 Agent 实战 · 必读 · 147231 ★ · 最近推送 2026-12-08T15:28:28Z

### 数据飞轮与反馈采集 `d-data-flywheel`

- 上线不是终点。怎么把用户的采纳、修改、放弃变成下一版的数据。
- 55 分钟 · 选学 · 进阶视图 · 还没写课
- 前置：`d-human-in-loop`
- 资源：
  - [langfuse/langfuse](https://github.com/langfuse/langfuse) — Langfuse：AI 网关、Agent 可观测与评测平台 · 选读 · 38363 ★ · 最近推送 2026-12-08T17:00:07Z

### 人在回路与审批点 `d-human-in-loop`

- 哪一步必须人确认？审批点放错位置，要么形同虚设，要么让人变成机器。
- 50 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`d-nondeterminism`
- 资源：
  - [microsoft/ai-agents-for-beginners](https://github.com/microsoft/ai-agents-for-beginners) — AI Agent 入门：18 课 · 选读 · 82508 ★ · 最近推送 2026-12-08T17:04:27Z
  - [langchain-ai/agents-from-scratch](https://github.com/langchain-ai/agents-from-scratch) — LangChain 官方课程：带 human-in-the-loop 与长期记忆的邮件助手 · 必读 · 2472 ★ · 最近推送 2026-08-11T15:37:42Z

### 多 Agent 编排的产品视角 `d-multi-agent`

- 什么时候需要多个 Agent，什么时候一个循环就够了。复杂度是成本，不是卖点。
- 50 分钟 · 选学 · 进阶视图 · 还没写课
- 前置：`a-agent`
- 资源：
  - [humanlayer/12-factor-agents](https://github.com/humanlayer/12-factor-agents) — 12-Factor Agents：能上生产的 Agent 原则 · 选读 · 27606 ★ · 最近推送 2025-09-21T14:37:40Z · **可能过时**
  - [langchain-ai/langchain-academy](https://github.com/langchain-ai/langchain-academy) — LangChain 学院：Agent 与图编排 · 选读 · 3064 ★ · 最近推送 2026-11-24T20:36:19Z
  - [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) — LangGraph：可恢复、可持久化的 Agent 图编排 · 选读 · 46000 ★ · 最近推送 2026-12-08T16:55:41Z
  - [microsoft/ai-agents-for-beginners](https://github.com/microsoft/ai-agents-for-beginners) — AI Agent 入门：18 课 · 选读 · 82508 ★ · 最近推送 2026-12-08T17:04:27Z
  - [openai/openai-agents-python](https://github.com/openai/openai-agents-python) — OpenAI Agents SDK：官方多 Agent 编排框架 · 必读 · 31098 ★ · 最近推送 2026-12-08T16:50:21Z

### 不确定性设计：兜底、重试、置信 `d-nondeterminism`

- 同一个输入两次输出不同。产品必须为此设计：兜底话术、重试策略、低置信转人工。
- 70 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`d-problem-to-capability`
- 资源：
  - [humanlayer/12-factor-agents](https://github.com/humanlayer/12-factor-agents) — 12-Factor Agents：能上生产的 Agent 原则 · 必读 · 27606 ★ · 最近推送 2025-09-21T14:37:40Z · **可能过时**

### AI 功能 PRD 的差异写法 `d-prd-ai`

- 要多写四块：能力边界、失败矩阵、评测口径、成本上限。少写一块，工程就会来问你。
- 60 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`f-prd`、`d-nondeterminism`
- 资源：
  - [Xander-Xai/X-SuperPlay-AI-Product-Manager-OS](https://github.com/Xander-Xai/X-SuperPlay-AI-Product-Manager-OS) — AI 产品经理 OS：从需求到上线的方法框架 · 必读 · 0 ★ · 最近推送 2026-11-14T14:24:53Z

### 把业务问题翻译成模型能力 `d-problem-to-capability`

- 「提升客服效率」不能直接变成「接个大模型」。要拆成可被模型承担的子任务。
- 60 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`a-prompt`
- 资源：
  - [aishwaryanr/awesome-generative-ai-guide](https://github.com/aishwaryanr/awesome-generative-ai-guide) — 生成式 AI 指南（含 AI PM 面试专项） · 必读 · 30554 ★ · 最近推送 2026-11-02T21:23:41Z

### 信任设计：引用、可解释、可撤销 `d-trust`

- 用户凭什么信它？给出处、给依据、给一键撤销。信任是可以被设计出来的。
- 55 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`d-nondeterminism`、`d-ux-patterns`
- 资源：
  - [anthropics/claude-cookbooks](https://github.com/anthropics/claude-cookbooks) — Claude 官方 Notebook 合集 · 选读 · 55841 ★ · 最近推送 2026-11-20T22:16:45Z

### AI 交互范式：对话 / 建议 / 自动 `d-ux-patterns`

- 三种范式的信任成本和错误代价完全不同。选错范式，再好的模型也救不回来。
- 65 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`d-problem-to-capability`
- 资源：
  - [anthropics/claude-cookbooks](https://github.com/anthropics/claude-cookbooks) — Claude 官方 Notebook 合集 · 选读 · 55841 ★ · 最近推送 2026-11-20T22:16:45Z

## L4 评测与工程

- 入口标准：已经有一个能跑起来、哪怕很粗糙的原型。
- 出口产物：一套可复现的评测集、明确的通过线，和一份版本对比记录。

### 灰度与 A/B 在 AI 产品里的特殊性 `e-a-b`

- AI 功能的效果会漂移，A/B 的实验周期和样本量估算不能照搬传统方法。【产出物】一份灰度方案：分流口径 + 主指标与护栏指标 + 样本量估算 + 停止规则（到多少样本、多少天就下结论，不许「再看一周」）。
- 50 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`e-regression`、`e-attribution`
- 资源：
  - [langfuse/langfuse](https://github.com/langfuse/langfuse) — Langfuse：AI 网关、Agent 可观测与评测平台 · 选读 · 38363 ★ · 最近推送 2026-12-08T17:00:07Z

### 把玩具 Agent 升级为生产级 `e-agent-hardening`

- demo 与生产之间隔着五件事：状态与记忆的边界、工具调用的超时/重试/幂等、并发与成本上限、失败时的降级与人工接管、提示词与模型的版本管理。缺任何一件都不该让真实用户碰到。
- 80 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`e-harness`、`a-agent-build`、`e-observability`
- 资源：
  - [bytedance/deer-flow](https://github.com/bytedance/deer-flow) — DeerFlow：字节开源的长程 SuperAgent harness（会调研、写代码、出成品） · 选读 · 86262 ★ · 最近推送 2026-12-08T14:06:59Z
  - [datawhalechina/hello-agents](https://github.com/datawhalechina/hello-agents) — Hello-Agents：从零开始构建智能体（datawhale 出品） · 选读 · 89407 ★ · 最近推送 2026-12-07T04:14:19Z
  - [rohitg00/ai-engineering-from-scratch](https://github.com/rohitg00/ai-engineering-from-scratch) — AI 工程师从零到一（英文原版：Learn it. Build it. Ship it.） · 选读 · 82273 ★ · 最近推送 2026-12-08T10:31:44Z
  - [NirDiamant/agents-towards-production](https://github.com/NirDiamant/agents-towards-production) — Agents Towards Production：从原型到企业部署（code-first） · 必读 · 22001 ★ · 最近推送 2026-11-15T15:18:58Z
  - [humanlayer/12-factor-agents](https://github.com/humanlayer/12-factor-agents) — 12-Factor Agents：能上生产的 Agent 原则 · 必读 · 27606 ★ · 最近推送 2025-09-21T14:37:40Z · **可能过时**

### 归因：指标掉了先问哪三个问题 `e-attribution`

- 线上指标一动，PM 的第一反应决定后面两小时是白干还是定位到根因。这一节练三问：① 是真跌，还是口径/埋点变了？② 是哪些用户段在跌（分群拆解、辛普森悖论）？③ 是我们的模型/提示词/上游数据变了，还是外部环境变了？【产出物】一份归因记录：现象 → 三个假设 → 各自要查的数据 → 结论与下一步动作（含「无法归因」时怎么收敛）。
- 60 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`e-metrics`
- 资源：
  - [eugeneyan/applied-ml](https://github.com/eugeneyan/applied-ml) — 生产环境 ML 论文与技术博客合集 · 选读 · 31040 ★ · 最近推送 2024-07-18T22:41:02Z · **可能过时**
  - [archlizheng/AIPM-Wiki](https://github.com/archlizheng/AIPM-Wiki) — AIPM Wiki：AI 产品经理入门知识库 · 必读 · 597 ★ · 最近推送 2026-11-06T03:06:35Z

### 评测集构建：黄金集、难例、切片 `e-dataset`

- 50 条覆盖真实分布的黄金集，比 5000 条随机样本有用得多。难例要专门养。
- 80 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`e-why-eval`
- 资源：
  - [aishwaryanr/awesome-generative-ai-guide](https://github.com/aishwaryanr/awesome-generative-ai-guide) — 生成式 AI 指南（含 AI PM 面试专项） · 选读 · 30554 ★ · 最近推送 2026-11-02T21:23:41Z
  - [openai/evals](https://github.com/openai/evals) — Evals：评测框架与基准注册表 · 必读 · 19854 ★ · 最近推送 2026-04-14T15:29:57Z

### Agent Harness：把 demo 变成有边界的生产力工具 `e-harness`

- Harness 就是包在大模型外面那层控制代码，三件事用代码做、不用提示词叮嘱：① 主循环与工具调用 ② 代码级护栏（拒读敏感文件、送模型前遮蔽 Key、移动机密文件前停下等人批准）③ 偏好记忆与上下文压缩。做完能拿到一个「会干活、有边界、记得住你习惯」的智能体。素材：吴恩达《Agent Harness Engineering》63 分钟短课（deeplearning.ai/courses/agent-harness-engineering，5 节视频 + 实操 + 测验）＋ 其底座 OpenWorker SDK（MIT）＋《12-factor-agents》。
- 90 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`a-agent-build`
- 资源：
  - [bytedance/deer-flow](https://github.com/bytedance/deer-flow) — DeerFlow：字节开源的长程 SuperAgent harness（会调研、写代码、出成品） · 选读 · 86262 ★ · 最近推送 2026-12-08T14:06:59Z
  - [humanlayer/12-factor-agents](https://github.com/humanlayer/12-factor-agents) — 12-Factor Agents：能上生产的 Agent 原则 · 选读 · 27606 ★ · 最近推送 2025-09-21T14:37:40Z · **可能过时**
  - [andrewyng/openworker](https://github.com/andrewyng/openworker) — OpenWorker：吴恩达开源的 Agent Harness SDK（课程底座，MIT） · 必读 · 22079 ★ · 最近推送 2026-12-07T05:23:34Z
  - [shareAI-lab/learn-claude-code](https://github.com/shareAI-lab/learn-claude-code) — 从零实现一个 nano Claude Code 式 agent harness（Bash 就够了） · 必读 · 81446 ★ · 最近推送 2026-11-15T13:41:46Z

### LLM-as-judge 与人工评审的配比 `e-llm-judge`

- 机器评委便宜但有偏，人工贵但可信。关键是知道什么时候必须上人。
- 55 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`e-dataset`、`e-metrics`
- 资源：
  - [openai/evals](https://github.com/openai/evals) — Evals：评测框架与基准注册表 · 选读 · 19854 ★ · 最近推送 2026-04-14T15:29:57Z

### 评测指标怎么选 `e-metrics`

- 准确率、召回、幻觉率、任务成功率、人工采纳率。指标之间会互相打架，要说明取舍。
- 60 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`e-why-eval`
- 资源：
  - [EleutherAI/lm-evaluation-harness](https://github.com/EleutherAI/lm-evaluation-harness) — LM Evaluation Harness：少样本评测框架 · 必读 · 14622 ★ · 最近推送 2026-12-07T18:35:22Z

### 线上可观测：日志、trace、反馈 `e-observability`

- 线上真实失败和评测集里的失败不是同一批。必须能查到每一次调用的完整输入输出。
- 60 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`a-cost`
- 资源：
  - [comet-ml/opik](https://github.com/comet-ml/opik) — Opik：trace + 自动评测 + 生产看板（Langfuse 之外的第二条路线） · 选读 · 23588 ★ · 最近推送 2026-12-08T16:54:28Z
  - [langfuse/langfuse](https://github.com/langfuse/langfuse) — Langfuse：AI 网关、Agent 可观测与评测平台 · 必读 · 38363 ★ · 最近推送 2026-12-08T17:00:07Z

### 带数据的练习台：亲手跑出一张真表 `e-practice`

- 拿一套现成的虚构制度与 30 条评测样本，亲手做切块对比、失败归因与调优，产出一张「同一批问题 × 不同策略 × 命中率」的表。没有数据的评测只是名词解释。
- 120 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`e-dataset`
- 资源：
  - [openai/evals](https://github.com/openai/evals) — Evals：评测框架与基准注册表 · 选读 · 19854 ★ · 最近推送 2026-04-14T15:29:57Z
  - [archlizheng/AIPM-Wiki](https://github.com/archlizheng/AIPM-Wiki) — AIPM Wiki：AI 产品经理入门知识库 · 必读 · 597 ★ · 最近推送 2026-11-06T03:06:35Z

### 回归评测与版本对比 `e-regression`

- 换了模型、改了提示词，必须跑同一套集子对比。没有对比就没有升级。
- 50 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`e-practice`、`e-dataset`、`e-metrics`
- 资源：
  - [EleutherAI/lm-evaluation-harness](https://github.com/EleutherAI/lm-evaluation-harness) — LM Evaluation Harness：少样本评测框架 · 必读 · 14622 ★ · 最近推送 2026-12-07T18:35:22Z
  - [promptfoo/promptfoo](https://github.com/promptfoo/promptfoo) — promptfoo：提示词 / Agent / RAG 的声明式回归与红队测试 · 必读 · 28141 ★ · 最近推送 2026-12-08T16:43:54Z

### 安全与合规：注入、越权、PII `e-safety`

- 提示词注入、数据越权、隐私泄露。这三类问题必须在设计阶段就有对策。
- 65 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`e-why-eval`
- 资源：
  - [anthropics/claude-cookbooks](https://github.com/anthropics/claude-cookbooks) — Claude 官方 Notebook 合集 · 选读 · 55841 ★ · 最近推送 2026-11-20T22:16:45Z
  - [guardrails-ai/guardrails](https://github.com/guardrails-ai/guardrails) — Guardrails：把输出校验与结构约束嵌进调用链 · 必读 · 7676 ★ · 最近推送 2026-12-01T22:04:48Z

### 为什么 AI 产品必须先有评测 `e-why-eval`

- 没有评测集，就没有「变好了」这个概念。你只能靠感觉，而感觉会被最新的一次 demo 骗。
- 45 分钟 · 必学 · 进阶视图 · 还没写课
- 前置：`d-nondeterminism`
- 资源：
  - [openai/evals](https://github.com/openai/evals) — Evals：评测框架与基准注册表 · 必读 · 19854 ★ · 最近推送 2026-04-14T15:29:57Z

## L5 落地与商业化

- 入口标准：能用数字证明这个功能确实变好了。
- 出口产物：一份含成本结构、风险清单、灰度与回滚策略的上线方案，以及一次完整的向上汇报。

### AI PM 面试题库与答法 `s-interview`

- 概念题、设计题、案例题、行为面。设计题考的是你能不能识别失败模式。
- 80 分钟 · 必学 · 面试与晋升 · 还没写课
- 前置：`d-case-study`、`s-portfolio`
- 资源：
  - [aishwaryanr/awesome-generative-ai-guide](https://github.com/aishwaryanr/awesome-generative-ai-guide) — 生成式 AI 指南（含 AI PM 面试专项） · 必读 · 30554 ★ · 最近推送 2026-11-02T21:23:41Z
  - [archlizheng/AIPM-Wiki](https://github.com/archlizheng/AIPM-Wiki) — AIPM Wiki：AI 产品经理入门知识库 · 必读 · 597 ★ · 最近推送 2026-11-06T03:06:35Z

### 上线清单与灰度策略 `s-launch`

- 模型版本锁定、回滚开关、监控看板、客服话术。少一项都是事故的种子。
- 55 分钟 · 必学 · 面试与晋升 · 还没写课
- 前置：`s-mvp-scope`、`e-regression`、`e-agent-hardening`
- 资源：
  - [GoogleCloudPlatform/generative-ai](https://github.com/GoogleCloudPlatform/generative-ai) — Google Cloud 生成式 AI 示例与 Notebook · 选读 · 18047 ★ · 最近推送 2026-12-08T10:50:23Z

### 把 AI 需求切成可验证的 MVP `s-mvp-scope`

- MVP 不是功能少，是「能验证核心假设的最小闭环」。验证什么，先想清楚。
- 55 分钟 · 必学 · 面试与晋升 · 还没写课
- 前置：`d-prd-ai`、`e-why-eval`
- 资源：
  - [ZeroOnehub/aipm-skill-pack](https://github.com/ZeroOnehub/aipm-skill-pack) — AI PM Skill Pack：从想法到 MVP 的八个 Agent Skill · 选读 · 2 ★ · 最近推送 2026-10-30T11:30:45Z

### 作品集：用结果证明能力 `s-portfolio`

- 一个带评测、带上线、带数字的案例，胜过十个写在简历上的「熟悉大模型」。产出物：一篇项目深挖（背景、你的判断、评测数字、上线结果、复盘），按 AIPM-Wiki 的 templates/ 与 04-interview/preparation/ 里的写法。
- 90 分钟 · 必学 · 面试与晋升 · 还没写课
- 前置：`s-launch`
- 资源：
  - [AliceDel66/ai-pm-roadmap](https://github.com/AliceDel66/ai-pm-roadmap) — AI 产品经理成长路线（开源课程站点） · 选读 · 89 ★ · 最近推送 2026-11-30T03:34:11Z
  - [archlizheng/AIPM-Wiki](https://github.com/archlizheng/AIPM-Wiki) — AIPM Wiki：AI 产品经理入门知识库 · 必读 · 597 ★ · 最近推送 2026-11-06T03:06:35Z

### 成本结构与定价打包 `s-pricing`

- Token 成本、推理成本、人力审核成本。定价要能覆盖最坏情况下的用量。
- 60 分钟 · 必学 · 面试与晋升 · 还没写课
- 前置：`a-cost`
- 资源：
  - [openai/openai-cookbook](https://github.com/openai/openai-cookbook) — OpenAI 官方示例与指南 · 选读 · 77733 ★ · 最近推送 2026-12-08T02:34:39Z

### ROI 论证与向上汇报 `s-roi`

- 老板要的不是准确率提升 12%，是省了多少人力、多做了多少单。
- 50 分钟 · 必学 · 面试与晋升 · 还没写课
- 前置：`s-pricing`、`f-metrics`、`s-launch`
- 资源：
  - [eugeneyan/applied-ml](https://github.com/eugeneyan/applied-ml) — 生产环境 ML 论文与技术博客合集 · 必读 · 31040 ★ · 最近推送 2024-07-18T22:41:02Z · **可能过时**

### 与算法 / 工程的高效协作 `s-tech-collab`

- 你不需要会训练模型，但必须能听懂「这个做不了」背后是真做不了还是不想做。
- 50 分钟 · 必学 · 面试与晋升 · 还没写课
- 前置：`f-role`
- 资源：
  - [microsoft/generative-ai-for-beginners](https://github.com/microsoft/generative-ai-for-beginners) — 生成式 AI 入门：21 课 · 选读 · 125087 ★ · 最近推送 2026-12-08T03:29:22Z
  - [zenml-io/zenml](https://github.com/zenml-io/zenml) — ZenML：从流水线到 Agent 的 AI 平台 · 选读 · 5661 ★ · 最近推送 2026-12-08T14:54:18Z
  - [NirDiamant/agents-towards-production](https://github.com/NirDiamant/agents-towards-production) — Agents Towards Production：从原型到企业部署（code-first） · 必读 · 22001 ★ · 最近推送 2026-11-15T15:18:58Z
