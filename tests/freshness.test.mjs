/**
 * 知识库新鲜度的测试：核对上游差集、拉取补齐、重挂节点、三个端点。
 *
 * 这里真正要守住的是三件事，而不是「能返回 200」：
 *   1. **只增不删**：上游删掉的篇目只报出来，绝不自动从站内移除（用户可能正在读它）。
 *   2. **单篇失败不毁掉整轮**：与资源同步同一条规矩，取不回来的那篇记账、下次再补。
 *   3. **拉回来的篇目必须带署名与许可**：CC BY-NC-SA 4.0 的署名是许可义务，不是装饰。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { initDb, ensureWikiTables, getUpstreamCheck, saveUpstreamCheck } from '../apps/api/db.mjs';
import { checkUpstream, checkIsFresh, pullMissing, freshnessSummary, UPSTREAM, CHECK_MAX_AGE_HOURS } from '../apps/api/wiki.mjs';
import { createApp } from '../apps/api/server.mjs';

const NOW = new Date('2026-12-10T00:00:00Z');

/** 假 GitHub 客户端：只实现 wiki.mjs 用到的那三个方法，行为可控、不发网络。 */
function fakeClient({ paths = [], sha = 'abc123', commitAt = '2026-10-18T04:26:41Z', truncated = false, treeError = null, raw = {} } = {}) {
  const calls = { tree: 0, commit: 0, raw: [] };
  return {
    calls,
    async tree() {
      calls.tree += 1;
      if (treeError) return { ok: false, error: treeError };
      return { ok: true, data: { paths: paths.map((p) => `${UPSTREAM.dir}/${p}`), truncated } };
    },
    async latestCommit() {
      calls.commit += 1;
      return { ok: true, data: { sha, commitAt, message: 'x' } };
    },
    async rawFile(_repo, fullPath) {
      calls.raw.push(fullPath);
      const rel = fullPath.slice(UPSTREAM.dir.length + 1);
      const body = raw[rel];
      if (body === undefined) return { ok: false, error: `404 ${rel}` };
      if (body instanceof Error) return { ok: false, error: body.message };
      return { ok: true, text: body };
    },
  };
}

function memDb() {
  const db = initDb(':memory:');
  ensureWikiTables(db);
  return db;
}

function seedDoc(db, path, { title = 'T', markdown = '# T\n\n正文' } = {}) {
  db.prepare(
    `INSERT INTO wiki_docs (path, section, title, chars, source, license, source_url, markdown, html, imported_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(path, path.split('/')[0], title, markdown.length, 'seed', 'CC BY-NC-SA 4.0', UPSTREAM.url, markdown, '<p>正文</p>', NOW.toISOString());
}

test('核对：算出「上游有站内没有」与「站内还留着上游已删」两个差集', async () => {
  const db = memDb();
  seedDoc(db, 'a/kept.md');
  seedDoc(db, 'a/gone.md');

  const client = fakeClient({ paths: ['a/kept.md', 'a/brand-new.md'] });
  const row = await checkUpstream(db, client, { now: NOW });

  assert.deepEqual(row.missing, ['a/brand-new.md']);
  assert.deepEqual(row.removed, ['a/gone.md']);
  assert.equal(row.upstreamCount, 2);
  assert.equal(row.localCount, 2);
  assert.equal(row.error, null);
  assert.equal(row.sha, 'abc123');
  // 结果必须落库：页面靠它显示「上次核对于何时」，不然每次开首页都要重打 GitHub
  assert.deepEqual(getUpstreamCheck(db).missing, ['a/brand-new.md']);
});

test('核对失败也落库：把失败显示出来，比假装成功有价值', async () => {
  const db = memDb();
  seedDoc(db, 'a/x.md');
  const row = await checkUpstream(db, fakeClient({ treeError: '触发限流' }), { now: NOW });

  assert.equal(row.error, '触发限流');
  assert.equal(row.upstreamCount, null, '取不到上游就写 null，不能拿 0 冒充「上游一篇都没有」');
  assert.equal(row.localCount, 1, '本地篇数仍然要报出来');
  assert.equal(getUpstreamCheck(db).error, '触发限流');
});

test('上游文件树被截断时必须示警，否则「本地都齐了」可能是假的', async () => {
  const db = memDb();
  const row = await checkUpstream(db, fakeClient({ paths: ['a/x.md'], truncated: true }), { now: NOW });
  assert.match(row.error, /截断/);
});

test('checkIsFresh：没核对过、核对失败过、过期，都算不新鲜', () => {
  assert.equal(checkIsFresh(null, { now: NOW }), false);
  assert.equal(checkIsFresh({ checkedAt: NOW.toISOString(), error: 'x' }, { now: NOW }), false);

  const anHourAgo = new Date(NOW.getTime() - 3600_000).toISOString();
  assert.equal(checkIsFresh({ checkedAt: anHourAgo }, { now: NOW }), true);

  const justOver = new Date(NOW.getTime() - (CHECK_MAX_AGE_HOURS + 1) * 3600_000).toISOString();
  assert.equal(checkIsFresh({ checkedAt: justOver }, { now: NOW }), false);
});

test('拉取：只拉缺的那几篇，拉完立刻重核，缺的归零', async () => {
  const db = memDb();
  seedDoc(db, 'a/have.md');
  const client = fakeClient({
    paths: ['a/have.md', 'a/new.md'],
    raw: { 'a/new.md': '# 新篇目\n\n这是正文，够长以便渲染。' },
  });

  const res = await pullMissing(db, client, { now: NOW, sleep: async () => {} });

  assert.deepEqual(res.added, ['a/new.md']);
  assert.deepEqual(res.failed, []);
  assert.deepEqual(client.calls.raw, [`${UPSTREAM.dir}/a/new.md`], '不该重下站内已有的篇目');
  assert.deepEqual(getUpstreamCheck(db).missing, [], '页面上的「还差几篇」必须马上归零，不能留旧数字骗人');
  assert.equal(db.prepare('SELECT COUNT(*) c FROM wiki_docs').get().c, 2);
});

test('拉回来的篇目必须带署名与许可，并渲染成正文', async () => {
  const db = memDb();
  const client = fakeClient({
    paths: ['02-pm-skills/new.md'],
    raw: { '02-pm-skills/new.md': '# 标题在这\n\n## 小节\n\n正文内容若干。' },
  });
  await pullMissing(db, client, { now: NOW, sleep: async () => {} });

  const doc = db.prepare('SELECT * FROM wiki_docs WHERE path = ?').get('02-pm-skills/new.md');
  assert.equal(doc.title, '标题在这', '标题该从正文的一级标题取，而不是拿文件名凑');
  assert.equal(doc.section, '02-pm-skills');
  assert.equal(doc.license, 'CC BY-NC-SA 4.0');
  assert.equal(doc.source_url, UPSTREAM.url);
  assert.match(doc.source, /直接取自上游仓库/, '来源要能说明这一篇是怎么来的');
  assert.match(doc.html, /<h2/, '正文要渲染，运行时不解析 Markdown');
});

test('单篇取不回来只记账，不毁掉整轮', async () => {
  const db = memDb();
  const client = fakeClient({
    paths: ['a/ok.md', 'a/bad.md'],
    raw: { 'a/ok.md': '# 好的\n\n正文。', 'a/bad.md': new Error('网络错误：ECONNRESET') },
  });

  const res = await pullMissing(db, client, { now: NOW, sleep: async () => {} });

  assert.deepEqual(res.added, ['a/ok.md'], '好的一篇要进库');
  assert.equal(res.failed.length, 1);
  assert.equal(res.failed[0].path, 'a/bad.md');
  assert.match(res.failed[0].error, /ECONNRESET/);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM wiki_docs WHERE path = ?').get('a/bad.md').c, 0);
});

test('没有差异时拉取不发任何请求', async () => {
  const db = memDb();
  seedDoc(db, 'a/only.md');
  const client = fakeClient({ paths: ['a/only.md'] });
  const res = await pullMissing(db, client, { now: NOW, sleep: async () => {} });

  assert.equal(res.added.length, 0);
  assert.equal(res.total, 0);
  assert.equal(client.calls.raw.length, 0, '没缺的就不该打 GitHub');
});

test('汇总：给出「没挂到节点的原文」篇数，让拉进来的新内容不至于悄悄沉底', async () => {
  const db = memDb();
  seedDoc(db, 'a/linked.md');
  seedDoc(db, 'a/loose.md');
  db.prepare('INSERT OR IGNORE INTO node_wiki (node_id, doc_id, note) VALUES (?,?,?)').run(
    'foundation',
    db.prepare('SELECT id FROM wiki_docs WHERE path = ?').get('a/linked.md').id,
    '说明'
  );
  saveUpstreamCheck(db, { checkedAt: NOW.toISOString(), upstreamCount: 2, localCount: 2, missing: [], removed: [] });

  // 传 NOW：不传的话 `fresh` 是拿真实时钟去比一个固定的 checkedAt，
  // 这条断言会随着墙上时间推移自己变红（2026-12-13 真的红过一次）。
  const w = freshnessSummary(db, { now: NOW }).wiki;
  assert.equal(w.local, 2);
  assert.equal(w.unlinked, 1);
  assert.equal(w.linkedNodes, 1);
  assert.equal(w.totalNodes, db.prepare('SELECT COUNT(*) c FROM nodes').get().c);
  assert.equal(w.fresh, true);
});

test('端点：/api/freshness 只读本地，/api/freshness/check 才打 GitHub', async () => {
  const client = fakeClient({ paths: ['a/x.md'] });
  const app = createApp({ dbPath: ':memory:', client, log: () => {} });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const before = await (await fetch(`${base}/api/freshness`)).json();
    assert.equal(before.wiki.upstream, null, '开首页不该等 GitHub');
    assert.equal(client.calls.tree, 0, 'GET 汇总不许发网络请求');

    const after = await (await fetch(`${base}/api/freshness/check`, { method: 'POST' })).json();
    assert.equal(after.ok, true);
    assert.equal(after.wiki.upstream, 1);
    assert.equal(client.calls.tree, 1);
  } finally {
    app.server.close();
  }
});

test('端点：POST /api/wiki/pull 把缺的篇目拉进来，随后站内读得到', async () => {
  const client = fakeClient({
    paths: ['a/pulled.md'],
    raw: { 'a/pulled.md': '# 拉进来的\n\n正文内容。' },
  });
  const app = createApp({ dbPath: ':memory:', client, log: () => {} });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    await fetch(`${base}/api/freshness/check`, { method: 'POST' });
    const pull = await (await fetch(`${base}/api/wiki/pull`, { method: 'POST' })).json();
    assert.deepEqual(pull.added, ['a/pulled.md']);
    assert.equal(pull.wiki.missing.length, 0);

    const doc = await (await fetch(`${base}/api/wiki/doc?path=${encodeURIComponent('a/pulled.md')}`)).json();
    assert.equal(doc.doc.title, '拉进来的');
    assert.equal(doc.doc.license, 'CC BY-NC-SA 4.0');
  } finally {
    app.server.close();
  }
});

test('端点：拉取遇到上游没写的篇目时，失败要能被前端看见', async () => {
  // 上游列得出路径，但正文取不回来（权限/限流/临时故障）—— 不能静默算成功
  const client = fakeClient({ paths: ['a/x.md'], raw: {} });
  const app = createApp({ dbPath: ':memory:', client, log: () => {} });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    await fetch(`${base}/api/freshness/check`, { method: 'POST' });
    const pull = await (await fetch(`${base}/api/wiki/pull`, { method: 'POST' })).json();
    assert.equal(pull.added.length, 0);
    assert.equal(pull.failed.length, 1);
  } finally {
    app.server.close();
  }
});
