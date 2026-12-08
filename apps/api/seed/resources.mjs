/**
 * 已核实的 GitHub 资源。每条的 stars / pushed_at 都来自 GitHub API 的真实返回，
 * 核实时间见每条自带的 verifiedAt（默认 VERIFIED_AT）。首次同步后会被更新，
 * 这是设计意图（见 plan.md 1.2）。
 *
 * 新增资源时必须先跑一次 `curl -s https://api.github.com/repos/<full_name>` 取真实值，
 * 不允许凭记忆填写 —— 见 AGENTS.md 硬规则。
 */

export const VERIFIED_AT = '2026-11-25T00:20:00Z';

/** 第二批（动手搭建 + 企业级工程化）逐条 curl 核实的统一时间 */
const RESEARCH_AT = '2026-12-07T15:12:00Z';

const R = (full_name, title, kind, stars, pushed_at, license, archived = 0, verifiedAt = VERIFIED_AT) => ({
  full_name,
  title,
  url: `https://github.com/${full_name}`,
  kind,
  stars,
  pushed_at,
  license,
  archived,
  verifiedAt,
});

export const RESOURCES = [
  // ── AI PM 专属 ────────────────────────────────────────────────
  R('archlizheng/AIPM-Wiki', 'AIPM Wiki：AI 产品经理入门知识库', 'repo', 542, '2026-11-06T03:06:35Z', 'NOASSERTION'),
  R('AliceDel66/ai-pm-roadmap', 'AI 产品经理成长路线（开源课程站点）', 'repo', 81, '2026-06-29T02:24:28Z', null),
  R('aakashg/awesome-ai-pm', 'Awesome AI PM：框架、工具、技能、职业路径', 'repo', 31, '2026-03-03T22:22:16Z', 'MIT'),
  R('aishwaryanr/awesome-generative-ai-guide', '生成式 AI 指南（含 AI PM 面试专项）', 'repo', 30388, '2026-11-02T21:23:41Z', 'MIT'),
  R('Xander-Xai/X-SuperPlay-AI-Product-Manager-OS', 'AI 产品经理 OS：从需求到上线的方法框架', 'repo', 0, '2026-11-14T14:24:53Z', 'MIT'),
  R('ZeroOnehub/aipm-skill-pack', 'AI PM Skill Pack：从想法到 MVP 的八个 Agent Skill', 'repo', 2, '2026-10-30T11:30:45Z', 'NOASSERTION'),

  // ── 从零动手搭建 Agent（中文原创教程 + 手写实现） ───────────────
  R('datawhalechina/hello-agents', 'Hello-Agents：从零开始构建智能体（datawhale 出品）', 'course', 89180, '2026-12-07T04:14:19Z', 'NOASSERTION', 0, RESEARCH_AT),
  R('datawhalechina/how-agentic', 'How-Agentic：从零开始设计智能体（datawhale 出品）', 'course', 751, '2026-12-07T09:29:16Z', null, 0, RESEARCH_AT),
  R('pguso/ai-agents-from-scratch', '从零手写 Agent：function calling / memory / ReAct（no black boxes）', 'repo', 4930, '2026-07-24T15:40:39Z', 'MIT', 0, RESEARCH_AT),
  R('langchain-ai/agents-from-scratch', 'LangChain 官方课程：带 human-in-the-loop 与长期记忆的邮件助手', 'course', 2468, '2026-08-11T15:37:42Z', 'MIT', 0, RESEARCH_AT),
  R('fancyboi999/ai-engineering-from-scratch-zh', 'AI 工程师从零到一（中文全量翻译，20 阶段长路径）', 'course', 1394, '2026-12-07T03:51:14Z', 'MIT', 0, RESEARCH_AT),

  // ── Agent Harness：大模型外面那层控制代码（来源：Datawhale 2026-12-08 文章「吴恩达开新课了！1小时上手 Agent Harness！」） ──
  R('andrewyng/openworker', 'OpenWorker：吴恩达开源的 Agent Harness SDK（课程底座，MIT）', 'repo', 22071, '2026-12-07T05:23:34Z', 'MIT', 0, '2026-12-08T16:15:00Z'),
  R('shareAI-lab/learn-claude-code', '从零实现一个 nano Claude Code 式 agent harness（Bash 就够了）', 'repo', 81444, '2026-11-15T13:41:46Z', 'MIT', 0, '2026-12-08T16:15:00Z'),
  R('bytedance/deer-flow', 'DeerFlow：字节开源的长程 SuperAgent harness（会调研、写代码、出成品）', 'repo', 86260, '2026-12-08T14:06:59Z', 'MIT', 0, '2026-12-08T16:25:00Z'),
  R('rohitg00/ai-engineering-from-scratch', 'AI 工程师从零到一（英文原版：Learn it. Build it. Ship it.）', 'repo', 82256, '2026-12-08T10:31:44Z', 'MIT', 0, '2026-12-08T16:25:00Z'),

  // ── AI 基础与 LLM ────────────────────────────────────────────
  R('mlabonne/llm-course', 'LLM 课程：从基础到微调与部署', 'course', 85202, '2026-02-05T13:09:26Z', 'Apache-2.0'),
  R('microsoft/AI-For-Beginners', 'AI for Beginners：12 周 24 课', 'course', 71232, '2026-11-15T19:46:34Z', 'MIT'),
  R('microsoft/generative-ai-for-beginners', '生成式 AI 入门：21 课', 'course', 124116, '2026-11-19T03:43:07Z', 'MIT'),
  R('microsoft/ai-agents-for-beginners', 'AI Agent 入门：18 课', 'course', 80894, '2026-11-17T09:24:01Z', 'MIT'),
  R('dair-ai/Prompt-Engineering-Guide', '提示词工程指南（含 RAG 与 Agent）', 'doc', 80339, '2026-03-11T20:09:13Z', 'MIT'),
  R('f/prompts.chat', 'Prompts.chat：社区提示词集合', 'repo', 178382, '2026-11-24T07:22:34Z', 'NOASSERTION'),
  R('anthropics/claude-cookbooks', 'Claude 官方 Notebook 合集', 'repo', 55142, '2026-11-20T22:16:45Z', 'MIT'),
  // archived=1 来自真实同步记录（sync_runs id=1，2026-12-07T14:44:38Z 读到 archived:true），不是猜的
  R('anthropics/courses', 'Anthropic 官方课程（仓库已归档，仅存档可读）', 'course', 23187, '2026-08-28T09:37:03Z', 'NOASSERTION', 1),
  R('openai/openai-cookbook', 'OpenAI 官方示例与指南', 'repo', 77463, '2026-11-24T13:35:05Z', 'MIT'),
  R('rasbt/LLMs-from-scratch', '从零实现一个 ChatGPT 类模型', 'course', 108981, '2026-11-24T02:51:37Z', 'NOASSERTION'),
  R('Hannibal046/Awesome-LLM', 'Awesome-LLM：大模型资源总表', 'repo', 27515, '2025-07-31T02:38:24Z', 'CC0-1.0'),
  R('GoogleCloudPlatform/generative-ai', 'Google Cloud 生成式 AI 示例与 Notebook', 'repo', 17988, '2026-11-23T15:31:05Z', 'Apache-2.0'),

  // ── RAG / Agent / 应用 ───────────────────────────────────────
  R('langchain-ai/rag-from-scratch', '从零构建 RAG', 'course', 10167, '2025-06-26T03:16:10Z', null),
  R('langchain-ai/langchain-academy', 'LangChain 学院：Agent 与图编排', 'course', 3041, '2026-11-22T02:50:23Z', 'MIT'),
  R('Shubhamsaboo/awesome-llm-apps', '100+ LLM 应用与 Agent 实战', 'repo', 145578, '2026-11-18T05:25:32Z', 'Apache-2.0'),
  R('humanlayer/12-factor-agents', '12-Factor Agents：能上生产的 Agent 原则', 'doc', 27401, '2025-09-21T14:37:40Z', 'NOASSERTION'),
  R('e2b-dev/awesome-ai-agents', 'Awesome AI Agents：自主 Agent 清单', 'repo', 31053, '2026-08-21T18:52:45Z', 'NOASSERTION'),
  R('openai/openai-agents-python', 'OpenAI Agents SDK：官方多 Agent 编排框架', 'repo', 31078, '2026-12-07T14:55:34Z', 'MIT', 0, RESEARCH_AT),
  R('langchain-ai/langgraph', 'LangGraph：可恢复、可持久化的 Agent 图编排', 'repo', 45953, '2026-12-07T14:57:45Z', 'MIT', 0, RESEARCH_AT),

  // ── 评测与可观测 ─────────────────────────────────────────────
  R('openai/evals', 'Evals：评测框架与基准注册表', 'repo', 19794, '2026-04-14T15:29:57Z', 'NOASSERTION'),
  R('EleutherAI/lm-evaluation-harness', 'LM Evaluation Harness：少样本评测框架', 'repo', 14529, '2026-11-04T14:34:40Z', 'MIT'),
  R('langfuse/langfuse', 'Langfuse：AI 网关、Agent 可观测与评测平台', 'repo', 37793, '2026-11-24T16:18:06Z', 'NOASSERTION'),
  R('promptfoo/promptfoo', 'promptfoo：提示词 / Agent / RAG 的声明式回归与红队测试', 'repo', 28108, '2026-12-07T10:24:31Z', 'MIT', 0, RESEARCH_AT),
  R('comet-ml/opik', 'Opik：trace + 自动评测 + 生产看板（Langfuse 之外的第二条路线）', 'repo', 23578, '2026-12-07T14:45:44Z', 'Apache-2.0', 0, RESEARCH_AT),
  R('guardrails-ai/guardrails', 'Guardrails：把输出校验与结构约束嵌进调用链', 'repo', 7674, '2026-12-01T22:04:48Z', 'Apache-2.0', 0, RESEARCH_AT),

  // ── 工程与生产实践 ───────────────────────────────────────────
  R('eugeneyan/applied-ml', '生产环境 ML 论文与技术博客合集', 'doc', 30959, '2024-07-18T22:41:02Z', 'MIT'),
  R('zenml-io/zenml', 'ZenML：从流水线到 Agent 的 AI 平台', 'repo', 5638, '2026-11-24T14:48:47Z', 'Apache-2.0'),
  R('NirDiamant/agents-towards-production', 'Agents Towards Production：从原型到企业部署（code-first）', 'course', 21997, '2026-11-15T15:18:58Z', 'NOASSERTION', 0, RESEARCH_AT),
  R('BerriAI/litellm', 'LiteLLM：统一 100+ 模型调用 / 成本追踪 / 限流网关', 'repo', 64670, '2026-12-07T14:50:50Z', 'NOASSERTION', 0, RESEARCH_AT),
];

/** node_id → [full_name, role] */
export const NODE_RESOURCES = {
  'f-role': [['archlizheng/AIPM-Wiki', 'required'], ['AliceDel66/ai-pm-roadmap', 'optional']],
  'f-user-research': [['aakashg/awesome-ai-pm', 'required']],
  'f-problem-framing': [['aakashg/awesome-ai-pm', 'required'], ['archlizheng/AIPM-Wiki', 'optional']],
  'f-competitor': [['aakashg/awesome-ai-pm', 'optional']],
  'f-prioritization': [['aakashg/awesome-ai-pm', 'optional']],
  'f-prd': [['Xander-Xai/X-SuperPlay-AI-Product-Manager-OS', 'required'], ['archlizheng/AIPM-Wiki', 'optional']],
  'f-prototype': [['ZeroOnehub/aipm-skill-pack', 'optional']],
  'f-metrics': [['eugeneyan/applied-ml', 'required']],

  'a-llm-intuition': [['mlabonne/llm-course', 'required'], ['microsoft/AI-For-Beginners', 'optional']],
  'a-context': [['dair-ai/Prompt-Engineering-Guide', 'required']],
  'a-glossary': [['archlizheng/AIPM-Wiki', 'required'], ['mlabonne/llm-course', 'optional']],
  'a-prompt': [['dair-ai/Prompt-Engineering-Guide', 'required'], ['anthropics/claude-cookbooks', 'optional'], ['anthropics/courses', 'optional'], ['f/prompts.chat', 'optional']],
  'a-embedding': [['langchain-ai/rag-from-scratch', 'required']],
  'a-rag': [['langchain-ai/rag-from-scratch', 'required'], ['Shubhamsaboo/awesome-llm-apps', 'optional']],
  'a-finetune': [['rasbt/LLMs-from-scratch', 'required'], ['mlabonne/llm-course', 'optional']],
  'a-agent': [['microsoft/ai-agents-for-beginners', 'required'], ['humanlayer/12-factor-agents', 'required'], ['e2b-dev/awesome-ai-agents', 'optional'], ['datawhalechina/how-agentic', 'optional']],
  'a-agent-build': [['datawhalechina/hello-agents', 'required'], ['datawhalechina/how-agentic', 'required'], ['pguso/ai-agents-from-scratch', 'required'], ['fancyboi999/ai-engineering-from-scratch-zh', 'optional'], ['microsoft/ai-agents-for-beginners', 'optional']],
  'a-multimodal': [['GoogleCloudPlatform/generative-ai', 'optional']],
  'a-cost': [['openai/openai-cookbook', 'required'], ['BerriAI/litellm', 'required']],
  'a-model-landscape': [['Hannibal046/Awesome-LLM', 'required']],

  'd-problem-to-capability': [['aishwaryanr/awesome-generative-ai-guide', 'required']],
  'd-nondeterminism': [['humanlayer/12-factor-agents', 'required']],
  'd-ux-patterns': [['anthropics/claude-cookbooks', 'optional']],
  'd-trust': [['anthropics/claude-cookbooks', 'optional']],
  'd-human-in-loop': [['langchain-ai/agents-from-scratch', 'required'], ['microsoft/ai-agents-for-beginners', 'optional']],
  'd-data-flywheel': [['langfuse/langfuse', 'optional']],
  'd-prd-ai': [['Xander-Xai/X-SuperPlay-AI-Product-Manager-OS', 'required']],
  'd-multi-agent': [['openai/openai-agents-python', 'required'], ['langchain-ai/langgraph', 'optional'], ['langchain-ai/langchain-academy', 'optional'], ['microsoft/ai-agents-for-beginners', 'optional'], ['humanlayer/12-factor-agents', 'optional']],
  'd-case-study': [['Shubhamsaboo/awesome-llm-apps', 'required'], ['archlizheng/AIPM-Wiki', 'optional']],

  'e-why-eval': [['openai/evals', 'required']],
  'e-dataset': [['openai/evals', 'required'], ['aishwaryanr/awesome-generative-ai-guide', 'optional']],
  'e-metrics': [['EleutherAI/lm-evaluation-harness', 'required']],
  'e-attribution': [['archlizheng/AIPM-Wiki', 'required'], ['eugeneyan/applied-ml', 'optional']],
  'e-llm-judge': [['openai/evals', 'optional']],
  'e-practice': [['archlizheng/AIPM-Wiki', 'required'], ['openai/evals', 'optional']],
  'e-harness': [['andrewyng/openworker', 'required'], ['shareAI-lab/learn-claude-code', 'required'], ['bytedance/deer-flow', 'optional'], ['humanlayer/12-factor-agents', 'optional']],
  'e-regression': [['EleutherAI/lm-evaluation-harness', 'required'], ['promptfoo/promptfoo', 'required']],
  'e-observability': [['langfuse/langfuse', 'required'], ['comet-ml/opik', 'optional']],
  'e-agent-hardening': [['NirDiamant/agents-towards-production', 'required'], ['humanlayer/12-factor-agents', 'required'], ['bytedance/deer-flow', 'optional'], ['rohitg00/ai-engineering-from-scratch', 'optional'], ['datawhalechina/hello-agents', 'optional']],
  'e-safety': [['guardrails-ai/guardrails', 'required'], ['anthropics/claude-cookbooks', 'optional']],
  'e-a-b': [['langfuse/langfuse', 'optional']],

  's-mvp-scope': [['ZeroOnehub/aipm-skill-pack', 'optional']],
  's-tech-collab': [['NirDiamant/agents-towards-production', 'required'], ['zenml-io/zenml', 'optional'], ['microsoft/generative-ai-for-beginners', 'optional']],
  's-launch': [['GoogleCloudPlatform/generative-ai', 'optional']],
  's-pricing': [['openai/openai-cookbook', 'optional']],
  's-roi': [['eugeneyan/applied-ml', 'required']],
  's-portfolio': [['archlizheng/AIPM-Wiki', 'required'], ['AliceDel66/ai-pm-roadmap', 'optional']],
  's-interview': [['archlizheng/AIPM-Wiki', 'required'], ['aishwaryanr/awesome-generative-ai-guide', 'required']],
};
