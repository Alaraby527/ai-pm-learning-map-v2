/**
 * 学习闭环的测试：课程装载、自测题、复述、复习调度、以及三个端点。
 *
 * 这里最重要的一条不是「接口能返回 200」，而是：
 * seed/lessons/ 下的每一份课都必须通过契约体检（validateLesson），
 * 因为「掰开揉碎、不许推回外链」是产品承诺，不是写作风格偏好。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { loadLessons, validateLesson } from '../apps/api/seed/lessons.mjs';
import {
  initDb, openDb, migrate, insertLesson, getLesson, setRecap, getRecap,
  gradeReview, listDueReviews, countLearnRows, ensureReviewCard, todayStr,
} from '../apps/api/db.mjs';
import { createApp } from '../apps/api/server.mjs';
import { NODES } from '../apps/api/seed/nodes.mjs';

async function boot() {
  const app = createApp({ dbPath: ':memory:', client: {}, log: () => {} });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}`;
  return {
    ...app,
    base,
    async get(path) {
      const res = await fetch(base + path);
      const ct = res.headers.get('content-type') ?? '';
      return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
    },
    async post(path, body) {
      const res = await fetch(base + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
      return { status: res.status, body: await res.json().catch(() => ({})) };
    },
    async close() {
      app.server.close();
      await once(app.server, 'close');
    },
  };
}

// ---------------------------------------------------------------------------
// 一、内容契约
// ---------------------------------------------------------------------------

test('seed/lessons 下每一份课都通过契约体检（零跳过）', () => {
  const { lessons, skipped } = loadLessons();
  assert.deepEqual(skipped, [], `有课程文件不合格：${JSON.stringify(skipped, null, 2)}`);
  assert.ok(lessons.length >= 20, `至少应有 20 份课，实际 ${lessons.length}`);
  const ids = lessons.map((l) => l.node_id);
  assert.equal(new Set(ids).size, ids.length, 'node_id 有重复');
});

test('所有课的 node_id 都真实存在，且每份课都有 apply/analyze 级题目', () => {
  const known = new Set(NODES.map((n) => n.id));
  for (const l of loadLessons().lessons) {
    assert.ok(known.has(l.node_id), `${l.node_id} 不在节点表里`);
    const deep = l.questions.filter((q) => q.level === 'apply' || q.level === 'analyze');
    assert.ok(deep.length >= 1, `${l.node_id} 没有 apply/analyze 级题目`);
  }
});

test('validateLesson 能把「把学习推回外链」的课拦下来', () => {
  const good = loadLessons().lessons[0];
  assert.deepEqual(validateLesson(good, `${good.node_id}.json`), []);
  const bad = { ...good, concepts: good.concepts.map((c) => ({ ...c, body: c.body.replace(/^/, '这个概念的细节请参阅原仓库。') })) };
  const problems = validateLesson(bad, `${bad.node_id}.json`);
  assert.ok(problems.some((p) => p.includes('推回外链')), `没抓到外链句式：${problems.join('；')}`);
});

test('validateLesson 能抓出字数不足、来源越界、缺深挖题', () => {
  const good = loadLessons().lessons[0];
  const bad = {
    ...good,
    why: '太短了。',
    digest: good.digest.map((d) => ({ ...d, source: 'someone/not-mounted' })),
    questions: good.questions.map((q) => ({ ...q, level: 'remember' })),
  };
  const problems = validateLesson(bad, `${bad.node_id}.json`);
  assert.ok(problems.some((p) => p.includes('why 应')), '没抓到 why 过短');
  assert.ok(problems.some((p) => p.includes('不是本节点挂载的仓库')), '没抓到来源越界');
  assert.ok(problems.some((p) => p.includes('apply')), '没抓到缺 apply/analyze 题');
});

// ---------------------------------------------------------------------------
// 二、数据层：装载、复述、调度
// ---------------------------------------------------------------------------

test('insertLesson 幂等：重复装载同一份课不会让题目翻倍', () => {
  const db = initDb(':memory:');
  const lesson = loadLessons().lessons[0];
  const before = getLesson(db, lesson.node_id).questions.length;
  insertLesson(db, lesson);
  insertLesson(db, lesson);
  const after = getLesson(db, lesson.node_id).questions.length;
  assert.equal(after, before, '重复装载后题目条数变了');
  assert.equal(countLearnRows(db).node_lessons, loadLessons().lessons.length, '装载份数与文件数不一致');
});

test('每个有课的节点都有复习卡，但没打过分的卡不进今天的队列', () => {
  const db = initDb(':memory:');
  const { lessons } = loadLessons();
  const cards = db.prepare('SELECT COUNT(*) AS c FROM review_card').get().c;
  assert.equal(cards, lessons.length, '每个有课的节点都该有卡');
  // 没学过的东西不是「该复习」的东西。少了这条，新人打开首页会看到一屏「第 0 次复习」。
  assert.equal(listDueReviews(db, { limit: 100 }).length, 0, '新卡不该排在今天');
  assert.equal(countLearnRows(db).due_today, 0);

  gradeReview(db, lessons[0].node_id, 0); // 答错 → 当天回炉
  const due = listDueReviews(db, { limit: 100 });
  assert.equal(due.length, 1, `打过一样分的才排队，实际 ${due.length}`);
  assert.equal(due[0].nodeId, lessons[0].node_id);
  assert.ok(due.every((r) => r.hasLesson === true), '队列里有节点没有课');
  assert.equal(countLearnRows(db).due_today, 1);
});

test('复述可以存、可以读回，自评勾选跟着一起存', () => {
  const db = initDb(':memory:');
  const id = loadLessons().lessons[0].node_id;
  assert.equal(getRecap(db, id), null);
  setRecap(db, id, '第一句……第二句……第三句……', [true, false, true]);
  const back = getRecap(db, id);
  assert.equal(back.text, '第一句……第二句……第三句……');
  assert.deepEqual(back.checks, [true, false, true]);
  setRecap(db, id, '改了内容', [false, false, false]);
  assert.equal(getRecap(db, id).text, '改了内容', '第二次保存应覆盖第一次');
});

test('复习调度：新卡先给 1 天，答对按 ease 拉长，答错当天回炉', () => {
  const db = initDb(':memory:');
  const id = loadLessons().lessons[0].node_id;
  const first = gradeReview(db, id, 2);
  assert.equal(first.state, 'review');
  assert.equal(first.intervalDays, 1, '新卡第一次应只给 1 天');
  const second = gradeReview(db, id, 2);
  assert.equal(second.intervalDays, 3, `第二次应约 1×2.5 取整 = 3，实际 ${second.intervalDays}`);
  assert.ok(second.dueAt > todayStr(), '下次复习必须晚于今天');
  const wrong = gradeReview(db, id, 0);
  assert.equal(wrong.state, 'relearning');
  assert.equal(wrong.intervalDays, 0);
  assert.equal(wrong.dueAt.slice(0, 10), todayStr(), '答错必须当天回炉');
  assert.equal(wrong.dueAt.slice(11), '23:59:00');
  assert.equal(wrong.lapses, 1);
  assert.equal(Math.round(wrong.ease * 100) / 100, 2.3, '答错 ease 应 −0.2');
  assert.equal(countLearnRows(db).due_today, 1, '回炉后只有它今天到期，别的卡还没学过');
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM review_log').get().c, 3, '每次打分都要留一条日志');
});

test('非法评分被拒绝，且不会改动卡的状态', () => {
  const db = initDb(':memory:');
  const id = loadLessons().lessons[0].node_id;
  ensureReviewCard(db, id);
  assert.throws(() => gradeReview(db, id, 7), /非法评分/);
  assert.throws(() => gradeReview(db, id, '简单'), /非法评分/);
  assert.equal(countLearnRows(db).review_log, 0, '失败的打分不该写日志');
});

test('openDb + migrate 是幂等的（新表加进来后老库还能开）', () => {
  const db = openDb(':memory:');
  migrate(db);
  migrate(db);
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    .all()
    .map((r) => r.name);
  for (const t of ['node_lessons', 'node_questions', 'node_recap', 'review_card', 'review_log']) {
    assert.ok(tables.includes(t), `缺少表 ${t}`);
  }
});

// ---------------------------------------------------------------------------
// 三、HTTP：节点页要的数据一次拿全，打分与复述能写回去
// ---------------------------------------------------------------------------

test('GET /api/node/:id 一次返回课、复述、复习卡三块', async () => {
  const app = await boot();
  try {
    const { lessons } = loadLessons();
    const id = lessons[0].node_id;
    const res = await app.get(`/api/node/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.lesson.nodeId, id);
    assert.equal(res.body.lesson.why.length >= 120, true, 'why 太短，节点页会显得很空');
    assert.ok(res.body.lesson.concepts.length >= 3);
    assert.ok(res.body.lesson.questions.length >= 3);
    assert.equal(res.body.recap, null);
    assert.equal(res.body.review.state, 'new');
    assert.equal(res.body.review.dueAt.slice(0, 10), todayStr());
  } finally {
    await app.close();
  }
});

test('课程缺失的节点也能打开，lesson 为 null 而不是 404', async () => {
  // 曾经靠「找一个还没写课的节点」来验这条兜底路径。后三层 28 个节点补完之后
  // 48/48 都有课了，那种节点在真实数据里不复存在——所以改成把某一课从库里摘掉，
  // 直接验兜底路径本身，而不是让它随内容进度一起失效。
  const app = await boot();
  try {
    const id = loadLessons().lessons[0].node_id;
    app.db.prepare('DELETE FROM node_lessons WHERE node_id = ?').run(id);
    const res = await app.get(`/api/node/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.lesson, null);
  } finally {
    await app.close();
  }
});

test('全库每个节点都有课（节点页是老师，不是跳板）', () => {
  // 后三层曾有 28 个节点只有资源清单、没有正文，点进去是外链集合。
  // 这条把它钉成回归线：以后新增节点忘了写课，测试会点名。
  const { lessons, skipped } = loadLessons();
  assert.deepEqual(skipped, [], '有课程文件不合格');
  const taught = new Set(lessons.map((l) => l.node_id));
  const missing = NODES.filter((n) => !taught.has(n.id)).map((n) => n.id);
  assert.deepEqual(missing, [], `这些节点还没有课：${missing.join('、')}`);
});

test('每份课都带至少 1 道 apply/analyze 级题目', () => {
  // 只到「记住」层的题不算达标（AGENTS.md 硬规则）。
  const thin = loadLessons().lessons
    .filter((l) => !l.questions.some((q) => q.level === 'apply' || q.level === 'analyze'))
    .map((l) => l.node_id);
  assert.deepEqual(thin, [], `这些课只有背诵题：${thin.join('、')}`);
});

test('POST /api/review 打分后，队列与节点页都能看到新状态', async () => {
  const app = await boot();
  try {
    const id = loadLessons().lessons[0].node_id;
    const bad = await app.post('/api/review', { nodeId: id, grade: 9 });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /非法评分/);
    const missing = await app.post('/api/review', {});
    assert.equal(missing.status, 400);
    assert.match(missing.body.error, /缺少 nodeId/);

    const ok = await app.post('/api/review', { nodeId: id, grade: 3 });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.state, 'review');
    assert.equal(ok.body.intervalDays, 1);

    const node = await app.get(`/api/node/${id}`);
    assert.equal(node.body.review.reps, 1);
    assert.equal(node.body.review.lastGrade, 3);
  } finally {
    await app.close();
  }
});

test('POST /api/recap 能存复述，参数不全时给 400', async () => {
  const app = await boot();
  try {
    const id = loadLessons().lessons[0].node_id;
    assert.equal((await app.post('/api/recap', { nodeId: id })).status, 400);
    assert.equal((await app.post('/api/recap', { text: 'x' })).status, 400);
    const ok = await app.post('/api/recap', { nodeId: id, text: '讲了一遍。', checks: [true, true, false] });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body.recap.checks, [true, true, false]);
    const node = await app.get(`/api/node/${id}`);
    assert.equal(node.body.recap.text, '讲了一遍。');
  } finally {
    await app.close();
  }
});

test('三层一致：课程文件数 = 数据库行数 = 接口返回数', async () => {
  const app = await boot();
  try {
    const files = loadLessons().lessons.length;
    const dbRows = countLearnRows(app.db, { today: todayStr() }).node_lessons;
    const api = await app.get('/api/health');
    assert.equal(dbRows, files, `数据库 ${dbRows} 份课，文件 ${files} 份`);
    assert.equal(api.body.learn.node_lessons, files, `接口报 ${api.body.learn.node_lessons} 份课`);
    const queue = await app.get('/api/review?limit=5');
    assert.equal(queue.status, 200);
    assert.equal(queue.body.counts.due_today, 0, '一套没人学过的课，今天不该有复习项');
    assert.ok(queue.body.today.match(/^\d{4}-\d{2}-\d{2}$/), `today 格式不对：${queue.body.today}`);
  } finally {
    await app.close();
  }
});
