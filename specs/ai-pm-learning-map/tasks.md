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
