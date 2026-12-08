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

### 状态枚举（不得新增取值，不得改名）
- `nodes.depth`：`core` | `optional`
- `nodes.track`：`beginner` | `advanced` | `career`
- `resources.kind`：`repo` | `course` | `doc`
- `node_resources.role`：`required` | `optional`
- `candidates.verdict`：`accepted` | `rejected` | `pending`
- `sync_runs.kind`：`metadata` | `discovery`
- `progress.status`：`todo` | `doing` | `done`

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
