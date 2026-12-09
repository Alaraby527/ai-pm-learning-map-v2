/**
 * 知识库原文的测试：Markdown 渲染、两张表的访问器、映射重建、两个端点。
 *
 * 这里最重要的一条不是「能返回 200」，而是：
 * **正文一律先转义再插标签**（原文是外部内容，不能让它把站点的 DOM 结构带跑），
 * 以及**来源与许可必须随行携带**（CC BY-NC-SA 4.0 的署名义务，不是可选装饰）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { renderMarkdown } from '../scripts/import-wiki.mjs';
import {
  ensureWikiTables, countWikiRows, listWikiSections, listWikiDocsForNode,
  getWikiDoc, searchWikiDocs, listAllWikiDocs, linkWikiDocs,
} from '../apps/api/db.mjs';
import { createApp } from '../apps/api/server.mjs';

async function boot() {
  const app = createApp({ dbPath: ':memory:', client: {}, log: () => {} });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const db = app.db;
  ensureWikiTables(db);
  return {
    ...app,
    db,
    base,
    async get(path) {
      const res = await fetch(base + path);
      const ct = res.headers.get('content-type') ?? '';
      return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
    },
    async close() {
      app.server.close();
      await once(app.server, 'close');
    },
  };
}

const NOW = new Date('2026-12-10T02:00:00Z');
const SOURCE = 'archlizheng/AIPM-Wiki（测试）';
const LICENSE = 'CC BY-NC-SA 4.0';

function putDoc(db, { path, section = '01-ai-basics', title, markdown }) {
  const html = renderMarkdown(markdown, { docPath: path });
  db.prepare(
    `INSERT INTO wiki_docs (path, section, title, chars, source, license, source_url, markdown, html, imported_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(path, section, title, markdown.length, SOURCE, LICENSE, 'https://github.com/archlizheng/AIPM-Wiki', markdown, html, NOW.toISOString());
  return db.prepare('SELECT id FROM wiki_docs WHERE path = ?').get(path).id;
}

// ---------------------------------------------------------------------------
// 一、Markdown 渲染

test('renderMarkdown：标题降一级（页面自己已有 h1）', () => {
  assert.match(renderMarkdown('# 一级'),
    /<h2>一级<\/h2>/);
  assert.match(renderMarkdown('### 三级'), /<h4>三级<\/h4>/);
});

test('renderMarkdown：原文里的 HTML 一律转义，不能带跑 DOM 结构', () => {
  const html = renderMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>');
  assert.ok(!html.includes('<script>'), '原始 script 标签不许出现在输出里');
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!/<img[^>]*onerror/i.test(html), '正文里的 img 事件属性不许留下');
});

test('renderMarkdown：围栏代码块里的 # 和 | 不被当成结构', () => {
  const html = renderMarkdown('```js\n# 这是注释\nconst a = 1 | 2;\n```');
  assert.ok(html.includes('md-pre'));
  assert.ok(html.includes('# 这是注释'), '代码块内容要原样保留');
  assert.ok(!html.includes('<h2>'), '代码块里的 # 不许变成标题');
});

test('renderMarkdown：表格与引用', () => {
  const table = renderMarkdown('| 项 | 值 |\n| --- | --- |\n| 延迟 | 200ms |');
  assert.ok(table.includes('md-table'));
  assert.ok(table.includes('<th>项</th>'));
  assert.ok(table.includes('<td>200ms</td>'));
  const quote = renderMarkdown('> 一句话\n> 第二行');
  assert.ok(quote.includes('<blockquote>'));
});

test('renderMarkdown：相对链接改写成站内阅读页，外链带 noopener', () => {
  const rel = renderMarkdown('[看这篇](ai prd guide.md)', { docPath: '02-pm-skills/README.md' });
  assert.ok(rel.includes('/wiki.html?path=02-pm-skills%2Fai%20prd%20guide.md'), `相对链接没改写：${rel}`);
  const ext = renderMarkdown('[GitHub](https://github.com/x/y)');
  assert.ok(ext.includes('target="_blank"'));
  assert.ok(ext.includes('rel="noopener noreferrer"'));
});

test('renderMarkdown：任务清单与加粗/行内代码', () => {
  const md = '- [ ] 还没做\n- [x] 做完了\n\n**粗** 与 `code`';
  const html = renderMarkdown(md);
  assert.ok(html.includes('☐ 还没做'));
  assert.ok(html.includes('☑ 做完了'));
  assert.ok(html.includes('<strong>粗</strong>'));
  assert.ok(html.includes('<code>code</code>'));
});

// ---------------------------------------------------------------------------
// 二、访问器

test('建表幂等，且空库时各访问器不炸', async () => {
  const app = await boot();
  try {
    ensureWikiTables(app.db);
    ensureWikiTables(app.db);
    assert.deepEqual(countWikiRows(app.db), { wiki_docs: 0, node_wiki: 0 });
    assert.deepEqual(listWikiSections(app.db), []);
    assert.deepEqual(listAllWikiDocs(app.db), []);
    assert.equal(getWikiDoc(app.db, '没有这篇.md'), null);
    assert.deepEqual(listWikiDocsForNode(app.db, 'f-role'), []);
  } finally {
    await app.close();
  }
});

test('搜索：标题命中的排在只命中正文的前面；分区过滤生效', async () => {
  const app = await boot();
  try {
    putDoc(app.db, { path: 'a/标题命中.md', title: 'PRD 怎么写', markdown: '正文里没有那个词' });
    putDoc(app.db, { path: 'a/正文命中.md', title: '另一篇', markdown: '正文里出现了 PRD 这个词' });
    putDoc(app.db, { path: 'b/别的分区.md', section: '04-interview', title: 'PRD 面试题', markdown: '正文' });
    const hits = searchWikiDocs(app.db, { q: 'PRD' });
    assert.equal(hits.length, 3);
    assert.equal(hits[0].title, 'PRD 怎么写', '标题命中要排最前');
    assert.ok(hits.every((h) => typeof h.snippet === 'string' && h.snippet.length > 0));
    const only = searchWikiDocs(app.db, { q: 'PRD', section: '04-interview' });
    assert.equal(only.length, 1);
    assert.equal(only[0].section, '04-interview');
    // 空 q = 不加过滤（端点走的是 listAllWikiDocs，这里只保证语义一致）
    assert.equal(searchWikiDocs(app.db, {}).length, 3);
    assert.equal(listAllWikiDocs(app.db).length, 3);
    assert.deepEqual(listWikiSections(app.db).map((s) => s.section), ['01-ai-basics', '04-interview']);
  } finally {
    await app.close();
  }
});

test('映射：整表重建，认不出的 path 与 node id 被报出来而不是静默丢', async () => {
  const app = await boot();
  try {
    putDoc(app.db, { path: 'x/一.md', title: '一', markdown: '正文一' });
    putDoc(app.db, { path: 'x/二.md', title: '二', markdown: '正文二' });
    const r = linkWikiDocs(
      app.db,
      { 'x/一.md': ['f-role', 'f-prd'], 'x/二.md': ['f-role'], '不存在的.md': ['f-role'] },
      { 'x/一.md': '讲 PRD 的写法' }
    );
    assert.equal(r.linked, 3);
    assert.deepEqual(r.unknownDocs, ['不存在的.md']);
    assert.deepEqual(r.unknownNodes, []);
    const bad = linkWikiDocs(app.db, { 'x/一.md': ['根本没有这个节点'] });
    assert.deepEqual(bad.unknownNodes, ['根本没有这个节点']);
    assert.equal(bad.linked, 0);
    // 重建是整表替换：上一次的挂载不该留下来
    assert.deepEqual(listWikiDocsForNode(app.db, 'f-prd'), []);
  } finally {
    await app.close();
  }
});

test('getWikiDoc 带回 html、许可与它挂载的节点', async () => {
  const app = await boot();
  try {
    putDoc(app.db, { path: 'x/一.md', title: '一', markdown: '# 标题\n\n正文' });
    linkWikiDocs(app.db, { 'x/一.md': ['f-role'] }, { 'x/一.md': '讲角色' });
    const doc = getWikiDoc(app.db, 'x/一.md');
    assert.equal(doc.title, '一');
    assert.equal(doc.license, LICENSE);
    assert.equal(doc.source, SOURCE);
    assert.ok(doc.sourceUrl.includes('AIPM-Wiki'));
    assert.ok(doc.html.includes('<h2>标题</h2>'));
    assert.deepEqual(doc.nodes.map((n) => n.id), ['f-role']);
    assert.equal(listWikiDocsForNode(app.db, 'f-role')[0].note, '讲角色');
  } finally {
    await app.close();
  }
});

// ---------------------------------------------------------------------------
// 三、端点

test('GET /api/wiki：搜索、分区、空库都不报错', async () => {
  const app = await boot();
  try {
    putDoc(app.db, { path: 'x/一.md', title: 'PRD 怎么写', markdown: '正文' });
    const all = await app.get('/api/wiki');
    assert.equal(all.status, 200);
    assert.equal(all.body.count, 1);
    assert.equal(all.body.items.length, 1);
    assert.equal(all.body.sections[0].count, 1);
    const q = await app.get('/api/wiki?q=PRD');
    assert.equal(q.body.items.length, 1);
    assert.ok(q.body.items[0].snippet.length > 0);
    const none = await app.get('/api/wiki?q=不存在的词');
    assert.equal(none.status, 200);
    assert.deepEqual(none.body.items, []);
  } finally {
    await app.close();
  }
});

test('GET /api/wiki/doc：缺 path 给 400，查不到给 404，查到给全文', async () => {
  const app = await boot();
  try {
    putDoc(app.db, { path: 'x/一.md', title: '一', markdown: '# 标题\n\n正文内容' });
    linkWikiDocs(app.db, { 'x/一.md': ['f-role'] });
    assert.equal((await app.get('/api/wiki/doc')).status, 400);
    assert.equal((await app.get('/api/wiki/doc?path=没有.md')).status, 404);
    const ok = await app.get('/api/wiki/doc?path=' + encodeURIComponent('x/一.md'));
    assert.equal(ok.status, 200);
    assert.equal(ok.body.doc.title, '一');
    assert.equal(ok.body.doc.license, LICENSE);
    assert.equal(ok.body.doc.nodes[0].id, 'f-role');
  } finally {
    await app.close();
  }
});

test('节点端点带上该节点的原文清单，健康检查带上知识库行数', async () => {
  const app = await boot();
  try {
    putDoc(app.db, { path: 'x/一.md', title: '一', markdown: '正文' });
    linkWikiDocs(app.db, { 'x/一.md': ['f-role'] });
    const node = await app.get('/api/node/f-role');
    assert.equal(node.status, 200);
    assert.ok(Array.isArray(node.body.wiki));
    assert.equal(node.body.wiki.length, 1);
    assert.equal(node.body.wiki[0].path, 'x/一.md');
    assert.equal(node.body.wiki[0].license, LICENSE);
    const empty = await app.get('/api/node/f-prd');
    assert.deepEqual(empty.body.wiki, []);
    const health = await app.get('/api/health');
    assert.deepEqual(health.body.wiki, { wiki_docs: 1, node_wiki: 1 });
  } finally {
    await app.close();
  }
});
