/** 五层能力模型。文案是产品判断，不是数据，改动需同步更新 plan.md。 */
export const LAYERS = [
  {
    id: 'foundation',
    title: 'PM 基本功',
    ordinal: 1,
    entry_criteria: '无门槛：愿意从真实用户的问题出发，而不是从功能出发。',
    exit_artifact: '一份能和工程师对齐、能拆成任务的需求文档。',
  },
  {
    id: 'ai-basics',
    title: 'AI 与 LLM 认知',
    ordinal: 2,
    entry_criteria: '能说清一个需求要解决谁的什么问题。',
    exit_artifact: '一份把业务问题翻译成模型能力边界的技术选型说明。',
  },
  {
    id: 'ai-design',
    title: 'AI 产品设计',
    ordinal: 3,
    entry_criteria: '知道模型能做什么、不能做什么，以及大概多少钱。',
    exit_artifact: '一个带失败兜底与人在回路设计的 AI 功能 PRD。',
  },
  {
    id: 'eval-engineering',
    title: '评测与工程',
    ordinal: 4,
    entry_criteria: '已经有一个能跑起来、哪怕很粗糙的原型。',
    exit_artifact: '一套可复现的评测集、明确的通过线，和一份版本对比记录。',
  },
  {
    id: 'shipping',
    title: '落地与商业化',
    ordinal: 5,
    entry_criteria: '能用数字证明这个功能确实变好了。',
    exit_artifact: '一份含成本结构、风险清单、灰度与回滚策略的上线方案，以及一次完整的向上汇报。',
  },
];
