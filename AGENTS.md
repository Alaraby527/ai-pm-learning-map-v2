# AGENTS.md — AI 产品经理学习地图

给后续接手的人（或 AI）看的约束文件。改代码前先读完这一节。

## 不可变约定

以下内容一经确定不再改动。要改必须先改本文件并说明理由，否则视为破坏契约。

### 技术栈
- **运行时**：Node.js 22+（依赖内置 `node:sqlite`、`node:http`、`node:test`）
- **外部依赖**：**零**。不引入 npm 第三方包。理由见 `specs/ai-pm-learning-map/plan.md` 第 0 节。
- **数据库**：SQLite 单文件，路径 `data/app.db`，全部访问收敛在 `apps/api/db.mjs`
- **前端**：原生 HTML + ES Module，无打包步骤，无框架
- **测试**：`node --test`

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
