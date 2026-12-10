/**
 * 前后端唯一的共享契约。
 * 前端与后端都只从这里取枚举与校验函数，禁止各自硬编码字符串。
 */

export const LAYER_IDS = Object.freeze([
  'foundation',
  'ai-basics',
  'ai-design',
  'eval-engineering',
  'shipping',
]);

export const DEPTHS = Object.freeze(['core', 'optional']);
export const TRACKS = Object.freeze(['beginner', 'advanced', 'career']);
export const KINDS = Object.freeze(['repo', 'course', 'doc']);
export const ROLES = Object.freeze(['required', 'optional']);
export const VERDICTS = Object.freeze(['accepted', 'rejected', 'pending']);
export const SYNC_KINDS = Object.freeze(['metadata', 'discovery']);
export const STATUSES = Object.freeze(['todo', 'doing', 'done']);
export const QUESTION_LEVELS = Object.freeze(['remember', 'understand', 'apply', 'analyze']);
export const REVIEW_STATES = Object.freeze(['new', 'learning', 'review', 'relearning']);
export const REVIEW_GRADES = Object.freeze([0, 1, 2, 3]);

/** 每个视图最多覆盖到第几层。前端切换视图与后端生成计划共用这一份。 */
export const TRACK_MAX_ORDINAL = Object.freeze({
  beginner: 2,
  advanced: 4,
  career: 5,
});

export const TRACK_LABELS = Object.freeze({
  beginner: '入门视图',
  advanced: '进阶视图',
  career: '面试与晋升',
});

/** 该视图「前一档」覆盖到第几层；0 表示这是最小的一档。界面用它算出「这一档新加了几个节点」。 */
export const TRACK_PREV_MAX_ORDINAL = Object.freeze({
  beginner: 0,
  advanced: TRACK_MAX_ORDINAL.beginner,
  career: TRACK_MAX_ORDINAL.advanced,
});

/**
 * 三个视图是**套娃**，不是三选一：`advanced` 含 `beginner` 的全部节点，`career` 又含 `advanced` 的全部节点。
 * 界面必须把这件事写出来。用户切到「面试与晋升」却看见「AI 产品经理到底在做什么」时，第一反应是分类错了；
 * 实际是他选了范围最大的一档 —— 而页面从没说过这是范围而不是阶段，这是页面的失职，不是内容的问题。
 */
export const TRACK_SCOPE = Object.freeze({
  beginner: Object.freeze({
    button: '入门',
    span: '前 2 层',
    note: '只覆盖「PM 基本功 + AI 与 LLM 认知」两层。目标不是懂原理，是能听懂工程师在说什么。',
  }),
  advanced: Object.freeze({
    button: '进阶',
    span: '前 4 层',
    note: '在入门两层之上加「AI 产品设计 + 评测与工程」。这一档决定你能不能把 demo 变成能上线的东西。',
  }),
  career: Object.freeze({
    button: '面试与晋升',
    span: '全 5 层',
    note: '五层齐全，另加「落地与商业化」里的面试题库、作品集与 ROI 论证。面试前用这一档通盘复习。',
  }),
});

export const STATUS_LABELS = Object.freeze({
  todo: '未开始',
  doing: '进行中',
  done: '已完成',
});

export const VERDICT_LABELS = Object.freeze({
  accepted: '建议收录',
  pending: '待观察',
  rejected: '不建议',
});

export const QUESTION_LEVEL_LABELS = Object.freeze({
  remember: '记忆',
  understand: '理解',
  apply: '应用',
  analyze: '分析',
});

/** 复习打分。0/1 算答错，2/3 算答对（调度规则见 AGENTS.md「学习法」）。 */
export const GRADE_LABELS = Object.freeze({
  0: '忘了',
  1: '很难',
  2: '记得',
  3: '简单',
});

export const REVIEW_STATE_LABELS = Object.freeze({
  new: '新节点',
  learning: '学习中',
  review: '复习中',
  relearning: '回炉',
});

/** 超过这个天数没有推送，且未归档，视为「可能过时」。 */
export const STALE_AFTER_DAYS = 365;

export function isLayerId(v) {
  return LAYER_IDS.includes(v);
}
export function isDepth(v) {
  return DEPTHS.includes(v);
}
export function isTrack(v) {
  return TRACKS.includes(v);
}
export function isKind(v) {
  return KINDS.includes(v);
}
export function isVerdict(v) {
  return VERDICTS.includes(v);
}
export function isStatus(v) {
  return STATUSES.includes(v);
}

/** 抛出可读错误，调用方不需要自己拼字符串。 */
export function assertEnum(name, value, allowed) {
  if (!allowed.includes(value)) {
    throw new Error(`字段 ${name} 的取值 "${value}" 不合法，允许：${allowed.join(' / ')}`);
  }
  return value;
}

/**
 * 过时判定。archived 优先；pushed_at 为空表示未知，不判定为过时（不能把未知当过期）。
 */
export function isStale({ archived, pushed_at }, now = new Date()) {
  if (archived) return true;
  if (!pushed_at) return false;
  const t = Date.parse(pushed_at);
  if (Number.isNaN(t)) return false;
  const days = (now.getTime() - t) / 86400000;
  return days > STALE_AFTER_DAYS;
}

/** 每日容量（分钟）。1.5 小时 = 90 分钟。 */
export function capacityMinutes(hours) {
  const h = Number(hours);
  if (!Number.isFinite(h) || h <= 0) throw new Error(`每日时长必须是正数，收到 "${hours}"`);
  if (h > 12) throw new Error(`每日时长不能超过 12 小时，收到 "${hours}"`);
  return Math.round(h * 60);
}

/**
 * 契约自检：给一条 map 响应做结构校验。
 * 返回错误数组，空数组代表通过。前后端都可调用。
 */
export function validateMapPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object') return ['响应不是对象'];
  if (!Array.isArray(payload.layers)) errors.push('layers 必须是数组');
  if (!payload.stats || typeof payload.stats !== 'object') errors.push('stats 缺失');

  if (Array.isArray(payload.layers)) {
    payload.layers.forEach((layer, i) => {
      if (!isLayerId(layer?.id)) errors.push(`layers[${i}].id 非法：${layer?.id}`);
      if (typeof layer?.ordinal !== 'number') errors.push(`layers[${i}].ordinal 必须是数字`);
      if (!Array.isArray(layer?.nodes)) errors.push(`layers[${i}].nodes 必须是数组`);
      (layer?.nodes ?? []).forEach((node, j) => {
        if (typeof node?.id !== 'string' || !node.id) errors.push(`layers[${i}].nodes[${j}].id 缺失`);
        if (!isDepth(node?.depth)) errors.push(`节点 ${node?.id} 的 depth 非法：${node?.depth}`);
        if (!isTrack(node?.track)) errors.push(`节点 ${node?.id} 的 track 非法：${node?.track}`);
        if (!(node?.est_minutes > 0)) errors.push(`节点 ${node?.id} 的 est_minutes 必须为正`);
        if (!isStatus(node?.status)) errors.push(`节点 ${node?.id} 的 status 非法：${node?.status}`);
      });
    });
  }
  return errors;
}

/** 给计划响应做结构校验，重点抓「前提出现在后面」这类顺序错误。 */
export function validatePlanPayload(payload) {
  const errors = [];
  if (!Array.isArray(payload?.days)) return ['days 必须是数组'];
  const seen = new Set();
  payload.days.forEach((day, i) => {
    if (day.day !== i + 1) errors.push(`第 ${i} 个元素的天数编号应为 ${i + 1}，实际 ${day.day}`);
    if (!(day.totalMinutes <= payload.capacity)) {
      const only = day.nodes?.length === 1;
      if (!only) errors.push(`第 ${day.day} 天超容量：${day.totalMinutes} > ${payload.capacity}`);
    }
    for (const n of day.nodes ?? []) {
      for (const p of n.prereqs ?? []) {
        if (!seen.has(p)) {
          errors.push(`第 ${day.day} 天的 ${n.id} 前置 ${p} 未在此之前完成`);
        }
      }
      seen.add(n.id);
    }
  });
  return errors;
}

/**
 * 给「12 周推进表」做结构校验。
 * 重点和 validatePlanPayload 一样抓顺序错误，另外多抓一件：同一周里不能重复出现同一个节点
 * （重复出现会让「本周 N 个节点」和实际学习量对不上）。
 */
export function validateWeeksPayload(payload) {
  const errors = [];
  if (!Array.isArray(payload?.weeks)) return ['weeks 必须是数组'];
  if (!(payload.capacityPerWeek > 0)) errors.push('capacityPerWeek 必须为正');
  if (!(payload.daysPerWeek >= 1 && payload.daysPerWeek <= 7)) errors.push(`daysPerWeek 非法：${payload.daysPerWeek}`);

  const seen = new Set();
  payload.weeks.forEach((w, i) => {
    if (w.week !== i + 1) errors.push(`第 ${i} 个元素的周次应为 ${i + 1}，实际 ${w.week}`);
    if (!(w.totalMinutes <= payload.capacityPerWeek)) {
      // 唯一合法的超容量理由：这一周里本来就有节点单个体量超过「一天」的容量。
      // 按天分装的规则是「装不下且当天已空 → 独占一天」，所以那种天只有一个节点，周被它顶破是必然的。
      const only = w.nodes?.length === 1;
      const hasOversizedNode = (w.nodes ?? []).some((n) => n.est_minutes > payload.capacityPerDay);
      if (!only && !hasOversizedNode) errors.push(`第 ${w.week} 周超容量：${w.totalMinutes} > ${payload.capacityPerWeek}`);
    }
    const local = new Set();
    for (const n of w.nodes ?? []) {
      if (local.has(n.id)) errors.push(`第 ${w.week} 周重复出现节点 ${n.id}`);
      local.add(n.id);
      if (seen.has(n.id)) errors.push(`节点 ${n.id} 在第 ${w.week} 周重复出现（前面已经排过）`);
      if (!(n.est_minutes > 0)) errors.push(`节点 ${n.id} 的 est_minutes 必须为正`);
      seen.add(n.id);
    }
    const sum = (w.nodes ?? []).reduce((s, n) => s + n.est_minutes, 0);
    if (sum !== w.totalMinutes) errors.push(`第 ${w.week} 周的 totalMinutes ${w.totalMinutes} 与节点之和 ${sum} 不符`);
  });

  if (payload.totalWeeks !== payload.weeks.length) {
    errors.push(`totalWeeks ${payload.totalWeeks} 与 weeks 长度 ${payload.weeks.length} 不符`);
  }
  if (seen.size !== payload.nodeCount) {
    errors.push(`排进周表的节点数 ${seen.size} 与 nodeCount ${payload.nodeCount} 不符`);
  }
  return errors;
}
