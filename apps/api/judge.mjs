/**
 * 「AI 判我漏了哪几条」。
 *
 * 用户 2026-12-13 拍板：「正常的顺序应该是，我输入答案，然后 AI 根据我的回答判断
 * 有什么是我没答到的点，然后展示正确答案。」此前是自己对着要点打勾 —— 那不算判读。
 *
 * 这个站零 npm 依赖、只连本机，所以模型只能是他自己填的一个 **OpenAI 兼容接口**。
 * 因此这个文件只做三件事：拼一个不许编的提示词、打一次 POST、把回包按「要点下标」
 * 校验干净。**不猜、不兜底、不把失败说成成功** —— 判不了就说判不了，页面退回自己勾。
 *
 * 三条硬规矩：
 *   1. 没有 Key 是正常状态（`unconfigured`），不是错误。功能降级，流程不断。
 *   2. 模型给的下标必须落在要点范围内，越界的直接丢掉；一条都不剩就当失败。
 *   3. 错误消息里**绝不带 Key** —— 它会原样显示在页面上，也会被贴进 issue。
 */
import { JUDGE_DEFAULTS, JUDGE_TIMEOUT_MS } from '../../packages/contracts/index.mjs';

/** 拼提示词。要点按下标编号给模型，回来的也必须是指标 —— 让它抄原文回来只会抄错。 */
function buildPrompt({ question, keyPoints, text }) {
  const numbered = keyPoints.map((p, i) => `${i}. ${p}`).join('\n');
  return [
    '你在批改一道开放题。学生的答案在下面，题目要求的要点也列出来了。',
    '请判断：学生的话里**实际说到**了哪几条要点。',
    '',
    '判断标准（严格照做）：',
    '- 说到意思就算，不要求用同样的词。说了「用户是谁」就算说到了「目标用户」。',
    '- 只是提到了词但没有给出实质内容，不算说到。',
    '- 宁可判「没说」，也不要为了让学生高兴而算他说了。漏掉的那几条才是他该带走的。',
    '',
    '只输出一个 JSON 对象，不要任何解释文字、不要代码块围栏：',
    '{"covered":[说到的要点下标],"note":"一句话点评，指出他缺的那部分具体缺在哪，40 字以内"}',
    '',
    `题目：${question}`,
    '',
    '要点：',
    numbered,
    '',
    `学生的答案：${text}`,
  ].join('\n');
}

/**
 * 从模型回包里抠出 JSON。
 *
 * 为什么不用 `JSON.parse` 一把梭：OpenAI 兼容接口五花八门，有的会包 ```json 围栏、
 * 有的会在前面加一句「好的，这是结果：」。这些都不该判成失败 —— 内容是对的，
 * 只是包装不同。但**抠不出来就是失败**，不许拿空数组当「全对」。
 */
function extractJson(raw) {
  const s = String(raw ?? '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch {
    return null;
  }
}

/** 下标清洗：只要范围内、不重复的整数，并按原顺序排。 */
function cleanIndices(list, total) {
  const out = new Set();
  for (const v of Array.isArray(list) ? list : []) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 0 && n < total) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * 判一次。
 *
 * 返回的 `state` 是页面唯一该分叉的依据：
 *   - `ok`           → 用 covered / missed 预勾，note 显示在要点上方
 *   - `unconfigured` → 页面说「还没填 Key」并给设置页链接，要点清单照旧自己勾
 *   - `failed`       → 页面说「模型没判成：<原因>」并退回自己勾
 * 后两种都**不阻断**保存与看答案 —— 外部服务挂了不该让人学不下去。
 */
export async function judgeAnswer({
  config,
  question,
  keyPoints,
  text,
  fetchImpl = globalThis.fetch,
  timeoutMs = JUDGE_TIMEOUT_MS,
} = {}) {
  const model = config?.model || JUDGE_DEFAULTS.model;
  if (!config?.apiKey) {
    return { state: 'unconfigured', covered: [], missed: [], note: '', model, error: null };
  }
  if (!Array.isArray(keyPoints) || keyPoints.length === 0) {
    return { state: 'failed', covered: [], missed: [], note: '', model, error: '这道题没有要点清单，没得判' };
  }
  const answer = String(text ?? '').trim();
  if (answer.length < 2) {
    // 一个字不写就让模型判「全漏」是浪费一次调用，也让「漏了什么」变成废话。
    // 阈值只要 2：写「不知道」也是有效信息，不该被当成没写。
    return { state: 'failed', covered: [], missed: [], note: '', model, error: '先写点什么再判 —— 空答案不用模型也知道全漏了' };
  }

  let res;
  try {
    res = await fetchImpl(`${config.baseUrl.replace(/\/+$/, '')}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [{ role: 'user', content: buildPrompt({ question, keyPoints, text: answer }) }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    // 超时、DNS 失败、连不上 —— 全归这一类。消息里绝不能出现 headers。
    const why = err?.name === 'TimeoutError' ? `超过 ${Math.round(timeoutMs / 1000)} 秒没回` : (err?.cause?.code ?? err?.message ?? '连不上');
    return { state: 'failed', covered: [], missed: [], note: '', model, error: `连不上模型：${why}` };
  }

  if (!res.ok) {
    // 401/403 是最常见的一类，单独说清楚 —— 「模型没判成」配上一句「Key 不对」才可行动。
    let body = '';
    try {
      body = (await res.text()).slice(0, 200);
    } catch {
      body = '';
    }
    const hint = res.status === 401 || res.status === 403 ? 'Key 不对或没权限' : `HTTP ${res.status}`;
    return { state: 'failed', covered: [], missed: [], note: '', model, error: `${hint}${body ? `（${body}）` : ''}` };
  }

  let payload;
  try {
    payload = await res.json();
  } catch {
    return { state: 'failed', covered: [], missed: [], note: '', model, error: '模型回的不是 JSON' };
  }
  const content = payload?.choices?.[0]?.message?.content ?? '';
  const parsed = extractJson(content);
  if (!parsed) {
    return {
      state: 'failed',
      covered: [],
      missed: [],
      note: '',
      model,
      error: `模型没说人话（回包前 60 字：${String(content).slice(0, 60)}）`,
    };
  }

  const covered = cleanIndices(parsed.covered, keyPoints.length);
  const missed = [...Array(keyPoints.length).keys()].filter((i) => !covered.includes(i));
  const note = String(parsed.note ?? '').slice(0, 120);
  return { state: 'ok', covered, missed, note, model, error: null };
}

/**
 * 「测一下通不通」用的最小请求。
 * 与 judgeAnswer 分开是因为它不该有判读的语义 —— 只是拿一个 token 换一句 ok。
 */
export async function pingModel({ config, fetchImpl = globalThis.fetch, timeoutMs = 15_000 } = {}) {
  if (!config?.apiKey) return { ok: false, error: '还没填 Key' };
  try {
    const res = await fetchImpl(`${config.baseUrl.replace(/\/+$/, '')}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model || JUDGE_DEFAULTS.model,
        max_tokens: 4,
        messages: [{ role: 'user', content: '回复 ok 两个字母即可。' }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      const hint = res.status === 401 || res.status === 403 ? 'Key 不对或没权限' : `HTTP ${res.status}`;
      return { ok: false, error: hint };
    }
    const payload = await res.json();
    const said = String(payload?.choices?.[0]?.message?.content ?? '').trim().slice(0, 20);
    return { ok: true, said };
  } catch (err) {
    const why = err?.name === 'TimeoutError' ? '超时' : (err?.cause?.code ?? err?.message ?? '连不上');
    return { ok: false, error: `连不上：${why}` };
  }
}
