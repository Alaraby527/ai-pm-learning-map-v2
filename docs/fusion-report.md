# 融合报告：你的另一版学习地图 vs 这一版

对照对象：`Alaraby527/ai-pm-learning-map`（公有，pushed 2026-12-09，807 KB，32 文件，本地副本 `.run/ref-aipm-map/`）。
参考的还有 `Alaraby527/aipm-learning-assistant`（React+TS，197 篇知识地图的来源）。
本版：`data/app.db` + `apps/api` + `apps/web`，48 节点 / 44 资源 / 20 份课。

## 一句话结论

那一版把**「地图投影成多种产物 + 诊断起点 + 情境题 + 题库」**做全了，但内容多半来源不明或禁商用；这一版把**「内容可核对、资源不过时、学习闭环可写回」**做全了。**值得搬的是机制（诊断、情境题、导出、术语卡），不值得搬的是它的全文内容与固定 12 周计划。**

## 它是什么形态

数据驱动的**构建期生成器**：唯一真相源 `data/curriculum.json`（6 键：`meta/sources/stages/crossCutting/routes/resources`，6 关 / 31 模块 / 5 专题 / 3 路线 / 182 资源），`build/build.mjs:11-18` 投影出 9 种产物（HTML / MD / CSV / JSONL / Mermaid / OPML / XLSX），`build/build_library.mjs:553` 出 6 个专题页 + 212 篇文档页，`build/server.mjs` 在 8787 起只读 API，`cli/cli.mjs` 17 个命令记进度。
我们则是**运行期**：SQLite + 读写 API + 原生页面，改内容不用重新构建。

## 它有、我们没有（按对你的价值排序）

| # | 缺的东西 | 它在哪里 | 搬过来的代价 |
|---|---|---|---|
| 1 | **前置水平自测 → 决定从哪层开始**（12 题 / 5 维 / 85 分跳关、60 分轻过、40 分完整学） | `data/placement.json` + `build/progress.mjs scorePlacement` | 中：2 张新表 + 1 页 + 2 接口；**题面要按我们 48 节点自写** |
| 2 | **情境题（判断迁移，三档反馈 good/ok/bad）** | `data/practice.json` 15 题；`build_library.mjs` 渲染 | 中：1 张新表 + 15 道题 |
| 3 | **导出产物**（MD / CSV / JSONL / Mermaid / OPML / XLSX） | `build/build.mjs:11-18` | **已完成**，见下节 |
| 4 | **术语速查卡 + 知识树** | `data/vendor/knowledge.json` 10 卡 + 5 树 | 低：我们已有 `a-glossary` 节点，可把它的概念抽成「术语表」页 |
| 5 | **能力自评**（5 维 + 3 级 LLM 量表 + 作品集清单 7 项） | `data/vendor/self-assessment.json` | 低—中：量表可参照，题面要重写 |
| 6 | **面试题库**（20 题带答案 + 7 条原则） | `data/vendor/interview.json` | 低（是你自己的仓库）；**注意它 README 写「18 篇面经」，实测只有 1 条** |
| 7 | 12 周带日期的计划 + 6 个产出物 | `data/vendor/study-plan.json` 84 任务 | 语义与我们的复习队列冲突，见「决策」 |
| 8 | 关卡解锁（四种粒度联动的进度） | `build/progress.mjs:391 computeUnlock` | 低—中：我们有 `node_deps`，但没有「解锁」概念 |
| 9 | 徽章 10 个 / 费曼练习 | `data/vendor/badges.json` | **不搬**：`AGENTS.md` 学习法硬规则已判「不做打卡/徽章/排行榜」 |
| 10 | CLI + 只读 API | `cli/cli.mjs`、`build/server.mjs` | 低：我们已有 API，缺口主要是命令行入口 |

## 我们有、它没有（不要重复搬）

- GitHub 实时元数据（`stars / pushed_at / license / archived / stale`）+ 候选池发现流；它只有 `verified:true / checkStatus:200`。
- 真前置依赖图 `node_deps`（70 条）；它是 `unlock.requires` 串成的线性链。
- 可写回的 API 与 SQLite；它是构建期静态投影，改一条要重跑 build。
- ease 版间隔重复（答错当天 23:59 回炉）+ 复述自评落库；它的 `progress.mjs` 只算完成度，SRS 在前端 localStorage（Leitner `INT=[1,2,4,7,15,30], NEWCAP=5`）。
- 节点页「老师」正文规范（每概念 150–220 字三段式）+ 动手任务的产出物模板。

## 许可判定（这一节决定了什么能搬）

| 内容 | 来源 | 许可 | 判定 |
|---|---|---|---|
| `wiki.json` 197 篇全文（73.2 万字） | `archlizheng/AIPM-Wiki`（经 `aipm-learning-assistant` 内置） | **CC BY-NC-SA 4.0** | ⚠️ 禁商用 + 必须相同方式共享 + 二次转载。与我们「资源只放可免费商用的」硬规则冲突 |
| `notes.json` 15 篇 | `Alaraby527/ai-pm-methodology-notes` | 未声明 | ⚠️ 你自己的仓库，个人用可以；对外发布要说清 |
| `interview.json` / `study-plan.json` / `self-assessment.json` / `knowledge.json` | `aipm-learning-assistant` | 未声明（三个连 URL 都没有） | 同上 |
| `placement.json` / `practice.json` / `badges.json` / `content/modules.json` | 该仓库原创（`package.json` MIT） | MIT | ✅ 但**机制可以搬，题面建议重写**（题目要贴合我们 48 节点才准） |

来源链由 `data/vendor/*.json` 的 `meta` 字段自证，`build/import_vendor.mjs` 显示它们是本地 `vendor/` 两个仓库的导入产物。

## 已完成的融合

**导出产物**（对应上表 #3）：新增 `scripts/export.mjs`，从 `data/app.db` 生成 `docs/exports/`：
- `learning-map.md`（32 KB）：给人和 AI 看的那一份，每节点带原链接 + star + 最近推送 + 「可能过时」标记。
- `curriculum.json`（55 KB）：机器可读整图，含 `hasLesson`、`prereqs`、每节点的资源与实时元数据。
- `resources.csv`（9.4 KB）：一行一个仓库，含 `used_in`（被挂在哪几个节点、必读还是选读）。
- `map.mmd`（129 行）：Mermaid 依赖图，层做子图，没写课的节点在标签里标出来。

它与本版的关系：**同一份真相源的投影**，不改数据库、不引入第二份地图数据，跑一次 `node scripts/export.mjs` 随时重生成。

## 建议的下一步（等你点头）

1. **前置自测（上表 #1）** —— 最高价值：48 个节点你不知道该从哪切入，12 道题能直接给你「从 L2 开始、跳过 L1 的 5 个节点」这种具体结论。题面我按我们的节点重写，不抄它的。
2. **情境题（上表 #2）** —— 「记住」和「会判断」是两件事；情境题专门考后者，我们现在的自测题还偏前者。
3. **术语表页（上表 #4）** —— 把 20 份课里出现过的术语收成一页速查，能跨节点用。

## 明确不搬

- `wiki.json` 全文入库：许可冲突 + 73 万字会撑爆单文件 SQLite。**只保留现有「节点 → 精确章节」的指路**（20 份课的「深入阅读」已写到具体文件路径）。
- 12 周固定计划：与我们「答错当天回炉、跨节点混排」的队列是两个语义，同时存在会让人不知道该听谁。
- 徽章 / 排行榜 / 打卡。
- 整套 `build.mjs` 生成器：它是构建期静态投影，我们是运行期 SQLite + API，两套模型互斥。
