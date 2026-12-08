# AIPM-Wiki 汇总与「重新排布」方案

> 目的：把用户 GitHub 上的 AI 产品经理学习仓库的内容做一次可核对的汇总，并给出与本学习地图的重新排布方案。
> 所有事实都来自 GitHub API 实测（元数据 / 文件树 / README 原文），抓取脚本在 `.run/fetch-aipm.mjs` 与 `.run/tree-aipm.mjs`，README 原文留在 `.run/aipm-readme.md`。
> 抓取时间：2026-12-08（北京时间）。**本文只做汇总与提案，尚未改动数据库内容**——按规范模式，内容重排是新的需求增量，需先确认再做。

## 1 找到的仓库

`archlizheng/AIPM-Wiki` —— 「AIPM Wiki · AI 产品经理入门知识库」

| 字段 | 实测值 |
| --- | --- |
| stars | 593 |
| 最近推送 | 2026-11-06T03:06:35Z |
| 许可证 | GitHub 判定 `NOASSERTION`；**LICENSE 实际是 CC BY-NC-SA 4.0** |
| 体量 | 文件树 276 项，Markdown 约 120 篇，另有 5 张架构图与封面图 |
| 形态 | Obsidian vault（`[[双向链接]]` 成网），同时有飞书只读镜像 |
| 作者 | README 署名 **破壁BreakingWall**（小红书 / breakingwall.ai），推荐用法 Obsidian + 插件 Claudian |

**许可证要点（必须遵守）**：CC BY-NC-SA 4.0 = 可以署名转载与二次创作，**禁止商用**，衍生作品须同协议。
这与 `AGENTS.md` 里「vendored 资源只允许可免费商用的许可」那条**只对前端代码成立**；内容层引用属于「署名 + 非商用」，合规前提是先确认**你是否就是该仓库的维护者**（若你是作者，自己项目的自用不受限；若不是，则本站必须保留署名与协议声明）。

同一账号（`archlizheng`，GitHub 搜索实测返回 13 个仓库）里另有 `frontend-slides-editable`（576★）等作品；库内已收录的同类资源还有 `aishwaryanr/awesome-generative-ai-guide`（30536★，含 AI PM 面试专项）、`AliceDel66/ai-pm-roadmap`（87★）、`aakashg/awesome-ai-pm`（37★）。

## 2 它的结构（实测）

六个板块 + 三条使用路径。

| 板块 | 内容 | 实测规模 |
| --- | --- | --- |
| `00-roadmap` 学习路线 | 转行指南、能力模型、岗位盘点、团队与角色、3–5 年职业发展、多模态 PM 技能、识别伪 AI PM 岗 | 9 篇，最大 `ai-pm-job-types.md` 24,211 B、`ai-pm-capability-model.md` 18,489 B、`transition-guide.md` 17,324 B |
| `01-ai-basics` AI 基础 | `glossary.md` 术语速查 + `machine-learning/`（三范式、业务问题转 ML、数据集与过拟合、精确率与召回、深度学习简史）+ `llm/`（Transformer、注意力、上下文窗口、幻觉、RAG 演进与生产清单、Agent、Agent Skills、MCP、模型版图、NL2SQL、长上下文 vs RAG）+ `prompt-engineering/`（基础、思维链、上下文工程、结构化输出、系统提示词与 prompt ops） | 31 篇 + 5 张架构图 |
| `02-pm-skills` 核心技能 | AI 产品运营；**`practice/` 内部 IT 服务助手四课**（12 份虚构制度、30 条评测与 4 条扩展验收、4 道原创练习题，教学材料 `assets/internal-service-assistant/teaching-materials.md` 12,041 B） | 含 `ai-product-operations/` 9 篇 |
| `03-case-studies` 案例拆解 | `chatbot-assistant/`（ChatGPT、Claude、豆包、Kimi、千问、元宝、Google Workspace Agents、WorkBuddy vs Marvis、助手定位与变现）、`search-and-rec/`（Perplexity、Quark、Google AI Mode、Alexa 购物、答案引擎引用信任、LLM 推荐）、`vertical/`（AI 客服、Harvey 法律、Khanmigo 教育、OpenEvidence、DocuSign 合同）、AI 工具横评（Cursor vs Copilot、Claude Code vs Codex、Midjourney、可灵 vs 即梦） | 30+ 篇 |
| `04-interview` 面试题库 | `basics/` 概念题约 28 篇、`behavioral/` 7 篇、`case-analysis/` 8 篇、`experiences/` **18 篇真实面经**（蚂蚁/百度/B 站/字节×3/抖音/Kimi/美团×2/商汤/讯飞/理想/小米/智谱/海信/初创）、`preparation/`（含 `portfolio-and-demo.md` 14,070 B、`project-deep-dive.md` 15,420 B）、`product-design/` 16 篇 | 约 80 篇 |
| `05-resources` 资源导航 | books / courses / newsletters-and-blogs / tools | 4 篇 + README |

三条使用路径（README 原文口径）：①新人入门 = `00 → 01 → 02 → 03 → 04`；②**企业 AI 在岗进阶** = `00-roadmap` 的「需求、平台、执行、评测、成本与采用」；③完整文档实践 = `02-pm-skills/practice/` 的「内部 IT 服务助手四课」。

它自己给的推荐节奏：`00 一天看全貌 → 01 两到三周建技术认知 → 02 两到三周理解工作内容 → 03 持续拆案培养产品 sense → 04 求职前两到四周集中刷题`。

质量纪律（README 明示）：一手信源（模型、价格、政策核实自 Anthropic / OpenAI / Google 官方文档并标注访问时间）；统一格式（面试题走「题目 → 考察点 → 参考答案 → 追问延伸 → 相关阅读」）；三套模板（`templates/case-study.md`、`interview-experience.md`、`interview-question.md`）。

## 3 汇总：它补上了我们缺什么

我们现在的地图是 5 层 44 节点、40 个资源，偏「读什么」。它的强项是「练什么、答什么、按什么格式产出」：

1. **练习台（我们完全没有）**：`practice/` 的四课带 12 份虚构制度 + 30 条评测 + 4 条扩展验收 + 4 道题 —— 这正好是「合成练习数据」的现成素材，能直接支撑我此前提的「产出层」里那条「一个能出真数字的练习台」。
2. **产出模板与作品集**：`portfolio-and-demo.md`（14 KB）+ `project-deep-dive.md`（15 KB）+ 三套模板，直接补我们的 `s-portfolio`（当前只有一个节点、没有产出物定义）。
3. **面试题库的体量与真实度**：18 篇实名公司面经 + 28 道概念题 + 8 道案例题 + 16 道产品设计题，远超我们的 `s-interview`（只有一个节点 + 一个 generic 仓库）。
4. **术语速查与「伪岗识别」**：`glossary.md`（8 KB）我们完全没有；`spot-fake-ai-pm-jobs.md`（10.5 KB）对求职者价值高。
5. **转型与岗位盘点**：`transition-guide.md` + `ai-pm-job-types.md` + `ai-pm-capability-model.md` + `ai-pm-team-org-and-roles.md`，比我们的 `f-role`（45 分钟一个节点）具体得多。
6. **第二条路径「企业 AI 在岗进阶」**：需求 / 平台 / 执行 / 评测 / 成本与采用 —— 我们只有按 track 的 beginner/advanced/career，没有「已在岗、要往上走」这条专业路径。
7. **案例的统一拆法**：30+ 篇按同一模板拆 ChatGPT、Perplexity、Harvey、Khanmigo 等，比我们 `d-case-study`（一个 90 分钟节点）可执行。

## 4 重新排布方案（提案，待确认后落库）

### 4.1 板块对齐

| AIPM-Wiki 板块 | 落到我们的层 | 动作 |
| --- | --- | --- |
| `00-roadmap` | L1 `foundation` | 扩充 `f-role`：拆成「岗位盘点」「能力模型」「转行路径」「伪岗识别」；把 `ai-pm-capability-model.md` 作为出口产物的判据之一 |
| `01-ai-basics` | L2 `ai-basics` | 新增 `a-glossary` 节点（术语速查，前置 `a-llm-intuition`）；`llm/` 的 Agent / Agent Skills / MCP / RAG 生产清单已有对应节点，作为必读资源挂上去 |
| `02-pm-skills` | 一分为三 | `PRD 写法` → `f-prd`；`模型评估` → L4；`成本测算` → `a-cost`；**新增 `e-dataset` 的实操资源（数据标注）**；`practice/` 四课 → 新增练习台 |
| `03-case-studies` | L3 `ai-design` | 强化 `d-case-study`：按它的四类（对话助手 / 搜索与推荐 / 垂直行业 / 工具横评）分组，每类必拆 1 个 |
| `04-interview` | L5 `shipping` | 强化 `s-interview`：概念题 / 产品设计题 / 案例题 / 行为面各成一组；`preparation/` 两份大文档挂到 `s-portfolio`；18 篇面经作为 optional 资源 |
| `05-resources` | 资源层 + 候选池 | 作为「发现任务」的对照清单，人工筛过后进候选池，不整体导入 |

### 4.2 建议的数据库改动（**确认后**才执行）

1. `node_resources` 修正：现在 `archlizheng/AIPM-Wiki` 挂 5 个节点（`f-role` required、`f-prd` optional、`f-problem-framing` optional、`d-case-study` optional、`s-interview` required）。这个挂法把「整仓」当成单个资源，粒度太粗 —— 建议改为**按板块拆成 6 条 `doc` 资源**（每条 url 指向对应目录，例如 `https://github.com/archlizheng/AIPM-Wiki/tree/main/docs/04-interview`），分别挂到对应节点，并保留整仓那条作为「总入口」。
2. 新增节点（走需求阶段增量，不擅自加）：`a-glossary`（术语速查）、`e-practice`（带数据的评测练习台）、`s-portfolio` 的产出物定义（作品集与项目深挖）。
3. 新增第二条 track：现有枚举 `nodes.track` 是 `beginner | advanced | career`（`AGENTS.md` 锁定不可改名/新增取值）→ 若要加「企业 AI 在岗进阶」，必须**先改 `AGENTS.md` 的枚举约定**并说明理由。这是需要你拍板的第一件事。
4. 资源真值：`full_name` / `stars` / `pushed_at` 必须走 GitHub API，不得手写；抓取已符合这条。

### 4.3 编排上的建议

- 首页从「44 张同构卡片」改为「按你的处境选一条路径」（新人入门 / 在岗进阶 / 求职冲刺），三条路径复用同一批节点但排序与必选不同 —— 这同时解决用户说的「UI 太丑」里最根本的一条：**信息有主次、不是一墙卡片**。
- 每个必学节点补「产出物 + 合格判据」（例如 `f-prd` → 一页能拆成任务的 PRD；`e-dataset` → 一份 30 条评测集；`s-portfolio` → 一篇项目深挖）。

## 5 未做的事（避免夸大）

- 尚未抓取 `02-pm-skills/practice/` 与 `03-case-studies` 的**逐文件正文**，只核对了目录与字节数；四课的具体 12 份制度 / 30 条评测内容需要单独抓。
- 尚未改动任何数据库内容、未新增节点、未改 `AGENTS.md` 枚举。
- 网页镜像（飞书只读版）未核对时效性；README 说它是 GitHub 单向同步、有延迟。
- 未确认 `archlizheng` 是否就是你本人的账号（证据是搜索结果与仓库主题高度吻合，但我没有你的确认）。
