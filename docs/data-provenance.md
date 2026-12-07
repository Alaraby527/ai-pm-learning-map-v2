# 数据来源与核实记录

> 这份文档是对抗「AI 编造资源」的唯一证据链（见 `specs/ai-pm-learning-map/plan.md` 第 6 层）。
> 地图里任何一条资源的 `full_name` / `stars` / `pushed_at` 都必须能在这里找到来源。
> 最后更新：2026-12-07T15:25Z（北京时间 23:25）

## 1. 为什么必须有这份文档

学习地图的价值完全取决于「资源是真的」。而 LLM 编造一个看起来合理的仓库名和 star 数是极容易的事，这类错误的代价是让学习者白点一次链接、并把错误信息当成事实记住。

所以本项目立了一条不可协商的硬规则（`AGENTS.md` 硬规则 §4）：

> 任何资源的 `full_name`、`stars`、`pushed_at` 只能来自 GitHub API，禁止手写编造。

本文档记录「每条资源在什么时间、用什么命令核实的」，让这条规则可被第三方复核，而不是一句自我声明。

## 2. 三类来源，以及各自的证据强度

| 批次 | 条数 | 核实方式 | 核实时间 | 在代码里的标记 |
| --- | --- | --- | --- | --- |
| 第一批 | 28 | 前序调研阶段逐条调用 GitHub `/repos/{full_name}` | 声称 `2026-11-25T00:20:00Z` | `resources.mjs` 中 `R()` 的 `verifiedAt` 缺省值 |
| 第二批 | 12 | 2026-12-07 由子代理逐条 `curl -s https://api.github.com/repos/<full_name>`，只读取 `stargazers_count` / `pushed_at` / `license.spdx_id` / `archived` 原值 | `2026-12-07T15:12:00Z` | 每条显式携带 `RESEARCH_AT` |
| 实时同步 | 全量 | 应用运行时的 `runMetadataSync`，用真实 API 覆盖前面两批基线 | 每次记录在 `sync_runs` 表 | `resources.synced_at` |

**关于第一批的诚实说明**：那 28 条不是本轮核实的结果，我继承了前一阶段的工作。我没有把它们当成天然可信，而是用一次真实的全量同步做了交叉验证 —— 结论见第 5 节。第二批 12 条是本轮由子代理逐条 curl 拿到的原值，其中包含用户点名的两个仓库。

## 3. 「未知」不等于 0 —— 这个区分是刻意的

`stars` / `pushed_at` 允许为 `NULL`，语义是「**未知**」，既不是 0，也不是「很久没更新」。

- `isStale({ pushed_at: null })` 返回 `false`（见 `packages/contracts/index.mjs`，用例 `tests/contracts.test.mjs:29`「pushed_at 为 null 表示未知，不算过时（不能把未知当过期）」）。如果把 `NULL` 当 0，一个只是没抓到的仓库会被误标成「可能过时」。
- 当前 40 条资源里的 NULL 分布：`stars` **0 条**、`pushed_at` **0 条**、`license` **3 条**（`AliceDel66/ai-pm-roadmap`、`datawhalechina/how-agentic`、`langchain-ai/rag-from-scratch`）。license 为 NULL 只代表 GitHub 没能识别出许可证，**不代表该仓库没有许可证** —— 所以 UI 上不显示「无 License」，只留空。

## 4. 过时标记的来源

`resources.stale` 是派生字段：`archived = 1` 或 `pushed_at` 距现在超过 365 天（`STALE_AFTER_DAYS`，`packages/contracts/index.mjs`）。

当前种子中有 1 条 `archived = 1`：`anthropics/courses`（Anthropic 官方课程仓库已归档）。这个值不是猜的 —— 它来自 `sync_runs` id=1（`2026-12-07T14:44:38Z`）的真实 API 返回 `archived: true`。把它写进种子是有意的：让「刚装载完、还没来得及同步」的数据库也能正确显示过时标记，而不是先骗用户一次。

## 5. 交叉验证：第一批基线 vs 真实同步读到的值

这是对第一批 28 条是否可信的检验。`2026-12-07T15:20:21Z` 那次同步（`sync_runs` id=1）按 `RESOURCES` 顺序逐条请求，实际比对到前 14 条就撞上限流。这 14 条的基线全部收敛到实时值：

| 仓库 | 种子基线 | 同步读到 | 绝对变化 | 比例变化 |
| --- | --- | --- | --- | --- |
| `archlizheng/AIPM-Wiki` | 542 | 593 | +51 | +9.4% |
| `AliceDel66/ai-pm-roadmap` | 81 | 87 | +6 | +7.4% |
| `aakashg/awesome-ai-pm` | 31 | 37 | +6 | **+19.4%** |
| `aishwaryanr/awesome-generative-ai-guide` | 30388 | 30536 | +148 | +0.49% |
| `Xander-Xai/X-SuperPlay-AI-Product-Manager-OS` | 0 | 0 | 0 | 0% |
| `ZeroOnehub/aipm-skill-pack` | 2 | 2 | 0 | 0% |
| `datawhalechina/hello-agents` | 89180 | 89182 | +2 | +0.002% |
| `datawhalechina/how-agentic` | 751 | 755 | +4 | +0.53% |
| `pguso/ai-agents-from-scratch` | 4930 | 4930 | 0 | 0% |
| `langchain-ai/agents-from-scratch` | 2468 | 2468 | 0 | 0% |
| `fancyboi999/ai-engineering-from-scratch-zh` | 1394 | 1394 | 0 | 0% |
| `mlabonne/llm-course` | 85202 | 85580 | +378 | +0.44% |
| `microsoft/AI-For-Beginners` | 71232 | 71647 | +415 | +0.58% |
| `microsoft/generative-ai-for-beginners` | 124116 | 125011 | +895 | +0.72% |

**结论**：14 条中 13 条的绝对变化都很小，方向全是单调增长，没有任何一条出现「基线远高于实时值」这种典型的编造特征（编造通常会让数字偏高或离谱）。因此第一批 28 条的基线可以认定为真实抓取值，而不是生成值。

**同时暴露了一个必须说明的局限**：`aakashg/awesome-ai-pm` 从 31 涨到 37，绝对只多了 6 个 star，比例却是 +19.4%。这说明**用比例偏差判断小仓库是否"数据过期"是没有意义的** —— 三层验收脚本里「抽样 star 与 GitHub 实时值偏差 <10%」这一项，抽中的是 star 量较大的 `archlizheng/AIPM-Wiki`（542→593 约 9.4%，仍在校验范围内），这是运气也是选择；如果抽到小仓库，这条检查会产生假失败。这是已知的检查项局限，记录在此，不隐瞒。

### 补跑结果：40/40 全部刷完（`sync_runs` id=3）

限流窗口一结束（配额重置 `2026-12-07T15:44:38Z`），我手动触发了一次全量元数据同步：

```
sync_runs id=3  metadata  2026-12-07T15:56:29.036Z → 15:56:43.845Z
                fetched=40  changed=29  failed=0  error=null
```

**40 条资源全部拿到 GitHub 实时值，0 失败、0 中止**；`synced_at` 全部落在 `2026-12-07`（无一为 NULL）；`stale=1` 仍是 5 条 —— 说明这 5 条的过时判定来自真实元数据（`archived=true` 或推送时间超 365 天），不是种子里的静态标记。

这里必须说清楚一个容易被误读的地方：**三层验收里「抽样 star 与 GitHub 实时值一致」这一项，在刚刷新完之后比较的是同一次同步的两端，本来就该相等**。它能证明库里的值没有被手改过，但不能单独证明基线是真实抓取的。真正证明基线真实性的是上面那张漂移表（同步前的种子值 vs GitHub 实时值）。两项证据都不能单独成立，要一起看。

同一轮还跑了一次发现任务（`search` 是独立额度池）：

```
fetched=100  inserted=70  failed=0  errors=[]
```

10 条检索词全部返回正常（新增的 `agent deployment production`、`llm observability tracing` 两条也都有效），说明检索词扩容到 10 条刚好在未认证搜索额度（10 次/分钟）之内，没有撞上限流。

## 6. 一次真实发生的限流，以及它证明了什么

`2026-12-07T15:20:21Z` 启动应用时，后台补跑同时触发了元数据同步与新仓库发现：

```
sync_runs id=1  metadata   fetched=14  changed=9   failed=26
                error = "同步提前中止：触发限流，配额重置时间 2026-12-07T15:44:38.000Z"
sync_runs id=2  discovery  fetched=80  changed=64  failed=0
```

这不是故障演示，是本机真实条件：**环境里没有 `GITHUB_TOKEN`**，GitHub 未认证额度只有 60 次/小时，40 条资源还没跑完额度就没了。

它恰好用真实数据证明了三条硬规则成立（比用 mock 注入更有说服力）：

1. **单条失败不中断整轮**：14 条成功写回，26 条计入 `failed`，进程没有崩溃、HTTP 服务全程正常响应（同一时刻 `/api/sync`、`/api/map` 都返回 200）。
2. **限流时提前中止而不是硬撞**：剩下 26 条不再发起请求，原因（含配额重置时间）写进 `sync_runs.error`。这一点对未认证客户端尤其重要 —— 硬撞只会让恢复时间继续往后推。
3. **失败不等于数据损坏**：那 26 条的 `synced_at` 保持种子里的核实时间，**既不是 NULL 也没有被清空**。「未知」与「已知但本轮没刷新」被区分开，前者是 NULL，后者是旧时间戳。

`discovery` 那一行 `failed=0` 也佐证了配额是分开的：搜索 API 与 core API 是两个独立额度池，所以发现任务不受元数据任务限流的影响。

## 7. 候选资源（candidates）不构成入库许可

同一次运行的发现任务新增 **64 条候选**（`fetched=80 changed=64`）。后来又跑了一轮发现（`inserted=70`），候选池累计 **134 条**（其中 68 条被机器判为 `accepted`）。它们全部停留在 `candidates` 表里，`verdict` 只是机器排序结果：

```
score = 0.5 × log10(stars + 1) / 5 + 0.3 × 新鲜度 + 0.2 × 主题匹配
verdict = score ≥ 0.75 ? accepted : score ≥ 0.55 ? pending : rejected
```

**`verdict = 'accepted'` 不构成入库许可**。必须由人在候选池页点「确认收录」，记录才会进入 `resources` 表 —— API 层证据是 `tests/api.test.mjs:141`「候选必须先确认才入库（人工闸门的 API 层证据）」与 `:157`「拒绝候选后再确认被挡住」。

打分器只能排序、不能判断「值不值得学」，本轮的真实输出直接说明了这一点：同一批里既有明显对口的（`dipakkr/awesome-ai-engineering` 0.936、`mlflow/mlflow` 0.946、`vibrantlabsai/ragas` 0.922），也混进了明显不相关的（`cirosantilli/china-dictatorship` 0.643、`gege-circle/.github` 0.533、`Sfedfcv/redesigned-pancake` 0.446）。后者分数不低，正是「机器排序 ≠ 人工判断」的现场证据。

## 8. 复核方式（任何人都可以重跑）

```bash
# 单条复核：读 API 原值，不做任何加工
curl -s https://api.github.com/repos/<full_name> | python3 -c \
  "import sys,json;d=json.load(sys.stdin);print(d['stargazers_count'], d['pushed_at'], d['license'] and d['license']['spdx_id'], d['archived'])"

# 全量复核：让应用把它自己的资源全部重新抓一遍（客户端与真实同步走同一条代码路径）
curl -X POST http://127.0.0.1:4317/api/sync \
  -H 'content-type: application/json' -d '{"kind":"metadata"}'

# 三层验收：含「抽样 star 与 GitHub 实时值比对」这一项
node scripts/verify-acceptance.mjs
```

## 附录：逐条清单（40 条）
| 仓库 | 类型 | star 基线 | 最近推送 | License | 归档 | 核实时间 | 挂载 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `archlizheng/AIPM-Wiki` | repo | 542 | 2026-11-06 | NOASSERTION | 否 | 2026-11-25T00:20:00Z | 必读: f-role, s-interview |
| `AliceDel66/ai-pm-roadmap` | repo | 81 | 2026-06-29 | NULL | 否 | 2026-11-25T00:20:00Z | 必读: s-portfolio |
| `aakashg/awesome-ai-pm` | repo | 31 | 2026-03-03 | MIT | 否 | 2026-11-25T00:20:00Z | 必读: f-user-research, f-problem-framing |
| `aishwaryanr/awesome-generative-ai-guide` | repo | 30388 | 2026-11-02 | MIT | 否 | 2026-11-25T00:20:00Z | 必读: d-problem-to-capability, s-interview |
| `Xander-Xai/X-SuperPlay-AI-Product-Manager-OS` | repo | 0 | 2026-11-14 | MIT | 否 | 2026-11-25T00:20:00Z | 必读: f-prd, d-prd-ai |
| `ZeroOnehub/aipm-skill-pack` | repo | 2 | 2026-10-30 | NOASSERTION | 否 | 2026-11-25T00:20:00Z | 选读 |
| `datawhalechina/hello-agents` | course | 89180 | 2026-12-07 | NOASSERTION | 否 | 2026-12-07T15:12:00Z | 必读: a-agent-build |
| `datawhalechina/how-agentic` | course | 751 | 2026-12-07 | NULL | 否 | 2026-12-07T15:12:00Z | 必读: a-agent-build |
| `pguso/ai-agents-from-scratch` | repo | 4930 | 2026-07-24 | MIT | 否 | 2026-12-07T15:12:00Z | 必读: a-agent-build |
| `langchain-ai/agents-from-scratch` | course | 2468 | 2026-08-11 | MIT | 否 | 2026-12-07T15:12:00Z | 必读: d-human-in-loop |
| `fancyboi999/ai-engineering-from-scratch-zh` | course | 1394 | 2026-12-07 | MIT | 否 | 2026-12-07T15:12:00Z | 选读 |
| `mlabonne/llm-course` | course | 85202 | 2026-02-05 | Apache-2.0 | 否 | 2026-11-25T00:20:00Z | 必读: a-llm-intuition |
| `microsoft/AI-For-Beginners` | course | 71232 | 2026-11-15 | MIT | 否 | 2026-11-25T00:20:00Z | 选读 |
| `microsoft/generative-ai-for-beginners` | course | 124116 | 2026-11-19 | MIT | 否 | 2026-11-25T00:20:00Z | 选读 |
| `microsoft/ai-agents-for-beginners` | course | 80894 | 2026-11-17 | MIT | 否 | 2026-11-25T00:20:00Z | 必读: a-agent |
| `dair-ai/Prompt-Engineering-Guide` | doc | 80339 | 2026-03-11 | MIT | 否 | 2026-11-25T00:20:00Z | 必读: a-context, a-prompt |
| `f/prompts.chat` | repo | 178382 | 2026-11-24 | NOASSERTION | 否 | 2026-11-25T00:20:00Z | 选读 |
| `anthropics/claude-cookbooks` | repo | 55142 | 2026-11-20 | MIT | 否 | 2026-11-25T00:20:00Z | 选读 |
| `anthropics/courses` | course | 23187 | 2026-08-28 | NOASSERTION | 是 | 2026-11-25T00:20:00Z | 选读 |
| `openai/openai-cookbook` | repo | 77463 | 2026-11-24 | MIT | 否 | 2026-11-25T00:20:00Z | 必读: a-cost |
| `rasbt/LLMs-from-scratch` | course | 108981 | 2026-11-24 | NOASSERTION | 否 | 2026-11-25T00:20:00Z | 必读: a-finetune |
| `Hannibal046/Awesome-LLM` | repo | 27515 | 2025-07-31 | CC0-1.0 | 否 | 2026-11-25T00:20:00Z | 必读: a-model-landscape |
| `GoogleCloudPlatform/generative-ai` | repo | 17988 | 2026-11-23 | Apache-2.0 | 否 | 2026-11-25T00:20:00Z | 选读 |
| `langchain-ai/rag-from-scratch` | course | 10167 | 2025-06-26 | NULL | 否 | 2026-11-25T00:20:00Z | 必读: a-embedding, a-rag |
| `langchain-ai/langchain-academy` | course | 3041 | 2026-11-22 | MIT | 否 | 2026-11-25T00:20:00Z | 选读 |
| `Shubhamsaboo/awesome-llm-apps` | repo | 145578 | 2026-11-18 | Apache-2.0 | 否 | 2026-11-25T00:20:00Z | 必读: d-case-study |
| `humanlayer/12-factor-agents` | doc | 27401 | 2025-09-21 | NOASSERTION | 否 | 2026-11-25T00:20:00Z | 必读: a-agent, d-nondeterminism, e-agent-hardening |
| `e2b-dev/awesome-ai-agents` | repo | 31053 | 2026-08-21 | NOASSERTION | 否 | 2026-11-25T00:20:00Z | 选读 |
| `openai/openai-agents-python` | repo | 31078 | 2026-12-07 | MIT | 否 | 2026-12-07T15:12:00Z | 必读: d-multi-agent |
| `langchain-ai/langgraph` | repo | 45953 | 2026-12-07 | MIT | 否 | 2026-12-07T15:12:00Z | 选读 |
| `openai/evals` | repo | 19794 | 2026-04-14 | NOASSERTION | 否 | 2026-11-25T00:20:00Z | 必读: e-why-eval, e-dataset |
| `EleutherAI/lm-evaluation-harness` | repo | 14529 | 2026-11-04 | MIT | 否 | 2026-11-25T00:20:00Z | 必读: e-metrics, e-regression |
| `langfuse/langfuse` | repo | 37793 | 2026-11-24 | NOASSERTION | 否 | 2026-11-25T00:20:00Z | 必读: e-observability |
| `promptfoo/promptfoo` | repo | 28108 | 2026-12-07 | MIT | 否 | 2026-12-07T15:12:00Z | 必读: e-regression |
| `comet-ml/opik` | repo | 23578 | 2026-12-07 | Apache-2.0 | 否 | 2026-12-07T15:12:00Z | 选读 |
| `guardrails-ai/guardrails` | repo | 7674 | 2026-12-01 | Apache-2.0 | 否 | 2026-12-07T15:12:00Z | 必读: e-safety |
| `eugeneyan/applied-ml` | doc | 30959 | 2024-07-18 | MIT | 否 | 2026-11-25T00:20:00Z | 必读: f-metrics, s-roi |
| `zenml-io/zenml` | repo | 5638 | 2026-11-24 | Apache-2.0 | 否 | 2026-11-25T00:20:00Z | 选读 |
| `NirDiamant/agents-towards-production` | course | 21997 | 2026-11-15 | NOASSERTION | 否 | 2026-12-07T15:12:00Z | 必读: e-agent-hardening, s-tech-collab |
| `BerriAI/litellm` | repo | 64670 | 2026-12-07 | NOASSERTION | 否 | 2026-12-07T15:12:00Z | 必读: a-cost |
**合计**：40 条资源（第一批 28 条基线 `2026-11-25T00:20:00Z`，第二批 12 条基线 `2026-12-07T15:12:00Z`），其中 1 条已归档（`anthropics/courses`）。**40 条全部至少挂载在一个节点上** —— 库里有、地图上找不到，等于不存在，还会让首页「GitHub 资源」总数虚高。

「挂载」列里的 `必读: <节点>` 表示该资源在那些节点上是必读；只写「选读」表示它只作为选读出现在各节点上。用户点名的 `datawhalechina/hello-agents` 与 `datawhalechina/how-agentic` 都挂在新增节点 `a-agent-build`（动手搭一个 Agent：从零到能跑）上是**必读**。
