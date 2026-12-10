# 任务清单 — ai-pm-learning-map

## Phase 3: MVP

### 合同层 packages/contracts
- [x] T1 定义领域类型：Layer / Node / Resource / Candidate / SyncRun / PlanDay / Progress
- [x] T2 定义所有 API 响应与请求的校验器（本项目锁定零依赖，手写 validateMapPayload / validatePlanPayload / 枚举断言，不引入 Zod）
- [x] T3 契约单元测试（schema 校验真实样例数据）

### 数据层 apps/api — db
- [x] T4 SQLite schema：layers / nodes / node_deps / resources / node_resources / candidates / sync_runs / progress
- [x] T5 迁移与种子装载器，幂等可重跑
- [x] T6 数据库层单元测试（含依赖环检测）

### 内容层 — 种子数据
- [x] T7 五层能力模型 + 44 个节点 + 62 条依赖（真实内容，含「动手搭建 Agent」与「企业级工程化」两条新增主线）
- [x] T8 已核实的 GitHub 仓库资源挂载（携带真实 star/推送时间基线）

### 同步层 apps/api — sync
- [x] T9 GitHub 客户端：限速处理、Token 可选、单条失败隔离
- [x] T10 元数据同步任务：更新 star/推送时间/归档标记
- [x] T11 候选发现任务：搜索 + 打分 + 准入判定
- [x] T12 同步记录落库与失败重试
- [x] T13 同步层测试（含 403/404 注入、无 Token 降级）

### 服务层 apps/api — server
- [x] T14 HTTP 服务与路由：/api/map /api/node/:id /api/resources /api/candidates /api/sync /api/plan /api/progress
- [x] T15 学习计划生成器：按每日时长切分、前置约束校验
- [x] T16 进度读写
- [x] T17 API 集成测试

### 展示层 apps/web
- [x] T18 地图页：分层视图 + 节点筛选 + 依赖展示
- [x] T19 节点详情：资源列表、过时标记、进度标记
- [x] T20 计划页：按天查看、调整时长
- [x] T21 候选池页：人工确认/拒绝
- [x] T22 同步状态区：最近 20 次同步记录与错误（挂在候选池页内，plan.md 展示层定为四页而非五页）

### 展示层增补（本轮追加）
- [x] T27 首页「可能过时」数字可下钻：点开列出全部过时资源、过时原因、最近推送时间与所属节点（`?stale=1` 可直接深链展开）。补这一条是因为「不会过时」是用户的核心诉求，而只给一个数字等于给了一个死胡同 —— 用户看到「5 个可能过时」却没有任何路径知道是哪 5 个。

### 验收
- [x] T23 三层一致性校验脚本（页面 / API / DB 数字对齐）
- [x] T24 .accepted-mvp-state —— 测试与构建通过（需人工确认）
- [x] T25 .accepted-mvp-content —— 真实 DB 行数与来源核对（需人工确认）
- [x] T26 .accepted-mvp-page —— 真实前端路径跑通，数字三方一致（需人工确认）

### 本轮只读审阅后的修复（11 条缺陷，逐条证据见 docs/defect-log.md）
- [x] T28 视图过滤：`getMap` 按 track 过滤节点列表，不再只过滤统计口径
- [x] T29 HTTP 边界：非法百分号编码 / 非法 JSON body / 超大 body 返回 4xx 而不是 500
- [x] T30 同步互斥：启动自动同步与手动触发的按类型分锁，避免同一批仓库并发抓两遍
- [x] T31 每日发现：发现任务阈值由 168 小时改为 24 小时，对齐 spec R3.2
- [x] T32 首页容错：URL 非法 track 不再让整页交互失效；加载失败可重试
- [x] T33 人工闸门加固：同一仓库的其它候选行不能绕过「已拒绝」
- [x] T34 R5.4：已完成节点若有资源被标记为可能过时，详情页必须提示复查
- [x] T35 候选池页 fetch 失败不再被说成「还没有同步记录」
- [x] T36 AC-5 措辞修正（经用户拍板）：删掉数学上不可达的「总天数 = ceil(总时长/hours)」，换成三条可验证判据（每天不超容量 / 前置都在此前 / 计划页必须解释天数为什么多于公式）；`scripts/verify-acceptance.mjs` 补两条检查（20 → 22 项），其中前置顺序那条独立算一遍位置而不复用 `validatePlanPayload`。算法未改动。

### 内容重排（汇总 archlizheng/AIPM-Wiki 之后，2026-12-08 追加）

来源与依据：`docs/aipm-wiki-synthesis.md`（六板块实测表、缺口清单、对齐表）。该仓库许可为 CC BY-NC-SA 4.0，署名归 **破壁BreakingWall**，本文档与页面均保留署名与协议声明，仅作个人学习用途。

- [x] T37 新增 `a-glossary`（术语速查，L2，前置 `a-llm-intuition`，解锁 `a-prompt`）：补齐 AIPM-Wiki `01-ai-basics/glossary.md` 覆盖的空白——我们有 11 个认知节点，却没有一个「术语查得到」的入口。
- [x] T38 新增 `e-practice`（带数据的评测练习台，L4，前置 `e-dataset`，解锁 `e-regression`）：把 AIPM-Wiki `02-pm-skills/practice/` 的「内部 IT 服务助手四课」（12 份虚构制度 + 30 条评测 + 4 条扩展验收 + 4 道原创题）作为练习素材，解决「切块与调优没有数据练不会」。
- [x] T39 把 `archlizheng/AIPM-Wiki` 挂到 `a-glossary`/`e-practice`/`s-portfolio`（均为 required），并在摘要里写明读哪个目录，而不是笼统地「读这个仓库」。
- [x] T40 补丁：`s-portfolio` 的产出物定义改为「一篇按 AIPM-Wiki 模板写的项目深挖」。其 `preparation/portfolio-and-demo.md`（14,070 B）与 `project-deep-dive.md`（15,420 B）是目前最具体的作品集材料。

## 收尾：融合吴恩达 Agent Harness（T41–T43，2026-12-08）
来源：Datawhale 公众号 2026-12-08 文章《吴恩达开新课了！1小时上手 Agent Harness！》 https://mp.weixin.qq.com/s/3T2sQfTkMHJ1CLD3XAZupA （微信对非浏览器环境返回验证页，改用本机无头浏览器抓取）。课程地址 https://www.deeplearning.ai/courses/agent-harness-engineering 。
- [x] T41 用 GitHub API 逐条核实文章提到的仓库真实元数据：`andrewyng/openworker` 22071★ / pushed 2026-12-07T05:23:34Z / MIT；`shareAI-lab/learn-claude-code` 81444★ / pushed 2026-11-15T13:41:46Z / MIT。禁止手写编造
- [x] T42 新增 L4 节点 `e-harness`「Agent Harness：把 demo 变成有边界的生产力工具」（90 分钟 / core / advanced），依赖 `a-agent-build`，解锁 `e-agent-hardening`；挂 openworker(required) + learn-claude-code(required) + 12-factor-agents(optional)；课程自身的地址写在节点摘要里（非 GitHub 仓库不进 resources，避免破坏「元数据只能来自 GitHub API」）
- [x] T43 删库重建 → `node --test` 81/81 → 重启服务 → 三层验收 22/22（nodes=47 / resources=42 / node_deps=68 / node_resources=84），记录写入 docs/evidence/acceptance.txt
- [x] T44 追加两条「更热但不稀释重点」的资源：`bytedance/deer-flow` 86260★ / MIT / pushed 2026-12-08T14:06:59Z，`rohitg00/ai-engineering-from-scratch` 82256★ / MIT / pushed 2026-12-08T10:31:44Z（均逐条 curl 核实）；挂到 `e-harness`(optional) 与 `e-agent-hardening`(optional)。重建后 nodes=47 / resources=44 / node_resources=87，`node --test` 81/81
- [x] T45 元数据同步受共享出口 IP 限流（`API rate limit exceeded for 120.253.216.77`，重置 2026-12-08T17:14:48Z）：验收的「抽样 star 与实时值一致」一项因此失败（db=542 / live 取不到）。已留后台作业 `.run/sync-and-verify.sh` 在重置后自动同步并复跑验收，目标 22/22
- [x] T46 修验收脚本的 star 抽查（D13）：带 `GITHUB_TOKEN` 时加 `Authorization` 头，并把「拿不到数据」与「数据有偏差」分开报错；无 Token 仍可运行（spec R3.6）。带 Token 复跑三层验收 22/22，抽样 `AIPM-Wiki db=596 live=596`
- [x] T47 用只读 Token 完成一次真实元数据同步：runId=5，fetched=44 / changed=42 / failed=0（把种子里的旧 star 全部刷新为实时值）

## 产出层增量（2026-12-09，用户 m02934 要求「3. 做」）
- [x] T48 节点级产出物与合格判据：写进关键节点摘要（e-a-b、e-attribution 等）
- [x] T49 新增「归因」节点 e-attribution（L4 / 60 分钟 / core），依赖 e-metrics，解锁 e-a-b
- [x] T50 把 A/B 由选学升为必学（e-a-b：depth optional → core）
- [x] T51 D12 修复：github.mjs 的 makeClient 对 token 做 Latin-1 体检并抛出可读错误
- [x] T52 复验：node --test 81/81；三层验收 22/22（验收脚本必须带上 GITHUB_TOKEN 运行）

## 学习闭环：站点内学完 + 会用（2026-12-09，用户 m02975 / m02989 / m03035）
- [x] T53 新增 5 张表与访问器：node_lessons / node_questions / node_recap / review_card / review_log，+3 个索引；幂等装载、UPSERT、ease 版调度、到期查询、行数统计
- [x] T54 课程契约校验器 apps/api/seed/lessons.mjs：validateLesson（字数/结构/来源白名单/禁推回外链/至少一道 apply+analyze）+ loadLessons；20 份课零跳过
- [x] T55 三个端点：GET /api/node/:id 一次返回课+复述+复习卡、GET /api/review（今日队列）、POST /api/review（打分）、POST /api/recap；/api/health 增加 learn 行数
- [x] T56 节点页重写为「老师」：先猜一下 → 为什么学 → 核心概念 → 要点与出处 → 动手任务 → 产出物模板 → 自测题 → 三句话复述 → 这次复习 → 深入阅读；产出物草稿存 localStorage + 一键复制 Markdown
- [x] T57 首页复习队列（跨节点混排、只显示前三张）+ 课程页样式进 tailwind.src.css 并重新编译
- [x] T58 tests/learn.test.mjs 13 条（含「垃圾课必须被拦下」与三层一致性）；node --test 96/96
- [x] T59 三层验收脚本新增 8 项学习闭环检查（内容契约/三层对账/节点页 10 段渲染/首页队列显示）；30/30 全过，证据 docs/evidence/acceptance-learn.txt

## 与「另一版学习地图」融合（2026-12-09，用户要求比对 Alaraby527/ai-pm-learning-map）
- [x] T60 读懂对照仓库并出差集：`docs/fusion-report.md`（形态/数据模型/内容清单/工程机制/双向差集/许可判定）
- [x] T61 融合 #3 导出产物：`scripts/export.mjs` → `docs/exports/{learning-map.md,curriculum.json,resources.csv,map.mmd}`，从 `data/app.db` 单向投影，不引入第二份真相源
- [x] T62 原链接可达：课程「出处」与「深入阅读」都变成真链接（提交 4e2f6d1），资源表保留 star/推送时间/可能过时
- [x] T66 用户裁决（2026-12-10）：① AIPM-Wiki 197 篇全文入库，接受 CC BY-NC-SA 4.0 的署名/非商用/同协议约束；② 12 周推进表与复习队列**并存**，首页分区显示、不合并成一个「今日任务」列表
- [x] T68 12 周推进表：`buildWeeks()`（从日计划派生，周数算出来不写死）+ `/api/plan/weeks` + 首页 `#weeks-block`，与复习队列分区显示。交付：9 周 / 41 个学习日（每周 5 天 × 每天 1.5 小时），pace 告诉你 12 周收工需每天 46 分钟

## 补完后三层 28 个空节点（2026-12-10，用户 m03678「可以」）
- [x] T69 写 `eval-engineering` 层 12 门课（含 `e-agent-hardening`「把玩具 Agent 升级为生产级」与 `e-harness`「Agent Harness」——用户「从玩具 demo 到企业级」的全部内容都压在这两个节点上）
- [x] T70 写 `shipping` 层 7 门课（s-mvp-scope / s-tech-collab / s-launch / s-pricing / s-roi / s-portfolio / s-interview）
- [x] T71 写 `ai-design` 层 9 门课（d-problem-to-capability / d-nondeterminism / d-ux-patterns / d-trust / d-human-in-loop / d-data-flywheel / d-prd-ai / d-multi-agent / d-case-study）
- [x] T72 全库 48/48 节点有课；`loadLessons().skipped` 为空；`node .run/check-one.mjs --all` 全绿；抽读 4 份核对 digest 出处不是编的。证据：48 份课 / 196 道题（每题 key_points ≥3）/ 48 张复习卡；`node .run/check-one.mjs --all` → 合格 48/48；`tests/learn.test.mjs` 改造为全库覆盖断言（原来只测「没有课的节点也能打开」，现在按节点逐个断言），123/123 通过
- [x] T75 **引用可读性闸门**（2026-12-10 事故后加）：验收脚本新增 `layerProvenance()`，逐份课核对 digest/deep_read 引用的原文真在库里可点开、deep_read 挂的仓库真在 `resources` 里。证据：故意把 `f-problem-framing` 已修好的引用改回不存在的篇目，闸门立刻变红，随即撤回（falsification 通过）
- [x] T76 **知识库与上游对齐**：新增 `scripts/sync-wiki.mjs` 体检/补齐本地快照（走 GitHub contents API，`--write` 才落盘）；`import-wiki.mjs` 改为 UPSERT 并写入逐篇 `source`；补齐上游 18 篇 → **215 篇 / 799,638 字**入库。`wiki-map.mjs` 同步补 18 条映射与说明（NODE_MAP / MAP_NOTES 各 215 键，与快照双向零差异），重跑 `link-wiki.mjs` → 挂载 325 条、**48/48 节点都有原文可读**（补前 45/48，`a-agent-build`、`e-practice`、`f-prioritization` 三个核心节点站内读不到东西）。验收脚本再加 3 条（每节点都有原文 / 映射 path 都对得上 / 没有没写说明的黑户）→ 73/73
- [x] T77 撤回一次误判的代价记录：`f-problem-framing` 曾因「本地 197 篇里搜不到」被判定为编造引用并整份改写，实际上游 200 OK、是快照不全。已还原该文件到 HEAD 并补齐快照；正确处置已写进 AGENTS.md（先排除「镜子不全」再谈编造）

## 内容不会过时：新鲜度可见 + 一键拉取（2026-12-10，用户 m04409「待你决定」）
用户原话：「待你决定 这里，我都不知道这个东西是干嘛的，有什么用，列给我我也不知道呀」——别再拿技术条目让用户选，由我决策、按「你得到什么」讲清楚。对应最初那条要求：m00001「后续需要能实时更新最新的内容，以便不会过时」。
- [x] T78 起手调研：资源侧其实早就自动（`startSyncInBackground()` + 每小时心跳、阈值 20 小时、`POST /api/sync`、页面 `#btn-sync`），缺的只有知识库侧。结论写进决策：不重复造资源同步，只补知识库
- [x] T79 `apps/api/github.mjs`：`request()` 拆 `once()` + 重试（仅网络错误/5xx/非 JSON，3 次、退避 300*i）；新增 `tree()`（一次拿全上游 .md 路径）、`latestCommit()`、`rawFile()`（contents 端点 + `Accept: application/vnd.github.raw`，因本机网络下 `raw.githubusercontent.com` 整片失败，18 篇只回来 4 篇）
- [x] T80 `apps/api/db.mjs`：新增单行状态表 `wiki_upstream` + `getUpstreamCheck()` / `saveUpstreamCheck()`（UPSERT，失败也落库且 `upstream_count=NULL` 而非 0）。只加表、不动任何枚举
- [x] T81 新建 `apps/api/wiki.mjs`：`checkUpstream`（差集 missing/removed，只增不删）、`checkIsFresh`（12 小时）、`pullMissing`（逐篇取回 + 渲染 + 写署名许可 + 单篇失败不中断 + 拉完立刻重核）、`linkNodes`（页面上拉取与命令行重挂走同一份实现，`scripts/link-wiki.mjs` 改为薄壳）、`freshnessSummary`（只读本地、不打网络）
- [x] T82 三个端点 + 首屏：`GET /api/freshness`（只读）、`POST /api/freshness/check`、`POST /api/wiki/pull`（并发 409）；`startWikiCheckInBackground()` 启动时 + 每小时跑，**拉取绝不自动**；首页新增「站内原文」卡片（`#s-wiki` / `#s-wiki-note` / `#s-wiki-btn`）与 `#wiki-panel` 面板（五格事实 + 差集清单 + 「现在不用管。」的明确结论 + 拉取/重核按钮）
- [x] T83 `tests/freshness.test.mjs` 12 条（差集正确性/上游失败留痕/文件树截断示警/只增不删/带署名许可/单篇失败不中断/无差异不发请求/两个端点）。**测试当场抓到一个真 bug**：`pullMissing` 在无差异时 `return { added: 0, ... }` 返回了数字，而端点与前端都按数组取 `.length` → 首屏拉取按钮会读到 `undefined`；已改为 `added: []`。`node --test` → **135/135**
- [x] T84 三层验收新增 `layerFreshness()` 20 项（汇总只读本地且 1ms 返回、状态位、核对落库、与上游对齐、只增不删、无差异拉取是空操作且 `added/failed` 恒为数组、面板五格事实与「现在不用管」结论、署名许可）。顺手把 T76 那条「每篇原文都有映射说明」**放宽为「挂到节点上的原文都必须有说明」**——拉回来的新篇目默认不挂节点，原写法会让拉取功能自相矛盾。验收 **93/93 全过、0 跳过**
- [x] T85 falsification 与端到端证据：① 验收脚本的 `added/failed 恒为数组` 那条在未重启的旧进程上直接变红（证明它真有效），重启后转绿；② `.run/test-pull.mjs` 在活库副本上删一篇 → 核对发现缺 1 → 拉回（1641 字、署名 `archlizheng/AIPM-Wiki（2026-12-10 直接取自上游仓库）`、许可 CC BY-NC-SA 4.0）→ 重挂 325 条、48/48；③ 真实浏览器路径：造缺口 → `?freshness=1` 面板显示「把上游多出的 1 篇拉进来」且卡片变「上游多出 1 篇」→ POST 拉取 → 面板转「现在不用管。」、卡片转「与上游一致」。证据图 `docs/evidence/v8-freshness-pull.png`
