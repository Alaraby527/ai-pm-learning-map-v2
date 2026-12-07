# 技术方案 — AI 产品经理学习地图

## 0. 方案总览

一句话：**一个零外部依赖的本地 Web 应用。SQLite 存地图与资源，Node 原生 http 提供服务，每日定时任务去 GitHub 拉取增量，浏览器打开即用。**

技术选型与理由：

| 选择 | 理由 |
| --- | --- |
| Node 22 内置 `node:sqlite` | 实测可用。免去 better-sqlite3 的原生编译，装依赖这一步直接消失，长期可维护性最高。 |
| Node 内置 `node:http` | 只需要 8 个 JSON 路由，引入 Express/Fastify 的收益抵不过依赖成本。 |
| 原生 HTML + ES Module，无构建 | 前端只有 4 个页面。没有打包步骤意味着没有「构建产物与源码不一致」这类问题，也保证了页面数字可以直接对着源码核对。 |
| Node 内置 `node:test` | 零依赖测试运行器，`node --test` 即可。 |
| 服务端渲染标记 + 客户端水合 | 首屏数字由服务端算出并写入 HTML，避免「页面先显示 0 再跳变」，这是 AC-7 三层一致能稳定通过的关键。 |

**明确不做**：不引入 React/Vite/TypeScript 编译链。代价是没有 JSX 与类型检查，收益是任何一个后来者 `node server.mjs` 就能跑起来，十年后依然能跑。

---

## 1. 数据层

### 1.1 表结构

```sql
-- 层级：地图的骨架
CREATE TABLE layers (
  id           TEXT PRIMARY KEY,          -- 'foundation' | 'ai-basics' | ...
  title        TEXT NOT NULL,
  ordinal      INTEGER NOT NULL UNIQUE,   -- 1..5，决定展示顺序
  entry_criteria TEXT NOT NULL,           -- 进入该层的前提（人话）
  exit_artifact  TEXT NOT NULL            -- 毕业可交付物（人话）
);

-- 节点：知识点
CREATE TABLE nodes (
  id           TEXT PRIMARY KEY,
  layer_id     TEXT NOT NULL REFERENCES layers(id),
  title        TEXT NOT NULL,
  summary      TEXT NOT NULL,
  est_minutes  INTEGER NOT NULL CHECK (est_minutes > 0),
  depth        TEXT NOT NULL CHECK (depth IN ('core','optional')),
  track        TEXT NOT NULL CHECK (track IN ('beginner','advanced','career')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

-- 依赖：DAG 的边，prev 必须先于 next
CREATE TABLE node_deps (
  prev_id TEXT NOT NULL REFERENCES nodes(id),
  next_id TEXT NOT NULL REFERENCES nodes(id),
  PRIMARY KEY (prev_id, next_id),
  CHECK (prev_id <> next_id)
);

-- 资源：GitHub 仓库
CREATE TABLE resources (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name    TEXT NOT NULL UNIQUE,      -- 'owner/repo'
  title        TEXT NOT NULL,
  url          TEXT NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('repo','course','doc')),
  stars        INTEGER,
  pushed_at    TEXT,                      -- ISO8601，GitHub 原值
  license      TEXT,
  archived     INTEGER NOT NULL DEFAULT 0,
  synced_at    TEXT,                      -- 元数据最后同步时间，NULL 表示从未同步
  stale        INTEGER NOT NULL DEFAULT 0 -- 计算得出的过时标记
);

-- 节点 ↔ 资源
CREATE TABLE node_resources (
  node_id     TEXT NOT NULL REFERENCES nodes(id),
  resource_id INTEGER NOT NULL REFERENCES resources(id),
  role        TEXT NOT NULL CHECK (role IN ('required','optional')),
  PRIMARY KEY (node_id, resource_id)
);

-- 候选池：发现任务产出，等人确认
CREATE TABLE candidates (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name    TEXT NOT NULL,
  stars        INTEGER NOT NULL,
  pushed_at    TEXT,
  score        REAL NOT NULL,
  verdict      TEXT NOT NULL CHECK (verdict IN ('accepted','rejected','pending')),
  reason       TEXT NOT NULL,
  discovered_at TEXT NOT NULL,
  reviewed_at  TEXT,
  UNIQUE (full_name, discovered_at)
);

-- 同步记录
CREATE TABLE sync_runs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  kind        TEXT NOT NULL CHECK (kind IN ('metadata','discovery')),
  started_at  TEXT NOT NULL,
  finished_at TEXT,
  fetched     INTEGER NOT NULL DEFAULT 0,
  changed     INTEGER NOT NULL DEFAULT 0,
  failed      INTEGER NOT NULL DEFAULT 0,
  error       TEXT
);

-- 进度
CREATE TABLE progress (
  node_id    TEXT PRIMARY KEY REFERENCES nodes(id),
  status     TEXT NOT NULL CHECK (status IN ('todo','doing','done')),
  updated_at TEXT NOT NULL
);
```

### 1.2 关键数据决定

- `resources.stars` / `pushed_at` 允许为 NULL：新发现的仓库在第一次同步前没有元数据。**NULL 与 0 语义不同**，0 star 是真实值，NULL 是未知。页面必须分别显示。
- `stale` 是**派生字段**，不入人工维护：`archived = 1` 或 `pushed_at` 距今超过 365 天 → `stale = 1`。每次同步后重算。
- `candidates` 用 `UNIQUE(full_name, discovered_at)` 而不是只对 `full_name` 唯一：同一个仓库可能在不同时间被多次发现，保留历史有助于判断它是在变热还是已经被拒绝过。
- 种子资源里 `stars`/`pushed_at` 写入的是**调研时抓到的真实值**，并标注 `synced_at` 为调研时间。第一次跑同步就会被覆盖成更新值——这是设计意图，不是缺陷。

### 1.3 依赖环检测

装载种子数据后必须跑一次 DFS 环检测，有环直接抛错、拒绝写入。理由：有环的图无法生成学习计划，必须在数据层拦截，而不是等到计划页报错。

---

## 2. 评测层（核心业务层）

这一层回答：**「学什么、按什么顺序学、学多久」——这是产品的心脏，不是 CRUD。**

### 2.1 能力模型（五层）

| # | 层 | 进入条件 | 毕业产物 |
| --- | --- | --- | --- |
| 1 | `foundation` PM 基本功 | 无 | 一份能和工程师对齐的需求文档 |
| 2 | `ai-basics` AI 与 LLM 认知 | 能说清需求 | 一份把业务问题翻译成模型能力的技术选型说明 |
| 3 | `ai-design` AI 产品设计 | 懂模型能力边界 | 一个带失败兜底设计的 AI 功能 PRD |
| 4 | `eval-engineering` 评测与工程 | 有可运行的原型 | 一套可复现的评测集与通过线 |
| 5 | `shipping` 落地与商业化 | 能证明效果 | 一份含成本、风险、灰度策略的上线方案 |

### 2.2 计划生成算法（顺序合法性是硬约束）

输入：`hours`（每日小时数，默认 1.5）、`track`（视图）。

```
1. 取该 track 下所有 depth='core' 的节点，按拓扑序排出候选序列
2. 每天容量 capacity = hours * 60 分钟
3. 逐天填充：从就绪集合（所有前置已完成）中取节点，
   累加 est_minutes 直到超过 capacity；单个节点超过 capacity 时独占一天（不切分）
4. 输出 [{day, nodes[], totalMinutes}]
```

**为什么按拓扑序而不是按层排**：层是"你大概在哪"，依赖是"你现在能学什么"。跨层依赖真实存在（比如「评测集设计」依赖「LLM 基础」但不依赖中间层的所有节点），只按层排会把人卡在无关节点上。

**可解释性**：每天输出 `why` 字段，列出当天所有节点各自已满足的前置，形式如「先修已满足：llm-basics, prompt-basics」。这是 R4.2 的落地。

### 2.3 候选资源打分规则

```
score = 0.5 * log10(stars + 1)          // 影响力量级，取对数防止大仓库碾压
      + 0.3 * recency(pushed_at)         // 90 天内 = 1.0，180 天 = 0.6，365 天 = 0.3，更久 = 0
      + 0.2 * topicMatch(description)    // 命中 AI/PM/LLM/agent/eval 等关键词比例
verdict = score >= 0.75 ? 'accepted'
        : score >= 0.55 ? 'pending'
        : 'rejected'
```

**为什么用对数**：85k star 和 145k star 的差距，对人来说远小于 100 star 和 1000 star 的差距。线性加权会让头部仓库永远霸榜，新资源永远进不来——这直接违背「不过时」的产品目标。

**accepted 不等于入库**：`verdict='accepted'` 只表示「值得你看一眼」。写进 `resources` 表必须由人在候选池页点确认（R3.3 / 不做清单第 7 条）。

### 2.4 评测口径（怎么验证这套逻辑是对的）

| 断言 | 验证方式 |
| --- | --- |
| 计划顺序合法 | 对生成的计划逐节点断言：所有前置出现在更早的天或同一天更早位置 |
| 不超容量 | 每天 `totalMinutes <= capacity`，除非该天只有一个节点 |
| 无遗漏 | 计划覆盖的 core 节点集合 == 该 track 下 core 节点全集 |
| 打分单调 | stars 增加 → score 不下降；pushed_at 变新 → score 不下降 |

---

## 3. 执行层

### 3.1 目录结构

```
packages/contracts/
  index.mjs          领域类型常量 + 校验函数（前后端共用）
apps/api/
  db.mjs             schema、迁移、种子装载
  seed/layers.mjs    五层模型
  seed/nodes.mjs     节点与依赖
  seed/resources.mjs 已核实仓库
  github.mjs         GitHub API 客户端
  sync.mjs           元数据同步 + 候选发现
  plan.mjs           计划生成
  server.mjs         HTTP 服务与路由
apps/web/
  index.html         地图页
  node.html          节点详情
  plan.html          计划页
  candidates.html    候选池
  app.js             共享客户端逻辑
  style.css
tests/
  *.test.mjs
```

### 3.2 API 契约

| 方法 | 路径 | 返回 |
| --- | --- | --- |
| GET | `/api/map` | `{layers:[{...,nodes:[...]}], stats:{nodeCount,resourceCount,doneCount}}` |
| GET | `/api/node/:id` | `{node, prereqs, resources:[{...,stale}]}` |
| GET | `/api/plan?hours=1.5&track=beginner` | `{days:[{day,nodes,why,totalMinutes}], capacity}` |
| GET | `/api/candidates` | `{items:[...]}` |
| POST | `/api/candidates/:id/confirm` | `{ok:true, resourceId}` |
| POST | `/api/progress` | `{ok:true}` body `{nodeId, status}` |
| POST | `/api/sync` | 触发同步，返回 `{runId}` |
| GET | `/api/sync` | `{runs:[...]}` |

### 3.3 定时调度

进程内 `setInterval` 每 24 小时触发，启动时若距上次同步超过 20 小时则立即补跑一次。

**为什么不用 cron**：这是单人本地工具，cron 需要额外配置且跨平台行为不一致。进程内调度 + 启动补跑，覆盖「电脑关了几天再打开」这个真实场景。

### 3.4 首次运行

`npm start` → 建库 → 装载种子 → 检测到 `resources.synced_at` 为调研时间 → 后台异步跑一次同步 → 打印「首次同步已启动（约 40 个仓库）」→ 服务立即可用。

**不阻塞启动**：GitHub 限速下 40 个仓库可能要几分钟，不能让用户盯着白屏。

---

## 4. 异常层

| 异常 | 处理 | 用户看到什么 |
| --- | --- | --- |
| 无 `GITHUB_TOKEN` | 继续跑，60 次/小时限速 | 同步页提示「未配置 Token，本次同步较慢」 |
| 403 / 429 限速 | 读 `X-RateLimit-Reset`，记录失败项，不抛未捕获异常 | 同步记录里 `failed=N`，`error` 写明 reset 时间 |
| 404 仓库不存在/已改名 | 该条记失败，其余继续 | 该资源 `synced_at` 不变，标记「元数据过期」 |
| 网络中断 | 整轮标记失败，`error` 记消息 | 同步页红字显示原因，可手动重试 |
| 依赖环 | 装载时抛错，拒绝启动 | 启动失败 + 明确指出哪两个节点成环 |
| 计划无法满足前置 | 该节点推到所有前置完成之后 | 计划里该节点出现在更晚的天 |
| 前端请求失败 | 显示错误条，不清空已渲染内容 | 「加载失败，点击重试」 |
| 数据库文件损坏 | 启动时报错并提示备份路径 | 明确的操作指引，不静默重建 |

**原则**：单条资源失败永远不能让整轮同步失败。40 条里坏 1 条，另外 39 条的更新必须保住。

---

## 5. 展示层

四个页面，服务端渲染首屏数字：

1. **地图页 `/`** — 五个层横向排列，每层下列出节点卡片；顶部显示「已完成 X / 共 Y」与当前所在层；可按 track 切换、按 core/optional 筛选。
2. **节点详情 `/node.html?id=`** — 节点说明、前置节点（可点击跳转）、资源列表（star / 最近推送 / 过时红标）、进度按钮。
3. **计划页 `/plan.html`** — 按天分组的卡片，每天显示总时长与 `why`；顶部可调时长滑块，改动即重新请求。
4. **候选池 `/candidates.html`** — 候选列表、分数、判定理由、确认/拒绝按钮。同步记录折叠在底部。

**视觉约定**：层级用序号 + 颜色区分；`stale` 用琥珀色边框而非红色（过时不等于错误）；`done` 用绿色勾。不做过场动画——这是工具不是官网。

---

## 6. 改进产物层

每次迭代必须留下：

- `docs/smoke-report.md` — testing 阶段的只读冒烟结果（现象 / 复现 / 预期 / 实际 / 证据 / 疑似层）
- `docs/regression-report.md` — bugfix 阶段的回归结果，沿原始路径
- `docs/data-provenance.md` — 每个资源的来源与核实时间，供 AC-2 复核
- `tests/` — 覆盖依赖环、计划顺序、打分单调、同步失败隔离的用例

**这三份文档不是流程装饰**：数据来源文档是对抗「AI 编造资源」的唯一证据链；回归报告是对抗「改 A 坏 B」的唯一记录。

---

## 7. 风险层

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| **GitHub 限速**：无 Token 60 次/小时，40 个仓库要 40 次 | 同步失败或极慢 | 单条失败隔离 + 有 Token 自动提速 + 启动补跑 |
| **种子元数据会立刻过时** | 用户第一次看到的就是旧数字 | 首次启动自动同步；`synced_at` 明确展示 |
| **能力模型是我的判断，不是真理** | 地图可能把人带偏 | 每层写清「毕业产物」可被证伪；`docs/` 记录取舍理由；不假装权威 |
| **发现任务招进低质仓库** | 候选池噪音 | accepted 不自动入库，人工终审 |
| **无框架导致前端到手写 DOM** | 四页之后维护成本上升 | 页面数量上限锁死在 4 个；共享 `app.js` 收敛渲染逻辑 |
| **SQLite 是实验特性** | 未来 Node 版本可能变 API | 全部数据库访问收敛在 `db.mjs` 单文件，替换成本可控 |
| **单人工具无鉴权** | 本机端口暴露可被他人读写 | 默认只监听 `127.0.0.1`，不监听 `0.0.0.0` |

### 遗留的模糊点（需要你拍板的部分）

1. **五层划分是否合适**——我按「基本功 → 认知 → 设计 → 评测 → 落地」划分。如果你所在的公司把「评测」并进「设计」，这层应该合并。
2. **`stale` 阈值 365 天**——对 AI 领域可能太宽松。如果要求更严格，可改成 180 天，但会让大量仍有价值的经典仓库被标红。
3. **「优秀」的标准**——本方案把「能独立交付一个带评测的 AI 功能」作为终点。如果你的目标是「带团队」或「做 AI 创业」，第 5 层需要重写。