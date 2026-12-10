/**
 * 课程内容源：apps/api/seed/lessons/<node_id>.json
 *
 * 一个节点一份课，写手增量添加文件，seed 每次全量重载（内容是内容，不是用户进度，
 * 覆盖是安全的）。这里只做「读文件 + 按契约体检」，SQL 全部留在 db.mjs。
 *
 * 契约（AGENTS.md / docs/learning-methods.md）：字段恰好 9 个；中文；不许把学习推回外链。
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { NODES } from './nodes.mjs';
import { NODE_RESOURCES } from './resources.mjs';
import {
  ANSWER_LINE_MIN,
  ANSWER_LINE_MAX,
  JUDGE_OPTIONS,
  QUIZ_EXPLAIN_MIN,
  QUIZ_EXPLAIN_MAX,
  QUIZ_OPTION_COUNT,
  QUIZ_KINDS,
} from '../../../packages/contracts/index.mjs';

const DIR = new URL('./lessons/', import.meta.url);
const LEVELS = new Set(['remember', 'understand', 'apply', 'analyze']);
const NODE_IDS = new Set(NODES.map((n) => n.id));
const LESSON_KEYS = [
  'node_id',
  'why',
  'concepts',
  'digest',
  'task',
  'template',
  'questions',
  'quiz',
  'recap_checks',
  'deep_read',
];

/** 该节点实际挂载了哪些仓库——课的「出处」只能来自这个集合，不许编造。 */
const MOUNTED = new Map(
  Object.entries(NODE_RESOURCES).map(([id, refs]) => [id, new Set(refs.map(([full]) => full))])
);

const len = (s) => (typeof s === 'string' ? s.length : -1);
const hasKeys = (o, keys) => o && typeof o === 'object' && keys.every((k) => k in o);

/** 出处写成「owner/repo（第 N 章）」是允许的，这里取出仓库名再比白名单。 */
const repoOf = (source) => (String(source).match(/^([\w.-]+\/[\w.-]+)/) ?? [null, null])[1];

/** 上限说明：why ≤210、答案 ≤170 是实测放宽的结果——写手 150 字装不下一个带数字的例子，
 *  硬砍会砍掉论证过程；但超过 170 就是墙了，打回。下限不放宽。 */
const WHY_MAX = 210;
const ANSWER_MAX = 170;

/** 把学习推回外链的句式，一律不许出现在正文里。 */
const PUSHBACK = ['请参阅', '详见', '参见原文', '阅读原文', '英文原文', '去看仓库', '参考原文', '自行查阅'];

function textProblem(where, s) {
  const bad = PUSHBACK.find((p) => typeof s === 'string' && s.includes(p));
  return bad ? `${where} 把学习推回外链（出现「${bad}」），必须在站内讲完` : null;
}

/** textProblem 合格时返回 null，不能把 null 塞进问题数组（否则空问题也算一条，文件会被误判）。 */
function addProblem(list, problem) {
  if (problem) list.push(problem);
}

/**
 * 客观题的体检，单独拆出来。
 *
 * 「题目有正确答案」这件事必须机器判得了：选项个数、答案下标、判断题的固定选项，
 * 只要错一个，用户点下去就会遇到一道判不出对错的题 —— 那比没有题更糟。
 * 正确答案在全库里的位置分布，由验收脚本查（单看一份文件看不出分布）。
 */
export function validateQuiz(p, quiz) {
  if (!Array.isArray(quiz) || quiz.length !== 2) {
    p.push(`quiz 应正好 2 道，实为 ${Array.isArray(quiz) ? quiz.length : '非数组'}`);
    return;
  }
  if (quiz[0]?.kind !== 'single') p.push('quiz[0] 应是单选（kind=single）');
  if (quiz[1]?.kind !== 'judge') p.push('quiz[1] 应是判断（kind=judge）');

  quiz.forEach((item, i) => {
    const at = `quiz[${i}]`;
    if (!hasKeys(item, ['kind', 'q', 'options', 'answer', 'explain'])) {
      p.push(`${at} 字段不全`);
      return;
    }
    if (!QUIZ_KINDS.includes(item.kind)) p.push(`${at}.kind 非法：${item.kind}`);
    if (!Array.isArray(item.options)) {
      p.push(`${at}.options 必须是数组`);
      return;
    }
    if (item.kind === 'single' && item.options.length !== QUIZ_OPTION_COUNT) {
      p.push(`${at}.options 单选应有 ${QUIZ_OPTION_COUNT} 个，实为 ${item.options.length}`);
    }
    if (item.kind === 'judge') {
      const same = item.options.length === JUDGE_OPTIONS.length && item.options.every((o, j) => o === JUDGE_OPTIONS[j]);
      if (!same) p.push(`${at}.options 判断题的选项必须正好是「${JUDGE_OPTIONS.join('」「')}」`);
    }
    if (!Number.isInteger(item.answer) || item.answer < 0 || item.answer >= item.options.length) {
      p.push(`${at}.answer 必须是 0–${item.options.length - 1} 的整数，实为 ${item.answer}`);
    }
    if (new Set(item.options).size !== item.options.length) p.push(`${at}.options 里有重复选项`);
    if (len(item.explain) < QUIZ_EXPLAIN_MIN || len(item.explain) > QUIZ_EXPLAIN_MAX) {
      p.push(`${at}.explain 应 ${QUIZ_EXPLAIN_MIN}–${QUIZ_EXPLAIN_MAX} 字，实为 ${len(item.explain)}`);
    }
    if (len(item.q) < 8) p.push(`${at}.q 太短，问不出一个能判对错的问题`);
    addProblem(p, textProblem(`${at}.q`, item.q));
    addProblem(p, textProblem(`${at}.explain`, item.explain));
  });
}

/**
 * 体检一份课。返回问题清单（空数组 = 合格）。纯函数，测试直接喂假数据。
 * @param {object} o 课对象
 * @param {string} file 文件名（应等于 <node_id>.json）
 */
export function validateLesson(o, file = '') {
  const p = [];
  if (!hasKeys(o, LESSON_KEYS)) return [`顶层字段不是规定的 ${LESSON_KEYS.length} 个`];
  // 键顺序没有语义，但它决定 diff 读不读得懂：8 个写手各写各的脚本时，`d.quiz = …`
  // 会把新键追加到文件末尾 —— 值全对、体检全绿，diff 里却是满屏无关位移。
  if (Object.keys(o).join(',') !== LESSON_KEYS.join(',')) {
    p.push(`顶层字段顺序应为 ${LESSON_KEYS.join(' → ')}`);
  }
  for (const k of Object.keys(o)) if (!LESSON_KEYS.includes(k)) p.push(`多出字段 ${k}`);
  if (!NODE_IDS.has(o.node_id)) p.push(`node_id 不在节点表里：${o.node_id}`);
  if (file && file !== `${o.node_id}.json`) p.push(`文件名 ${file} 与 node_id 对不上`);

  if (len(o.why) < 120 || len(o.why) > WHY_MAX) p.push(`why 应 120–${WHY_MAX} 字，实为 ${len(o.why)}`);
  addProblem(p, textProblem('why', o.why));

  if (!Array.isArray(o.concepts) || o.concepts.length < 3 || o.concepts.length > 5) {
    p.push(`concepts 应 3–5 条，实为 ${Array.isArray(o.concepts) ? o.concepts.length : '非数组'}`);
  } else {
    o.concepts.forEach((c, i) => {
      if (!hasKeys(c, ['title', 'body'])) p.push(`concepts[${i}] 字段不是 {title, body}`);
      if (len(c.title) > 14) p.push(`concepts[${i}].title 超过 14 字`);
      if (len(c.body) < 150 || len(c.body) > 220) p.push(`concepts[${i}].body 应 150–220 字，实为 ${len(c.body)}`);
      addProblem(p, textProblem(`concepts[${i}].body`, c.body));
    });
    const last = o.concepts[o.concepts.length - 1];
    if (!String(last?.title ?? '').includes('误解')) p.push('最后一条概念应写「常见误解」');
  }

  if (!Array.isArray(o.digest) || o.digest.length < 3 || o.digest.length > 6) {
    p.push(`digest 应 3–6 条，实为 ${Array.isArray(o.digest) ? o.digest.length : '非数组'}`);
  } else {
    const mounted = MOUNTED.get(o.node_id);
    o.digest.forEach((d, i) => {
      if (!hasKeys(d, ['point', 'source'])) p.push(`digest[${i}] 字段不是 {point, source}`);
      if (len(d.point) < 40 || len(d.point) > 120) p.push(`digest[${i}].point 应 40–120 字，实为 ${len(d.point)}`);
      if (mounted && !mounted.has(repoOf(d.source))) p.push(`digest[${i}].source「${d.source}」不是本节点挂载的仓库`);
      addProblem(p, textProblem(`digest[${i}].point`, d.point));
    });
  }

  const t = o.task;
  if (!hasKeys(t, ['goal', 'steps', 'deliverable', 'minutes'])) p.push('task 字段不是 {goal, steps, deliverable, minutes}');
  else {
    if (!Array.isArray(t.steps) || t.steps.length < 3 || t.steps.length > 6) p.push('task.steps 应 3–6 步');
    if (!(t.minutes >= 30 && t.minutes <= 60)) p.push(`task.minutes 应 30–60，实为 ${t.minutes}`);
  }

  if (!hasKeys(o.template, ['title', 'fields'])) p.push('template 字段不是 {title, fields}');
  else if (!Array.isArray(o.template.fields) || o.template.fields.length < 1) p.push('template.fields 至少 1 条');

  if (!Array.isArray(o.questions) || o.questions.length < 3 || o.questions.length > 5) {
    p.push(`questions 应 3–5 题，实为 ${Array.isArray(o.questions) ? o.questions.length : '非数组'}`);
  } else {
    let deep = 0;
    o.questions.forEach((q, i) => {
      if (!hasKeys(q, ['q', 'answer_line', 'a', 'key_points', 'level'])) p.push(`questions[${i}] 字段不全`);
      if (Object.keys(q).join(',') !== 'q,answer_line,a,key_points,level') {
        p.push(`questions[${i}] 字段顺序应为 q → answer_line → a → key_points → level`);
      }
      if (!LEVELS.has(q.level)) p.push(`questions[${i}].level 非法：${q.level}`);
      if (q.level === 'apply' || q.level === 'analyze') deep += 1;
      if (len(q.a) < 60 || len(q.a) > ANSWER_MAX) p.push(`questions[${i}].a 应 60–${ANSWER_MAX} 字，实为 ${len(q.a)}`);
      if (len(q.answer_line) < ANSWER_LINE_MIN || len(q.answer_line) > ANSWER_LINE_MAX) {
        p.push(`questions[${i}].answer_line 应 ${ANSWER_LINE_MIN}–${ANSWER_LINE_MAX} 字，实为 ${len(q.answer_line)}`);
      }
      addProblem(p, textProblem(`questions[${i}].answer_line`, q.answer_line));
    });
    if (deep < 1) p.push('至少要有 1 道 apply 或 analyze 级题目');
  }

  validateQuiz(p, o.quiz);

  if (!Array.isArray(o.recap_checks) || o.recap_checks.length !== 3) {
    p.push(`recap_checks 应正好 3 条，实为 ${Array.isArray(o.recap_checks) ? o.recap_checks.length : '非数组'}`);
  }

  if (!Array.isArray(o.deep_read) || o.deep_read.length < 1 || o.deep_read.length > 3) {
    p.push(`deep_read 应 1–3 条，实为 ${Array.isArray(o.deep_read) ? o.deep_read.length : '非数组'}`);
  } else {
    const mounted = MOUNTED.get(o.node_id);
    o.deep_read.forEach((d, i) => {
      if (!hasKeys(d, ['resource', 'lang', 'what'])) p.push(`deep_read[${i}] 字段应为 {resource, lang, what}`);
      if (mounted && !mounted.has(repoOf(d.resource))) p.push(`deep_read[${i}].resource「${d.resource}」不是本节点挂载的仓库`);
    });
  }

  return p;
}

/** 读目录下所有课。返回 { lessons, skipped }，skipped 里带原因，供测试断言「一份都不许跳」。 */
export function loadLessons() {
  const lessons = [];
  const skipped = [];
  if (!existsSync(DIR)) return { lessons, skipped };
  for (const file of readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()) {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(new URL(file, DIR), 'utf8'));
    } catch (err) {
      skipped.push({ file, problems: [`JSON 解析失败：${err.message}`] });
      continue;
    }
    const problems = validateLesson(parsed, file);
    if (problems.length) skipped.push({ file, problems });
    else lessons.push(parsed);
  }
  return { lessons, skipped };
}
