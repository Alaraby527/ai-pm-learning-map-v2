# 缺陷记录 — AI 产品经理学习地图（MVP 阶段）

这份文件记录 MVP 阶段一次**只读审阅**发现的问题、我逐条复核的结果、修了什么、以及修复前后可复现的证据。

写它的原因：审阅报告本身不是证据，**「报告说有问题」和「我确认有问题」是两件事**。下面每一条都标了复核方式（实测 / 代码核对 / 代码核对 + 回归测试），没有复核过的一律标注为「未证实」。

## 来源与方法

- **待审范围**：`apps/api/server.mjs`（HTTP 边界）、`apps/api/db.mjs`（读写与统计口径）、`apps/api/plan.mjs`（切分算法）、`apps/web/*.js|html`（XSS、null 元素、事件绑定、`res.ok` 判断）。
- **审阅方式**：只读子代理 `mvp-reviewer`，用进程内 `createApp({dbPath:':memory:'})` + `listen(0)` 起临时服务，探针脚本走 stdin 不落盘；明确禁止它修改任何文件。
- **我的复核方式**：凡是能在本机复现的，我都用真实 HTTP 请求或真实浏览器重跑了一遍；不能复现的一律不采信。
- **一次说明**：审阅用的是内存数据库（种子数据），我用的是 `data/app.db`（44 节点 / 40 资源 / 134 候选），所以涉及具体数字的测量值会略高于它报的（它报 40 资源，我这边也是 40）。

## 11 条缺陷

| # | 严重度 | 现象 | 复核方式 | 处置 |
| --- | --- | --- | --- | --- |
| D1 | 高 | 视图切换只改统计数字，不改节点列表 | 实测 | 已修（T28） |
| D2 | 中 | `/api/node/:id` 遇到非法百分号编码返回 500 | 实测 | 已修（T29） |
| D3 | 中 | 请求体为 JSON 字面量 `null` 时返回 500 | 实测 | 已修（T29） |
| D4 | 高 | 启动自动同步与手动触发同类型会并发抓两遍 | 代码核对 + 回归测试 | 已修（T30） |
| D5 | 中 | URL 非法 track 让首页所有交互按钮失效 | 代码核对 | 已修（T32） |
| D6 | 中 | 同一仓库的其它候选行能绕过「已拒绝」 | 代码核对 + 回归测试 | 已修（T33） |
| D7 | 高 | AC-5 的天数公式在数学上不可达 | 实测 | 已修（T36，按你的决定改措辞、不动算法） |
| D8 | 高 | R3.2「每日发现」被实现成 168 小时（每周） | 实测 | 已修（T31） |
| D9 | 中 | R5.4「已完成节点的资源过时须提示复查」未实现 | 代码核对 | 已修（T34） |
| D10 | 中 | 候选池页两处 fetch 不判 `res.ok` | 代码核对 | 已修（T35） |
| D11 | 低 | 非法 / 超大请求体返回 500 而不是 400 / 413 | 实测 | 已修（T29） |

### D1 视图切换只改统计数字，不改节点列表（已修）

`apps/api/db.mjs:248` 的节点查询只做了 `JOIN` 和 `ORDER BY`，**没有 `WHERE l.ordinal <= ?`**；而同文件 `getStats`（`:275`）的三个子查询都带这个过滤条件。`getMap` 虽然返回了 `maxOrdinal` 字段，但前端从头到尾没有用过它。

修复前实测（`curl /api/map?track=track`）：

```
beginner  stats.nodeCount=19  实际列出=44  非空层=[1,2,3,4,5]
advanced  stats.nodeCount=37  实际列出=44  非空层=[1,2,3,4,5]
career    stats.nodeCount=44  实际列出=44  非空层=[1,2,3,4,5]
```

修复后实测（同一条命令）：

```
beginner  stats.nodeCount=19  实际列出=19  非空层=[1, 2]
advanced  stats.nodeCount=37  实际列出=37  非空层=[1, 2, 3, 4]
career    stats.nodeCount=44  实际列出=44  非空层=[1, 2, 3, 4, 5]
```

前端 `index.html` 自己写着「入门视图：只覆盖 PM 基本功 + AI 与 LLM 认知两层」，而页面上列出的是全部五层。这同时违反 R1.3 与 R6.1。

**为什么原来的三层验收看不见它**：验收脚本只用 `track=career` 取数，而 career 的 `maxOrdinal=5`，恰好是唯一一个过滤等于不过滤的视图。测试也是同样问题 —— `tests/api.test.mjs` 的「三种视图返回的节点数依次递增」只断言了 `stats.nodeCount` 递增（19<37<44，过滤与否都成立）。两个检查都只验了「统计口径」，没验「列出的东西」。

修复时同步补了回归测试（`tests/db.test.mjs`「入门视图的统计只算前两层」增加「列出的节点数必须等于统计数」与「非空层必须是前两层」两条断言；`tests/api.test.mjs` 同名测试增加逐视图的列表核对）。

### D2 非法百分号编码返回 500（已修）

`apps/api/server.mjs` 里 `decodeURIComponent(pathname.slice(...))` 没有 try/catch，`URIError` 冒到外层兜底 catch 变成 500。

修复前实测：`/api/node/%zz` → **500** `{"error":"URI malformed"}`。修复后：**400** `{"error":"节点 id 的百分号编码不合法"}`；`/api/node/%E0%A4%A` 同样 400；正常路径 `/api/node/a-rag` 仍 200、不存在的 id 仍 404。

### D3 请求体为 `null` 时返回 500（已修）

`JSON.parse('null')` 得到 `null`，紧接着读 `body.nodeId` 抛 TypeError。读请求体的函数把空串归一成 `{}`，却没处理 `null`。

修复前实测：`POST /api/progress` body `null` → **500** `{"error":"Cannot read properties of null (reading 'nodeId')"}`。

修复时做了一个更严格的改动：**只接受 JSON 对象**，`null` / 数字 / 字符串 / 数组一律 400。原因是审阅发现 `POST /api/sync` 收到 body `123` 时会「静默忽略非法 body」，然后按默认值 `kind=metadata` 跑一整轮全量同步 —— 一次打错的请求会白白烧掉一小时配额。修复后 `POST /api/sync` 收 `123` → 400。

### D11 非法 / 超大请求体返回 500（已修）

修复前实测：`POST /api/progress` body `not-json` → **500** `请求体不是合法 JSON`；body 1.2MB → **500** `请求体过大`。修复后：非法 JSON → **400**，超大 → **413**。同时把外层 catch 改成读 `err.status`，并且只在 ≥500 时打服务端错误日志（一次拼错的 URL 不应该淹没真正的故障）。

### D4 同步互斥锁漏掉「启动自动同步」路径（已修）

`syncing` 是 `createApp` 内的局部变量，而 `startSyncInBackground` 定义在**模块级**（只是被 `return` 出去），够不到那个闭包变量，所以启动补跑全程不设置它。后果有两个：`GET /api/sync` 在自动同步期间仍报 `syncing=false`；启动补跑进行中点「立即同步」不会 409，两个同类型任务并发把每个仓库抓两遍。

审阅子代理的探针证据（假 client，每次 `repo()` 睡 300ms）：`syncing=false | runs=2 | repo fetch calls so far: 80`（40 资源 × 2 轮）。

**修复**：把 `syncing` 换成按类型分锁 `syncLocks = { metadata, discovery }`（两种任务走 GitHub 两个独立额度池，没必要互相阻塞，但同类型绝不能并发），把 `startSyncInBackground` 从模块级移进 `createApp` 以拿到这个闭包，两条路径共用同一把锁。`GET /api/sync` 的 `syncing` 改为 `metadata || discovery`。

**回归测试**（`tests/api.test.mjs`「启动自动同步进行中，手动触发同一类型返回 409，不会并发抓第二遍」）：起一个慢 client，调 `startSyncInBackground()`，30ms 后 `POST /api/sync {kind:'metadata'}` → 断言 **409**、`GET /api/sync` 的 `syncing === true`、跑完后 `metadata` 类型的同步记录**只有 1 轮**。这条测试在修复前会失败。

### D5 URL 非法 track 让首页所有交互失效（已修）

`state.track` 直接取 URL 原值不校验，`loadMap()` 在 `!res.ok` 时抛错，而 `main()` 把 `bindEvents()` 写在 `loadMap()` 之后的同一个 `try` 里 —— 抛错就直接跳进 catch，**事件监听器一次都没绑上**，视图切换、同步按钮、过时抽屉、「收起」全部无响应，页面永久卡死。同一处还有：track 按钮处理器没有 try/catch，失败时 `aria-pressed` 已经改了、地图还是旧数据，并且产生 unhandled rejection。

实测：`/?track=bogus` → `/api/map` 返回 400 `未知视图：bogus`（`apps/api/server.mjs:96` 的校验是对的，错的是调用方式）。

**修复**：URL 的 track 先过 `TRACKS` 白名单（非法则回退 `career`）；`main()` 改为**先 `bindEvents()` 再 `loadMap()`**（加载失败时页面仍然可交互）；新增 `showError` + `data-retry` 重试按钮（plan.md 第 4 层要求「加载失败可重试」，原来只有一行死文字）；track 切换改为 `await reload()`（带错误提示，不再留下旧数据冒充新数据）。

### D6 同一仓库的其它候选行能绕过「已拒绝」（已修）

`confirmCandidate` 只判断**当前这一行**是否 `rejected`；而 `candidates` 表按 `(full_name, discovered_at)` 去重，同一个仓库被搜到两次就会有两行。于是「拒绝第 1 行 → 确认第 2 行」可以把刚被拒绝的仓库照样放进 `resources`。候选池页表头还写着「已拒绝（不再重复出现）」。

**修复**：`confirmCandidate` 增加同仓库已拒绝兄弟行检查（`SELECT id FROM candidates WHERE full_name=? AND verdict='rejected' LIMIT 1`），命中即抛错。

**回归测试**（`tests/db.test.mjs`「同一仓库的其它候选行也不能绕过『已拒绝』」）：用不同 `now` 插入两行同名候选 → 拒绝第 1 行 → 确认第 2 行必须抛 `/曾被拒绝/`，且 `resources` 里不得出现该仓库。这条测试在修复前会失败。

### D8 R3.2「每日发现」被实现成每周（已修）

`server.mjs` 里 discovery 用的是 `maxAgeHours: 168`，日志写着「超过 7 天」，注释还自称「每周一次，省配额，控制在 168 小时」。而 spec R3.2 原文是「系统每日执行一次发现任务」，plan.md 执行层也写每 24 小时。

**修复**：阈值改回 24 小时，日志与注释同步改。并发纪律不变（discovery 走 `search` 额度池，不消耗 `core`：`search` 是 10 次/分钟，一轮发现 10 条检索词刚好在限额内，实测 `failed=0`）。

### D9 R5.4 未实现（已修）

spec R5.4 原文：「已完成节点若其资源被标记为「可能过时」，必须提示复查。」原来只有每个资源旁边一个「可能过时」小标签，跟进度没有任何组合判断 —— 也就是说「标记完成」和「资源过时」这两件事在界面上永远不会碰面。

**修复**：节点详情页在 `status === 'done'` 且有 stale 资源时，显式列出是哪几个仓库并要求复查。文案刻意写明「你已经学到的东西不会白费，但这些资源里的工具和做法可能已经变了」，避免被读成「这个节点白学了」。

**已知边界**：提示只在节点详情页出现，首页地图卡上没有。因为节点的 stale 资源数在 `/api/map` 载荷里没有，加它需要新增一个派生字段，而 AGENTS.md 约定「API JSON 字段名 = 数据库列名」。这是刻意取舍，不是遗漏。

### D10 候选池页不判 `res.ok`（已修）

`loadSyncRuns` 失败时解构出 `undefined`，`if (!runs?.length)` 成立 → 页面显示「还没有同步记录」，**把加载失败说成没有记录**；`load` 失败时 `items.filter` 抛 TypeError，用户看到的是一句 `Cannot read properties of undefined (reading 'filter')`。文件底部本来就有两处 catch，只是因为没抛错而永远走不到。

**修复**：两处各加 `if (!res.ok) throw new Error(...)`，让既有的 catch 正常工作。

### D7 AC-5 的天数公式不可达（未修，需要你拍板）

`specs/ai-pm-learning-map/spec.md:80`（AC-5）原文：

> `GET /api/plan?hours=1.5` 返回按天分组的计划，总天数 = ceil(必学节点总时长 / hours)。

实测：

| 视图 | hours | 实际天数 | `ceil(总时长/capacity)` |
| --- | --- | --- | --- |
| career | 1.5 | 37 | 27 |
| advanced | 1.5 | 30 | 22 |
| beginner | 1.5 | 15 | 11 |
| career | 1 | 38 | 40 |
| career | 6 | 恰好相等 | 相等 |
| career | 12 | 恰好相等 | 相等 |

原因：节点粒度是 40–90 分钟的**整块**，且必须按依赖顺序排列，不能把一个 60 分钟的节点拆成两半。capacity=90 时装不下两个 60 分钟节点，于是 DAY2 只有 `f-metrics(60)`，容量白扔 30 分钟。hours 越大，节点相对于容量的粒度越细，浪费越少，所以只有 6 与 12 小时时两者恰好相等。

**这条不是实现写错了，而是 AC 的措辞在数学上不可达**：plan.md 第 2 层本来就明确写了「单个节点超过 capacity 时独占一天」。`scripts/verify-acceptance.mjs` 已经把这条检查换成「计划天数与容量自洽」，所以三层验收不会暴露它 —— **这正是「验收通过 ≠ 需求满足」的一个现成例子**，我把它单独列出来而不是让它悄悄过去。

**我的判断与建议**：改措辞，不改算法。建议把 AC-5 的后半句换成保证可验证的两条：

1. 每天的节点，其所有前置节点必须在该天之前（或同一天更早的位置）出现；
2. 每天的总时长不超过每日容量（单个节点本身超过容量时独占一天、允许超过）。

并且不再承诺天数的闭式公式。

### D7 的决议（2026-12-08，由你选择）

**我没有自己改你已经验收过的 spec**，先把三个选项摆出来（改措辞 / 保留原文并标注已知不可达 / 改算法去凑公式），你选了「改成两条可验证的保证」。已落地的改动：

1. `specs/ai-pm-learning-map/spec.md` 的 AC-5 变成三条判据：①每天总时长不超过每日容量（单节点本身超容量时独占一天、允许超过）；②每天的节点其所有前置必须在该天之前（或同一天更早的位置）出现；③计划页必须解释「为什么实际天数会多于总时长 ÷ 每日时长」。原来那句天数等式删除，并写明它为什么在数学上不可达。
2. `scripts/verify-acceptance.mjs` 补了两条检查（项数 20 → 22）：`每天不超过容量（单节点独占一天例外，AC-5）` 与 `每天节点的前置都出现在此前（AC-5）`。
3. 第二条第检查**刻意不复用 `validatePlanPayload`** —— 用同一份代码去校验它自己产出的东西，两边一起错也看不出来；脚本里独立算了一遍位置（天优先、天内按出现次序），再和规划结果对照。
4. `apps/web/plan.js` 上轮已经加的透明说明现在成了第 ③ 条判据，并有了对应检查（页面 DOM 里必须出现「容量装不满」这句解释）。
5. 算法一行没动。`packDays`、`buildPlan`、`TRACK_MAX_ORDINAL` 全部保持原样 —— 出问题的是判据的措辞，不是切分逻辑。

## 审阅报告里我判定「不成立」的部分

- **XSS**：四个前端文件的每个字符串拼接汇点都过 `esc()` 或走 `textContent` / `alert` / `document.title`，未过 `esc` 的全是数字或枚举值。不成立。
- **`$('#x')` 取到 null**：不成立。
- **重复绑定事件**：不成立。
- **目录穿越**：`serveStatic` 的 `normalize` + 前缀校验挡住了 8 种 `%2e%2e` / 反斜杠变体，全 404。不成立。
- **365 天边界**：`recomputeStale` 与 `isStale` 逐条比对一致（364→0 / 365→0 / 366→1 / archived→1 / NULL→0）。不成立。
- **`buildPlan` 极端 hours**：13 → 400「每日时长不能超过 12 小时」，-1 / abc / 0 → 400，0.1 与 12 → 200 且契约校验无错。不成立。
- **`?track=` 空与非法**：都是 400，不静默降级。不成立。
- **审阅自己标注的「未证实」**：它在内存库上看到的是 40 资源，而 `docs/evidence/acceptance.txt` 当时记录的还是 `nodes=42 / resources=28` 那次验收 —— 它不确认旧记录在当前数据上成立。**这一条我采纳**：旧记录已用本次 20/20 的真实运行覆盖（`docs/evidence/acceptance.txt`）。

## 修复后的回归验证

```
node --test                                  → 81 通过 / 0 失败（修复前 77 通过）
node scripts/verify-acceptance.mjs           → 20 项全通过（修复前 19/20，唯一失败项是配额为 0）
```

新增 4 条测试（覆盖 D2 / D3 / D11 / D4 / D6），另加强了 2 条既有测试的断言（覆盖 D1）：

- `tests/api.test.mjs`：`节点 id 的百分号编码不合法返回 400 而不是 500`（D2）、`请求体不是 JSON 对象时返回 400，而不是 500 或默默跑一整轮同步`（D3 + D11）、`启动自动同步进行中，手动触发同一类型返回 409，不会并发抓第二遍`（D4）
- `tests/db.test.mjs`：`同一仓库的其它候选行也不能绕过「已拒绝」`（D6）
- `tests/db.test.mjs` / `tests/api.test.mjs` 的 `入门视图的统计只算前两层` 与 `GET /api/map 三种视图返回的节点数依次递增` 增加「列出的节点数 == 统计数」「非空层顺序」断言（D1）

其中 **D1（新断言）、D4、D6 三条在修复前必然失败** —— 这是「修复有据」而不是「改完看起来没问题」的区别。D5 / D8 / D9 / D10 的修复没有独立测试覆盖，只有代码核对与验收脚本的间接覆盖（`[page]` 层会真实渲染首页与节点页），这是本文件的已知缺口，记录在此。

## D12 · 同步遇到非 ASCII 的 GITHUB_TOKEN 时报底层 TypeError（2026-12-08 实测发现，未修）

- 现象：`.run/github-token` 里放的不是真 token（占位符文本，含中文），`POST /api/sync` 的 44 条记录全部失败：
  `网络错误：Cannot convert argument to a ByteString because the character at index 7 has a value of 25226 which is greater than 255.`
- 根因：`apps/api/github.mjs:15` 把 token 直接塞进请求头 `headers.Authorization = \`Bearer ${token}\``，
  而 HTTP 头只接受 Latin-1（ByteString）；非 ASCII 字符在 `fetch` 内部抛错，错误信息对用户毫无指向性。
- 影响：整轮同步 44 条全失败，但用户看不懂该去改哪里；`sync_runs.error` 里也只有这行 TypeError。
- 建议修法：`makeClient()` 里先做一次 token 体检——`/^[\x21-\x7E]+$/` 不通过就直接抛出可读错误
  （例如「GITHUB_TOKEN 含非 ASCII 字符，请检查是不是把占位符或中文写进了 token 文件」），
  并在 `sync_runs.error` 里体现为「未认证/Token 非法」而不是网络错误。
- 复现：`printf '%s' 'ab把cd' > .run/github-token` → 带该 env 启动服务 → `POST /api/sync`。

## D13 · 验收脚本的 star 抽查不用 Token，共享出口 IP 限流时必假失败（2026-12-08 已修）

- 现象：应用侧明明能用 `GITHUB_TOKEN` 同步（44/44 成功），但三层验收的「抽样仓库 star 与 GitHub 实时值一致」仍然失败，
  报 `live=undefined`——因为 `scripts/verify-acceptance.mjs` 的抽查是**自己裸 fetch**，没带 `Authorization`，
  走的是 60/小时且被同 IP 其他请求吃光的那条通道。
- 修法：抽查改为「有 `GITHUB_TOKEN` 就带上」（不改变无 Token 也能跑的约定，spec R3.6），
  并把「拿不到数据」与「数据有偏差」分开报：前者打印 `GitHub 返回 401/403（原因）`，后者照旧算 10% 偏差。
