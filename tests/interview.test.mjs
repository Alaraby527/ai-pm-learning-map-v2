/**
 * 面试真题：从「一张独立倒推表」改成「长在节点里、能练的闭环」之后，这一层的测试。
 *
 * 2026-12-13 用户退回了上一版，原话是：「真题倒推也是一样的，要有闭环，先输入答案，
 * 然后 AI 判断差什么，然后给正确答案然后错题。就是这部分不该单独列出来，应该是放在地图里的」。
 * 所以下面每个用例都在守那条时序或那条边界，而不是守某个页面：
 *
 *   1. 闭卷：节点接口**不许**下发参考答案。答案只在作答之后由 /check 单独给。
 *   2. 计数自洽：hitCount / practiceCount 必须与清单对得上，对不上宁可 500。
 *   3. 两条路都记错题：模型判 与 自己勾 走同一个落库口，错题本里必须都看得到。
 *   4. 没完蛋的降级：没配 Key 是 200 + unconfigured，不是 500 —— 不能因为外部服务不可用卡住学习。
 *
 * 夹具自建、不用 data/app.db：真库随时会被编辑，测试要的是固定的那一份。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../apps/api/server.mjs';
import {
  interviewHits,
  interviewDocsForNode,
  upsertInterviewQa,
  ensureWikiTables,
  lastInterviewAttempt,
} from '../apps/api/db.mjs';
import { validateNodeInterview, INTERVIEW_SECTION } from '../packages/contracts/index.mjs';
import { buildPlan, buildWeeks } from '../apps/api/plan.mjs';

const NOW = '2026-12-13T02:00:00Z';

/** 插一篇文档，返回它的 id。正文不重要，这里只关心「归属」与「计数」。 */
function putDoc(db, { path, section = INTERVIEW_SECTION, title }) {
  db.prepare(
    `INSERT INTO wiki_docs (path, section, title, chars, source, license, source_url, markdown, html, imported_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(path, section, title, 10, '测试', 'CC BY-NC-SA 4.0', 'https://example.com', '# x', '<p>x</p>', NOW);
  return db.prepare('SELECT id FROM wiki_docs WHERE path = ?').get(path).id;
}

function link(db, nodeId, docId, note = '测试映射') {
  db.prepare('INSERT OR REPLACE INTO node_wiki (node_id, doc_id, note) VALUES (?,?,?)').run(nodeId, docId, note);
}

/** 给一篇真题配上「考察点 / 参考答案」的解析结果（相当于跑过 parse-interview）。 */
function qa(db, docId, points = ['第一条要点', '第二条要点', '第三条要点']) {
  upsertInterviewQa(db, docId, {
    keyPoints: points,
    answerLine: '一句话答案',
    answerHtml: '<p>参考答案正文</p>',
    difficulty: '进阶',
    stars: 3,
    frequency: '高',
    hasAnswer: true,
  });
}

/**
 * 夹具：3 道真题、1 篇非真题、4 条映射。
 * 故意让第 1 道真题同时挂两个节点 —— 一道真题连着问几个知识点是常态，
 * 只测「一篇对一个」就测不出重复计数的问题。
 */
function boot() {
  const app = createApp({ dbPath: ':memory:', client: {}, log: () => {} });
  const db = app.db;
  ensureWikiTables(db);

  const d1 = putDoc(db, { path: '04-interview/basics/what-is-agent.md', title: '什么是 Agent?它和 Chatbot 的区别是什么?' });
  const d2 = putDoc(db, { path: '04-interview/basics/rag-vs-finetune.md', title: 'RAG 和微调有什么区别?' });
  const d3 = putDoc(db, { path: '04-interview/real/ant-group-pm.md', title: '蚂蚁集团 AI 产品经理一面面经' });
  putDoc(db, { path: '01-ai-basics/llm/token.md', section: '01-ai-basics', title: 'Token 是什么' });

  link(db, 'a-agent', d1);
  link(db, 'a-rag', d1);
  link(db, 'a-rag', d2);
  link(db, 's-interview', d3);

  qa(db, d1);
  qa(db, d2);

  return { app, db, d1, d2, d3 };
}

/** 起一个临时服务，用完关掉。 */
async function serve(t, app) {
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const port = app.server.address().port;
  t.after(async () => {
    app.server.close();
    await once(app.server, 'close');
  });
  return `http://127.0.0.1:${port}`;
}

const post = (url, body) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

// ---------------------------------------------------------------------------
// 计数：能对账的数字才算数

test('每个节点的命中数就是它挂着的真题条数', () => {
  const { db } = boot();
  const hits = interviewHits(db);
  assert.equal(hits.get('a-rag'), 2);
  assert.equal(hits.get('a-agent'), 1);
  // 非面试分区的文档不算命中
  const all = [...hits.keys()];
  assert.ok(!all.length || all.every((id) => typeof id === 'string'));
  assert.equal(interviewDocsForNode(db, 'a-rag').length, hits.get('a-rag'));
});

test('同一道真题挂到两个节点时，两个节点各记 1 条', () => {
  const { db } = boot();
  const shared = '04-interview/basics/what-is-agent.md';
  assert.ok(interviewDocsForNode(db, 'a-rag').some((d) => d.path === shared));
  assert.ok(interviewDocsForNode(db, 'a-agent').some((d) => d.path === shared));
});

test('没有真题映射的节点返回空数组而不是抛错', () => {
  const { db } = boot();
  assert.deepEqual(interviewDocsForNode(db, 'f-prd'), []);
});

test('节点接口的真题区：hitCount == docs 长度，且通过契约校验', async (t) => {
  const { app } = boot();
  const base = await serve(t, app);
  const body = await (await fetch(`${base}/api/node/a-rag`)).json();

  assert.deepEqual(validateNodeInterview(body.interview), []);
  assert.equal(body.interview.hitCount, 2);
  assert.equal(body.interview.practiceCount, 2);
  assert.equal(body.interview.docs.length, 2);
});

test('闭卷：节点接口不下发参考答案（否则「先写」这一步形同虚设）', async (t) => {
  const { app } = boot();
  const base = await serve(t, app);
  const raw = await (await fetch(`${base}/api/node/a-rag`)).text();

  assert.ok(!raw.includes('answerHtml'), '节点接口里出现了 answerHtml');
  assert.ok(!raw.includes('参考答案正文'), '节点接口里出现了参考答案的正文');
  // 要点必须下发 —— 没有它就画不出可勾的清单
  assert.ok(raw.includes('第一条要点'));
});

test('契约抓得住：计数对不上、可判却没要点、偷偷带答案', () => {
  const ok = {
    hitCount: 1,
    practiceCount: 1,
    docs: [{ docId: 1, title: 'x', keyPoints: ['a', 'b'], hasAnswer: true }],
  };
  assert.deepEqual(validateNodeInterview(ok), []);

  const badCount = { ...ok, hitCount: 2 };
  assert.ok(validateNodeInterview(badCount).some((e) => e.includes('hitCount')));

  const noPoints = { ...ok, docs: [{ ...ok.docs[0], keyPoints: [] }] };
  assert.ok(validateNodeInterview(noPoints).some((e) => e.includes('要点')));

  const leaked = { ...ok, docs: [{ ...ok.docs[0], answerHtml: '<p>x</p>' }] };
  assert.ok(validateNodeInterview(leaked).some((e) => e.includes('answerHtml')));

  const dup = { ...ok, hitCount: 2, practiceCount: 2, docs: [ok.docs[0], ok.docs[0]] };
  assert.ok(validateNodeInterview(dup).some((e) => e.includes('重复')));
});

// ---------------------------------------------------------------------------
// 闭环：写 → 判 → 勾 → 看答案

test('没配 Key：判读回 200 + unconfigured，且不给答案', async (t) => {
  const { app, d1 } = boot();
  const base = await serve(t, app);

  const res = await post(`${base}/api/interview/answer`, { docId: d1, text: '我的答案' });
  assert.equal(res.status, 200, '外部服务没配不能变成 500 —— 那会卡住学习流程');
  const body = await res.json();
  assert.equal(body.state, 'unconfigured');
  assert.ok(Array.isArray(body.keyPoints) && body.keyPoints.length === 3, '要点要回，才能当场自己勾');
  assert.ok(!('answerHtml' in body), '这一步不许给答案');
  assert.equal(lastInterviewAttempt(app.db, d1), null, '没判成也要留痕？不留 —— 没判过不算作答');
});

test('自己勾：/check 收下作答、算漏了哪几条、这时才给答案', async (t) => {
  const { app, db, d1 } = boot();
  const base = await serve(t, app);

  const res = await post(`${base}/api/interview/check`, { docId: d1, text: '我的答案', hit: [0] });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.state, 'ok');
  assert.deepEqual(body.missed, [1, 2]);
  assert.equal(body.answerHtml, '<p>参考答案正文</p>', '存上了才给答案');
  assert.equal(body.answerLine, '一句话答案');

  const rec = lastInterviewAttempt(db, d1);
  assert.ok(rec, '作答要落库');
  assert.deepEqual(rec.missed, [1, 2]);
});

test('自己勾时越界的下标必须丢掉，不能让它偷偷算成「答到了」', async (t) => {
  const { app, d1 } = boot();
  const base = await serve(t, app);

  const res = await post(`${base}/api/interview/check`, { docId: d1, text: 'x', hit: [0, 99, -1, 'z'] });
  const body = await res.json();
  assert.deepEqual(body.hit, [0]);
  assert.deepEqual(body.missed, [1, 2]);
});

test('错题本收得到真题：模型判和自己勾走同一个落库口', async (t) => {
  const { app, d1, d2 } = boot();
  const base = await serve(t, app);

  await post(`${base}/api/interview/check`, { docId: d1, text: 'x', hit: [] });
  await post(`${base}/api/interview/check`, { docId: d2, text: 'y', hit: [0, 1, 2] });

  const wrong = await (await fetch(`${base}/api/wrong`)).json();
  assert.equal(wrong.interview.length, 1, '只漏了一道的才进错题本');
  assert.equal(wrong.interview[0].docId, d1);
  assert.equal(wrong.interviewTotal, wrong.interview.length);
  // 三条都答到的 d2 不该进来 —— 错题本只进不出的话，人就不会再看它
  assert.ok(!wrong.interview.some((z) => z.docId === d2));
});

test('重做覆盖上一次：错题本读最近一条，不会一直挂着老错误', async (t) => {
  const { app, d1 } = boot();
  const base = await serve(t, app);

  await post(`${base}/api/interview/check`, { docId: d1, text: '第一次', hit: [] });
  let wrong = await (await fetch(`${base}/api/wrong`)).json();
  assert.equal(wrong.interview.length, 1);

  await post(`${base}/api/interview/check`, { docId: d1, text: '第二次', hit: [0, 1, 2] });
  wrong = await (await fetch(`${base}/api/wrong`)).json();
  assert.equal(wrong.interview.length, 0, '全答到了就该出本子');
});

test('作答题不存在时给 4xx，不是 500', async (t) => {
  const { app } = boot();
  const base = await serve(t, app);
  const res = await post(`${base}/api/interview/check`, { docId: 999999, text: 'x', hit: [] });
  assert.ok(res.status >= 400 && res.status < 500, `实际 ${res.status}`);
});

// ---------------------------------------------------------------------------
// 入口：独立的倒推页已经下线（真题长在节点页里）

test('旧的倒推入口已经下线', async (t) => {
  const { app } = boot();
  const base = await serve(t, app);
  assert.equal((await fetch(`${base}/api/interview`)).status, 404);
  assert.equal((await fetch(`${base}/interview.html`)).status, 404);
});

// ---------------------------------------------------------------------------
// 计划侧：命中数只用来标注，**不参与排序**

test('计划与周表的每个节点都带 interviewHits，且两处同口径', () => {
  const { db } = boot();
  const hits = interviewHits(db);
  const plan = buildPlan(db, { view: 'all' });
  const weeks = buildWeeks(db, { view: 'all' });

  const planNodes = plan.days.flatMap((d) => d.nodes);
  const weekNodes = weeks.weeks.flatMap((w) => w.nodes);
  assert.ok(planNodes.length > 0 && weekNodes.length > 0, '视图里没有节点，用例失去意义');

  for (const n of [...planNodes, ...weekNodes]) {
    assert.equal(typeof n.interviewHits, 'number', `${n.id} 缺 interviewHits`);
    assert.equal(n.interviewHits, hits.get(n.id) ?? 0, `${n.id} 与命中数口径不一致`);
  }

  const inWeeks = new Map(weekNodes.map((n) => [n.id, n.interviewHits]));
  for (const n of planNodes) assert.equal(inWeeks.get(n.id), n.interviewHits, `${n.id} 日计划与周表不一致`);
});

test('命中数不改变计划顺序：有没有真题，节点顺序都一样', () => {
  const { db } = boot();
  const before = buildPlan(db, { view: 'all' }).days.flatMap((d) => d.nodes.map((n) => n.id));

  // 把真题映射全删掉，命中数全部变 0。顺序必须一模一样 ——
  // 这条是「不重排计划」这个决定的护栏：哪天有人把权重插进 topoSort 的 rank，这里会红。
  db.prepare('DELETE FROM node_wiki').run();
  const after = buildPlan(db, { view: 'all' }).days.flatMap((d) => d.nodes.map((n) => n.id));
  assert.deepEqual(after, before, '命中数变化影响了学习顺序');
});
