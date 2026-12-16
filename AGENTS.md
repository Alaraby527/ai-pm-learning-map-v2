# AGENTS.md — AI 产品经理学习地图

给后续接手的人（或 AI）看的约束文件。改代码前先读完这一节。

## 不可变约定

以下内容一经确定不再改动。要改必须先改本文件并说明理由，否则视为破坏契约。

### 技术栈
- **运行时**：Node.js 22+（依赖内置 `node:sqlite`、`node:http`、`node:test`）
- **运行时外部依赖**：**零**。产品运行时不得 `import` 任何 npm 包、不得有打包步骤、不得从 CDN 加载资源。
  > 2026-12-08 修订：原约定是「一律零第三方依赖（含 vendor）」。用户明确要求「**把组件源代码提取出来做改动，而不是你自己从 token 造 UI**」（原话：「而不是你去扒 token，弄出来还是丑得要命」），因此放开为：**允许 vendor 开源组件库/设计系统的编译产物**，规则见下面「vendored 资源」一节。运行时的三条（零 npm、零构建、零 CDN）不变。
- **数据库**：SQLite 单文件，路径 `data/app.db`，全部访问收敛在 `apps/api/db.mjs`
- **前端**：原生 HTML + ES Module，无打包步骤，无框架
- **测试**：`node --test`

### vendored 资源（2026-12-08 新增，取代原来的「一律零依赖」）
- 允许把**开源许可允许免费商用（MIT / Apache-2.0 / CC0 等）**的组件库、设计系统、图标的**编译产物**放进 `apps/web/vendor/`，由本机服务当静态文件提供。
- 每个 vendored 资源必须逐条登记在 `apps/web/vendor/PROVENANCE.md`：包名、版本、许可证、原始 URL、取用方式、是否修改过。
- 禁止：运行时从 CDN 加载任何东西；引付费或限制商用的资源（Tailwind Plus、Framer 付费模板等）；删掉源码里的许可证声明。
- 需要编译的类库（例如 Tailwind CLI）：工具链**只在创作期**用，`node_modules` 必须放在被 gitignore 的目录里（`.run/`），**不得提交**；只有编译产物进仓库。
- 新增依赖前必须先问用户，并说明「为什么现有的样式做不到、这个来源解决什么」。

### 端口与地址
- API + 静态页面同一端口：**`4317`**
- 只监听 **`127.0.0.1`**，禁止监听 `0.0.0.0`
- 数据库文件：`data/app.db`，禁止提交进 git

### 领域字段名（数据库列名 = API JSON 字段名）
- 层：`layers(id, title, ordinal, entry_criteria, exit_artifact)`
- 节点：`nodes(id, layer_id, title, summary, est_minutes, depth, track, created_at, updated_at)`
- 依赖：`node_deps(prev_id, next_id)`
- 资源：`resources(id, full_name, title, url, kind, stars, pushed_at, license, archived, synced_at, stale)`
- 节点资源：`node_resources(node_id, resource_id, role)`
- 候选：`candidates(id, full_name, stars, pushed_at, score, verdict, reason, discovered_at, reviewed_at)`
- 同步记录：`sync_runs(id, kind, started_at, finished_at, fetched, changed, failed, error)`
- 进度：`progress(node_id, status, updated_at)`
- 面试真题解析（2026-12-13 新增）：`interview_qa(doc_id PK, key_points_json, answer_line, answer_html, difficulty, stars, frequency, has_answer, parsed_at)` —— 只对 `section='04-interview'` 的篇目有行，解析结果逐字来自原文
- 面试真题作答（2026-12-13 新增）：`interview_attempt(id, doc_id, text, hit_json, key_points_json, note, model, error, at)` —— 每次作答一行，错题本按每道题**最近一行**判
- 课程（2026-12-09 新增）：`node_lessons(node_id, why, concepts_json, digest_json, task_json, template_json, recap_checks_json, deep_read_json, authored_at)`
- 自测题：`node_questions(id, node_id, q, answer_line, a, key_points, level, ordinal)`
- 客观题（2026-12-10 新增）：`node_quiz(id, node_id, kind, q, options_json, answer, explain, ordinal)`，`UNIQUE(node_id, ordinal)`
- 客观题作答（2026-12-10 新增）：`quiz_attempt(id, node_id, ordinal, chosen, correct, at)`
- 判读设置（2026-12-13 新增）：`app_settings(key, value, updated_at)` —— 一行一个 key，现在装 `judge_base_url` / `judge_model` / `judge_api_key`
- 判读留痕（2026-12-13 新增）：`judge_runs(id, node_id, ordinal, covered_json, missed_json, note, model, error, at)`
- 复述：`node_recap(node_id, text, checks_json, updated_at)`
- 复习卡：`review_card(node_id, state, ease, interval_days, due_at, lapses, reps, last_grade, updated_at)`
- 复习日志：`review_log(id, node_id, grade, state_before, interval_before, at)`
- 知识库原文（2026-12-10 新增）：`wiki_docs(id, path, section, title, chars, source, license, source_url, markdown, html, imported_at)`
- 节点原文映射：`node_wiki(node_id, doc_id, note)`
- 上游核对状态（2026-12-10 新增，单行表，`id` 恒为 1）：`wiki_upstream(id, checked_at, sha, commit_at, upstream_count, local_count, missing_json, removed_json, error)`

### 状态枚举（不得新增取值，不得改名）
- `nodes.depth`：`core` | `optional`
- `nodes.track`：`beginner` | `advanced` | `career`
- `resources.kind`：`repo` | `course` | `doc`
- `node_resources.role`：`required` | `optional`
- `candidates.verdict`：`accepted` | `rejected` | `pending`
- `sync_runs.kind`：`metadata` | `discovery`
- `progress.status`：`todo` | `doing` | `done`
- `node_questions.level`：`remember` | `understand` | `apply` | `analyze`
- `node_quiz.kind`：`single`（4 个选项）| `judge`（选项恒为 `['对','错']`）
- `review_card.state`：`new` | `learning` | `review` | `relearning`
- `review_log.grade`：`0` 忘了 | `1` 难 | `2` 记得 | `3` 简单

### 层级 ID（固定五个，顺序不可变）
1. `foundation` — PM 基本功
2. `ai-basics` — AI 与 LLM 认知
3. `ai-design` — AI 产品设计
4. `eval-engineering` — 评测与工程
5. `shipping` — 落地与商业化

### 硬规则
- 前端（`apps/web`）不得直接读数据库，不得 import `apps/api` 内部模块
- 前后端共享的类型与枚举只从 `packages/contracts/index.mjs` 取
- `stars` / `pushed_at` 为 `NULL` 表示「未知」，**不等于 0**
- `candidates.verdict='accepted'` **不构成入库许可**，必须人工确认
- 任何资源的 `full_name`、`stars`、`pushed_at` 只能来自 GitHub API，禁止手写编造
- 单条资源同步失败不得中断整轮同步
- `stale` 为派生字段：`archived=1` 或 `pushed_at` 超过 365 天未更新
- **学习法**（2026-12-09 用户拍板，选型与理由见 `docs/learning-methods.md`）：进 5 个（主动回忆＋间隔重复并成一台机器、三句话复述自评、复习队列跨节点混排、层内进度可视化、产出导向）；进一半 4 个（预先测试只留「先猜 1 题」、刻意练习只留「错题本」、Bloom 只用作题目 level 标签、双重编码本期用文字对比表顶替图）；**不做** 3 个（完整 FSRS、打卡/徽章/排行榜、20 小时速成话术与纯记忆型题库）
- **推进表由日计划派生**（2026-12-10）：`buildWeeks` 必须先把节点按天分装（`hours` 小时/天），再把**相邻的 `daysPerWeek` 天并成一周**；周数 = `ceil(总天数 / 每周天数)`，**不是写死的 12 周**。「12 周」在界面上是**目标**，只在 `pace` 里以「按目标周数收工需要每天学多久」的形式出现。禁止为周表另写一套独立的按周装箱 —— 那会让同一份地图上「推进表」与「每日计划」给出互相矛盾的顺序与天数
- **首页两块必须分区、不合并**（2026-12-10 用户拍板）：`#weeks-block`（往前看：这周推进什么）与 `#due-block`（往回看：学过的东西何时回炉）是两条轴，禁止合并成一个「今日任务」列表
- **视图是互斥范围，另设一个「全图」总览**（2026-12-10 用户第二次反馈后拍板，**取代**原「三个视图是套娃」那条约定）：`beginner`＝第 1–2 层、`advanced`＝第 3–4 层、`career`＝第 5 层，三者**两两不相交，并集恰好是全部 5 层**；另设 `all`＝全 5 层，且是**默认**档位（打开首页不带参数就是它）。理由：用户原话「我如果是晋升，你就不需要把AI产品经理到底在做什么这一章节写进去」—— 面试前要通盘复习就用「全图」，不靠某一档隐含包含前面的层。契约在 `packages/contracts/index.mjs`：`VIEWS` / `VIEW_LAYER_RANGE` / `VIEW_DEFAULT` / `VIEW_SCOPE`，由 `tests/contracts.test.mjs`、`tests/db.test.mjs`、`tests/api.test.mjs` 与验收 `layerViews()` 四重钉住（两两不相交 / 并集 == 全图 / 层区间 / 按钮文字）。`f-role`（「AI 产品经理到底在做什么」）**只属于 `beginner`**，三个窄档都不该出现它。**禁止**再让某一档包含另一档的层
- **视图参数只认 `view`，`track` 只作旧链接兼容**（2026-12-10）：服务端 `pickView()` 取 `view ?? track ?? VIEW_DEFAULT`，白名单外的值一律回落到 `VIEW_DEFAULT`；DOM 上的 `data-track` 属性名与 `TRACK_SCOPE`/`TRACK_MAX_ORDINAL` 均已删除，不得复活
- **调度算法**用 `docs/learning-methods.md` §6 的 ease 版 MVP（`ease` 初始 2.5、答对乘 `ease`、答错当天 23:59 回炉）；`review_log` 攒到约 200 条后再评估是否升级 FSRS
- **语言**：`resources` 表不新增 `lang` 列，语言只体现在 `resources.title` 前缀 `【中文】`/`【英文】`
- **课程内容一律中文书写**（`node_lessons`、`node_questions`、`recap_checks` 面向读者的字段里不得出现英文长句；仓库名与专有名词可保留原文）——用户看不懂英文，英文内容等于不存在
- **节点页是老师，不是跳板**（2026-12-09 用户要求：「不能是直接给资源链接、点击跳转，而是你要先拆解、掰开揉碎，再交给我」）：
  - 教学内容必须写在站内，**禁止出现「请参阅/详见/阅读原文」这类把学习推回外链的句子**；外链只允许出现在最后一节「深入阅读」，且必须附中文要点 + 「只看哪几节」
  - 每个概念按「**具体场景 → 一句人话的定义 → 搞错了会怎样**」三段写，150–220 字一条；禁止从定义开始、禁止罗列特点
  - 概念之间要有推进关系（看懂第 1 条才懂第 2 条），最后一条建议写「常见误解」
  - 单个节点正文 1200–1800 字，15 分钟读完为度
- 每个节点至少 1 道 `apply` 或 `analyze` 级自测题；只到「记住」层的题不算达标
- **每个节点 2 道客观题，问答题带一行「正确答案」**（2026-12-10 用户拍板：「题目最好是有正确答案」，并选了「两样都要」——客观题与问答题答案都做）：
  - 客观题写在课文件的 `quiz`（排在 `questions` **之后**），每项 `{kind, q, options, answer, explain}`，落库到 `node_quiz`；`kind` 只有 `single`（4 个选项）与 `judge`（选项恒为 `['对','错']`）两种
  - **客观题不带 `ordinal`**：序号＝数组位置（`insertLesson` 按 `i + 1` 落库）。自带 ordinal 就有两个来源，早晚对不上；验收 `layerQuiz()` 专门盯这条
  - `answer` 是**下标**，必须与选项文本语义一致 —— 机器只能查越界与重复，**挪选项必须同步改 `answer`**（写 q3 时就真栽过：挪了选项却漏改下标，`answer=2` 指向了干扰项，反而「加深错误印象」）
  - 单选答案位置必须散开（每个位置 ≥5 道），否则蒙对率就是 100%；判断题以「错」为主是**内容取向不是缺陷** —— 判断题的职责是反驳一句「常见误解」，写成送分题就白写了
  - 问答题每题必须带 `answer_line`（30–60 字，一句话把答案说完），存在 `node_questions.answer_line`，折叠时也显示；正文里 `<b>正确答案</b>` 那一行要一眼能看见
  - 作答落 `quiz_attempt`，错题本按**最后一次作答**判；界面回放上次作答时**不得禁用选项**，并要写明「再点一次可以重做」（否则第一遍答错的人永远翻不了身，错题本只进不出）
  - **两处编辑面必须逐字一致**：`apps/api/seed/lessons/*.json` ↔ `node_quiz` / `node_questions`。改 JSON **必须重新导入**，验收 `layerQuiz()` 会逐行对账题干、答案下标、选项
- **自测题由模型判读，判不了就退回自己勾**（2026-12-13 用户拍板，**取代**原「不做机器判分，把要点变成清单自己打勾」那条）。用户原话：「正常的顺序应该是，我输入答案，然后ai根据我的回答判断有什么是我没答到的点，然后展示正确答案。然后这个题目放入错题本。」
  - 顺序是死的：**写 → 模型判（或自己勾）→ 看答案 → 漏的进错题本 → 节点回复习队列**。任何一步都不许跳过，尤其不许一上来就给答案（这正是他报的那个缺陷）
  - 模型接的是**他自己填的一个 OpenAI 兼容接口**（默认 `https://api.deepseek.com` / `deepseek-chat`，值只写在 `packages/contracts/index.mjs` 的 `JUDGE_DEFAULTS`）。本站零依赖、只连本机，不许内置任何 Key，也不许偷偷换供应商
  - **明文 Key 只在 `getJudgeConfig(db)` 里出现**，供 `judge.mjs` 发请求；任何回到浏览器的路径（`getSettings`、错误消息、日志、验收输出）只给掩码（前 4 + 后 4）。验收 `layerJudge()` 用 `/sk-[A-Za-z0-9_-]{16,}/` 整串搜响应体，搜到即红
  - `saveSettings` 的 `apiKey` 是**三态**：`undefined` 不动原值、`''` 清空、非空覆盖。把 `undefined` 当空串处理，就会「改个模型名把 Key 弄没了」
  - **没配 Key 是正常状态不是错误**：`/api/answer/judge` 回 **200 + `state='unconfigured'`**，页面说清原因并退回自己勾。模型挂了同理（`state='failed'` + 人话原因）。**绝不允许**因为外部服务不可用而卡住学习流程
  - 模型给的下标必须落在要点范围内，越界/重复/非整数一律丢掉；**抠不出 JSON 就是失败**，不许拿空数组冒充「全对」—— 判错比不判更坏，它会让人跳过真正没学会的那条
  - **勾永远是用户能改的**：模型只做预勾，最终记进 `question_attempt.hit_json` 的是他确认过的那一版。界面必须写明「机器会判错，以你自己的判断为准」
  - 每次判读（含失败）都记 `judge_runs`，错题本按这道题读最近一条 —— 模型判错了要能事后查得到，否则「它说我漏了这条」只能是印象
  - 判读走 `fetch` + `AbortSignal.timeout(JUDGE_TIMEOUT_MS)`，不引 SDK。冒烟脚本只在**没配 Key** 时才走这条路：配了 Key 还跑，就是拿他的 token 做回归
- **面试真题长在地图里，是一条闭环，不是一张排行榜**（2026-12-13 第二次拍板，**取代**同日的「独立倒推表」那一版）。用户原话：「真题倒推也是一样的，要有闭环，先输入答案，然后AI判断差什么，然后给正确答案然后错题。就是这部分不该单独列出来，应该是放在地图里的，只不过重点可以highlight一下，注明一下这个是面试题这样」：
  - **顺序是死的**：写 → 模型判（或自己勾）→ 看答案 → 漏的进错题本。`/interview.html`、`/interview.js`、`/api/interview` **已删除并回 404**，删掉就是为了不留「绕过作答直接看答案」的后门。重建它等于把闭环又拆回排行榜
  - **闭卷靠接口保证，不靠自制力**：`/api/node/:id` 的 `interview.docs[]` **不得出现 `answerHtml`**，只给 `keyPoints`（画勾选框要它）与 `attempt`。答案只在 `POST /api/interview/check` 的响应里给。契约 `validateNodeInterview` 把「出现 answerHtml」直接判错
  - **两个 POST 分工**：`/api/interview/answer`（让模型判，只回 covered/missed/note + 要点）；`/api/interview/check`（自己勾或确认模型的预勾，回 hit/missed + `answerLine` + `answerHtml`）。**存过才算答过**，这是「先写再给答案」的机器保障
  - **没配 Key 是正常状态**：`state='unconfigured'` 回 200 并退回自己勾，优先级与自测题判读那条相同。外部服务不可用绝不能卡住学习
  - **越界下标一律丢掉**：模型给的、或者 DOM 里被篡改的 `hit` 都要过范围与去重，否则「多勾一个不存在的号」会被算成答到了
  - **一道真题可以被多个节点挂**（一道题连着问几个知识点是常态）。`hitCount` == 该节点挂着的真题条数，**不是**全库篇数；`interviewHits`（计划/周表/地图）与它必须同口径
  - **`hitCount` 必须等于 `docs.length`**，`practiceCount` 必须等于其中 `has_answer=1` 的条数：一个数字配一份清单，对不上就是有一半在说谎。`/api/node/:id` 自己先校验，不通过就 500
  - **元节点（`INTERVIEW_META_NODES`，现在是 `s-interview`）不做「重点高亮」**。它命中最多，但它问的是「怎么面试」，一高亮，地图上最显眼的卡永远是「先学怎么面试」。判定统一走 `apps/web/index.js` 的 `hot(n)`，别在前端另写名单
  - **不重排计划**：`apps/api/plan.mjs` 的 `topoSort` 按 `[层序, -时长, id]` 排。`buildPlan` 与 `buildWeeks` 的每个节点带 `interviewHits`，**只用于标注**，两处必须同口径；`tests/interview.test.mjs` 有一条「把 `node_wiki` 删空后顺序必须不变」的护栏盯着
  - **分区常量 `INTERVIEW_SECTION = '04-interview'` 只有一处**（`packages/contracts/index.mjs`）。写成字面量散在各处，上游改名后只有一部分代码静默地算成 0 —— 0 看起来像「一道真题都没有」
  - 周表接口是 **`/api/plan/weeks`**，不是 `/api/weeks`（写错了会拿到 `{error}`，然后两边的 `undefined` 比出一个假的「不一致」）
  - **同一篇真题在一页上只能出现一次**：节点页的「面试真题」区块与「知识库原文」区块不能抢同一份内容，`renderWikiDocs` 必须滤掉 `section === INTERVIEW_SECTION` 的篇目
  - **原文没给参考答案的篇目是「只读」**：画标题与原文链接，不画作答框。「点了没反应的框」比没有框更劝退
  - `scripts/smoke-interview-loop.mjs` 用 CDP 真点一遍（写 → 判 → 勾 → 存 → 刷新 → 错题本 → 地图徽章）。验收 `layerInterview()` 盯的是**能对账**：地图命中总数 == `node_wiki` 真题映射条数、每个节点 `hitCount`/`practiceCount` 与库里一致、接口里没有 `answerHtml`、可判篇目才有作答框、错题本条数 == 「最近一次没答全」的记录数
  - **解析（`scripts/parse-interview.mjs`）只认原文里已有的「考察点 / 参考答案」**，不编要点；`hasAnswer` 要求 2–12 条要点且有答案正文，达不到就算只读。`answerLine` 落库前要剥掉 `**` 与反引号，否则页面会印出源码星号


- **外部知识库原文的许可**（2026-12-10 用户拍板入库）：`wiki_docs` 的正文来自 `archlizheng/AIPM-Wiki`，许可 **CC BY-NC-SA 4.0（署名 / 非商用 / 相同方式共享）**。因此：
  - 来源与许可随行进表（`source` / `license` / `source_url`），**页面上必须显示署名与许可，并保留可点开的原文链接**（用户要求：内容站内读完，但原链接必须还在）
  - 本站只能是个人非商业用途；若要对外分发，含这些正文的衍生部分也必须以 CC BY-NC-SA 4.0 提供并署名
  - `wiki_docs.source_url` 是**内容出处**，`resources.url` 是**学习资源**，两者不得混为一谈
  - 正文只在导入期渲染成 HTML 落库（`scripts/import-wiki.mjs`），运行时不解析 Markdown；节点归属是编辑决策，改映射走 `apps/api/seed/wiki-map.mjs` + `scripts/link-wiki.mjs`，运行时不改
  - **库容是 215 篇，且必须与上游对齐**（2026-12-10）：本地快照 `.run/ref-aipm-map/data/vendor/wiki.json` 原先只有 197 篇，是从第三方镜像打包数据里带的**子集**，上游 `archlizheng/AIPM-Wiki` 实为 215 篇。跑 `node scripts/sync-wiki.mjs` 体检缺哪几篇，`--write` 补齐后必须再跑 `scripts/import-wiki.mjs`，并回到 `wiki-map.mjs` 给新篇目补映射与说明（`link-wiki.mjs` 会重建 `node_wiki`）
  - **课程里的引用必须在站内读得到**（2026-12-10，事故后立的规矩）：`digest`/`deep_read` 指责某篇原文时，那篇必须真在 `wiki_docs` 里；挂一篇本站没有、用户点不进去的文档，等于把学习推回外链，违反「节点页是老师」。验收脚本 `layerProvenance()` 盯着这条：引用里的 `.md` 路径要能对上 `wiki_docs.path`，按篇目名引用的要能唯一命中 `wiki_docs.title`，`deep_read` 挂的仓库要在 `resources.full_name` 里
  - **查引用真假要问上游，不能只问本地那面镜子**：当初 `f-problem-framing` 引用 `docs/02-pm-skills/prd-and-design/ai-demand-discovery.md`，在本地 197 篇里搜不到，被误判成「编造引用」并把整份课改掉了；实际上游 200 OK，那是真文档，是**本地快照不全**。正确动作是补齐快照，不是改引用。凡「引用对不上」的告警，先跑 `scripts/sync-wiki.mjs` 排除「镜子不全」，再谈编造
- **内容不会过时：核对自动、拉取手动**（2026-12-10，用户原始要求「后续需要能实时更新最新的内容，以便不会过时」）。`apps/api/wiki.mjs` 是这条的实现，规矩如下：
  - **核对（只读上游差集）可以自动**：`startWikiCheckInBackground()` 在服务启动时跑一次，之后随每小时的心跳一起跑；`CHECK_MAX_AGE_HOURS = 12` 内已核对过就不重复打 GitHub
  - **拉取（改变站内学习材料）绝不自动**：只能由人在页面上按「把上游多出的 N 篇拉进来」，或显式 POST `/api/wiki/pull`。理由：拉进来的新篇目会改变用户正在读的东西，不能在他不知情时发生
  - **只增不删**：上游删掉的篇目只进 `removed` 报出来，**永远不自动从 `wiki_docs` 移除** —— 用户可能正在读它
  - **失败也要留痕**：核对照样落库，`upstream_count` 写 `NULL` 而不是 `0`（0 会被读成「上游一篇都没有」）；页面上必须把失败显示出来
  - `GET /api/freshness` **只读本地、不打网络**（打开首页不许等 GitHub），只有 `POST /api/freshness/check` 才打
  - 拉回来的新篇目**默认不挂节点**，新鲜度里的 `unlinked` 会报出来；挂节点是编辑决策，走 `wiki-map.mjs` + `scripts/link-wiki.mjs`。因此「挂到节点上的原文都必须有编辑写的说明」这条只对**已挂载**的篇目成立，不要求全库 —— 否则拉取功能自相矛盾
  - 资源侧（`resources`）本来就是自动的：`startSyncInBackground()` + 每小时心跳，阈值 20 小时；这条早于知识库侧存在，别把两边混为一谈
- **知识库要能当文档站翻：左栏目录不许整页刷新**（2026-12-10，用户要求原话：「没有飞书文档那种导航栏，非常非常不方便」）：
  - **目录名只有一处**：`packages/contracts/index.mjs` 的 `WIKI_SECTION_LABELS`（6 个分区）与 `WIKI_DIR_LABELS`（子目录，`''` 是分区根下的「散篇」）。页面**不得再抄一份** —— 两处各写一份，同一个目录早晚会在两处叫两个名字。译不出来时退回 slug：**宁可显示英文，也不能让一篇原文从导航里消失**
  - **上游同步进来一个新子目录，必须补翻译**：`sync-wiki.mjs` 之后漏了这步，页面上就会冒出 `ai-product-operations` 这种东西，验收 `layerWikiNav()` 会红。值不许等于 slug 本身（那样「有名字」却等于没翻）
  - **树是现算的，不落列**：`dir` 由 `path` 现切（`parts.slice(1,-1).join('/')`）。多存一列就有两个来源，改了 `path` 忘了改 `dir` 就分叉。`wikiTree()` 的计数必须自洽（目录 `count` == `docs.length`、分区之和 == 目录之和 == `total`），树算错了只会「少几篇」而不报错 —— 这种缺口最难发现
  - **点目录不许整页刷新**：只换正文（`pushState` + `popstate`，状态仍在地址栏可分享/可后退）。整页刷新会让左栏滚动位置归零，215 篇等于每翻一篇重找一遍，比没有导航还烦。窄屏收成抽屉，选完自动收起
  - `/api/wiki` 的 `limit` 上限 **500**（原 200 会让 215 篇静默少 15 篇：少了不报错，页面看着还挺正常）
  - 左栏只在 `wiki.html`；其余页面沿用同一套表头/首屏/页脚壳子
- **一篇之内也要能跳：右栏「本文大纲」**（2026-12-10，用户要求原话：「我点进去的细分部分还没没有，比如：豆包案例拆解:3 亿月活之后如何收费，这种颗粒度的也可以做一个侧边的导航」）。左栏管「215 篇之间怎么走」，右栏管「**这一篇之内怎么走**」，两件事别混：
  - **大纲从正文现算，不另抄一份目录**：`scripts/import-wiki.mjs` 导入时会**把正文标题整体降一级**（`const lv = Math.min(h[1].length + 1, 6)`，因为页面自己已有 h1），并且**不生成 id**。所以大纲只能在客户端从 `#doc-body` 的 `h2, h3, h4` 收，收到的同时补 `id`。若将来改成服务端渲染 id，这两处必须一起改
  - **id 用「第几个标题」而不是标题文字**（`h-${i}`）：标题里全是全角冒号、空格、中文标点，按文字 slugify 早晚撞车，或生成一串 `%E4%B8%AD` 的地址。序号只取决于位置，同一篇每次打开都一样，链接才可分享
  - **缩进按「这篇里最浅的标题」算，不写死 h2/h3/h4**：有的篇目从 h2 起、有的从 h3 起，写死级别会让大半篇目的第一层就缩进
  - **标题少于 3 个就不占这一栏**（`TOC_MIN = 3`），且这一栏**初始必须是 `hidden`** —— 否则没有标题的篇目会先闪一下空白栏再收掉。栏位由 `.wiki-main.has-toc` 决定（有大纲三栏、没大纲两栏），所以**栏位规则必须写在 CSS 里，不能用 Tailwind 任意值类**（任意值类没法运行时条件切换）
  - **点击走原生锚点**（`href="#h-N"` + `.md-body :is(h2,h3,h4,h5,h6) { scroll-margin-top }`），不要拦 `click`：中键、右键复制链接都该正常。正文是后注入的，带 `#h-N` 冷启动时浏览器不会自己滚，由 `scrollToHash()` 补一次
  - **高亮取「最后一条已滚过表头下沿的标题」，不用 IntersectionObserver**：长标题（两行）与短标题交替时，「谁在视野里」会给出来回跳的答案，「哪条线在上面」只有一个答案
  - 验收 `layerWikiNav()` 里**静态读源码只能证明「接线在」，证明「真的画出来了」必须跑一次浏览器**（`browserDom()` 取执行完 JS 的 DOM）—— 这条对任何客户端现算的东西都成立
- **验收脚本的 HTTP 客户端只对 GET 重试一次**（2026-12-10）：`scripts/verify-acceptance.mjs` 里的 `get()` 遇到底层连接失败会重试一次，别当成冗余代码删掉。它跑几分钟且中途要起无头浏览器（好几秒不发请求），偶发「这一层整体抛出异常 / fetch failed」；实测两次里挂一次。**闸门一旦 flaky，红绿就不再是信号** —— 一次假红会让人开始不信这个脚本。注意：只重试幂等的 GET，`POST /api/wiki/pull` 那种会改数据的绝不重试；同时 `layer()` 会把 `err.cause` 链一起打出来（只打 `fetch failed` 等于没报，看不出该修哪）

- **能力自测 + 计划产出 + 真题四档色阶**（2026-12-16 用户要求「全部一起做吧」）：
  - 自测 15 题（`apps/api/seed/self-test.mjs`，五维各 3 题，**选项从外行到内行排序，选第几个就记几分 0–3**；调换选项顺序等于改分）
  - 契约全部在 `packages/contracts/index.mjs`：`SELF_TEST_DIMENSIONS` / `SELF_TEST_DIM_LABELS` / `SELF_TEST_DIM_LAYER`（ethics 不挂层）/ `selfTestLevel` / `selfTestStart` / `validateSelfTestPayload`
  - 库表 `self_test(id, dimension, score, level, at)`：一次交卷五维共享同一 `at`（事务），`lastSelfTest` 取 `MAX(at)` 那一批
  - 接口 `GET/POST /api/self-test`：缺一题或下标越界一律 400，不许拿 0 分顶替
  - 页面 `/self-test.html`（脚本 `/selftest.js` — **不能叫 `self-test.js`**：`node --test` 会把 `*-test.js` 当测试文件跑）
  - 计划与周表的每个节点带 `deliverable`（搬运 `node_lessons.task_json` 的 `task.deliverable || task.goal`）：**空串允许、缺字段契约判错**；两处逐字一致由验收盯
  - 地图四档色阶：`.node.hot-3`（命中 ≥5）/`hot-2`（3–4）/`hot-1`（1–2）/无（0）；元节点（`INTERVIEW_META_NODES`）不上色；判定统一走 `apps/web/index.js` 的 `hotLevel()`；图例写在 `index.html` 的 `#hot-legent`
  - 发现任务的候选必须带 `description` 与 `topics` 落库（`apps/api/sync.mjs` 的 `insertCandidate` 之前漏了这两个字段，旧行靠 `scripts/refresh-candidates.mjs --write` 补一次）

- **方向是两套分类并列，不是一套**（2026-12-16 用户拍板，原话：「就是按照两种分类，一个是岗位，一个是方向」）：
  - **岗位**（`JOB_TYPES`，4 个）：`app` AI 应用 PM / `model-lab` 大模型厂商 PM / `platform` AI 平台 PM / `vertical` 行业（垂直）AI PM —— 取自站内《AI 产品经理的岗位类型盘点》（2026-07 各公司官网在招岗位核实）
  - **方向**（`AI_DIRECTIONS`，6 个）：`model` 模型层 / `app` 应用层 / `agent` Agent / `aigc` AIGC / `multimodal` 多模态 / `industry` AI + 行业
  - 两轴**都要**：岗位决定这份工作要什么（`JOB_CAP_TARGETS`），方向在它之上加成（`AI_DIRECTION_DELTAS`），最终目标 = 两者相加夹在 0–3（`effectiveTargets()`）。只留一套，路径就会退化成「所有人都一样的清单」
  - 六个能力项固定为 `tech / product / eval / business / ethics / domain`，**不得增删改名**；`domain` 当前没有自测题，`capsFromSelfTest()` 恒给 0，页面必须如实说「没测」，不许假装有分
  - `posture`（认知根：`ai-native` / `ai-plus` / `unsure`）与 `codeDepth`（`l0`–`l3`）只是画像字段，**不参与路径计算**；`unsure` 是合法答案，不是缺失
  - 节点权属只在 `apps/api/seed/direction.mjs` 的 `NODE_CAPS`：48 个节点一个不许漏（漏了就等于它永远不进缺口的账），权重只取 1–3；改这张表由 `tests/direction.test.mjs` 与验收 `layerDirection()` 双重对账
  - 定制路径是**给同一张依赖图换优先序**，不是另排一张表：`buildCustomPath()` 里依赖永远排在最前（父节点没学完，子节点分再高也不能提前），缺口为 0 的节点**只标 `skip`，不删**（全图还在，人随时能回去）；六项缺口全为 0 时退回普通必修顺序，不要把所有节点都标成「可跳过」
  - 画像存取走 `direction_profile(key,value,updated_at)` 一行一个 key；不合法一律 400，**不许**把越界值静默落库（页面会把它当合法值读回来）
  - 首页 `#profile-block` 是第一个区块：没填过时是三题表单（岗位 / 方向 / 认知根 + 代码深），填过后是一句话画像 + 前十个节点 + 每条为什么排在这
  - **用户不会选的时候，先给一个能解释的答案**（2026-12-17 用户提问：「现在是用户选，但也没有一种可能，用户不会选」）：
    - 表单里必须有两个出口：`#pf-infer`「按我的情况推一个」（只预勾选，仍要人点提交）与 `#pf-default`「先按默认存下来」
    - 推的理由来自 `inferDirection()`（`packages/contracts/index.mjs`）：没自测 → `basis='default'` 退回 app/应用层；有自测 → 六维能力与各类岗位目标的 L1 距离取最近者，技术到 3 级时应用 PM 的方向抬到 Agent
    - **建议接口 `POST /api/profile/infer` 绝不落库**，落库必须由人确认；确认过的记 `source='chosen'`，按默认存的记 `source='inferred'`，页面必须显示「（推测，随时可改）」—— 把推的当成选的，后面所有推荐都失去解释力

- **首页是分区的，不是一条长卷轴**（2026-12-17 用户原话：「整体界面呈现逻辑也不太行，全部堆出来然后我无限往下滑，你没有做界面的设计」）：
  - 首屏只答一个问题：「现在该做什么」——`#today-block` 给**一个节点**（下一步，带为什么），不是一张清单
  - 五个分区靠 `data-tab` 分：`today`（今天：`#today-block` + `#due-block`）/ `path`（`#profile-block`）/ `map`（视图切换 + 图例 + 范围说明 + `#map`）/ `plan`（`#weeks-block` + `#deliverables-block`）/ `more`（统计卡 + `#self-test-block` + 两个抽屉 + 计划/候选/同步三个按钮）
  - **切换只改 `hidden`，不删 id、不挪块**：验收脚本与契约都在按 id 对账；把块搬走或改名，等于把一层对账拆掉
  - `?tab=<分区>` 可直达；点标签会写回地址栏（可分享/可后退），与 `?view=` 互不干扰
  - 抽屉（`#stale-panel`、`#wiki-panel`）带 `data-selfhide`：**自己管开合**，切走时记住开合、切回来照原样；没有这条，关掉的面板换个分区就自己弹开
  - 「今天」的下一步取自 `GET /api/path` 的第一个非 `skip` 且不是 `done` 的节点；**没填画像时只能先给入口**（`#today-gopath` → 切到 `path` 分区），不许编一个「通用第一步」
