/**
 * 节点 → 能力项 的权属表（编辑决策，不是机器算出来的）。
 * 权重 1–3：3 = 这门课就是为这项能力存在的；1 = 只是沾边。
 * 一张节点可以挂多项能力（一个课上两件事是常态）；不挂就是与六项能力无关（现在没有这种节点）。
 * 改这张表要同步跑 `tests/db.test.mjs` 与验收 `layerDirection()` —— 两边都逐行对账「节点全集 == 有权的节点全集」。
 */
export const NODE_CAPS = Object.freeze({
  // 第 1 层 PM 基本功
  'f-role': [['product', 3], ['business', 1], ['domain', 1]],
  'f-user-research': [['product', 3]],
  'f-problem-framing': [['product', 3], ['business', 1]],
  'f-competitor': [['product', 2], ['business', 1]],
  'f-prioritization': [['product', 3]],
  'f-prd': [['product', 3]],
  'f-prototype': [['product', 2], ['tech', 1]],
  'f-metrics': [['product', 2], ['eval', 2], ['business', 1]],
  // 第 2 层 AI 与 LLM 认知
  'a-llm-intuition': [['tech', 3]],
  'a-context': [['tech', 2], ['eval', 1]],
  'a-glossary': [['tech', 1]],
  'a-prompt': [['tech', 3], ['eval', 1]],
  'a-embedding': [['tech', 2]],
  'a-rag': [['tech', 3], ['eval', 2]],
  'a-finetune': [['tech', 3]],
  'a-agent': [['tech', 3], ['product', 1]],
  'a-agent-build': [['tech', 3], ['eval', 1]],
  'a-multimodal': [['tech', 2]],
  'a-cost': [['tech', 2], ['business', 3]],
  'a-model-landscape': [['tech', 3], ['business', 2]],
  // 第 3 层 AI 产品设计
  'd-problem-to-capability': [['product', 3], ['tech', 2]],
  'd-nondeterminism': [['product', 3], ['eval', 2]],
  'd-ux-patterns': [['product', 3]],
  'd-trust': [['product', 3], ['ethics', 2]],
  'd-human-in-loop': [['product', 3], ['ethics', 2]],
  'd-data-flywheel': [['eval', 3], ['product', 2]],
  'd-prd-ai': [['product', 3], ['eval', 2]],
  'd-multi-agent': [['tech', 2], ['product', 2]],
  'd-case-study': [['product', 2], ['domain', 2]],
  // 第 4 层 评测与工程
  'e-why-eval': [['eval', 3]],
  'e-dataset': [['eval', 3], ['domain', 1]],
  'e-metrics': [['eval', 3], ['business', 1]],
  'e-llm-judge': [['eval', 3], ['tech', 2]],
  'e-practice': [['eval', 3]],
  'e-regression': [['eval', 3], ['product', 2]],
  'e-observability': [['eval', 3], ['tech', 2]],
  'e-safety': [['ethics', 3], ['eval', 2], ['tech', 1]],
  'e-a-b': [['eval', 2], ['business', 1]],
  'e-attribution': [['eval', 3], ['business', 1]],
  'e-harness': [['tech', 3], ['product', 2], ['eval', 1]],
  'e-agent-hardening': [['tech', 3], ['eval', 3], ['ethics', 2]],
  // 第 5 层 落地与商业化
  's-mvp-scope': [['product', 3], ['business', 2]],
  's-tech-collab': [['product', 2], ['tech', 2]],
  's-launch': [['product', 3], ['eval', 2], ['ethics', 1]],
  's-pricing': [['business', 3]],
  's-roi': [['business', 3]],
  's-portfolio': [['product', 2], ['business', 1]],
  's-interview': [['product', 1]],
});
