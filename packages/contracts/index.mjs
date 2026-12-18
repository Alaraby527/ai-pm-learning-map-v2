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

/**
 * 候选池的「用法」——这条仓库该怎么用，而不是它有多好。
 *
 * 2026-12-13 用户指出候选池「全部是英文名，我没法判断这个是干嘛的、对我有什么意义」。
 * 得分 0.998 和 0.997 的差别对他毫无意义，「跟着学」和「当索引查」的差别才是决定性的。
 * 注意：这跟上面的 `ROLES`（节点资源的 required/optional）是两件事，别混。
 */
export const CANDIDATE_USES = Object.freeze(['learn', 'tool', 'ref', 'skip']);

export const CANDIDATE_USE_LABELS = Object.freeze({
  learn: '跟着学',
  tool: '当工具用',
  ref: '当索引查',
  skip: '跟你无关',
});

export function isCandidateUse(v) {
  return CANDIDATE_USES.includes(v);
}

/**
 * 视图 = 界面上那排按钮。前三个与 `nodes.track` 一一对应，**互不相交**；
 * `all` 是「全图」，不是节点属性，所以它不在 TRACKS 里。
 *
 * 2026-12-10 用户两次指出「内容有重叠」后改成这样。原先三档按层序号做成嵌套
 * （进阶含入门的全部，面试与晋升又含进阶的全部），于是切到「面试与晋升」还能看见
 * 「AI 产品经理到底在做什么」。改成互斥：一档就是这一档该学的，一个字都不重复。
 */
export const VIEWS = Object.freeze(['beginner', 'advanced', 'career', 'all']);

/** 每个视图覆盖第几层，含两端。三档互不相交，`all` 是并集。 */
export const VIEW_LAYER_RANGE = Object.freeze({
  beginner: Object.freeze([1, 2]),
  advanced: Object.freeze([3, 4]),
  career: Object.freeze([5, 5]),
  all: Object.freeze([1, 5]),
});

/** 打开首页落在哪一档。全图，因为它是唯一一个不藏东西的视图。 */
export const VIEW_DEFAULT = 'all';

export const TRACK_LABELS = Object.freeze({
  beginner: '入门视图',
  advanced: '进阶视图',
  career: '面试与晋升',
});

/**
 * 每个按钮长什么样、覆盖到哪几层、点进去会看到什么。
 * 按钮文字由 `tests/contracts.test.mjs` 钉住两个 html，改了这里不改页面会红。
 */
export const VIEW_SCOPE = Object.freeze({
  beginner: Object.freeze({
    button: '入门',
    span: '第 1–2 层',
    note: 'PM 基本功 + AI 与 LLM 认知。目标不是懂原理，是能听懂工程师在说什么。',
  }),
  advanced: Object.freeze({
    button: '进阶',
    span: '第 3–4 层',
    note: 'AI 产品设计 + 评测与工程。这一档决定你能不能把 demo 变成能上线的东西。',
  }),
  career: Object.freeze({
    button: '面试与晋升',
    span: '第 5 层',
    note: '落地与商业化：MVP 取舍、定价与 ROI、作品集、面试题库。',
  }),
  all: Object.freeze({
    button: '全图',
    span: '全 5 层',
    note: '五层 48 个节点一次看完。想按顺序学，回到上面三档。',
  }),
});

/** 取视图的层区间；未知视图抛错，调用方不用自己拼字符串。 */
export function viewRange(view) {
  const range = VIEW_LAYER_RANGE[view];
  if (!range) throw new Error(`未知视图：${view}`);
  return { min: range[0], max: range[1] };
}

export function isView(v) {
  return VIEWS.includes(v);
}

/** 客观题的两种形式。单选 4 个选项，判断固定「对 / 错」。 */
export const QUIZ_KINDS = Object.freeze(['single', 'judge']);
export const JUDGE_OPTIONS = Object.freeze(['对', '错']);
export const QUIZ_OPTION_COUNT = 4;

/** 字数区间。写手自检与验收脚本共用这一份，避免两处各写一套数字。 */
export const ANSWER_LINE_MIN = 30;
export const ANSWER_LINE_MAX = 60;
export const QUIZ_EXPLAIN_MIN = 80;
export const QUIZ_EXPLAIN_MAX = 150;

export const QUIZ_KIND_LABELS = Object.freeze({ single: '单选', judge: '判断' });

/**
 * 「AI 判我漏了哪几条」的接线参数。
 *
 * 用户 2026-12-13 拍板：不要自己打勾，要模型来判。这个站是纯本地的（零 npm 依赖、
 * 只连 127.0.0.1），所以模型只能是他自己填的一个 OpenAI 兼容接口 —— 没有 Key 时
 * 整个功能退回「自己勾」，不许假装判过了。
 *
 * 默认值只写在这里一份：设置页的占位符、服务端的兜底、验收脚本的断言都从这取。
 */
export const JUDGE_DEFAULTS = Object.freeze({
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-chat',
});

/** 判读超时。模型慢起来能挂一两分钟，但学习流程不能陪着等。 */
export const JUDGE_TIMEOUT_MS = 45_000;

/** 判读结果只有三种：判成了 / 没配 Key / 调模型失败。页面按这个分叉，不按错误码猜。 */
export const JUDGE_STATES = Object.freeze(['ok', 'unconfigured', 'failed']);

export const JUDGE_STATE_LABELS = Object.freeze({
  ok: '模型判完了',
  unconfigured: '还没填 Key',
  failed: '模型没判成',
});


/**
 * 知识库原文的目录名。
 *
 * 上游的目录是英文 slug（04-interview/basics、ai-product-operations），直接显示等于没写。
 * 这里是唯一的翻译处 —— 页面不许自己再抄一份，否则同一个目录会在两处叫两个名字。
 * 只登记「叫什么」，不管层级与颜色。
 */
export const WIKI_SECTION_LABELS = Object.freeze({
  '00-roadmap': '学习路线',
  '01-ai-basics': 'AI 基础',
  '02-pm-skills': '产品基本功',
  '03-case-studies': '案例拆解',
  '04-interview': '面试题库',
  '05-resources': '资源与工具',
});

/**
 * 面试真题所在的分区。
 *
 * 单独提一个常量，是因为「倒推重点」这个功能按它筛数据；写成字面量散在各处，
 * 上游哪天改了分区名，就只有一部分代码静默地算成 0（0 看起来像「一道真题都没有」）。
 */
export const INTERVIEW_SECTION = '04-interview';

/**
 * 这些节点本身就是「怎么面试」，不是「被考的知识点」。
 *
 * 不排掉的话，倒推表第一名永远是 s-interview（31 道面经都挂在它名下），
 * 于是「你该先学什么」的答案变成「先学怎么面试」—— 这不是重点，这是元问题。
 * 排掉但**照样报出来**（meta 字段），不把数据藏起来。
 */
export const INTERVIEW_META_NODES = Object.freeze(['s-interview']);

/**
 * 节点页的真题区：一个节点被几道真题点到、其中几道能当场练、分别是哪几道。
 *
 * 为什么这条校验还留着：页面上的「被问过 N 次」和下面那份清单是**两个来源**
 * （一个是 COUNT(*)，一个是 join 出来的行）。它们对不上时，界面照样能画出来，
 * 只是数字在说谎 —— 所以宁可 500，也不发一份自相矛盾的数据给读者。
 */
export function validateNodeInterview(iv) {
  const errs = [];
  const v = iv ?? {};
  if (!Number.isInteger(v.hitCount)) errs.push('hitCount 必须是整数');
  if (!Number.isInteger(v.practiceCount)) errs.push('practiceCount 必须是整数');
  if (!Array.isArray(v.docs)) errs.push('docs 必须是数组');
  else {
    if (v.docs.length !== v.hitCount) {
      errs.push(`hitCount(${v.hitCount}) 与 docs 长度(${v.docs.length}) 不符`);
    }
    const practice = v.docs.filter((d) => d?.hasAnswer).length;
    if (practice !== v.practiceCount) {
      errs.push(`practiceCount(${v.practiceCount}) 与可判篇目数(${practice}) 不符`);
    }
    for (const [i, d] of v.docs.entries()) {
      if (!Number.isInteger(d?.docId)) errs.push(`docs[${i}].docId 必须是整数`);
      if (typeof d?.title !== 'string') errs.push(`docs[${i}].title 必须是字符串`);
      if (!Array.isArray(d?.keyPoints)) errs.push(`docs[${i}].keyPoints 必须是数组`);
      // 可判却没有要点，等于给了一个点不动的勾选框；给了要点却说不可判，按钮会永远不出来。
      if (d?.hasAnswer && d.keyPoints.length < 2) errs.push(`docs[${i}] 可判但要点少于 2 条`);
      // 闭卷：答案不许出现在这份数据里，它只在作答之后才由服务端单独给。
      if ('answerHtml' in (d ?? {})) errs.push(`docs[${i}] 不该带 answerHtml（那是作答后才给的）`);
    }
  }
  if (Array.isArray(v.docs) && new Set(v.docs.map((d) => d?.docId)).size !== v.docs.length) {
    errs.push('docs 里有重复的 docId');
  }
  return errs;
}

/** 子目录名。空串 = 直接躺在分区根下的散篇（上游本来就这么放的，不是漏了目录）。 */
export const WIKI_DIR_LABELS = Object.freeze({
  '': '散篇',
  llm: '大模型',
  'machine-learning': '机器学习',
  'prompt-engineering': '提示词工程',
  'ai-product-operations': 'AI 产品运营',
  'cost-and-tech': '成本与技术',
  'data-annotation': '数据标注',
  'model-evaluation': '模型评测',
  practice: '实战练习',
  'prd-and-design': '需求与设计',
  'vibe-coding': 'Vibe Coding',
  aigc: 'AIGC',
  'chatbot-assistant': '对话助手',
  'search-and-rec': '搜索与推荐',
  vertical: '垂直行业',
  basics: '基础题',
  behavioral: '行为面',
  'case-analysis': '案例题',
  experiences: '真实面经',
  preparation: '面试准备',
  'product-design': '产品设计题',
});

/** 查不到就原样显示 slug —— 宁可显示英文，也不能把一篇原文从导航里藏起来。 */
export function wikiSectionLabel(id) {
  return WIKI_SECTION_LABELS[id] ?? String(id ?? '');
}

export function wikiDirLabel(id) {
  return WIKI_DIR_LABELS[id] ?? String(id ?? '');
}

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
  const minutes = Math.round(h * 60);
  // 0.001 小时会被四舍五入成 0 分钟：容量 0 会让计划页算出 Infinity 天和 max=0 的进度条。
  if (minutes < 1) throw new Error('每日时长至少 1 分钟');
  return minutes;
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
      // 计划行必须能说出「今天学完手里多出什么」。空字符串是允许的（有些节点没写产出），
      // 但**字段缺失**不行 —— 缺了前端只会画出一片空白，看不出是没写还是没取到。
      if (typeof n.deliverable !== 'string') errors.push(`第 ${day.day} 天的 ${n.id} 缺少 deliverable 字段`);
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
      if (typeof n.deliverable !== 'string') errors.push(`节点 ${n.id} 缺少 deliverable 字段`);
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

/**
 * 给知识库导航树做结构校验。
 *
 * 重点不是「字段在不在」，而是**数目自洽**：一篇原文只能出现一次，各层的和必须等于总数。
 * 目录树最怕的不是报错，是某篇悄悄不在树里 —— 页面照常渲染，只有数数才发现少了。
 */
export function validateWikiTreePayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object') return ['树不是对象'];
  if (!Array.isArray(payload.sections)) return ['sections 必须是数组'];
  if (!Number.isInteger(payload.total)) errors.push('total 必须是整数');

  const seen = new Set();
  let counted = 0;

  payload.sections.forEach((s, i) => {
    if (typeof s?.section !== 'string' || !s.section) errors.push(`sections[${i}].section 缺失`);
    if (typeof s?.label !== 'string' || !s.label) errors.push(`分区 ${s?.section} 没有中文名`);
    if (!Array.isArray(s?.dirs) || !s.dirs.length) errors.push(`分区 ${s?.section} 的 dirs 必须是非空数组`);

    let inSection = 0;
    (s?.dirs ?? []).forEach((d, j) => {
      const where = `${s?.section}/${d?.dir}`;
      if (typeof d?.dir !== 'string') errors.push(`分区 ${s?.section} 的 dirs[${j}].dir 必须是字符串`);
      if (typeof d?.label !== 'string' || !d.label) errors.push(`目录 ${where} 没有中文名`);
      if (!Array.isArray(d?.docs) || !d.docs.length) errors.push(`目录 ${where} 的 docs 必须是非空数组`);

      (d?.docs ?? []).forEach((doc, k) => {
        if (typeof doc?.path !== 'string' || !doc.path) errors.push(`目录 ${where} 的 docs[${k}].path 缺失`);
        if (typeof doc?.title !== 'string' || !doc.title) errors.push(`原文 ${doc?.path} 没有标题`);
        if (seen.has(doc?.path)) errors.push(`原文 ${doc.path} 在树里出现了两次`);
        seen.add(doc?.path);
        inSection += 1;
      });

      if (d?.count !== d?.docs?.length) {
        errors.push(`目录 ${where} 的 count ${d?.count} 与条数 ${d?.docs?.length} 不符`);
      }
    });

    if (s?.count !== inSection) errors.push(`分区 ${s?.section} 的 count ${s?.count} 与目录之和 ${inSection} 不符`);
    counted += inSection;
  });

  if (payload.total !== counted) errors.push(`total ${payload.total} 与树里的条数 ${counted} 不符`);
  return errors;
}

// ── 能力自测（2026-12-16）────────────────────────────────────
// 五维能力诊断：15 道题（每维 3 道），按选项序号 0–3 记分，每维满分 9。
// 分数的用途只有一个：告诉你「该从哪一层开始」—— 不是给你打个总评。
export const SELF_TEST_DIMENSIONS = Object.freeze(['tech', 'product', 'data', 'business', 'ethics']);

export const SELF_TEST_DIM_LABELS = Object.freeze({
  tech: '技术认知',
  product: '产品基本功',
  data: '数据与评估',
  business: '商业判断',
  ethics: '伦理与合规',
});

// 每一维对应地图上的一层；`ethics` 对应 null —— 地图上没有「合规」这一层，
// 硬挂到别的层会给出一个错得很难看出来的「起点建议」。
export const SELF_TEST_DIM_LAYER = Object.freeze({
  tech: 'ai-basics',
  product: 'foundation',
  data: 'eval-engineering',
  business: 'shipping',
  ethics: null,
});

export const SELF_TEST_LEVELS = Object.freeze(['weak', 'ok', 'strong']);

export const SELF_TEST_LEVEL_LABELS = Object.freeze({
  weak: '要先补',
  ok: '能上手',
  strong: '可以直接跳过基础',
});

export const SELF_TEST_THRESHOLDS = Object.freeze({ ok: 50, strong: 75 });
export const SELF_TEST_QUIZ_COUNT = 15;
export const SELF_TEST_PER_DIM = 3;
export const SELF_TEST_MAX_SCORE = 9;

/** 0–100 的维度得分 → 三档水平。分界写死在这里，页面与测试取同一份。 */
export function selfTestLevel(score) {
  if (score >= SELF_TEST_THRESHOLDS.strong) return 'strong';
  if (score >= SELF_TEST_THRESHOLDS.ok) return 'ok';
  return 'weak';
}

/**
 * 从五维得分里挑出「最弱且对得上地图层」的那一维，作为起点建议。
 * 平了取维度表里靠前的那个（顺序稳定，不靠对象键序）。
 */
export function selfTestStart(dims) {
  let pick = null;
  for (const d of SELF_TEST_DIMENSIONS) {
    const l = SELF_TEST_DIM_LAYER[d];
    if (!l) continue;
    const row = (dims ?? []).find((x) => x.dim === d);
    if (!row) continue;
    if (!pick || row.score < pick.score) pick = { dim: d, score: row.score, layerId: l };
  }
  return pick;
}

/** `GET /api/self-test` 与 `POST /api/self-test` 的响应校验。 */
export function validateSelfTestPayload(payload) {
  const errors = [];
  if (!Array.isArray(payload?.questions)) errors.push('questions 必须是数组');
  else {
    if (payload.questions.length !== SELF_TEST_QUIZ_COUNT) {
      errors.push(`题目数应为 ${SELF_TEST_QUIZ_COUNT}，实际 ${payload.questions.length}`);
    }
    for (const [i, q] of payload.questions.entries()) {
      if (!SELF_TEST_DIMENSIONS.includes(q?.dim)) errors.push(`第 ${i + 1} 题的维度非法：${q?.dim}`);
      if (!Array.isArray(q?.options) || q.options.length !== 4) errors.push(`第 ${i + 1} 题必须有 4 个选项`);
      if (typeof q?.q !== 'string' || !q.q) errors.push(`第 ${i + 1} 题没有题干`);
    }
    for (const d of SELF_TEST_DIMENSIONS) {
      const n = payload.questions.filter((q) => q.dim === d).length;
      if (n !== SELF_TEST_PER_DIM) errors.push(`维度 ${d} 应有 ${SELF_TEST_PER_DIM} 道题，实际 ${n}`);
    }
  }
  const last = payload?.last;
  if (last) {
    if (!Array.isArray(last.dims) || last.dims.length !== SELF_TEST_DIMENSIONS.length) {
      errors.push('last.dims 必须五维各一行');
    }
    for (const row of last.dims ?? []) {
      if (!SELF_TEST_DIMENSIONS.includes(row.dim)) errors.push(`last.dims 维度非法：${row.dim}`);
      if (!(row.score >= 0 && row.score <= 100)) errors.push(`维度 ${row.dim} 得分越界：${row.score}`);
      if (!SELF_TEST_LEVELS.includes(row.level)) errors.push(`维度 ${row.dim} 水平值非法：${row.level}`);
    }
    if (!last.start?.nodeId) errors.push('last.start 必须指向一个起点节点');
  }
  return errors;
}


// ── 两套分类：岗位 × 方向（2026-12-16 用户拍板）──────────────────
// 「一个是岗位，一个是方向」。两者**并列**，拼成一个人的目标画像：
// `岗位` 决定这份工作要什么（来自站内《AI 产品经理的岗位类型盘点》），
// `方向` 决定他做的那层东西额外要什么（模型层 / 应用层 / Agent / AIGC / 多模态 / 行业）。
export const JOB_TYPES = Object.freeze(['app', 'model-lab', 'platform', 'vertical']);

export const JOB_LABELS = Object.freeze({
  app: 'AI 应用 PM',
  'model-lab': '大模型厂商 PM',
  platform: 'AI 平台 PM',
  vertical: '行业（垂直）AI PM',
});

export const JOB_SUMMARIES = Object.freeze({
  app: '在模型之上做终端用户能用的产品：AI 搜索、AI 编程助手，或嵌进电商、客服、车机的 AI 功能。',
  'model-lab': '离模型最近：定义训练与评估的产品优先级、数据策略、API 与消费端模型产品。',
  platform: '服务对象是开发者和企业：模型托管、微调平台、Agent 框架、评估工具链与定价打包。',
  vertical: '把 AI 和行业知识、工作流、合规绑死：法律、医疗、教育、金融、客服。',
});

export const JOB_DIFFICULTY = Object.freeze({ app: 'medium', 'model-lab': 'hard', platform: 'hard', vertical: 'hard' });

export const JOB_DIFFICULTY_LABELS = Object.freeze({ medium: '中等，转型最友好', hard: '最高，需复合背景' });

export const AI_DIRECTIONS = Object.freeze(['model', 'app', 'agent', 'aigc', 'multimodal', 'industry']);

export const AI_DIRECTION_LABELS = Object.freeze({
  model: '模型层',
  app: '应用层',
  agent: 'Agent',
  aigc: 'AIGC',
  multimodal: '多模态',
  industry: 'AI + 行业',
});

export const AI_DIRECTION_SUMMARIES = Object.freeze({
  model: '在预训练 / 后训练 / 推理这一层做判断：选型、SFT 与 RLHF 的产品口径、成本与延迟。',
  app: '把模型包成用户能用的功能：搜索、写作、Copilot、问答，重交互与留存。',
  agent: '让模型自己规划、调工具、多轮跑完一件事：状态机、工具契约、失败兜底。',
  aigc: '让模型产出内容：文生图、视频、音频、文案，重审美一致性与版权。',
  multimodal: '让模型同时看 / 听 / 说：视觉问答、语音交互、跨模态检索。',
  industry: '把 AI 钉进某个行业的真实流程：专业术语、合规红线、人机分工。',
});

export const CAPABILITIES = Object.freeze(['tech', 'product', 'eval', 'business', 'ethics', 'domain']);

export const CAP_LABELS = Object.freeze({
  tech: '技术认知',
  product: '产品基本功',
  eval: '数据与评估',
  business: '商业判断',
  ethics: '伦理与合规',
  domain: '行业与工作流',
});

export const CAP_LEVEL_LABELS = Object.freeze(['没接触', '及格线', '优秀线', '能带人做']);

/** 岗位 → 能力目标级（0–3），来自岗位类型盘点的「能力侧重」。 */
export const JOB_CAP_TARGETS = Object.freeze({
  app: Object.freeze({ tech: 1, product: 3, eval: 2, business: 2, ethics: 1, domain: 0 }),
  'model-lab': Object.freeze({ tech: 3, product: 2, eval: 3, business: 1, ethics: 2, domain: 0 }),
  platform: Object.freeze({ tech: 3, product: 2, eval: 2, business: 3, ethics: 1, domain: 0 }),
  vertical: Object.freeze({ tech: 1, product: 2, eval: 2, business: 2, ethics: 3, domain: 3 }),
});

/** 方向 → 在岗位目标上再加几级（可正可负，最终夹在 0–3）。 */
export const AI_DIRECTION_DELTAS = Object.freeze({
  model: Object.freeze({ tech: 1, eval: 1 }),
  app: Object.freeze({ product: 1, eval: 1 }),
  agent: Object.freeze({ tech: 1, eval: 1 }),
  aigc: Object.freeze({ product: 1, ethics: 1 }),
  multimodal: Object.freeze({ tech: 1, product: 1 }),
  industry: Object.freeze({ domain: 2, ethics: 1 }),
});

/** 岗位目标 + 方向加成，夹在 0–3。 */
export function effectiveTargets(jobType, aiDirection) {
  const base = JOB_CAP_TARGETS[jobType];
  if (!base) return null;
  const delta = AI_DIRECTION_DELTAS[aiDirection] ?? {};
  return Object.fromEntries(
    CAPABILITIES.map((cap) => [cap, Math.max(0, Math.min(3, (base[cap] ?? 0) + (delta[cap] ?? 0)))])
  );
}

/** 认知根：拿掉 AI，产品塌不塌。`unsure` 不参与任何计算。 */
export const POSTURES = Object.freeze(['ai-native', 'ai-plus', 'unsure']);

export const POSTURE_LABELS = Object.freeze({
  'ai-native': 'AI Native：拿掉 AI，产品就换成另一类东西',
  'ai-plus': '+AI：拿掉 AI，主流程照样跑，只少一层增益',
  unsure: '还不确定',
});

export const POSTURE_TEST = '问自己一句：把 AI 拿掉，这个产品还成立吗？塌了是 AI Native，只是变差一点是 +AI。';

export const CODE_DEPTHS = Object.freeze(['l0', 'l1', 'l2', 'l3']);

export const CODE_DEPTH_LABELS = Object.freeze({
  l0: 'L0 会说：会用低代码搭 Demo，讲得清 Prompt 与失败兜底',
  l1: 'L1 读得懂：能读接口契约、错误码、评测集与 Badcase 表',
  l2: 'L2 搭得通：能搭通工具调用 + 权限 + 状态机',
  l3: 'L3 能共审：能参与训练 / 推理 / 评估链路的技术评审',
});

/** 自测五维 → 能力项（`data` 就是 `eval` 的旧名字）。`domain` 没有题目，恒为 0。 */
export const SELF_TEST_DIM_TO_CAP = Object.freeze({
  tech: 'tech',
  product: 'product',
  data: 'eval',
  business: 'business',
  ethics: 'ethics',
});

export function capsFromSelfTest(dims) {
  const caps = Object.fromEntries(CAPABILITIES.map((c) => [c, 0]));
  for (const row of dims ?? []) {
    const cap = SELF_TEST_DIM_TO_CAP[row?.dim];
    if (!cap) continue;
    caps[cap] = Math.max(0, Math.min(3, Math.round(Number(row.score ?? 0) / 100 * 3)));
  }
  return caps;
}

/** 缺口 = 目标 − 现有（负数按 0）。带一句给人看的 why。 */
export function directionGaps(jobType, aiDirection, caps) {
  const target = effectiveTargets(jobType, aiDirection);
  if (!target) return [];
  return CAPABILITIES.map((cap) => {
    const have = Math.max(0, Math.min(3, Number(caps?.[cap] ?? 0)));
    const need = target[cap] ?? 0;
    const gap = Math.max(0, need - have);
    return {
      cap,
      label: CAP_LABELS[cap],
      have,
      need,
      gap,
      why: gap > 0 ? `${CAP_LABELS[cap]}要到 ${need} 级，你现在 ${have} 级` : `${CAP_LABELS[cap]}已够用`,
    };
  });
}

export function validateProfilePayload(payload) {
  const errors = [];
  if (!JOB_TYPES.includes(payload?.jobType)) errors.push(`jobType 非法：${payload?.jobType}`);
  if (!AI_DIRECTIONS.includes(payload?.aiDirection)) errors.push(`aiDirection 非法：${payload?.aiDirection}`);
  if (!POSTURES.includes(payload?.posture)) errors.push(`posture 非法：${payload?.posture}`);
  if (!CODE_DEPTHS.includes(payload?.codeDepth)) errors.push(`codeDepth 非法：${payload?.codeDepth}`);
  return errors;
}

/**
 * 画像的来历：`chosen` 是本人点的，`inferred` 是推的（他没把握或干脆没填）。
 * 页面上必须把两者分开显示 —— 「推的」被当成「他选的」，后面所有推荐都会失去解释力。
 */
export const PROFILE_SOURCES = Object.freeze(['chosen', 'inferred']);

export const PROFILE_SOURCE_LABELS = Object.freeze({
  chosen: '你自己选的',
  inferred: '推的（随时可改）',
});

/**
 * 用户不会选的时候，先给一个**能解释的**答案，而不是空着。
 *
 * 用法只有一种：预勾选 + 一句理由，本人仍然可以改。它不是「判定你是谁」，
 * 所以在没有自测分时必须退回默认，并把话说明白（`basis='default'`）。
 */
export function inferDirection({ caps = {}, hasSelfTest = false } = {}) {
  const zero = Object.fromEntries(CAPABILITIES.map((c) => [c, 0]));
  const have = (cap) => Number(caps?.[cap] ?? zero[cap] ?? 0);

  if (!hasSelfTest) {
    return {
      jobType: 'app',
      aiDirection: 'app',
      basis: 'default',
      reason: '还没做能力自测，先按最宽的一条走（AI 应用 PM · 应用层），三个方向随时能换。',
    };
  }

  // 岗位：现有能力和哪一类岗位的目标最接近（L1 距离越小越像）。平分时取靠前的，
  // 也就是更宽的那个 —— 推错岗位比推宽了代价大。
  let best = { jobType: 'app', dist: Infinity };
  for (const job of JOB_TYPES) {
    const target = JOB_CAP_TARGETS[job];
    const dist = CAPABILITIES.reduce((s, c) => s + Math.abs(have(c) - (target[c] ?? 0)), 0);
    if (dist < best.dist) best = { jobType: job, dist };
  }
  const jobType = best.jobType;

  // 方向：跟着岗位走（应用 PM 默认做应用层，厂商 PM 默认在模型层…），
  // 只有一项技术认知已经到「能带人做」时才往上抬一层到 Agent。
  const byJob = { app: 'app', 'model-lab': 'model', platform: 'agent', vertical: 'industry' };
  let aiDirection = byJob[jobType] ?? 'app';
  const techPushed = jobType === 'app' && have('tech') >= 3;
  if (techPushed) aiDirection = 'agent';

  const top = CAPABILITIES.map((c) => ({ cap: c, v: have(c) })).sort((a, b) => b.v - a.v)[0];
  const reason = `你在「${CAP_LABELS[top.cap]}」这一项最靠前（${top.v} 级），最像「${JOB_LABELS[jobType]}」要的人；方向先按这一类里最常见的走${
    techPushed ? '，但技术已到能带人做，抬到 Agent 更划算' : ''
  }。不对就直接改，下面每一项都会跟着重排。`;

  return { jobType, aiDirection, basis: 'self-test', reason };
}

export function validatePathPayload(payload) {
  const errors = [];
  if (!Array.isArray(payload?.path)) return ['path 必须是数组'];
  for (const [i, n] of payload.path.entries()) {
    if (typeof n?.nodeId !== 'string' || !n.nodeId) errors.push(`第 ${i + 1} 个节点没有 id`);
    if (typeof n?.title !== 'string' || !n.title) errors.push(`第 ${i + 1} 个节点没有标题`);
    if (typeof n?.why !== 'string' || !n.why) errors.push(`第 ${i + 1} 个节点没有 why`);
    if (typeof n?.skip !== 'boolean') errors.push(`第 ${i + 1} 个节点没有 skip 标记`);
  }
  return errors;
}
