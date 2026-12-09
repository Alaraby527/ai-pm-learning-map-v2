# 学习法选型与融合决策

日期：2026-12-09 ｜ 状态：**待用户确认融合范围**（确认后写进 `specs/ai-pm-learning-map/spec.md` 的 R7，再动代码）

## 0. 这次要解决什么

问题不是「资源太少」，是「资源在 GitHub 上、太长、还是英文，人读不下去」。
所以目标只有一句：**让每个节点在本站内就能学完、并交出一份产出物**。学习法是手段，不是卖点。

## 1. 硬约束（筛掉方法的标准）

| 约束 | 后果 |
|---|---|
| **用户看不懂英文** | 站内内容必须由我写中文；外链只能当「出处」，不能当「教材」。依赖读原文的方法（SQ3R 精读、Cornell 纸笔流程）降级或砍掉。 |
| 纯本地静态站、运行时零依赖、无账号 | 无云端同步、无推送、无社交；所有状态存本地 SQLite。 |
| 本期不接大模型 | 复述靠「合格复述必须含哪几点」的自评判据打勾；字段预留，模型以后插。 |
| 先做 L1+L2 共 19 个节点 | 先把「读得完、学得下去」验证成立，再铺其余 29 个。 |
| 已定 | 节点页 = 一节课（自测 + 三句话复述）；已学完的节点按间隔重复回到复习队列。 |

## 2. 候选表

证据强度按「实证研究支持（附作者年份）」与「流行但缺实证」分开写，不含糊。

| 方法 | 一句话原理 | 证据强度 | 在节点页里长什么样 | 实现成本 | 已知失败模式 |
|---|---|---|---|---|---|
| 主动回忆 | 提取一次胜过重读一次 | 强：Dunlosky 2013 high utility；Roediger & Karpicke 2006 | 学完先「合上内容答 3 题」，答案折叠 | `node_questions(node_id, q, a, key_points, level)` | 只出选择题→辨认冒充回忆 |
| 间隔重复 | 在快忘时复习，按遗忘概率排期 | 强：Dunlosky 2013；Cepeda 2008（1350 人，间隔≈保留期 10–30%） | 首页「今天该复习 N 个」+ 4 档评分按钮 | `review_card` + `review_log`（见 §5） | 固定 1/3/7/30 硬排→复习量虚高，很快弃用 |
| 费曼 / 自我解释 | 用自己的话讲一遍，卡壳处就是没懂处 | 强：Bisra 2018 meta，64 研究 d=0.55；Fiorella & Mayer 2015 d≈0.61。「费曼」这个名字本身无 RCT | 页末「三句话复述」+ 自评判据打勾 | `node_recap(node_id, text, checks_json, updated_at)` | 自评变成无脑勾满 |
| 交错练习 | 混着练，逼自己判断「该用哪招」 | 强：Rohrer & Taylor 2007（数学领域稳定） | 复习队列跨节点混排，不按层顺序出牌 | 仅队列排序 | 初学就交错→当场表现更差，易挫败 |
| 目标可视化 | 看见进度会加速冲刺（目标梯度效应） | 强：Kivetz 2006（真实场景实验）；但「学习效果」本身未证 | 层内进度条 +「本层还差 3 个节点」 | 由 `progress` 现算，零新字段 | 连续打卡/徽章→外部动机挤掉内部动机，断签即弃 |
| 刻意练习 | 只练刚够不着的薄弱点并即时纠错 | 中：Macnamara 2014 meta，88 研究仅解释成绩方差 14%（教育 5%） | 「错题本」：答错的题自动收进一个 tab 重练 | `review_log` 派生，无需新表 | 没有教练时退化成「多做题」 |
| 预先测试 | 先猜再学，猜错也提升后续记忆 | 中：Latimier 2019；Mera 2026 检验稳健性 | 未学节点也能点「先猜 1 题」，不记进度 | 复用 `node_questions` | 猜错给负反馈过重→劝退 |
| 双重编码 | 文字 + 图两条通道互指 | 强：Mayer & Anderson 1992（邻近呈现优于先后呈现） | 每节点一张「流程/对比」图；本期先用**文字表格**顶替，图后补 | 图要人画，前端只 `<img>` | 图与解释不同时出现，或图是装饰，收益归零 |
| Bloom 层级 | 题只到「记住」就学不会用 | 框架共识（非效应量） | 每道题标 `remember/understand/apply/analyze`，每节点至少 1 道 apply | `node_questions.level` | 标签通胀：全标 apply，实际还是背诵 |
| 项目式 / 产出导向 | 用交付物组织学习，知识挂真实问题 | 中：产出约束提高迁移，但强依赖反馈质量 | 节点页显示「你在为哪个产出学」（读 `layers.exit_artifact`） | 字段已有 | 产出没人验收 → 等于没做 |
| 20 小时学习法 | 拆子技能、练到够用 | **流行但缺实证**（Kaufman 畅销书；1 万小时原版亦被 Macnamara 2014 否定） | 只借「每节点一个小产出」，不引话术 | ≈0 | 把 20 小时当承诺→学完仍不会用 |
| 康奈尔笔记 | 版面强制分区，逼出自我提问 | 弱：多为小样本准实验 | 复述框做成「左线索 / 右总结」两栏 | 纯 CSS | 有版面没复习动作，仍是一次性消耗 |
| SQ3R | 浏览—提问—精读—复述—复习 | 弱：多为二语阅读小样本，缺高质量 meta | **只取「读前 1 问 / 读后 1 答」** | 纯文案 | 五步全搬进 15 分钟节点，仪式感拖垮完成率 |
| 即时 vs 延时反馈 | 反馈时机各有优势 | 2026 新 meta（Kandemir 等，Educational Psychology Review 38:13） | 自测即时判对错；复述打勾延到当天结束回看 | 零成本 | 只看分数不看「错在哪」→同错反复 |

## 3. 融合决策

**进（5 个，构成主线）**
1. **主动回忆 + 间隔重复并成一台机器**——自测题同时是复习入口：答对才延长间隔，答错当天回炉。用户只面对一个队列，不用自己决定「今天学什么/复不复习」。
2. **自我解释 + 三句话复述（自评判据）**——把「读完了」改成「说得出」，这是转行者最大的假进度。
3. **交错混排队列**——复习不按层顺序出牌。
4. **目标可视化**——层内进度条，**不做**打卡、不做徽章。
5. **产出导向**——每个节点挂一个具体小产出，节点页显示它服务于哪一层的出口作品。

**进一半（4 个，只取其中一刀）**
6. 预先测试 → 只留「先猜 1 题」，不记进度、不给负反馈。
7. 刻意练习 → 只留「错题本」tab，不做教练式追问。
8. Bloom → 只用作题目 level 标签 + 每节点至少一道 apply，不做能力矩阵。
9. 双重编码 → 本期用文字对比表顶替图，图留到内容稳定后再画。

**不进（3 个）**
10. **完整 FSRS**：需要 21 个权重 + 稳定性/难度/可提取度三态，还得靠真实评分历史拟合；几百条日志拟合不出可信参数。等 `review_log` 攒到约 200 条再评估。
11. **连续打卡 / 徽章 / 排行榜**：本地单用户没有社交分母；打卡把「每天必须开站」变成压力源，与「节点 15 分钟可中断」冲突。
12. **20 小时速成话术 + 纯记忆型题库**：前者无实证会抬高预期，后者只练 Bloom 的「记住」层，与「会用」相反。

## 4. 节点页结构定稿（七段 + 两个交互）

```
① 为什么学这个（1 段，说清它在真实工作里对应什么活儿）
② 核心概念（3–5 条，中文，本站内读完 —— 这是「不用去 GitHub」的实质）
③ 精选要点与出处（我写的中文要点 + 标注来源仓库；英文原文只给「看哪几节」）
④ 动手任务（30–60 分钟，可验收，写明交付什么）
⑤ 产出物模板（可填写、可存下来）
⑥ 自测题（3–5 题，至少 1 道 apply，答案折叠 → 答完进复习队列）
⑦ 三句话复述（文本框 + 自评判据打勾）
--- 页脚：深入阅读（外链只放这里，标语言，写清「看哪几节、不必读完」）
```

两个交互：**「先猜 1 题」**（第 0 段，未学也可点）、**「今天该复习」**（首页入口）。

## 5. 数据设计（新增 4 张表，需同步写进 AGENTS.md）

```sql
CREATE TABLE node_questions (            -- 自测题，也是复习卡的内容
  id INTEGER PRIMARY KEY,
  node_id TEXT NOT NULL REFERENCES nodes(id),
  q TEXT NOT NULL, a TEXT NOT NULL,
  key_points TEXT,                       -- JSON 数组：合格复述必须含哪几点
  level TEXT NOT NULL DEFAULT 'remember',-- remember|understand|apply|analyze
  ordinal INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE node_recap (                -- 三句话复述
  node_id TEXT PRIMARY KEY REFERENCES nodes(id),
  text TEXT NOT NULL, checks_json TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE review_card (               -- 每节点一张卡，调度状态
  node_id TEXT PRIMARY KEY REFERENCES nodes(id),
  state TEXT NOT NULL DEFAULT 'new',     -- new|learning|review|relearning
  ease REAL NOT NULL DEFAULT 2.5,        -- 2.3–2.8
  interval_days INTEGER NOT NULL DEFAULT 0,
  due_at TEXT NOT NULL,                  -- ISO8601 UTC，出队只比这个
  lapses INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  last_grade INTEGER, updated_at TEXT NOT NULL
);
CREATE INDEX idx_due ON review_card(due_at);
CREATE TABLE review_log (                -- 错题本与将来升级 FSRS 的原始日志
  id INTEGER PRIMARY KEY, node_id TEXT NOT NULL, grade INTEGER NOT NULL,
  state_before TEXT, interval_before INTEGER, at TEXT NOT NULL
);
```

**语言字段的卡点**：`resources` 表按 AGENTS.md 锁死列名，没有 `lang`。候选方案见 §8 问题 3。
**课程内容本身**（§4 的 ①–⑤⑦）要入库，同样需要新表（如 `node_lessons(node_id, why, concepts_json, digest_json, task, template)`）——具体字段等 §8 问题 1 定了一起加。

## 6. 最小可行调度（MVP）

```
今天该复习：SELECT * FROM review_card WHERE due_at <= :today ORDER BY due_at LIMIT 20;

答对(g>=2)： interval = (state=='new' || interval_days<1) ? 1
                      : ROUND(interval_days * ease * (g==3 ? 1.3 : 1.0))
            ease = MIN(2.8, ease + (g==3 ? 0.15 : 0))
            interval = MIN(interval, 180)；due_at = today + interval 天
答错(g<=1)： interval_days = 0；reps++；lapses++；state='relearning'
            ease = MAX(1.3, ease - 0.2)；due_at = 今天 23:59（当天再练一次）
```

与 FSRS 的差距：① 不能按「想记多久」调保留率；② 间隔只单调变长，答错才清零，长期偏保守、复习量高于同保留率的 FSRS；③ 不修正提前/延后复习对记忆状态的影响。
够不够用：**够用**。对 48 个节点、目标是「能用」而不是「背单词」的转行者，它的价值是**消灭决策**并把答错的节点捞回来，不是逼近最优保留率。

## 7. 不做的清单（连同理由，防止以后反复讨论）

| 不做 | 为什么 |
|---|---|
| 打卡 / 徽章 / 排行榜 | 无社交分母；把学习变成断签焦虑 |
| 完整 FSRS | 参数拟合需要几百条以上日志，现在会过拟合 |
| AI 判分复述（本期） | 要接模型 = 破「运行时零依赖」，用户已定本期打勾自评 |
| 依赖英文原文的方法 | 用户看不懂英文；外链只做出处 |
| 装饰性插画配图 | 与解释不同时出现则收益归零；本期用文字对比表 |

## 8. 待用户决定（三件）

1. **融合范围**：按 §3「进 5 / 进一半 4 / 不进 3」全做；还是先砍到最小（只做自测 + 复述 + 间隔重复）；还是把「进一半」的四个也全部做实（含画图）。
2. **调度算法**：用 §6 的 ease 版 MVP；还是先用最简单的固定 1/3/7/30 表（更省事但复习量虚高）；还是直接上 FSRS。
3. **语言标记**：`resources.title` 前缀 `【中文】/【英文】`（不改契约，可筛可排）；还是新增 `lang` 列（要改 AGENTS.md + 迁移）；还是不标（只在节点页文案里说明，查不了）。
