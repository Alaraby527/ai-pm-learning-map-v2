# 融合台账：外部来源 → 地图里的哪一处

这张表回答两个问题：地图上的内容**从哪来**，以及**来源更新了要怎么跟着改**。
每条来源都要写清「怎么核实的」，因为 `AGENTS.md` 禁止手写编造 `full_name` / `stars` / `pushed_at`。

## 2026-12-08 · 吴恩达《Agent Harness Engineering》短课（Datawhale 文章）

- 来源：Datawhale 公众号文章《吴恩达开新课了！1小时上手 Agent Harness！》2026-12-08 23:53
  `https://mp.weixin.qq.com/s/3T2sQfTkMHJ1CLD3XAZupA`
- **抓取方式**：微信对非浏览器环境返回「环境异常」验证页（`web_fetch` 拿到的是验证页，不是正文）。
  改用本机无头 Edge + 移动端 UA 渲染后 `--dump-dom`，再抽 `#js_content` 文本。脚本：`.run/wx-extract.mjs`，
  原始 DOM 落在 `.run/wx.html`（5.3 MB，含正文 4 万字）。
- 课程本体：`https://www.deeplearning.ai/courses/agent-harness-engineering`，63 分钟，入门级，5 节视频（42 分钟）
  + 1 节代码实操 + 1 节评分测验 + 1 篇可选术语表；课尾有 Practice Build（AI 导师 Guide + Coding Agent 分屏，
  可点 Hint、可点 Check my work 让「AI 吴恩达」验收）。
- 课程内核 = **Agent Harness**（包在大模型外面那层控制代码）三个模块：主循环与工具调用 / 代码级护栏 /
  偏好记忆与上下文压缩；底座是 MIT 开源的 OpenWorker Harness SDK，云端模型与 Ollama、vLLM 本地模型都能接。
- 融合动作：

| 动作 | 落到哪里 |
| --- | --- |
| 新增资源 `andrewyng/openworker`（22071★ / MIT / pushed 2026-12-07T05:23:34Z） | `apps/api/seed/resources.mjs` |
| 新增资源 `shareAI-lab/learn-claude-code`（81444★ / MIT / pushed 2026-11-15T13:41:46Z） | 同上（搜索发现，与课程主题同路：从零实现 nano harness） |
| 新增节点 `e-harness`（L4 / 90 分钟 / core / advanced） | `apps/api/seed/nodes.mjs`；依赖 `a-agent-build`，解锁 `e-agent-hardening` |
| 追加资源 `bytedance/deer-flow`（86260★ / MIT / pushed 2026-12-08T14:06:59Z） | `apps/api/seed/resources.mjs`；挂 `e-harness`(optional) 与 `e-agent-hardening`(optional) |
| 追加资源 `rohitg00/ai-engineering-from-scratch`（82256★ / MIT / pushed 2026-12-08T10:31:44Z） | 同上，挂 `e-agent-hardening`(optional)；它是 `fancyboi999/...-zh` 的英文原版 |
| 三个模块写进节点摘要（护栏三件套、记忆与上下文压缩） | 同上 |
| 课程地址写进节点摘要 | 课程不是 GitHub 仓库，不进 `resources`（否则它的 `stars` / `pushed_at` 无从核实，会破坏硬规则） |

- 元数据核实方式：`curl -s https://api.github.com/repos/<full_name>` 逐条取，脚本 `.run/gh-probe.mjs`。
  核实时的配额：core 57/60（无 Token，未认证速率限制，符合 spec R3.6）。
- 复跑结果：`node --test` 81/81；三层验收 22/22（nodes=47 / resources=42 / node_deps=68 / node_resources=84）；
  记录见 `docs/evidence/acceptance.txt`，截图 `docs/evidence/ui6-home.png`。

## 2026-12-08 · AIPM-Wiki（用户自己的仓库）

- 来源：`archlizheng/AIPM-Wiki`（593→595★，CC BY-NC-SA 4.0，署名 破壁BreakingWall），276 个文件、约 120 篇 Markdown。
- 融合动作与未做的事见 `docs/aipm-wiki-synthesis.md`（有完整的六板块实测表与对齐表）。

## 维护规则（写给下一个人）

1. 看到新来源，先做「能不能核实」判断：是 GitHub 仓库就走 API，不是就写进节点摘要或本文档，**不要塞进 resources**。
2. 来源是仓库 → 加进 `resources.mjs` 并挂到对应节点；来源是文章/课程 → 在这里登记 + 在节点摘要里留一句。
3. 每次融合后必须删库重建（`seed` 是非空即跳过），然后跑 `node --test` 与 `node scripts/verify-acceptance.mjs`。
