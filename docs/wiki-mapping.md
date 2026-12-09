# 外部知识库 → 学习节点 映射报告

## 一、结论

197 篇文档全部给出归属判断：**168 篇挂到至少 1 个节点**，**29 篇判定「没有明确对应的学习节点」**（各章节目录页、路线导航页、资源清单页）；共命中 **45/48 个节点**，单节点最多 **28 篇**，另有 **3 个节点 0 篇**。判断依据逐条落在下面表格的「判断依据」列，每条都能在原文前 800 字里对得上。

## 二、完整映射表

| 文档 path | 标题 | → 节点 id | 判断依据 |
| --- | --- | --- | --- |
| **00-roadmap（路线与导航，9 篇）** | | | |
| `00-roadmap/README.md` | 00 · 学习路线 | f-role | 全库总目录，只挂到入口节点 |
| `00-roadmap/ai-pm-capability-model.md` | AI 产品经理能力模型 | f-role / e-why-eval | 岗位能力五维自查，评测列为核心硬技能 |
| `00-roadmap/ai-pm-career-3-to-5-years.md` | AI PM 的 3–5 年：分水岭、常见误判与出路 | f-role | 讲 AI PM 入职后成长，不涉具体知识点 |
| `00-roadmap/ai-pm-job-types.md` | AI PM 岗位类型盘点:大模型 / 应用 / 平台 / 行业 | f-role | 四类 AI PM 岗位职责盘点 |
| `00-roadmap/ai-pm-team-org-and-roles.md` | AI 产品团队怎么建：角色、分工与选型话语权 | f-role / s-tech-collab | 团队角色分工与选型话语权，涉及与算法协作 |
| `00-roadmap/getting-started.md` | AI 产品经理入门路径 | （无） | 全库入门路线导航页，无对应知识点 |
| `00-roadmap/multimodal-pm-skills.md` | 多模态 AI PM 能力清单：交互、评估、数据、成本与合规 | a-multimodal / a-cost | 多模态能力清单，按输入输出跨模态与计费算账 |
| `00-roadmap/spot-fake-ai-pm-jobs.md` | 如何识别「挂羊头卖狗肉」的 AI PM 岗位 | f-role / s-interview | 识别伪 AI 岗，含面试反问清单 |
| `00-roadmap/transition-guide.md` | 传统 PM 转型 AI PM 指南 | f-role | 传统 PM 转型 AI PM 的可迁移能力 |
| **01-ai-basics（AI 技术基础，31 篇）** | | | |
| `01-ai-basics/README.md` | 01 · AI 基础知识 | （无） | 章节目录页，只列子文档 |
| `01-ai-basics/glossary.md` | AI 术语速查表 | a-glossary | 术语速查表，一条一句是什么加为什么关心 |
| `01-ai-basics/llm/README.md` | 大语言模型(LLM) | （无） | 章节目录页，只列 LLM 子文档 |
| `01-ai-basics/llm/agent-basics.md` | Agent 入门:规划、记忆、工具调用 | a-agent | 感知决策行动闭环与三类能力边界 |
| `01-ai-basics/llm/agent-skills.md` | Agent Skills:给 Agent 装上可复用的「操作手册」 | a-agent / a-prompt | Skills 按需加载，属上下文与提示词结构设计 |
| `01-ai-basics/llm/agentic-retrieval.md` | Agentic Retrieval:检索如何变成 Agent 的工具 | a-rag / a-agent | 检索变成 Agent 可选工具，重塑 RAG 链路 |
| `01-ai-basics/llm/agentic-search-search-as-code.md` | Agent-search 与 Search as Code:搜索栈如何可编程 | a-rag / a-agent | 模型编排搜索原语，属检索链路演进 |
| `01-ai-basics/llm/context-window.md` | 上下文窗口:限制、成本与产品设计影响 | a-context / a-cost | 上下文窗口上限与 token 成本影响 |
| `01-ai-basics/llm/hallucination.md` | 幻觉问题:成因与产品层面的缓解手段 | a-llm-intuition / d-trust | 幻觉成因与缓解，落到引用与信任设计 |
| `01-ai-basics/llm/how-llm-works.md` | 大模型是怎么"想"的:预测下一个 token 的直观解释 | a-llm-intuition | 预测下一个 token 的直观解释 |
| `01-ai-basics/llm/long-context-vs-rag.md` | 长上下文 vs RAG:什么时候塞全库,什么时候检索 | a-context / a-rag | 全量塞窗口还是检索的选型分界线 |
| `01-ai-basics/llm/mcp.md` | MCP:给 Agent 接上外部世界的「USB-C」 | a-agent | MCP 协议给 Agent 接外部系统的标准方式 |
| `01-ai-basics/llm/model-landscape.md` | 主流大模型盘点与选型思路(2026 年中) | a-model-landscape / a-cost | 主流模型盘点与按任务预算选型 |
| `01-ai-basics/llm/nl2sql-for-ai-pm.md` | NL2SQL:自然语言查库,为什么学术高分上不了生产 | a-rag | NL2SQL 作为结构化证据检索路径 |
| `01-ai-basics/llm/production-rag-checklist.md` | 工业级 RAG 清单:混合检索、重排、评测与知识治理 | a-rag / e-dataset / e-safety | 生产级 RAG 清单含评测集与权限过滤 |
| `01-ai-basics/llm/prompt-rag-finetuning.md` | Prompt / RAG / 微调:三种让模型更懂你的方式怎么选 | a-finetune / a-rag / a-prompt | 三种让模型更懂你的手段怎么选 |
| `01-ai-basics/llm/rag-evolution-naive-to-agentic.md` | RAG 没死:死的是 Naive 固定流水线 | a-rag / a-agent | RAG 不等于向量检索，检索路径已演进 |
| `01-ai-basics/llm/transformer-architecture.md` | Transformer 架构:大模型的地基 | a-llm-intuition | 注意力机制地基，解释上下文与成本来源 |
| `01-ai-basics/llm/what-is-rag.md` | 什么是 RAG:检索增强生成入门 | a-rag | RAG 入门流程与产品设计决策点 |
| `01-ai-basics/machine-learning/README.md` | 机器学习与深度学习基础 | （无） | 章节目录页，只列子文档 |
| `01-ai-basics/machine-learning/business-problem-to-ml.md` | 分类、回归、聚类:业务问题如何映射到 ML 问题 | d-problem-to-capability | 把业务话翻译成分类回归聚类问题 |
| `01-ai-basics/machine-learning/datasets-and-overfitting.md` | 训练集/验证集/测试集与过拟合:为什么 demo 惊艳、上线拉胯 | e-dataset | 训练验证测试集划分与过拟合，防汇报被骗 |
| `01-ai-basics/machine-learning/deep-learning-brief-history.md` | 深度学习与神经网络:从感知机到 Transformer 的极简史 | a-llm-intuition | 从感知机到 Transformer 的技术演进因果 |
| `01-ai-basics/machine-learning/ml-three-paradigms.md` | 机器学习三大范式:监督学习 / 无监督学习 / 强化学习 | d-problem-to-capability | 三种学习范式怎么对应业务需求 |
| `01-ai-basics/machine-learning/precision-vs-recall.md` | 精确率 vs 召回率:PM 必须会做的权衡 | e-metrics | 精确率召回率与阈值权衡，属效果指标 |
| `01-ai-basics/prompt-engineering/README.md` | Prompt 工程 | （无） | 章节目录页，只列子文档 |
| `01-ai-basics/prompt-engineering/chain-of-thought.md` | 思维链(CoT):让模型先想再答 | a-prompt | CoT 提示技巧与成本延迟权衡 |
| `01-ai-basics/prompt-engineering/context-engineering.md` | Context Engineering：从写 Prompt 到拼上下文系统 | a-prompt / a-context | 从写提示词到拼装窗口里的全部信息 |
| `01-ai-basics/prompt-engineering/prompt-basics.md` | Prompt 基本功:角色、任务、约束、示例、输出格式 | a-prompt | 好提示词的五要素拆解 |
| `01-ai-basics/prompt-engineering/structured-output.md` | 结构化输出:让模型稳定吐出 JSON | a-prompt | 让输出成为下游代码可消费的契约 |
| `01-ai-basics/prompt-engineering/system-prompt-and-prompt-ops.md` | 系统提示词设计与 Prompt 工程化:把玄学变工程 | a-prompt / e-regression | 系统提示词分层与提示词版本回归测试 |
| **02-pm-skills（产品经理技能，32 篇）** | | | |
| `02-pm-skills/README.md` | 02 · AI 产品经理核心技能 | （无） | 章节目录页，只列子板块 |
| `02-pm-skills/ai-product-operations/README.md` | AI 产品运营：Agent 与 AI 功能的生产化 | （无） | 板块目录页，只列子文档 |
| `02-pm-skills/ai-product-operations/agent-evaluation-and-observability.md` | Agent 评测与可观测性：从最终答案追到完整轨迹 | e-observability / e-regression / e-dataset | 观测指标、轨迹评测与三层埋点 |
| `02-pm-skills/ai-product-operations/agent-product-design.md` | Agent 产品生产化：从会执行到可负责地完成任务 | e-agent-hardening / d-human-in-loop | 生产化任务卡，含停下问人与成本刹车 |
| `02-pm-skills/ai-product-operations/ai-feature-retention-and-success-metrics.md` | AI 功能留存与成功指标：死亡路径与 DAU 误判 | f-metrics / e-attribution | 留存队列与死亡路径分诊，诊断指标误判 |
| `02-pm-skills/ai-product-operations/ai-product-metrics.md` | AI 产品指标体系：从业务结果到成本与风险 | f-metrics / e-metrics / a-cost | 业务效果系统成本四层指标树 |
| `02-pm-skills/ai-product-operations/guardrails-and-agent-security.md` | AI 安全与 Agent 权限：把“能做什么”变成可治理的边界 | e-safety / d-human-in-loop | 注入越权泄露与确认机制人工兜底 |
| `02-pm-skills/ai-product-operations/when-not-to-use-multi-agent.md` | 何时不该上多 Agent：延迟、成本、工具膨胀与劝退 | d-multi-agent / a-cost | 多 Agent 协调税与 token 成本劝退 |
| `02-pm-skills/cost-and-tech/README.md` | 成本测算与技术协作 | （无） | 板块目录页，只列子文档 |
| `02-pm-skills/cost-and-tech/ai-pricing-and-monetization.md` | AI 产品定价与商业化：订阅、Token、按结果怎么选 | s-pricing / a-cost | 订阅按量按结果定价与成本底线 |
| `02-pm-skills/cost-and-tech/cost-optimization.md` | 降本手段盘点:缓存、批处理、路由与蒸馏 | a-cost | 缓存批处理路由蒸馏等降本手段与暗成本 |
| `02-pm-skills/cost-and-tech/llm-cost-101.md` | AI 产品成本测算入门:token、并发与人力 | a-cost | token 计费口径与月度成本估算方法 |
| `02-pm-skills/cost-and-tech/model-selection-framework.md` | 模型选型决策框架:效果、成本、延迟、合规四要素 | a-model-landscape / a-cost / s-tech-collab | 效果成本延迟合规四要素选型与分工 |
| `02-pm-skills/data-annotation/README.md` | 数据标注与冷启动 | （无） | 板块目录页，只列子文档 |
| `02-pm-skills/data-annotation/annotation-guideline.md` | 标注规范怎么写:PM 写规范,标注质量就是产品质量 | e-dataset | 标注规范决定评测集与训练数据质量 |
| `02-pm-skills/data-annotation/cold-start-and-data-flywheel.md` | 冷启动与数据飞轮:没有数据时产品怎么起步 | d-data-flywheel / e-dataset | 冷启动造数据与飞轮回流闭环 |
| `02-pm-skills/data-annotation/data-compliance.md` | 数据合规红线：用户数据能不能用来训练 | e-safety | 用户数据能否进训练集的合规红线 |
| `02-pm-skills/data-annotation/genai-compliance-checklist-cn.md` | 生成式 AI 合规设计清单（中国为主，出海对照） | e-safety / s-launch | 生成式 AI 过审与内容安全上线清单 |
| `02-pm-skills/model-evaluation/README.md` | 模型与产品效果评估 | （无） | 板块目录页，只列子文档 |
| `02-pm-skills/model-evaluation/ab-testing-for-ai-products.md` | AI 产品的 A/B 测试：概率性输出下如何做实验 | e-a-b | 概率性输出下的线上实验设计与方差处理 |
| `02-pm-skills/model-evaluation/badcase-analysis.md` | Badcase 分析方法论:收集、归因、分发、验证 | e-attribution / e-observability | badcase 收集归因分发验证闭环 |
| `02-pm-skills/model-evaluation/build-your-eval-set.md` | 从零建设评测集:用例从哪来、标准答案怎么定 | e-dataset / e-why-eval | 评测集用例来源与标准答案定义 |
| `02-pm-skills/model-evaluation/llm-as-a-judge.md` | 主观任务怎么评:人工评估与 LLM-as-a-Judge | e-llm-judge | 人工评估与模型裁判的配比和偏差 |
| `02-pm-skills/prd-and-design/README.md` | AI 产品的 PRD 与交互设计 | （无） | 板块目录页，只列子文档 |
| `02-pm-skills/prd-and-design/agentic-ux-and-trust-calibration.md` | Agentic UX 与信任校准：用户何时该信、何时该介入 | d-trust / d-ux-patterns / d-human-in-loop | 改世界状态时的信任校准与介入点 |
| `02-pm-skills/prd-and-design/ai-native-vs-plus-ai.md` | AI Native vs +AI：怎么判断该怎么做 | d-problem-to-capability | 判断该重构为 AI Native 还是叠加 +AI |
| `02-pm-skills/prd-and-design/ai-prd-guide.md` | AI 产品 PRD 怎么写:与传统 PRD 的核心差异 | d-prd-ai / f-prd | AI PRD 多出效果定义能力边界等章节 |
| `02-pm-skills/prd-and-design/fallback-and-feedback-design.md` | 兜底、反馈与预期管理:AI 产品的交互设计三件套 | d-nondeterminism / d-ux-patterns / d-data-flywheel | 兜底反馈预期管理三件套交互设计 |
| `02-pm-skills/vibe-coding/README.md` | Vibe Coding:AI PM 亲手做原型 | （无） | 板块目录页，只列子文档 |
| `02-pm-skills/vibe-coding/from-idea-to-demo.md` | 从一句话需求到能跑的原型:AI PM 的 Vibe Coding 实战方法论 | f-prototype | 不写代码把想法做成可点原型的方法论 |
| `02-pm-skills/vibe-coding/tool-landscape.md` | Vibe Coding 工具盘点与选型(2026 年中) | f-prototype | 做原型的 AI 编程工具分类与选型 |
| `02-pm-skills/vibe-coding/what-is-vibe-coding.md` | Vibe Coding 是什么:AI PM 该不该自己写代码 | f-prototype | Vibe Coding 概念边界与能做不该做 |
| **03-case-studies（案例研究，30 篇）** | | | |
| `03-case-studies/README.md` | 03 · AI 应用案例拆解 | （无） | 章节目录页，只列案例分类 |
| `03-case-studies/aigc/README.md` | AIGC 内容生成类案例 | （无） | 案例分类目录页，只列子文档 |
| `03-case-studies/aigc/ai-video-generation.md` | AI 视频生成案例拆解:Sora 与 Veo 的两条路线 | d-case-study / a-multimodal | 视频生成产品化路线与关停复盘案例 |
| `03-case-studies/aigc/claude-code-vs-codex.md` | Claude Code 与 OpenAI Codex：AI 编程 Agent 的运行环境与执行闭环对比 | d-case-study / e-harness | 编程 Agent 运行环境、权限确认与执行闭环 |
| `03-case-studies/aigc/cursor-vs-copilot.md` | Cursor 与 GitHub Copilot:AI 代码助手的付费转化 | d-case-study / s-pricing | 代码助手免费到付费的转化漏斗案例 |
| `03-case-studies/aigc/kling-vs-jimeng.md` | 可灵与即梦:视频生成两条商业化路径 | d-case-study / s-pricing | 国内视频生成两条商业化路径对比 |
| `03-case-studies/aigc/midjourney.md` | Midjourney 案例拆解:文生图的用户分层与 GPU 定价 | d-case-study / s-pricing | 文生图用户分层与 GPU 时长定价案例 |
| `03-case-studies/chatbot-assistant/README.md` | 对话助手类案例 | （无） | 案例分类目录页，只列子文档 |
| `03-case-studies/chatbot-assistant/assistant-monetization-paths.md` | 助手类产品的商业化路径:订阅、广告、还是 API | s-pricing / a-cost | 助手类订阅广告 API 变现与推理账单 |
| `03-case-studies/chatbot-assistant/assistant-positioning-comparison.md` | 头部通用助手的差异化定位对比 | f-competitor | 头部助手定位差异化横向对比 |
| `03-case-studies/chatbot-assistant/chatgpt.md` | ChatGPT 案例拆解 | d-case-study | 通用工作台功能矩阵与订阅分层的拆解 |
| `03-case-studies/chatbot-assistant/claude-anthropic.md` | Claude 案例拆解:知识工作协作的深度优先路线 | d-case-study | 知识工作协作路线的产品定位拆解 |
| `03-case-studies/chatbot-assistant/doubao.md` | 豆包案例拆解:3 亿月活之后如何收费 | d-case-study / s-pricing | 三亿月活后如何收费与订阅阶梯设计 |
| `03-case-studies/chatbot-assistant/kimi.md` | Kimi 案例拆解:从长文本卖点到 Agent 产品化 | d-case-study | 长文本卖点到 Agent 产品化的战略转向 |
| `03-case-studies/chatbot-assistant/qwen.md` | 千问案例拆解:对话入口抢交易履约 | d-case-study | 对话入口抢交易履约的产品设计拆解 |
| `03-case-studies/chatbot-assistant/workbuddy-vs-marvis.md` | WorkBuddy 与 Marvis:腾讯的两条 Agent 产品线 | d-case-study / d-human-in-loop | 两条 Agent 产品线的权限边界与半自动安全 |
| `03-case-studies/chatbot-assistant/yuanbao.md` | 元宝（腾讯元宝）案例拆解：腾讯生态分发与免费 Agent | d-case-study | 生态分发与免费 Agent 交付的拆解 |
| `03-case-studies/search-and-rec/README.md` | 搜索与推荐类案例 | （无） | 案例分类目录页，只列子文档 |
| `03-case-studies/search-and-rec/ai-search-vs-traditional-search.md` | AI 搜索 vs 传统搜索:交互范式与商业模式的双重颠覆 | d-case-study / f-competitor | 答案范式与商业模式双重颠覆的对比 |
| `03-case-studies/search-and-rec/amazon-alexa-shopping.md` | Amazon Alexa for Shopping:电商推荐里的大模型落地 | d-case-study | 电商导购助手落地位置与转化指标 |
| `03-case-studies/search-and-rec/answer-engine-citation-trust.md` | 答案引擎的引用与信任设计 | d-trust / d-case-study | 答案引擎句级引用与溯源信任设计 |
| `03-case-studies/search-and-rec/google-ai-mode.md` | Google AI Overviews 与 AI Mode:传统搜索的答案层防御 | d-case-study / f-competitor | 传统搜索加答案层的防御式产品策略 |
| `03-case-studies/search-and-rec/llm-in-recommendation.md` | 推荐系统中大模型的实际落地位置 | d-case-study / d-problem-to-capability | LLM 嵌在推荐漏斗哪一层的落地地图 |
| `03-case-studies/search-and-rec/perplexity.md` | Perplexity 案例拆解:AI 搜索的答案引擎范式 | d-case-study | 答案引擎范式与入口之争拆解 |
| `03-case-studies/search-and-rec/quark.md` | 夸克 AI 搜索与答案引擎案例拆解 | d-case-study | 搜索提问网址同入口的答案层拆解 |
| `03-case-studies/vertical/README.md` | 垂直行业案例 | （无） | 案例分类目录页，只列子文档 |
| `03-case-studies/vertical/ai-customer-service.md` | 智能客服:最成熟的 LLM 落地场景拆解 | d-case-study / s-pricing | 智能客服按结果付费与转人工链路 |
| `03-case-studies/vertical/harvey-legal-ai.md` | Harvey 案例拆解:法律垂直的高合规企业 AI | d-case-study / e-safety | 法律垂类高合规企业 AI 的落地拆解 |
| `03-case-studies/vertical/khanmigo.md` | Khanmigo 案例拆解:教育 AI 的成效指标与采纳教训 | d-case-study / f-metrics | 教育 AI 成效指标定义与采纳率教训 |
| `03-case-studies/vertical/openevidence.md` | OpenEvidence 案例拆解:医疗 AI 的证据分级设计 | d-case-study / d-trust | 医疗证据分级：答案挂证据与信任设计 |
| **04-interview（面试，90 篇）** | | | |
| `04-interview/README.md` | 04 · AI 产品经理面试题库 | （无） | 题库章节目录页，只列题型分类 |
| `04-interview/basics/README.md` | 基础概念题 | （无） | 基础概念题目录页，只列题目链接 |
| `04-interview/basics/accuracy-vs-latency.md` | AI 产品中如何平衡准确性与响应速度? | a-cost / d-nondeterminism | 准确率与延迟取舍，含分层响应与降级 |
| `04-interview/basics/agent-routing-and-large-files.md` | Agent 路由选错了怎么办?超大文件(如 1G)又该怎么接? | d-multi-agent / a-context / a-rag | 路由纠错与超大文件不进上下文 |
| `04-interview/basics/agent-vs-chatbot.md` | 什么是 Agent?它和 Chatbot 的区别是什么? | a-agent | 与 Chatbot 能力边界对比 |
| `04-interview/basics/agentic-workflows.md` | 什么是 Agentic Workflows? | a-agent | LLM 作决策节点的动态工作流适用边界 |
| `04-interview/basics/ai-ab-testing-difference.md` | AI 产品的 A/B 测试和传统产品差在哪？ | e-a-b | 生成方差下 A/B 与离线线上两扇门 |
| `04-interview/basics/ai-blackbox-trust.md` | AI 产品的黑箱问题如何影响用户信任?产品层面怎么做? | d-trust | 黑箱对信任的打击与可控性设计手段 |
| `04-interview/basics/ai-pm-interview-30-summary-202604.md` | AI 产品经理 30 多次面试经验总结（2026 年 04 月） | s-interview | 三十多场面试经验与考察重点复盘 |
| `04-interview/basics/chain-of-thought.md` | 什么是 CoT(思维链)?有什么优势? | a-prompt | CoT 提示技巧的优势与适用场景 |
| `04-interview/basics/cli-vs-mcp.md` | 大厂为什么都在推 CLI?CLI 会取代 MCP 吗? | a-agent / e-harness | CLI 与 MCP 分层，涉及执行面与权限收敛 |
| `04-interview/basics/context-window-and-memory.md` | 大模型的上下文窗口和记忆机制是什么? | a-context | 上下文窗口与三种记忆实现的区别 |
| `04-interview/basics/data-flywheel.md` | 什么是数据飞轮?对 AI 产品为什么重要? | d-data-flywheel | 数据飞轮闭环与埋点反馈机制 |
| `04-interview/basics/genai-compliance-for-pm.md` | 生成式 AI 产品上线前，PM 的合规清单有哪些？ | e-safety / s-launch | 上线前合规清单：内容安全标识与备案 |
| `04-interview/basics/hallucination-mitigation.md` | 什么是大模型的幻觉?产品上怎么缓解? | a-llm-intuition / a-rag / d-trust | 幻觉成因与生成检索呈现三层缓解 |
| `04-interview/basics/is-rag-dead.md` | 你怎么看「RAG 已死」这说法? | a-rag / a-agent | 死的是固定流水线，演进到Agentic 检索 |
| `04-interview/basics/llm-output-randomness.md` | 为什么大模型的输出每次都不一样? | a-llm-intuition / d-nondeterminism | 采样随机性与温度参数的产品取舍 |
| `04-interview/basics/lora-vs-full-finetuning.md` | LoRA 和全量微调有什么区别?什么场景选哪个? | a-finetune | LoRA 与全量微调的成本效果选型 |
| `04-interview/basics/model-evaluation-system.md` | 如何构建大模型效果评测体系? | e-why-eval / e-metrics / e-dataset | 三层指标体系与离线在线评测构建 |
| `04-interview/basics/multimodal-pm-capabilities.md` | 多模态 AI 产品的 PM，需要补哪些能力？ | a-multimodal / a-cost | 多模态形态分类与跨模态成本合规增量 |
| `04-interview/basics/nl2sql-pitfalls.md` | 为什么 Text-to-SQL 在 Spider 上很高分,上线企业库却翻车? | a-rag / e-dataset | 榜单高分生产翻车，语义层与评测偏差 |
| `04-interview/basics/offline-eval-online-gap.md` | 离线 Evals 全绿、线上「时灵时不灵」，Gap 怎么填？ | e-a-b / e-observability | 离线全绿线上失灵的五类根因与灰度闭环 |
| `04-interview/basics/precision-vs-recall.md` | 精确率和召回率的区别?举一个产品中需要权衡的例子 | e-metrics | 精确率召回率取舍与产品场景举例 |
| `04-interview/basics/pretrain-finetune-sft.md` | 预训练、微调、SFT 的区别与应用场景 | a-finetune | 预训练微调 SFT 三阶段定位与选型 |
| `04-interview/basics/prompt-rag-sft-difference.md` | Prompt、RAG、SFT 分别是什么?有什么区别? | a-prompt / a-rag / a-finetune | 指令知识能力三层手段与从轻到重选型 |
| `04-interview/basics/rag-kb-accuracy-evaluation.md` | 如何评估 RAG 知识库的准确率? | a-rag / e-dataset / e-metrics | RAG 分环节评测与评测集构建 |
| `04-interview/basics/rag-multi-retrieval-paths.md` | RAG 系统有哪几种检索路径?分别适合什么场景? | a-rag / a-embedding | 多路召回路径对比与向量检索弱点 |
| `04-interview/basics/rag-vs-finetuning.md` | RAG 和微调有什么区别?什么场景该用哪个? | a-rag / a-finetune | 外挂知识还是改模型，选型口诀 |
| `04-interview/basics/reranker-with-long-context.md` | 上下文都到 1M 了,Re-Ranker 还有用吗? | a-rag / a-context | 长上下文不等于可删重排，宽进严出 |
| `04-interview/basics/skill-token-efficiency.md` | 如何设计 Skill 来降低 token 消耗? | a-cost / a-context / a-prompt | 渐进披露省 token 的分层设计准则 |
| `04-interview/basics/skill-versioning-and-dependencies.md` | Skill 怎么做版本管理?Skill 之间的依赖怎么解? | e-regression / a-prompt | Skill 版本灰度回滚与回归评测 |
| `04-interview/basics/skill-vs-rules.md` | Skill 和 Rules 到底有什么区别? | a-prompt / a-context | 全局规则与按需手册的加载与成本差异 |
| `04-interview/basics/token-cost-and-experience.md` | 什么是 token?它如何影响产品的成本和体验? | a-cost / a-context | token 计费口径、成本账与窗口限制 |
| `04-interview/basics/what-is-agents-md.md` | 什么是 AGENTS.md / Agent.md?产品经理为什么要关心? | a-agent / e-agent-hardening | 项目级 Agent 说明书约束改动纪律与禁区 |
| `04-interview/basics/what-is-context-engineering.md` | 什么是 Context Engineering？和 Prompt Engineering 有什么区别？ | a-prompt / a-context | 上下文工程管窗口装什么，非只写指令 |
| `04-interview/basics/when-agent-vs-rag.md` | 企业知识库问答和 Coding Agent,检索架构该怎么选? | a-rag / a-agent / e-safety | 固定流水线与动态工具选型，含越权风险 |
| `04-interview/basics/when-not-to-use-agent.md` | 所有人都在卷 Agent，什么场景不该用？怎么说服老板？ | d-multi-agent / a-agent / s-roi | 默认走最简路径，用一页纸说服老板 |
| `04-interview/basics/when-to-use-ai.md` | 如何判断一个业务问题是否适合用 AI 解决? | d-problem-to-capability / f-problem-framing | 四维判断业务问题是否适合用 AI |
| `04-interview/behavioral/README.md` | 行为面与转行动机 | （无） | 行为面题目录页，只列题目链接 |
| `04-interview/behavioral/ai-pm-vs-traditional-pm.md` | AI 产品经理和传统产品经理最大的区别是什么? | f-role / d-nondeterminism | 概率系统里做能力设计与预期管理 |
| `04-interview/behavioral/ai-solve-real-problem-story.md` | 说一个你用 AI 解决实际问题的经历 | s-interview / s-portfolio | 用 STAR 加 AI 特化讲项目经历 |
| `04-interview/behavioral/follow-ai-trends.md` | 你最近在关注 AI 领域的什么进展? | s-interview | 行业进展答题框架：进展到产品判断 |
| `04-interview/behavioral/no-ai-background-why-qualified.md` | 你没有 AI 背景,凭什么胜任 AI 产品经理? | s-interview | 无 AI 背景的迁移能力与补齐证明 |
| `04-interview/behavioral/pm-vs-algo-model-selection.md` | 模型选型该听算法还是 PM？你怎么协作？ | s-tech-collab / a-model-landscape | 选型四层分工：约束归 PM 方案归算法 |
| `04-interview/behavioral/spot-fake-ai-pm-role.md` | 如何判断一个 AI PM offer 是不是「伪 AI 岗」？ | s-interview / f-role | 三层信号识别伪 AI 岗与角色定位 |
| `04-interview/behavioral/why-ai-product-manager.md` | 你为什么想做 AI 产品经理? | s-interview | 转行动机的经历认知行动愿景框架 |
| `04-interview/case-analysis/README.md` | 案例分析与估算题 | （无） | 案例估算题目录页，只列题目链接 |
| `04-interview/case-analysis/ai-business-model-and-pricing.md` | DeepSeek 开始峰谷定价,你怎么看 AI 产品的商业模式? | s-pricing / a-cost | 成本结构转定价：按量订阅与峰谷定价 |
| `04-interview/case-analysis/ai-feature-retention-diagnosis.md` | AI 功能上线后留存很差，你怎么分诊？ | e-attribution / f-metrics | 留存差的分诊路径与队列指标口径 |
| `04-interview/case-analysis/ai-optimize-fresh-inventory.md` | 如何用 AI 优化生鲜电商的库存周转? | d-problem-to-capability / f-problem-framing | 生鲜库存矛盾拆解到 AI 能力地图 |
| `04-interview/case-analysis/ai-search-north-star-metric.md` | 如果你是某 AI 搜索产品的 PM,你的北极星指标是什么? | f-metrics | 答案型产品的北极星指标与指标树 |
| `04-interview/case-analysis/analyze-a-good-ai-product.md` | 分析一个你最近觉得做得好的 AI 产品,好在哪里? | d-case-study / f-competitor | 四层框架拆解一个用得好的 AI 产品 |
| `04-interview/case-analysis/estimate-daily-active-chat-cost.md` | 估算日活 100 万的 AI 对话产品每月模型调用成本 | a-cost | 日活百万对话产品的月成本估算 |
| `04-interview/case-analysis/quantify-model-accuracy-value.md` | 模型准确率从 90% 提升到 95%,对业务价值如何量化? | s-roi / e-metrics | 准确率提升翻译成业务价值的量化框架 |
| `04-interview/case-analysis/reduce-llm-cost-10x.md` | 某功能接入大模型后成本涨了 10 倍,如何降本? | a-cost | 成本暴涨诊断与三层递进降本 |
| `04-interview/experiences/README.md` | 真实面经 | （无） | 面经目录页，只列公司与岗位清单 |
| `04-interview/experiences/ant-ai-customer-service-pm-202607.md` | 蚂蚁 AI 客服产品经理 面经 | s-interview | 客服岗面经：评测分层与聊天机器人设计 |
| `04-interview/experiences/baidu-llm-pm-202604.md` | 百度 AI 大模型产品 实习面经 | s-interview | 大模型实习面经：选型理由与效果评估 |
| `04-interview/experiences/bilibili-multimodal-ai-pm-202607.md` | B 站 多模态视频 AI 产品 面经 | s-interview | 多模态视频岗面经：Prompt 与音画同步 |
| `04-interview/experiences/bytedance-ai-agent-pm-intern-202604.md` | 字节跳动 AI Agent 产品经理（暑期实习）面经（2026 年 04 月） | s-interview | 岗实习面经与备考框架 |
| `04-interview/experiences/bytedance-ai-pm-social-202605.md` | 字节跳动 AI 产品经理（社招）面经（2026 年 05 月） | s-interview | 社招流程与时间线复盘 |
| `04-interview/experiences/bytedance-kol-agent-pm-202607.md` | 字节 社区 KOL Agent 产品经理 面经 | s-interview | KOL 岗面经：内容生产经历深挖 |
| `04-interview/experiences/changjietong-ai-pm-202607.md` | 畅捷通 AI 产品经理 一面 | s-interview | 电商生图项目面经与三层指标框架 |
| `04-interview/experiences/douyin-ai-pm-202602.md` | 抖音 AI 产品 校招一面 | s-interview | 校招一面：PRD 竞品与模型概念追问 |
| `04-interview/experiences/hisense-ai-pm-202607.md` | 海信集团 AI 产品 校招面经 | s-interview | 家电厂面经：概念族与场景设计 |
| `04-interview/experiences/iflytek-pm-202511.md` | 科大讯飞 产品经理 面经 | s-interview | 交付岗面经：RAG 原理与模型评测选型 |
| `04-interview/experiences/kimi-ai-pm-202605.md` | Kimi AI 产品经理面经复盘（2026 年 05 月） | s-interview / e-dataset | 专业 Agent 评测集设计与引用溯源 |
| `04-interview/experiences/lixiang-ai-pm-202607.md` | 理想 AI 产品 面经 | s-interview | 高密度追问面经：岗位理解与模型选型 |
| `04-interview/experiences/meituan-ai-pm-intern-202607.md` | 美团 AI 产品 实习面经（合并） | s-interview | AI 专项面：模型付费与工具使用情况 |
| `04-interview/experiences/meituan-ai-pm-second-round-202605.md` | 美团到店 AI 产品经理（二面）面经（2026 年 05 月） | s-interview | 客服与 MaaS 项目深挖面经 |
| `04-interview/experiences/sensetime-ai-pm-202607.md` | 商汤科技 AI 产品经理 实习面经 | s-interview / e-metrics | 质检场景误检漏检权衡与评估体系 |
| `04-interview/experiences/startup-ai-pm-interview-202605.md` | 中小厂与初创 AI 产品面试经验摘录（2026 年 05 月） | s-interview | 中小厂面试的项目表达结构建议 |
| `04-interview/experiences/xiaomi-ai-pm-202510.md` | 小米 AI 产品经理 面经 | s-interview / e-metrics | 智能体平台面经：离线在线评估与回归 |
| `04-interview/experiences/zhipu-ai-pm-business-202601.md` | 智谱 AI 产品经理（业务面）面经（2026 年 01 月） | s-interview | 业务面考察方向：业务理解与 Prompt 优化 |
| `04-interview/preparation/README.md` | 面试准备方法 | （无） | 面试准备方法目录页，只列三个子文档 |
| `04-interview/preparation/llm-familiarity-three-levels.md` | JD 写「熟悉大模型」，面试官的三档标准是什么？怎么自测？ | s-interview | 熟悉大模型三档标准与自测措辞 |
| `04-interview/preparation/portfolio-and-demo.md` | AI PM 作品集与 Demo 准备 | s-portfolio / s-interview | 作品集按问题决策证据边界组织并演示 |
| `04-interview/preparation/project-deep-dive.md` | AI PM 项目深挖的准备方法 | s-interview / s-portfolio | 项目事实卡、决策链与证据包准备方法 |
| `04-interview/product-design/README.md` | 产品设计题 | （无） | 产品设计题目录页，只列题目链接 |
| `04-interview/product-design/agent-behavior-boundary-in-prd.md` | 怎么在 PRD 里写清楚 Agent 的行为边界？ | d-prd-ai / d-human-in-loop | PRD 写清工具白名单、确认节点与预算上限 |
| `04-interview/product-design/agent-trust-calibration-design.md` | 怎么设计 Agent 的信任校准，避免过度信任或不信任？ | d-trust / d-ux-patterns / d-human-in-loop | 信任校准：确认分级、打断接管与可撤销 |
| `04-interview/product-design/ai-customer-service-resolution-rate.md` | AI 客服产品解决率停在 70% 上不去,怎么办? | e-attribution / d-human-in-loop / a-rag | 解决率卡点的漏斗诊断与转人工阈值 |
| `04-interview/product-design/ai-product-pmf-coldstart-fallback.md` | AI 产品如何判断 PMF、如何冷启动、兜底策略怎么设计? | s-mvp-scope / d-nondeterminism / d-data-flywheel | PMF 验证、冷启动攒数据与兜底分级 |
| `04-interview/product-design/competitive-differentiation.md` | 市面上已有成熟竞品,你的产品核心优势是什么? | f-competitor | 用场景深度与交付闭环讲差异化 |
| `04-interview/product-design/design-ai-cs-four-judgements.md` | 面试官让你「设计一个 AI 客服」，3 分钟内必须说清哪些判断点？ | f-problem-framing / d-nondeterminism | 三分钟四判断点：场景效果兜底与成本 |
| `04-interview/product-design/design-ai-product-for-elderly.md` | 设计一个面向老年人的 AI 产品 | f-user-research / d-ux-patterns / e-safety | 老年用户画像、语音优先交互与防诈隐私 |
| `04-interview/product-design/design-ecommerce-ai-shopping-guide.md` | 为电商 App 设计一个 AI 导购 | d-ux-patterns / d-problem-to-capability | 导购做决策压缩器，澄清需求给少数选项 |
| `04-interview/product-design/design-ecommerce-customer-service-bot.md` | 为主流电商平台设计智能客服问答机器人(含兜底机制) | d-nondeterminism / f-metrics / a-rag | 意图知识动作三层与分层兜底指标 |
| `04-interview/product-design/design-wechat-ai-feature.md` | 为微信设计一个 AI 功能 | d-ux-patterns / e-safety | 嵌入已有路径的克制设计与聊天隐私边界 |
| `04-interview/product-design/real-vs-fake-ai-demand.md` | 如何判断一个 AI 需求是真需求还是伪需求? | f-problem-framing / d-problem-to-capability | 四问过滤伪需求，从最轻手段验证 |
| **05-resources（资源，5 篇）** | | | |
| `05-resources/README.md` | 05 · 资源导航 | （无） | 资源导航目录页，只列四个清单 |
| `05-resources/books.md` | 书籍推荐 | （无） | 书单清单页，无对应学习节点 |
| `05-resources/courses.md` | 课程与视频 | （无） | 课程清单页，无对应学习节点 |
| `05-resources/newsletters-and-blogs.md` | 信息源：Newsletter、博客、播客 | （无） | 信息源清单页，无对应学习节点 |
| `05-resources/tools.md` | 值得上手的 AI 工具与平台 | （无） | 工具清单页，无对应学习节点 |

## 三、覆盖统计

- 有归属的文档：168 篇；无归属：29 篇（`00-roadmap/getting-started.md`、`01-ai-basics/README.md`、`01-ai-basics/llm/README.md`、`01-ai-basics/machine-learning/README.md`、`01-ai-basics/prompt-engineering/README.md`、`02-pm-skills/README.md`、`02-pm-skills/ai-product-operations/README.md`、`02-pm-skills/cost-and-tech/README.md`、`02-pm-skills/data-annotation/README.md`、`02-pm-skills/model-evaluation/README.md`、`02-pm-skills/prd-and-design/README.md`、`02-pm-skills/vibe-coding/README.md`、`03-case-studies/README.md`、`03-case-studies/aigc/README.md`、`03-case-studies/chatbot-assistant/README.md`、`03-case-studies/search-and-rec/README.md`、`03-case-studies/vertical/README.md`、`04-interview/README.md`、`04-interview/basics/README.md`、`04-interview/behavioral/README.md`、`04-interview/case-analysis/README.md`、`04-interview/experiences/README.md`、`04-interview/preparation/README.md`、`04-interview/product-design/README.md`、`05-resources/README.md`、`05-resources/books.md`、`05-resources/courses.md`、`05-resources/newsletters-and-blogs.md`、`05-resources/tools.md`）
- 有文档的节点：45 个；0 篇的节点：3 个（`f-prioritization`、`a-agent-build`、`e-practice`）
- 单节点最多：s-interview（AI PM 面试题库与答法）28 篇

| 节点 id | 节点标题 | 篇数 |
| --- | --- | --- |
| `s-interview` | AI PM 面试题库与答法 | 28 |
| `d-case-study` | 拆解 5 个真实 AI 产品 | 24 |
| `a-rag` | RAG 的完整链路与失败点 | 20 |
| `a-cost` | Token 成本与延迟测算 | 17 |
| `a-agent` | Agent 与工具调用 | 13 |
| `a-prompt` | 提示词与上下文工程 | 13 |
| `a-context` | 上下文窗口与信息预算 | 10 |
| `e-dataset` | 评测集构建：黄金集、难例、切片 | 10 |
| `e-safety` | 安全与合规：注入、越权、PII | 9 |
| `f-role` | AI 产品经理到底在做什么 | 9 |
| `d-problem-to-capability` | 把业务问题翻译成模型能力 | 8 |
| `e-metrics` | 评测指标怎么选 | 8 |
| `s-pricing` | 成本结构与定价打包 | 8 |
| `d-human-in-loop` | 人在回路与审批点 | 7 |
| `d-nondeterminism` | 不确定性设计：兜底、重试、置信 | 7 |
| `d-trust` | 信任设计：引用、可解释、可撤销 | 7 |
| `a-llm-intuition` | LLM 到底在做什么 | 6 |
| `d-ux-patterns` | AI 交互范式：对话 / 建议 / 自动 | 6 |
| `f-metrics` | 指标体系与北极星 | 6 |
| `a-finetune` | 微调 / RAG / Prompt 的选型边界 | 5 |
| `f-competitor` | 竞品拆解方法 | 5 |
| `d-data-flywheel` | 数据飞轮与反馈采集 | 4 |
| `e-attribution` | 归因：指标掉了先问哪三个问题 | 4 |
| `f-problem-framing` | 问题定义与机会判断 | 4 |
| `a-model-landscape` | 模型版图与选型 | 3 |
| `a-multimodal` | 多模态能力边界 | 3 |
| `d-multi-agent` | 多 Agent 编排的产品视角 | 3 |
| `e-a-b` | 灰度与 A/B 在 AI 产品里的特殊性 | 3 |
| `e-observability` | 线上可观测：日志、trace、反馈 | 3 |
| `e-regression` | 回归评测与版本对比 | 3 |
| `e-why-eval` | 为什么 AI 产品必须先有评测 | 3 |
| `f-prototype` | 低保真原型与流程图 | 3 |
| `s-portfolio` | 作品集：用结果证明能力 | 3 |
| `s-tech-collab` | 与算法 / 工程的高效协作 | 3 |
| `d-prd-ai` | AI 功能 PRD 的差异写法 | 2 |
| `e-agent-hardening` | 把玩具 Agent 升级为生产级 | 2 |
| `e-harness` | Agent Harness：把 demo 变成有边界的生产力工具 | 2 |
| `s-launch` | 上线清单与灰度策略 | 2 |
| `s-roi` | ROI 论证与向上汇报 | 2 |
| `a-embedding` | Embedding 与向量检索直觉 | 1 |
| `a-glossary` | 术语速查：把名词变成能用的概念 | 1 |
| `e-llm-judge` | LLM-as-judge 与人工评审的配比 | 1 |
| `f-prd` | 写一份能落地的 PRD | 1 |
| `f-user-research` | 用户访谈与需求挖掘 | 1 |
| `s-mvp-scope` | 把 AI 需求切成可验证的 MVP | 1 |

**0 篇的节点**（没有一篇文档直接对应，需要靠站内自编课程补足）：

- `f-prioritization` — 优先级与取舍
- `a-agent-build` — 动手搭一个 Agent：从零到能跑
- `e-practice` — 带数据的练习台：亲手跑出一张真表

## 四、需要人工确认

共 14 条。都是「挂哪个节点」存在第二解的情况，不影响 197 篇全覆盖：

1. **`05-resources/books.md`、`05-resources/courses.md`、`05-resources/newsletters-and-blogs.md`、`05-resources/tools.md`（4 篇）判 `[]`。** 它们是清单页不是知识点。若希望有归属：`tools.md` 可考虑 `f-prototype`（正文提到不写代码做 Demo 的搭建平台），`courses.md` 可考虑 `a-llm-intuition`。
2. **`00-roadmap/getting-started.md` 判 `[]`。** 正文是「全库怎么用」的导航，含 0–12 周路线；若想把它当入口，可挂 `f-role`。
3. **`03-case-studies/chatbot-assistant/workbuddy-vs-marvis.md` 的第二个节点 `d-human-in-loop`。** 依据是正文里「权限边界 / 半自动 / 隐私模式」那一段；若认为它只是产品对比，可只留 `d-case-study`。
4. **`04-interview/experiences/kimi-ai-pm-202605.md` 的第二个节点 `e-dataset`。** 依据是第 9 问「面向专业用户的 Agent benchmark 设计」。若认为面经不该挂评测节点，去掉即可。
5. **`04-interview/experiences/sensetime-ai-pm-202607.md`、`04-interview/experiences/xiaomi-ai-pm-202510.md` 的第二个节点 `e-metrics`。** 同 4：题目实质在考「误检漏检权衡 / 离线在线评估」，但载体是面经。
6. **`03-case-studies/chatbot-assistant/chatgpt.md`、`claude-anthropic.md`、`kimi.md`、`qwen.md`、`yuanbao.md` 只挂 `d-case-study`，未挂 `s-pricing`。** 前 800 字里定价证据不足（只说订阅分层或免费获客），若要统一「案例都带商业视角」需补挂。
7. **`04-interview/product-design/design-ecommerce-ai-shopping-guide.md` 的 `d-problem-to-capability` 偏松。** 主依据是「导购做决策压缩器」；保守做法是只留 `d-ux-patterns`。
8. **`04-interview/basics/multimodal-pm-capabilities.md` 的 `a-cost`。** 依据是「五块增量」里的成本与定价一节，不是全篇主题。
9. **`04-interview/basics/agent-routing-and-large-files.md` 同时挂 `d-multi-agent` + `a-context` + `a-rag`。** 前半讲路由纠错（多 Agent），后半讲超大文件不进上下文；拆成两篇才更干净。
10. **`03-case-studies/vertical/ai-customer-service.md` 的 `s-pricing`。** 依据是「按结果付费」一节；若案例统一只挂 `d-case-study` 则去掉。
11. **`04-interview/basics/when-not-to-use-agent.md` 的 `s-roi`。** 依据是结尾「用一页纸说服老板」一节；主节点是 `d-multi-agent`。
12. **`04-interview/basics/offline-eval-online-gap.md` 未挂 `e-regression`。** 正文只讲离线与线上的落差，回归与版本对比是相邻主题；若你认为该归入回归评测，可加。
13. **`04-interview/basics/model-evaluation-system.md` 一次挂了 3 个评测节点（`e-why-eval` / `e-metrics` / `e-dataset`）。** 全篇是评测体系总览，三节各自成立；若按「一篇一个主节点」的更严口径，可只留 `e-why-eval`。同类还有 `02-pm-skills/ai-product-operations/agent-evaluation-and-observability.md`（`e-observability` / `e-regression` / `e-dataset`）。
14. **24 篇章节 `README.md` 判 `[]`**（`01-ai-basics` 及 3 个子目录、`02-pm-skills` 及 6 个子目录、`03-case-studies` 及 4 个子目录、`04-interview` 及 6 个子目录、`05-resources`）。实测这 24 篇正文 287–2054 字、最长 42 行，全部只列子文档链接，所以按「目录页不承载知识点」判 `[]`；若希望章节首页也有归属，需另定规则。

---

生成口径：每篇读 `title` + `markdown` 前 800 字判断；节点侧看 `nodes.mjs` 的 `title` + `summary`；不因关键词撞词就挂。
