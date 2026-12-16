/**
 * 候选池的「翻译层」：把 `owner/repo` 翻成三个用户真正会问的问题。
 *
 * 用户原话（2026-12-13）：「候选资源池现在全部是英文名，我没法判断这个是干嘛的，
 * 以及对我有什么意义，是哪一块内容」。所以每个仓库必须回答三件事，缺一件这条记录就是废的：
 *
 *   1. **这是什么** —— 中文，说人话，不许复述仓库名
 *   2. **对你有什么用** —— 作为一个要成为 AI 产品经理的人，它到底解决你哪个问题；
 *      答不出来就说「对你没什么用」，而不是硬夸
 *   3. **属于哪一层** —— 落到五个能力层里的哪一层；落不进去就说落不进去
 *
 * 两条硬规矩：
 *  - **不许编**。`what` 必须能在 GitHub 返回的 `description` 里找到依据；这里写的是**人话改写**，
 *    不是猜。看不出来的仓库就老实标 `skip`，写「看不出」，并建议拒绝。
 *  - **`role` 只有四个取值**，它决定这条记录该怎么用：
 *      `learn` 跟着学 / `tool` 当工具用 / `ref` 当索引查 / `skip` 跟你无关
 *    「当索引查」和「跟着学」是两件事：一份 awesome-list 读完什么也不会，只会让你再多收藏 50 个链接。
 *
 * 新发现的仓库走 `classify()` 的关键词兜底；兜底判不出来的，界面上会明说「判不出来，要你自己点开看」，
 * 而不是给一个假的中文名糊弄过去。
 */

/** 四个用法来自共享契约（前端也要用同一份标签），这里只做转出。 */
export { CANDIDATE_USES as ROLES, CANDIDATE_USE_LABELS as ROLE_LABELS } from '../../packages/contracts/index.mjs';

/**
 * 逐个仓库的判读。键是 `owner/repo`，值是
 *   [这是什么, 对你有什么用, 属于哪一层, 用法]
 * 层写 `null` 表示它落不进五层（工具库、私货、无关内容都属于这一类）。
 *
 * 顺序按「值得看的程度」大致排；不排序也没关系，界面按得分排。
 */
const GLOSS = {
  // ---- 平台与工具：能把想法搭出来的东西 ----
  'langgenius/dify': [
    '一个开源的可视化平台，拖拖拽拽就能拼出 Agent、工作流和 RAG 问答，不用写代码。',
    '这是你验证「这个 AI 功能到底能不能做」最快的办法。PRD 里画一百遍流程图，不如在这儿拼一版跑给老板看。',
    'ai-design', 'tool',
  ],
  'ModelEngine-Group/app-platform': [
    '一个用声明式配置搭大模型应用的开源工程，号称覆盖从概念到部署的全流程，官方描述里直接写了面向产品经理。',
    '可以看看别人怎么把「产品经理的配置」翻译成「工程师的部署」——这正是 AI 产品经理最难讲清的一段。',
    'shipping', 'ref',
  ],
  'apecloud/ApeRAG': [
    '生产级的 GraphRAG 平台：把文档做成知识图谱再检索，支持 MCP 和 K8s 部署。',
    '当有人跟你说「我们上个 RAG 就行」，你可以拿它问一句：知识之间要不要建关系？不建，多跳问题就答不出来。',
    'eval-engineering', 'ref',
  ],
  'MemoriLabs/Memori': [
    '给 Agent 加「长期记忆」的基础设施层，跟用哪家模型无关。',
    '「AI 记不住我上次说过什么」是用户抱怨第一名。这里能看清记忆这件事在工程上到底怎么存、怎么取。',
    'ai-design', 'tool',
  ],
  'golf-mcp/golf': [
    '一个生产级的 MCP 服务器框架，自带鉴权，用来给 Agent 接工具。',
    'MCP 是「Agent 怎么调用外部系统」的事实标准。要跟工程聊工具接入，得知道它长什么样。',
    'shipping', 'ref',
  ],
  'calderbuild/VibeDoc': [
    '把自己定位成「你的 AI 产品经理 + 架构师」，把一句话想法扩成完整的开发计划。',
    '可以直接拿来对照：它生成的计划里，哪些是你该写的、哪些是它在替你瞎编。',
    'ai-design', 'tool',
  ],
  'coco-research/coco': [
    '在 Claude Code / Cursor 里召唤一组「专家顾问」人格，外加技能和斜杠命令。',
    '相当于给自己配一个虚拟评审团。写完 PRD 让它挑刺，比等评审会挨骂便宜。',
    'ai-design', 'tool',
  ],
  'TechNomadCode/AI-Product-Development-Toolkit': [
    '一套带引导的产品规划提示词 + Next.js 起手模板，目标是让人从想法走到上线。',
    '看它的提示词结构：一份能被 AI 执行的「需求」，要拆到多细才算拆完。',
    'ai-design', 'tool',
  ],
  'hi0001234d/nexpath': [
    '本地优先的 AI 编码工作流，明确写了面向产品经理和独立开发者。',
    '如果你要自己动手做个 demo 又不写代码，这类工作流比直接跟 ChatGPT 聊天稳。',
    'ai-design', 'tool',
  ],
  'lijiaqi-AI-Product-Manager/dsh-agent-compare': [
    '让同一个需求同时长出 2–4 个实现方案并排比较，保留你选它的理由。',
    '「同一个问题问三个模型」是 AI 产品经理的日常。它把这件事变成可留痕的流程。',
    'foundation', 'tool',
  ],
  'peterfei/ai-agent-team': [
    '一键装一套「AI 开发团队」：产品、前端、后端、测试、DevOps 各一个角色。',
    '适合看清「多角色 Agent 协作」这类产品长什么样，也适合直接拿来替你跑小项目。',
    'foundation', 'ref',
  ],

  // ---- 评测与可观测：从玩具到企业版的分水岭 ----
  'confident-ai/deepeval': [
    '一个 LLM 评测框架，用代码写测试用例，像跑单元测试一样跑「这个回答好不好」。',
    '这是「AI 功能怎么验收」最直接的答案。不会写评测，就只能靠感觉说「效果还行」。',
    'eval-engineering', 'tool',
  ],
  'vibrantlabsai/ragas': [
    '专门评测 RAG 的框架：检索准不准、答案有没有胡说、有没有答非所问。',
    'RAG 是最常见的 AI 功能形态，也是最容易被糊弄过去的。它给出的是可对外的数字。',
    'eval-engineering', 'tool',
  ],
  'raga-ai-hub/RagaAI-Catalyst': [
    'Agent 的可观测 + 评测 SDK：能看到 Agent 每一步想了什么、调了什么工具、哪一步开始跑偏。',
    'Agent 出错时最难的不是修，是「定位不到错在哪一步」。这就是那把手术刀。',
    'eval-engineering', 'tool',
  ],
  'mlflow/mlflow': [
    '开源的 AI 工程平台：实验记录、评测、追踪、模型管理一条龙，老牌 MLOps 项目。',
    '企业里已经在用它。你要跟数据团队对话，得知道「一次实验」在这套体系里是怎么被记录的。',
    'eval-engineering', 'tool',
  ],
  'oumi-ai/oumi': [
    '一站式微调 + 评测 + 部署平台，支持 Qwen、Gemma 等开源模型。',
    '「要不要自己微调」是 AI 产品经理躲不开的成本决策。它让你看清微调到底要付出什么。',
    'eval-engineering', 'tool',
  ],
  'ShishirPatil/gorilla': [
    '研究并评测「大模型会不会正确调用函数/工具」的项目，背后是 Berkeley 的函数调用榜单。',
    '工具调用是 Agent 的地基。模型选型时，「它调工具准不准」该有一个数字，而不是印象。',
    'eval-engineering', 'ref',
  ],
  'traccia-ai/traccia-py': [
    '在 Agent 真的执行某个坏调用之前把它拦下来——追踪、评测、管控一体的 Python SDK。',
    '这就是「企业版」和「玩具 demo」的差别之一：不是事后看日志，而是事前能刹车。',
    'eval-engineering', 'tool',
  ],
  'anhermon/awesome-agent-observability': [
    '一份 Agent 可观测与评测工具的清单：追踪、评测、LLM 当评委、护栏。',
    '选型时当目录用。看完你会有个整体地图，知道这个领域一共就那几类东西。',
    'eval-engineering', 'ref',
  ],
  'ContextJet-ai/awesome-llm-observability': [
    '50 多个 LLM 可观测工具的清单，外加 26 个带脚本的 Agent 技能。',
    '同样是目录，但多了一层价值：它带的 26 个技能是能直接跑的脚本，不是又一张链接表。',
    'eval-engineering', 'ref',
  ],
  'dyronrh/awesome-agentops-landscape': [
    '2026 年的 AgentOps 全景清单：可观测、追踪、评测、成本监控。',
    '「AgentOps」这个词你在面试里会听到。这份清单能让你知道它到底包含哪几块。',
    'eval-engineering', 'ref',
  ],
  'spanlens/Spanlens': [
    '开源的 LLM 可观测工具，能当 OpenAI / Anthropic / Gemini 的代理，记录每次请求和花费。',
    '「这个功能一个月烧多少钱」是必答题。这类工具就是那个记账本。',
    'eval-engineering', 'tool',
  ],
  'simplepractice/langfuse-rb': [
    'Langfuse 的 Ruby SDK，给 Ruby 应用接上追踪与可观测。',
    '除非你的团队用 Ruby，否则看它没意义——但 Langfuse 本身值得知道。',
    'eval-engineering', 'tool',
  ],
  'comet-ml/opik-claude-code-plugin': [
    '把 Claude Code 的会话日志接进 Opik（一个开源 LLM 可观测与评测平台）的插件。',
    '很窄。它说明一件事：现在连「AI 帮你写代码」这件事本身都在被记录和评测。',
    'eval-engineering', 'tool',
  ],
  'zorost/AI-Engineering-Lab': [
    '一份 24 周、自定进度的 AI 工程课程：Python、机器学习、LLM、RAG、微调、Agent。',
    '如果你想把「工程那半边」补齐到能跟工程师平等对话，这是有课表的那种，不是散装链接。',
    'eval-engineering', 'learn',
  ],
  'awslabs/agentcore-samples': [
    '亚马逊 Bedrock AgentCore 的官方示例：把 Agent 推到生产要处理鉴权、扩缩容、可观测。',
    '想看「企业版 Agent 到底多了哪些东西」，官方示例比任何文章都实在。',
    'shipping', 'ref',
  ],
  'awslabs/fullstack-solution-template-for-agentcore': [
    'AgentCore 上的全栈部署模板，一套脚手架把前后端和 Agent 一起部署。',
    '上一份的进阶版：它把「部署一个 Agent 要配哪些东西」写成了清单。这份清单本身就是一张上线前检查表。',
    'shipping', 'ref',
  ],

  // ---- 课程：能跟着走完的 ----
  'wanghao-SunSky/cs329z-chinese': [
    '斯坦福 CS329Z《Engineering AI Agents》的中文教程，19 讲 + 4 个实践，覆盖 RAG、工具调用、记忆、多智能体、评测。',
    '这是一份有课程结构、中文、还带实践的正经课。想系统补齐 Agent 工程，从这份开始比从清单开始强。',
    'ai-design', 'learn',
  ],
  'emarco177/langgraph-course': [
    'LangGraph 实战课：用 Agentic RAG、ReAct、反思循环搭生产级 Agent。',
    '「反思循环」这类东西看文章永远看不懂，跟着敲一遍才懂它为什么能让效果变好。',
    'ai-design', 'learn',
  ],
  'emarco177/langchain-course': [
    'LangChain v1+ 的项目制课程：搜索 Agent、RAG 等，从零搭起来。',
    '这是上面那门 LangGraph 课的入门版：先用 LangChain 把最小可跑的东西搭起来，再谈 Agent 的循环与状态。',
    'ai-design', 'learn',
  ],
  'jamwithai/production-agentic-rag-course': [
    '一门讲「怎么把 Agentic RAG 做到生产可用」的课程仓库。',
    '名字里的 production 是关键：它讲的是玩具跑通之后那 80% 的活。',
    'eval-engineering', 'learn',
  ],
  'itsdecodingai/second-brain-ai-assistant-course': [
    '教你用 LLM、Agent、RAG、微调、LLMOps 搭一个「第二大脑」助手。',
    '一个完整项目从头到尾，适合当「第一个能拿出去讲的作品」。',
    'ai-design', 'learn',
  ],
  'carlvellotti/free-ai-courses': [
    '一门专门教产品经理怎么用 Claude Code 的交互式课程。',
    '名字骗人：它不教 AI 原理，教的是「PM 自己动手」这件事。正好补你最缺的那一段。',
    'ai-design', 'learn',
  ],
  'amitshekhariitbhu/ai-engineering-course': [
    '一份免费的 AI 工程完整课程，从基础讲到 AI 工程实践，有目录有顺序。',
    '当系统的补课表用。它不会让你变成工程师，但能让你听懂工程师在说什么。',
    'ai-basics', 'learn',
  ],
  'itshen/learn-ai': [
    '「AI 产品从入门到精通」——明确面向 AI 产品经理的培训课程，从大模型原理讲到工程化落地。',
    '少见的、直接以 AI 产品经理为读者的系统课程。和本站地图的定位几乎重合，值得对一遍它漏了什么。',
    'foundation', 'learn',
  ],
  'trigaten/Learn_Prompting': [
    'Learn Prompting 的提示词工程课程，从零讲到进阶，社区很大。',
    '提示词是所有 AI 功能的第一层。这份是英文里最系统的免费课。',
    'ai-design', 'learn',
  ],
  'liyupi/ai-guide': [
    '中文 AI 资源大全 + Vibe Coding 零基础教程，覆盖各家模型玩法和最新资讯。',
    '中文、更新勤、面向动手。适合当「最近有什么新东西」的入口。',
    'ai-basics', 'learn',
  ],
  'WenyuChiou/awesome-agentic-ai-zh': [
    '三语（繁中/英文/简中）的 Agent 学习路线：从 LLM 基础到多智能体。',
    '带路线图的清单比纯清单有用——它告诉你先学什么。',
    'ai-basics', 'learn',
  ],
  'TarrySingh/Artificial-Intelligence-Deep-Learning-Machine-Learning-Tutorials': [
    '一大批免费的 AI/深度学习/机器学习动手课程，能在 Colab、Kaggle 上直接跑。',
    '偏传统机器学习，跟 AI 产品经理的日常隔了一层。当背景知识补，不要当主线。',
    'ai-basics', 'learn',
  ],

  // ---- 索引：只该当目录查 ----
  'sickn33/agentic-awesome-skills': [
    '3000 多个可复用的 Agent 技能，适配 Claude Code、Codex、Cursor、Gemini CLI。',
    '当目录查。它解决的是「这个活有没有人已经写好技能了」，不是「我该怎么学」。',
    'ai-design', 'ref',
  ],
  'dipakkr/awesome-ai-engineering': [
    'AI 工程资源清单：路线图、工具、项目，覆盖 LLM、RAG、Agent。',
    '当目录查。里面最有价值的是那份 roadmap，不是那一堆链接。',
    'ai-basics', 'ref',
  ],
  'Arindam200/awesome-ai-apps': [
    '一批 AI 应用案例集：RAG、Agent、工作流的真实项目。',
    '找「别人做过什么」的时候用。做竞品调研、找灵感都靠这类仓库。',
    'ai-design', 'ref',
  ],
  'ai-boost/awesome-prompts': [
    '精选的提示词、框架和论文，偏工程视角，包含上下文工程。',
    '当提示词模板库查。注意：抄来的提示词不理解结构，换个场景就废。',
    'ai-design', 'ref',
  ],
  'Meirtz/Awesome-Context-Engineering': [
    '上下文工程的综述：从提示词工程到生产级 AI 系统的演进，附大量论文。',
    '「上下文工程」是提示词工程之后的新说法。想知道这词到底指什么，看这份综述的目录就够。',
    'ai-design', 'ref',
  ],
  'WangRongsheng/awesome-LLM-resources': [
    '中文的 LLM 资料大全：多模态、Agent、训练推理、MCP、小模型、视觉语言模型。',
    '当目录查。中文资料里覆盖最全的一份。',
    'ai-basics', 'ref',
  ],
  'AiHubCN/Awesome-Chinese-LLM': [
    '中文开源大模型清单，偏小规模、可私有化部署、训练成本低的模型，附数据集和教程。',
    '国内落地绕不开「能不能私有化部署」。这份清单就是那个候选池。',
    'ai-basics', 'ref',
  ],
  'mnfst/awesome-free-llm-apis': [
    '永久免费的 LLM API 清单（含怎么拿 key）。',
    '动手阶段最实际的一份：不花钱就能把 demo 跑起来。',
    'ai-basics', 'ref',
  ],
  'hijkzzz/Awesome-LLM-Strawberry': [
    '围绕 OpenAI o1 这类推理模型的论文、博客、项目合集。',
    '「推理模型为什么强、贵在哪、什么时候该用」——做成本决策前该翻一遍。',
    'ai-basics', 'ref',
  ],
  'awesome-opencode/awesome-opencode': [
    'opencode 这个 AI 编码工具的插件、主题、Agent 和资源清单。',
    '很窄。除非你在用 opencode，否则只是知道有这么个生态。',
    'ai-design', 'ref',
  ],
  'orico/www.mlcompendium.com': [
    'AI/机器学习资源大全，把概念、算法、工具做了分类整理。',
    '当术语词典查。遇到不懂的名词先在这儿找一句人话解释。',
    'ai-basics', 'ref',
  ],
  'yunwei37/Prompt-Engineering-Guide-zh-CN': [
    '提示词工程指南的中文版：论文、讲义、notebook、资源，自动持续更新。',
    '中文里最全的提示词资料索引。当目录查，别指望读完。',
    'ai-design', 'ref',
  ],
  'enescingoz/awesome-n8n-templates': [
    '280 多个现成的 n8n 自动化工作流模板，覆盖 Gmail、Telegram、Slack、Notion 等。',
    '想把 AI 接进真实业务流程，这类模板能省掉大量接线工作。也是看「AI 能自动化什么」的好样本。',
    'shipping', 'ref',
  ],
  'PaddlePaddle/PaddleNLP': [
    '百度出的中文 NLP 与大模型工具库，模型多、偏工程可用。',
    '做中文场景时绕不开的基础设施之一。知道它存在、能干什么就够了，不用会写。',
    'ai-basics', 'ref',
  ],

  // ---- 产品经理本人的工具与技能 ----
  'deanpeters/Product-Manager-Skills': [
    '把产品管理的成熟方法论做成了 Claude Code 等 AI 工具能直接用的技能包。',
    '这是「PM 方法论 × AI 工具」的结合样本。看它怎么把方法论拆成可执行步骤，比看方法论本身有用。',
    'foundation', 'tool',
  ],
  'deanpeters/product-manager-prompts': [
    '给产品经理用的生成式 AI 提示词合集，覆盖 ChatGPT、Claude、Gemini。',
    '当模板库查。同一个作者的另一份是技能版，这份是提示词版。',
    'foundation', 'tool',
  ],
  'product-on-purpose/pm-skills': [
    '68 个即插即用的产品管理技能，按双钻模型等框架组织。',
    '结构比内容更值钱：它把 PM 的工作拆成了 68 个可交付单元，这就是一份能力清单。',
    'foundation', 'tool',
  ],
  'RefoundAI/lenny-skills': [
    '来自 Lenny 播客的 86 个产品管理技能，覆盖招聘、用户研究、策略等。',
    'Lenny 是 PM 圈最有名的信息源。这份是它内容的结构化版本。',
    'foundation', 'tool',
  ],
  'borghei/Claude-Skills': [
    '411 个 AI 技能 + 16 个 agent + 1000 多个 Python 工具，覆盖工程、设计、PM、市场。',
    '当目录查。数量大到没有重点，但能看出「技能」这个形态现在有多泛滥。',
    'foundation', 'ref',
  ],
  'croffasia/itsaplan': [
    '开源可自托管的项目管理与工单系统，对标 Linear 和 Plane，带 AI agent 和甘特图。',
    '跟你学 AI 没关系，是「团队怎么管需求」的工具。除非你要自建，否则知道就行。',
    'foundation', 'tool',
  ],

  // ---- 2026-12-13 从「机器自动拒绝」里捞回来的 ----
  // 这 16 条原来被 `verdictFor()` 按分数自动判成 rejected，用户一次都没见过。
  // 里面有好几条是**专门写给 AI 产品经理**的。留在这里当个记号：分数低不等于没用。
  'aza-ali/awesome-ai-product-management': [
    '一份 AI 产品经理资源合集，仓库描述原文就是「Resources for AI product managers」。',
    '同主题里最贴题的一份索引。190 个 star 说明它小众，但小众的原因可能正是「只有 PM 看得懂」。',
    'foundation', 'ref',
  ],
  'wangxuqi/Prompt-Engineering-Guide-Chinese': [
    '提示词工程指南的中文翻译版，额外补了 AIGC 相关的提示词章节。',
    '英文那份的入门替代。1519 个 star 说明有人真在读，但更新停在几年前，当参考不当教材。',
    'ai-design', 'ref',
  ],
  'guyernest/advanced-rag': [
    '一套 Jupyter Notebook 组成的进阶 RAG 课程，边跑代码边学。',
    'RAG 是 AI 产品最常见的形态。想搞清「检索」到底在哪一步决定成败，这是能跑起来的那种材料。',
    'ai-design', 'learn',
  ],
  'we0-dev/we0': [
    '一个 AI 代码编辑器，仓库自己说面向「开发者与产品经理」，对标 v0、bolt.new、lovable。',
    '产品经理直接用它把界面和交互做出来，比写 PRD 描述一百遍更省沟通成本。',
    'ai-design', 'tool',
  ],
  'agentscope-ai/agentscope-runtime': [
    'Agent 应用的生产级运行时：工具沙箱、把 Agent 当服务发布、可观测。',
    '「本地能跑的 Agent」和「能给别人用的 Agent」差的就是这一层。做企业版时绕不开。',
    'shipping', 'ref',
  ],
  'Scale3-Labs/langtrace': [
    '基于 OpenTelemetry 的开源 LLM 可观测工具，能追踪每次调用、算 token 成本。',
    'OpenTelemetry 是标准协议——这意味着它接得上公司已有的监控体系，不是又一个孤岛。',
    'eval-engineering', 'tool',
  ],
  'weivwang/trace-wave': [
    '自称「AI Agent 的 Datadog」：给多 Agent 系统做分布式追踪。',
    '多 Agent 出问题时，「哪个 Agent 在第几步把话说错了」必须能查。11 个 star，看看思路就好。',
    'eval-engineering', 'tool',
  ],
  'AgentInsight/agentinsight-sdk-python': [
    'AgentInsight 平台的 Python SDK，用来上报 LLM 应用的可观测数据。',
    '只能配合那个平台用，单独看没意义。知道「可观测要上报哪些字段」就够了。',
    'eval-engineering', 'tool',
  ],
  'vigorX777/product-design-system': [
    '一套面向产品经理的 AI 辅助产品设计工作框架，可以 fork 改成自己的。',
    '把它当模板改，比从空白开始想「AI 该怎么帮我做设计」快。',
    'foundation', 'tool',
  ],
  'alirezarezvani/claude-code-skill-factory': [
    '一个帮你批量生产、部署 Claude Code 技能的工具箱。',
    '当目录查。它的价值是让你看清「技能」这种东西的批量生产成本有多低。',
    'ai-design', 'ref',
  ],
  'fleurytian/awesome-claude-skills': [
    '一批给「脑力工作者」用的 Claude 技能，作者是前麦肯锡顾问、现 AI 产品经理。',
    '作者身份就是它的价值：一个真做过咨询和 AI 产品的人，会把哪些活交给 AI。',
    'foundation', 'ref',
  ],
  'JohnMwendwa/free-ai-resources': [
    '免费的 AI 学习资源合集：机器学习、深度学习、生成式 AI 都有。',
    '当目录查。偏学术，跟 AI 产品经理的日常隔一层，当背景知识补。',
    'ai-basics', 'ref',
  ],
  'ORDINAND/The-Art-of-Asking-ChatGPT-for-High-Quality-Answers-A-complete-Guide-to-Prompt-Engineering-Technique': [
    '一份讲「怎么向 ChatGPT 提问才能拿到高质量答案」的提示词技巧指南。',
    '入门级。读完能少踩几个明显的坑，但别指望它教你会设计 AI 产品。',
    'ai-design', 'ref',
  ],
  'sudoskys/StableDiffusionBook': [
    '一本讲 AI 绘画的 Wiki：提示词、模型、怎么把生成式工具接进实际工作。',
    'AI 绘画本身跟你的路线关系不大，但「怎么把生成工具接进真实工作流」这一问，值得翻两页。',
    null, 'skip',
  ],
  'gege-circle/.github': [
    '一个兴趣社区仓库，聊动漫、游戏、科技、生活。',
    '跟 AI 产品经理毫无关系，是搜索关键词撞进来的。建议拒绝。',
    null, 'skip',
  ],
  'Sfedfcv/redesigned-pancake': [
    '仓库描述是一段从 GitHub 页面复制下来的导航文字（Skip to content、Code、Issues…），说明这是个抓取来的空壳。',
    '没有任何内容。建议拒绝，顺便说明「按描述关键词匹配」这条路会被空壳骗到。',
    null, 'skip',
  ],

  // ---- 看不出 / 无关：老实说，并建议拒绝 ----
  'fighting41love/funNLP': [
    '中文 NLP 的词表与工具集：敏感词、分词、地名/身份证/邮箱抽取、繁简转换等。',
    '这是给工程师做文本处理用的原料库，不是学习材料。AI 产品经理知道有这类东西就够，不必读。',
    null, 'skip',
  ],
  'Dujltqzv/Some-Many-Books': [
    '一个私人书单，附 PDF 下载链接（仓库描述里还夹着一段乱码）。',
    '跟 AI 产品经理无关，也不该出现在这里。建议直接拒绝。',
    null, 'skip',
  ],
  'gamedev-skills/awesome-gamedev-agent-skills': [
    '79 个游戏开发用的 Agent 技能，配 Godot、Unity、Unreal 的路由。',
    '除非你做游戏，否则跟你无关。建议拒绝。',
    null, 'skip',
  ],
  'partcad/partcad': [
    '开源的产品生命周期管理与数字化线程工具，用来做模块化物理产品的三维模型和装配。',
    '机械 CAD 领域，跟 AI 产品经理无关。建议拒绝。',
    null, 'skip',
  ],
  'Berserk-hub150/moodle-ai-skill-navigator': [
    '一个 Moodle（在线教学系统）插件，给课程加 AI 辅导、测验、思维导图和 RAG 教材。',
    '教育行业的垂直插件。除非你在做教育产品，否则跟你无关。',
    null, 'skip',
  ],
  'cirosantilli/china-dictatorship': [
    '一个政治宣传仓库，靠刷关键词混进了候选池。',
    '跟 AI 产品经理毫无关系。它的存在说明发现任务的关键词匹配会被噪声钻空子。建议拒绝。',
    null, 'skip',
  ],
  'O2eg/prompt-and-agent-engineering': [
    '一份系统讲提示词工程与 Agent 工程的笔记集，从单轮指令一直写到多智能体协作与工具调用。',
    '当你想把「写 prompt」从手感变成可复用的方法，可以按它的章节自查：你缺的是表达、是拆分，还是评测。它不给你现成的产品方案，但能补上「为什么这么写」这一层。',
    'ai-design', 'ref',
  ],
  'cirosantilli/china-dictatroship-7': [
    '上面那个政治仓库的备份，连名字都拼错了（dictatroship）。',
    '备份仓库不该出现在候选池里。两个都拒绝掉，以后再搜到同一个 owner 的词条你会更容易认出来。',
    null, 'skip',
  ],
};

/**
 * 关键词兜底：新发现的仓库没人工判读过，靠主题词与描述猜一个层。
 *
 * 这里只做**层**的猜测，`what` / `why` 一律交给界面显示英文原文 ——
 * 猜出来的中文比英文原文更误导人。宁可让用户看到英文，也不能让他读到一句编的中文。
 */
const RULES = [
  { layer: 'eval-engineering', re: /eval|benchmark|observab|tracing|trace|monitor|metric|llmops|guardrail|judge/i },
  { layer: 'shipping', re: /deploy|production|kubernetes|k8s|scale|gateway|serverless|cost/i },
  { layer: 'ai-design', re: /prompt|context-engineering|agent|rag|workflow|skill|tool-use|mcp/i },
  { layer: 'ai-basics', re: /course|tutorial|guide|learn|roadmap|awesome|paper|model|llm/i },
  { layer: 'foundation', re: /product-manager|product-management|prd|roadmap|user-research|pm\b/i },
];

/**
 * 一条候选的完整判读。
 * 返回 `{ what, why, layer, role, known }`；`known=false` 表示没人给它写过中文。
 *
 * **不返回层的中文名**：层的名字只有一处来源，就是 `layers` 表。这里再抄一份，
 * 改了库里的标题页面上还是旧的。由调用方（server.mjs）按 `layer` 去库里取。
 */
export function describeCandidate(row) {
  const g = GLOSS[row.full_name];
  if (g) {
    const [what, why, layer, role] = g;
    return { what, why, layer, role, known: true };
  }

  const hay = `${row.full_name} ${row.description ?? ''} ${row.topics_json ?? ''}`;
  const hit = RULES.find((r) => r.re.test(hay));
  return {
    what: '',
    why: '',
    layer: hit?.layer ?? null,
    role: 'ref',
    known: false,
  };
}

/** 有哪些仓库已经有中文判读（给测试与「覆盖了多少」这类检查用）。 */
export function glossedRepos() {
  return Object.keys(GLOSS);
}
