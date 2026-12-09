# 待做（下一增量）

`tasks.md` 只记「当前这一增量要交付什么」，做完就提交。这里放已经想清楚、但还没排进增量的事。

- T63 前置自测（参照 placement 机制，题面自写）：2 张表 + `placement.html` + 2 接口 + 12 题（每层 2–3 题）→ 给出「从哪层开始、跳过哪些节点」
- T64 情境题（参照 practice 机制）：1 张表 + 15 道三档反馈题，专考「会不会判断」而不是「记不记得」
- T65 术语表页：把 20 份课里的术语收成一页跨节点速查
- T67 让 `scripts/import-wiki.mjs` 的源文件路径可传入（现在写死 `.run/ref-aipm-map/data/vendor/wiki.json`），并决定是否把 `wiki.json`（1.5MB、CC BY-NC-SA 4.0）随仓库提交 —— 否则别人克隆下来无法重建这 197 篇原文
- T68 12 周推进表：`buildWeeks()` + `/api/plan/weeks` + 首页一张周表，与复习队列分区显示
