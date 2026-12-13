/**
 * 真题倒推：把「面试里被问得最多的是什么」算出来。
 *
 * 这一层的风险不在算错，而在**算出一个没法对账的数**：命中数变了，没人能说清
 * 是哪篇真题、哪句话把它加上去的。所以测试盯三件事：
 *   1. 数字与清单必须自洽（hitCount 就是 docs 的条数，不是另算一遍）；
 *   2. 数字必须能追溯到 node_wiki 里真实存在的映射，且那篇真题真的在 wiki_docs 里；
 *   3. 元节点（「怎么面试」）不参与排序，但照样报出来，不藏数据。
 *
 * 用自带的夹具而不是 data/app.db：真库随时会被编辑，测试要的是固定的那一份。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../apps/api/server.mjs';
import { buildInterviewPriority, interviewHits, interviewDocsForNode, ensureWikiTables } from '../apps/api/db.mjs';
import { validateInterviewPayload, INTERVIEW_SECTION, INTERVIEW_META_NODES } from '../packages/contracts/index.mjs';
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

/**
 * 夹具：3 道真题、1 篇非真题、4 条映射。
 * 故意让第 1 道真题同时挂两个节点 —— 一篇真题连着问几个知识点是常态，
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

  return { app, db };
}

test('每个节点的 hitCount 就是它挂着的真题条数', () => {
  const { db } = boot();
  const data = buildInterviewPriority(db);
  const byId = new Map(data.nodes.map((n) => [n.id, n]));

  assert.equal(byId.get('a-rag').hitCount, 2);
  assert.equal(byId.get('a-agent').hitCount, 1);
  for (const n of data.nodes) assert.equal(n.hitCount, n.docs.length, `${n.id} 的计数与清单不符`);
  assert.deepEqual(validateInterviewPayload(data), []);
});

test('同一道真题挂到两个节点时，两个节点都记 1 条，不是把总数算成 1', () => {
  const { db } = boot();
  const data = buildInterviewPriority(db);
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const shared = '04-interview/basics/what-is-agent.md';
  assert.ok(byId.get('a-rag').docs.some((d) => d.path === shared));
  assert.ok(byId.get('a-agent').docs.some((d) => d.path === shared));
  // 总数报的是「库里有几篇真题」，不是「映射有几条」—— 155 条映射对应 94 篇，别混。
  assert.equal(data.totalDocs, 3);
});

test('顺序按命中数降序，同数按层再按 id —— 两次调用必须给出同一个顺序', () => {
  const { db } = boot();
  const a = buildInterviewPriority(db).nodes.map((n) => n.id);
  const b = buildInterviewPriority(db).nodes.map((n) => n.id);
  assert.deepEqual(a, b, '同一份数据两次调用顺序不同，说明排序键不够确定');
  assert.equal(a[0], 'a-rag', `命中最多的该排第一，实际是 ${a[0]}`);
});

test('元节点不参与排序，但照样报出来（不藏数据）', () => {
  const { db } = boot();
  const data = buildInterviewPriority(db);
  for (const id of INTERVIEW_META_NODES) {
    assert.ok(!data.nodes.some((n) => n.id === id), `${id} 不该出现在排序里`);
  }
  const meta = data.meta.find((m) => m.id === 's-interview');
  assert.ok(meta, 's-interview 该出现在 meta 里');
  assert.equal(meta.hitCount, 1);
});

test('非面试分区的文档不算命中', () => {
  const { db } = boot();
  const data = buildInterviewPriority(db);
  const all = data.nodes.flatMap((n) => n.docs.map((d) => d.path));
  assert.ok(!all.includes('01-ai-basics/llm/token.md'), '01-ai-basics 的文档不该被算成真题');
});

test('没有真题映射的节点返回空数组而不是抛错', () => {
  const { db } = boot();
  assert.deepEqual(interviewDocsForNode(db, 'f-prd'), []);
});

test('interviewHits 与 buildInterviewPriority 对同一个节点给出同一个数', () => {
  const { db } = boot();
  const hits = interviewHits(db);
  for (const n of buildInterviewPriority(db).nodes) {
    assert.equal(hits.get(n.id), n.hitCount, `${n.id} 两处口径不一致`);
  }
});

test('GET /api/interview 通过契约校验，且 totalDocs 与库里真题篇数一致', async (t) => {
  const { app, db } = boot();
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const port = app.server.address().port;
  t.after(async () => {
    app.server.close();
    await once(app.server, 'close');
  });

  const res = await fetch(`http://127.0.0.1:${port}/api/interview`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(validateInterviewPayload(body), []);

  const inDb = db.prepare('SELECT COUNT(*) AS c FROM wiki_docs WHERE section = ?').get(INTERVIEW_SECTION).c;
  assert.equal(body.totalDocs, inDb);
  assert.ok(body.nodes.length > 0, '倒推表不该是空的');
});

test('地图接口的每个节点都带 interviewHits，且与倒推表口径一致', async (t) => {
  const { app } = boot();
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const port = app.server.address().port;
  t.after(async () => {
    app.server.close();
    await once(app.server, 'close');
  });

  const map = await (await fetch(`http://127.0.0.1:${port}/api/map?view=all`)).json();
  const byId = new Map(buildInterviewPriority(app.db).nodes.map((n) => [n.id, n.hitCount]));
  let seen = 0;
  for (const layer of map.layers) {
    for (const n of layer.nodes) {
      assert.equal(typeof n.interviewHits, 'number', `${n.id} 缺 interviewHits`);
      if (byId.has(n.id)) {
        assert.equal(n.interviewHits, byId.get(n.id), `${n.id} 地图与倒推表不一致`);
        seen += 1;
      }
    }
  }
  assert.ok(seen >= 2, `地图上没有节点被比对到，用例失去意义（seen=${seen}）`);
});

test('节点接口带上这个节点的真题清单与次数', async (t) => {
  const { app } = boot();
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const port = app.server.address().port;
  t.after(async () => {
    app.server.close();
    await once(app.server, 'close');
  });

  const rag = await (await fetch(`http://127.0.0.1:${port}/api/node/a-rag`)).json();
  assert.equal(rag.interview.hitCount, 2);
  assert.equal(rag.interview.docs.length, 2);

  // 没有真题的节点：给 0 和空数组，页面靠它决定整节不出现。
  const prd = await (await fetch(`http://127.0.0.1:${port}/api/node/f-prd`)).json();
  assert.equal(prd.interview.hitCount, 0);
  assert.deepEqual(prd.interview.docs, []);
});

// ---------------------------------------------------------------------------
// 计划侧：命中数只用来标注，**不参与排序**

test('计划与周表的每个节点都带 interviewHits，且与倒推表同口径', () => {
  const { db } = boot();
  const hits = interviewHits(db);
  const plan = buildPlan(db, { view: 'all' });
  const weeks = buildWeeks(db, { view: 'all' });

  const planNodes = plan.days.flatMap((d) => d.nodes);
  const weekNodes = weeks.weeks.flatMap((w) => w.nodes);
  assert.ok(planNodes.length > 0 && weekNodes.length > 0, '视图里没有节点，用例失去意义');

  for (const n of [...planNodes, ...weekNodes]) {
    assert.equal(typeof n.interviewHits, 'number', `${n.id} 缺 interviewHits`);
    assert.equal(n.interviewHits, hits.get(n.id) ?? 0, `${n.id} 与倒推表口径不一致`);
  }

  // 同一份节点在两处必须给出同一个数 —— 一处漏改，两张表就会各说各话。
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
