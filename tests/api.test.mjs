import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../apps/api/server.mjs';
import { getStats, countRows } from '../apps/api/db.mjs';
import { validateMapPayload, validatePlanPayload, validateWeeksPayload, validateSelfTestPayload, VIEWS, JUDGE_DEFAULTS } from '../packages/contracts/index.mjs';

/** 起一个内存数据库的服务，端口让系统分配。 */
async function boot() {
  const client = {
    repo: async (name) => ({ ok: true, data: { full_name: name, stars: 4242, pushed_at: '2026-11-20T00:00:00Z', license: 'MIT', archived: false, topics: ['llm'] } }),
    searchRepos: async () => ({
      ok: true,
      data: [{ full_name: 'fresh/new-repo', stars: 8000, pushed_at: '2026-11-20T00:00:00Z', archived: false, description: 'llm agent product', topics: ['rag'] }],
    }),
  };
  const app = createApp({ dbPath: ':memory:', client, log: () => {} });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const { port } = app.server.address();
  const base = `http://127.0.0.1:${port}`;
  return {
    ...app,
    base,
    async get(path) {
      const res = await fetch(base + path);
      const ct = res.headers.get('content-type') ?? '';
      return { status: res.status, headers: res.headers, body: ct.includes('json') ? await res.json() : await res.text() };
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

test('GET /api/map 通过契约校验，且数字与数据库一致', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { status, body } = await app.get('/api/map?view=all');
  assert.equal(status, 200);
  assert.deepEqual(validateMapPayload(body), []);
  const rows = countRows(app.db);
  assert.equal(body.stats.nodeCount, rows.nodes);
  assert.equal(body.stats.resourceCount, rows.resources);
});

test('GET /api/map 四档视图：三档互不相交，合起来正好是全图', async (t) => {
  // 这条是用户 2026-12-10 报障的正面断言。他原话是「你的入门进阶和面试晋升，内容有重叠」——
  // 所以这里不只数个数，而是逐 id 证明三个档位没有交集、并集等于全图。
  const app = await boot();
  t.after(() => app.close());

  const byView = {};
  const ordinals = {};
  for (const view of VIEWS) {
    const { status, body } = await app.get(`/api/map?view=${view}`);
    assert.equal(status, 200);
    assert.deepEqual(validateMapPayload(body), []);
    // 只断言 stats.nodeCount 是抓不到「统计过滤了层、列表没过滤节点」这个 bug 的：
    // 曾经呈现出来的就是「入门视图写着 19 个必学，页面却列出 44 个节点」。
    const ids = body.layers.flatMap((l) => l.nodes.map((n) => n.id));
    assert.equal(ids.length, body.stats.nodeCount, `${view} 视图：列出的节点数必须等于统计数`);
    byView[view] = ids;
    ordinals[view] = body.layers.filter((l) => l.nodes.length > 0).map((l) => l.ordinal);
  }

  const three = ['beginner', 'advanced', 'career'];
  for (let i = 0; i < three.length; i += 1) {
    for (let j = i + 1; j < three.length; j += 1) {
      const dup = byView[three[i]].filter((id) => byView[three[j]].includes(id));
      assert.deepEqual(dup, [], `${three[i]} 与 ${three[j]} 之间有重叠：${dup}`);
    }
  }
  const union = three.flatMap((v) => byView[v]);
  assert.equal(new Set(union).size, union.length, '三档之间有重复，并集会小于三者之和');
  assert.deepEqual([...union].sort(), [...byView.all].sort(), '三档并集必须正好是全图，不多不少');

  assert.deepEqual(ordinals, { beginner: [1, 2], advanced: [3, 4], career: [5], all: [1, 2, 3, 4, 5] });

  // 用户点名要看的那一条：「AI 产品经理到底在做什么」只该出现在入门档。
  // 这是把报障原句钉成测试，而不是钉成一句注释。
  assert.ok(byView.beginner.includes('f-role'), '入门档应当有「AI 产品经理到底在做什么」');
  assert.ok(!byView.career.includes('f-role'), '面试与晋升档里不该再出现「AI 产品经理到底在做什么」');
});

test('GET /api/map 非法视图返回 400', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { status, body } = await app.get('/api/map?view=expert');
  assert.equal(status, 400);
  assert.ok(body.error.includes('未知视图'));
});

test('GET /api/node/:id 返回资源与依赖', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { status, body } = await app.get('/api/node/a-rag');
  assert.equal(status, 200);
  assert.equal(body.node.id, 'a-rag');
  assert.ok(body.resources.length > 0);
  assert.ok(body.resources.every((r) => r.url.startsWith('https://github.com/')));
});

test('GET /api/node/:id 不存在返回 404', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { status } = await app.get('/api/node/does-not-exist');
  assert.equal(status, 404);
});

test('GET /api/plan 通过契约校验，不同时长天数不同', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const a = await app.get('/api/plan?hours=1&view=all');
  const b = await app.get('/api/plan?hours=2&view=all');
  assert.equal(a.status, 200);
  assert.deepEqual(validatePlanPayload(a.body), []);
  assert.deepEqual(validatePlanPayload(b.body), []);
  assert.ok(b.body.totalDays < a.body.totalDays);
});

test('GET /api/plan 非法时长返回 400 而不是 500', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { status, body } = await app.get('/api/plan?hours=abc');
  assert.equal(status, 400);
  assert.ok(body.error);
});

test('POST /api/progress 写入后 map 与 plan 同步反映', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const post = await app.post('/api/progress', { nodeId: 'f-role', status: 'done' });
  assert.equal(post.status, 200);
  const map = await app.get('/api/map?view=all');
  assert.equal(map.body.stats.doneCount, 1);
  const node = map.body.layers[0].nodes.find((n) => n.id === 'f-role');
  assert.equal(node.status, 'done');
});

test('POST /api/progress 非法状态返回 400', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { status } = await app.post('/api/progress', { nodeId: 'f-role', status: 'nope' });
  assert.equal(status, 400);
});

test('POST /api/sync metadata 更新 star 并记录 run', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { status, body } = await app.post('/api/sync', { kind: 'metadata' });
  assert.equal(status, 200);
  assert.ok(body.fetched > 0);
  const res = await app.get('/api/resources');
  assert.ok(res.body.items.every((r) => r.stars === 4242));
  const runs = await app.get('/api/sync');
  assert.equal(runs.body.runs[0].kind, 'metadata');
});

test('候选必须先确认才入库（人工闸门的 API 层证据）', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const before = countRows(app.db).resources;

  await app.post('/api/sync', { kind: 'discovery' });
  const list = await app.get('/api/candidates');
  const cand = list.body.items.find((c) => c.full_name === 'fresh/new-repo');
  assert.ok(cand, '发现任务应产生候选');
  assert.equal(countRows(app.db).resources, before, '仅仅发现不应入库');

  const ok = await app.post(`/api/candidates/${cand.id}/confirm`);
  assert.equal(ok.status, 200);
  assert.equal(countRows(app.db).resources, before + 1, '确认后才入库');
});

test('GET /api/candidates 每条都带中文判读，且层的中文名来自库里的 layers 表', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  // 用一条已判读过的仓库 + 一条没判读过的，两种都要覆盖。
  app.db
    .prepare(
      "INSERT INTO candidates (full_name, stars, pushed_at, score, verdict, reason, description, topics_json, discovered_at) VALUES (?,?,?,?,?,?,?,?,?)",
    )
    .run('langgenius/dify', 162655, '2026-12-01T00:00:00Z', 0.99, 'pending', 't', 'LLM app dev platform', '["llm"]', '2026-12-10T00:00:00Z');
  app.db
    .prepare(
      "INSERT INTO candidates (full_name, stars, pushed_at, score, verdict, reason, description, topics_json, discovered_at) VALUES (?,?,?,?,?,?,?,?,?)",
    )
    .run('nobody/unknown-repo', 5, '2026-12-01T00:00:00Z', 0.1, 'pending', 't', 'some repo', '[]', '2026-12-10T00:00:00Z');

  const { body } = await app.get('/api/candidates');
  const dify = body.items.find((c) => c.full_name === 'langgenius/dify');
  const unknown = body.items.find((c) => c.full_name === 'nobody/unknown-repo');

  assert.equal(dify.glossed, true);
  assert.ok(dify.gloss.what.includes('可视化'), '判读要真的是中文解释');
  assert.equal(dify.gloss.layer, 'ai-design');
  // 层名必须与库里 layers 表的 title 一致，不能在 gloss.mjs 里另抄一份。
  const dbTitle = app.db.prepare("SELECT title FROM layers WHERE id = 'ai-design'").get().title;
  assert.equal(dify.gloss.layerTitle, dbTitle);
  assert.equal(dify.gloss.role, 'tool');
  assert.equal(dify.inMap, false);

  assert.equal(unknown.glossed, false, '没判读过的必须是 false');
  assert.equal(unknown.gloss.what, '', '没判读过的不能编中文');
  assert.equal(unknown.gloss.layerTitle, null);
});

test('GET /api/candidates 标出已经在图里的仓库，免得让人确认第二次', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const inMap = app.db.prepare('SELECT full_name FROM resources LIMIT 1').get().full_name;
  app.db
    .prepare(
      "INSERT INTO candidates (full_name, stars, pushed_at, score, verdict, reason, description, topics_json, discovered_at) VALUES (?,?,?,?,?,?,?,?,?)",
    )
    .run(inMap, 1, '2026-12-01T00:00:00Z', 0.5, 'pending', 't', '', '[]', '2026-12-10T00:00:00Z');
  const { body } = await app.get('/api/candidates');
  assert.equal(body.items.find((c) => c.full_name === inMap).inMap, true);
});

test('拒绝候选后再确认被挡住', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  await app.post('/api/sync', { kind: 'discovery' });
  const list = await app.get('/api/candidates');
  const cand = list.body.items[0];
  await app.post(`/api/candidates/${cand.id}/reject`);
  const again = await app.post(`/api/candidates/${cand.id}/confirm`);
  assert.equal(again.status, 400);
});

test('首页服务端渲染的数字与 /api/map、数据库三方一致', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const html = (await app.get('/')).body;
  const stats = getStats(app.db);

  const grab = (id) => {
    const m = html.match(new RegExp(`id="${id}">([^<]+)<`));
    return m ? m[1].trim() : null;
  };
  assert.equal(Number(grab('s-nodes')), stats.nodeCount, '首页节点数应等于数据库节点数');
  assert.equal(Number(grab('s-res')), stats.resourceCount);
  assert.equal(Number(grab('s-done')), stats.doneCount);

  const api = await app.get('/api/map?view=all');
  assert.equal(api.body.stats.nodeCount, stats.nodeCount);
  assert.equal(api.body.stats.resourceCount, stats.resourceCount);
  assert.ok(!html.includes('{{'), '首页不应残留未替换的占位符');
});

test('详情页与计划页可访问且注入 boot 数据', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  for (const path of ['/node.html', '/plan.html', '/candidates.html']) {
    const { status, body } = await app.get(path);
    assert.equal(status, 200, `${path} 应可访问`);
    assert.ok(body.includes('window.__BOOT__'), `${path} 应注入 boot 数据`);
  }
});

test('契约文件对前端可访问', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { status, body } = await app.get('/contracts.js');
  assert.equal(status, 200);
  assert.ok(body.includes('export const LAYER_IDS'));
});

test('静态资源可访问，穿越路径被挡住', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  assert.equal((await app.get('/style.css')).status, 200);
  assert.equal((await app.get('/index.js')).status, 200);
  const traversal = await fetch(`${app.base}/../package.json`);
  assert.ok([403, 404].includes(traversal.status));
});

test('未知接口返回 404 JSON', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { status, body } = await app.get('/api/nope');
  assert.equal(status, 404);
  assert.equal(body.error, '接口不存在');
});

test('节点 id 的百分号编码不合法返回 400 而不是 500', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  // decodeURIComponent 会对坏编码抛 URIError，之前没人接，被外层的兜底 catch 变成 500。
  const bad = await app.get('/api/node/%zz');
  assert.equal(bad.status, 400);
  assert.ok(bad.body.error.includes('百分号编码'));
  assert.equal((await app.get('/api/node/%E0%A4%A')).status, 400);
  // 正常路径不受影响
  assert.equal((await app.get('/api/node/a-rag')).status, 200);
  assert.equal((await app.get('/api/node/does-not-exist')).status, 404);
});

test('请求体不是 JSON 对象时返回 400，而不是 500 或默默跑一整轮同步', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const post = (path, raw) =>
    fetch(app.base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: raw });

  // JSON.parse('null') 得到 null，读 body.nodeId 会抛 TypeError → 之前是 500
  const nullBody = await post('/api/progress', 'null');
  assert.equal(nullBody.status, 400);
  assert.match((await nullBody.json()).error, /JSON 对象/);

  assert.equal((await post('/api/progress', 'not-json')).status, 400);
  assert.equal((await post('/api/progress', '123')).status, 400);
  assert.equal((await post('/api/progress', '[]')).status, 400);

  // 最危险的一种：123 被当成 {} 之后 kind 取默认值 metadata，于是启动一次真正的全量同步。
  assert.equal((await post('/api/sync', '123')).status, 400);

  // 合法对象仍然照旧
  const ok = await post('/api/progress', JSON.stringify({ nodeId: 'a-rag', status: 'doing' }));
  assert.equal(ok.status, 200);
});

test('启动自动同步进行中，手动触发同一类型返回 409，不会并发抓第二遍', async (t) => {
  let repoCalls = 0;
  const app = createApp({
    dbPath: ':memory:',
    client: {
      repo: async (name) => {
        repoCalls += 1;
        await new Promise((r) => setTimeout(r, 5));
        return {
          ok: true,
          data: { full_name: name, stars: 1, pushed_at: '2026-11-20T00:00:00Z', license: null, archived: false, topics: [] },
        };
      },
      searchRepos: async () => ({ ok: true, data: [] }),
    },
    log: () => {},
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  // 这个用例没有走 boot()，得自己收尾；closeAllConnections 是为了让 keep-alive 的连接先断开。
  t.after(async () => {
    app.server.closeAllConnections?.();
    app.server.close();
    await once(app.server, 'close');
  });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const post = (kind) =>
    fetch(base + '/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind }) });

  // 以前 syncing 是 createApp 的局部变量，而 startSyncInBackground 定义在模块级、够不到它，
  // 于是「启动自动同步」和「手动点立即同步」会各跑一轮 metadata，每个仓库抓两遍、配额翻倍。
  assert.deepEqual(app.startSyncInBackground(), ['metadata', 'discovery']);
  await new Promise((r) => setTimeout(r, 30));
  const dup = await post('metadata');
  assert.equal(dup.status, 409);
  assert.match((await dup.json()).error, /已有 metadata 同步任务进行中/);

  // 期间 GET /api/sync 必须如实说「在同步」，否则前端不会提示
  assert.equal((await (await fetch(base + '/api/sync')).json()).syncing, true);

  // discovery 用的是另一个额度池，不该被 metadata 的锁挡住（它的搜索是假的，会很快跑完）
  const other = await post('discovery');
  assert.ok([200, 409].includes(other.status));

  await new Promise((r) => setTimeout(r, 400));
  const runs = (await (await fetch(base + '/api/sync')).json()).runs.filter((r) => r.kind === 'metadata');
  assert.equal(runs.length, 1, '同一类型只应有一轮同步记录');
  assert.ok(repoCalls > 0);
});

test('GET /api/plan/weeks 通过契约校验，且周数与日计划对得上', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const w = await app.get('/api/plan/weeks?daysPerWeek=5&targetWeeks=12&view=all');
  const p = await app.get('/api/plan?view=all');
  assert.equal(w.status, 200);
  assert.deepEqual(validateWeeksPayload(w.body), []);
  assert.equal(w.body.nodeCount, p.body.nodeCount, '周表与日计划覆盖的节点数必须一致');
  assert.equal(w.body.totalDays, p.body.totalDays, '周表的学习日必须等于日计划的天数');
  assert.equal(w.body.totalWeeks, Math.ceil(p.body.totalDays / 5));
});

test('GET /api/plan/weeks：每周天数越多周数越少', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const a = await app.get('/api/plan/weeks?daysPerWeek=2&view=all');
  const b = await app.get('/api/plan/weeks?daysPerWeek=7&view=all');
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.ok(b.body.totalWeeks < a.body.totalWeeks, `${b.body.totalWeeks} 应小于 ${a.body.totalWeeks}`);
});

test('GET /api/plan/weeks 非法参数返回 400 而不是 500', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  for (const q of ['daysPerWeek=0', 'daysPerWeek=9', 'targetWeeks=0', 'view=nope']) {
    const { status, body } = await app.get(`/api/plan/weeks?${q}`);
    assert.equal(status, 400, `${q} 应该 400，实际 ${status}`);
    assert.ok(body.error, `${q} 应该带 error 说明`);
  }
  const bad = await app.get('/api/plan/weeks?start=不是日期');
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /起始日期/);
});

test('POST /api/quiz/attempt 判对错并落库，GET /api/quiz/wrong 按最后一次作答报错题', async (t) => {
  const app = await boot();
  t.after(() => app.close());

  const first = await app.get('/api/node/f-role');
  const quiz = first.body.lesson.quiz;
  assert.equal(quiz.length, 2, 'f-role 应当有 2 道客观题');
  const [single, judge] = quiz;
  assert.equal(single.kind, 'single');
  assert.equal(judge.kind, 'judge');
  // 没答过时 lastChosen 必须是 null，不能用 0 冒充 —— 0 是「选了 A」，是真实作答。
  assert.equal(single.lastChosen, null);

  // 故意选一个不等于答案的下标。
  const wrongPick = single.answer === 0 ? 1 : 0;
  const bad = await app.post('/api/quiz/attempt', { nodeId: 'f-role', ordinal: single.ordinal, chosen: wrongPick });
  assert.equal(bad.status, 200);
  assert.equal(bad.body.correct, false);
  assert.equal(bad.body.answer, single.answer);

  const afterWrong = await (await app.get('/api/quiz/wrong')).body;
  assert.equal(afterWrong.total, 1);
  assert.equal(afterWrong.items[0].nodeId, 'f-role');
  assert.equal(afterWrong.items[0].ordinal, single.ordinal);
  assert.equal(afterWrong.items[0].chosen, wrongPick);
  assert.ok(afterWrong.items[0].options.length >= 2, '错题本要能直接渲染选项，不能只给下标');

  // 再答对一次，这道题应从错题本消失（判的是最后一次作答，不是「曾经错过」）。
  const good = await app.post('/api/quiz/attempt', { nodeId: 'f-role', ordinal: single.ordinal, chosen: single.answer });
  assert.equal(good.body.correct, true);
  assert.equal((await app.get('/api/quiz/wrong')).body.total, 0);

  // 节点页要能把「上次选了什么」带回来，刷新后才画得出上次的结果。
  const again = await app.get('/api/node/f-role');
  assert.equal(again.body.lesson.quiz[0].lastChosen, single.answer);
  assert.equal(again.body.lesson.quiz[0].lastCorrect, true);
});

test('POST /api/quiz/attempt 的参数校验：缺字段、非整数、越界、无此题一律 400', async (t) => {
  const app = await boot();
  t.after(() => app.close());

  for (const body of [
    { ordinal: 1, chosen: 0 },
    { nodeId: 'f-role', chosen: 0 },
    { nodeId: 'f-role', ordinal: 1 },
    { nodeId: 'f-role', ordinal: 1.5, chosen: 0 },
    { nodeId: 'f-role', ordinal: 1, chosen: '0' },
  ]) {
    assert.equal((await app.post('/api/quiz/attempt', body)).status, 400, JSON.stringify(body));
  }
  // 越界是 400 带原因，不是 500，也不是静默记一条脏数据。
  const over = await app.post('/api/quiz/attempt', { nodeId: 'f-role', ordinal: 1, chosen: 99 });
  assert.equal(over.status, 400);
  assert.match(over.body.error, /越界/);
  const none = await app.post('/api/quiz/attempt', { nodeId: 'f-role', ordinal: 9, chosen: 0 });
  assert.equal(none.status, 400);
  assert.match(none.body.error, /没有第 9 道/);
  // 校验失败不该留下任何痕迹。
  assert.equal((await app.get('/api/quiz/wrong')).body.total, 0);
});

/**
 * 闭卷（2026-12-13 用户要求）：「自测题你直接给了正确答案，正常的顺序应该是
 * 我输入答案，然后 AI 判断有什么是我没答到的点，然后展示正确答案」。
 *
 * 原来答案随 `/api/node` 一起下发、只用 `hidden` 挡住 —— 那只是视觉上闭卷。
 * 现在没作答的题答案根本不下发，答案在「对完了，看答案」的响应里给。
 */
test('闭卷：没作答的题不下发答案，作答后答案才随响应回来', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { body } = await app.get('/api/node/f-prd');
  assert.ok(body.lesson?.questions?.length, '这个节点要有问答题');

  for (const q of body.lesson.questions) {
    assert.equal(q.answer_line, null, `${q.ordinal} 题没作答就下发了 answer_line`);
    assert.equal(q.a, null, `${q.ordinal} 题没作答就下发了完整答案`);
    assert.equal(q.revealed, false);
    assert.ok(q.key_points.length >= 2, '要点清单还是要给的——那是「对要点打勾」的依据');
  }

  const first = body.lesson.questions[0];
  const saved = await app.post('/api/answer', { nodeId: 'f-prd', ordinal: first.ordinal, text: '我先写的答案', hit: [] });
  assert.equal(saved.status, 200);
  assert.ok(saved.body.answerLine.length >= 30, '作答后响应里要给出正确答案那一行');
  assert.ok(saved.body.answer.length > 0, '作答后响应里要给出完整答案');
  assert.ok(saved.body.missed.length > 0, '一条要点都没打勾，应该报出漏掉的条数');

  // 作答过之后再取，答案才下发（他看过了，重做时要能看到）。
  const again = await app.get('/api/node/f-prd');
  const q0 = again.body.lesson.questions.find((q) => q.ordinal === first.ordinal);
  assert.equal(q0.revealed, true);
  assert.equal(q0.answer_line, saved.body.answerLine);
});

test('课表本身：每道问答题的 answer_line 30–60 字，且不把学习推回外链', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  // 这条查的是**内容质量**，所以直接问库，不经过「闭卷」那道闸。
  const rows = app.db.prepare('SELECT node_id, ordinal, answer_line FROM node_questions ORDER BY node_id, ordinal').all();
  assert.ok(rows.length >= 96, `问答题只有 ${rows.length} 道`);
  for (const r of rows) {
    const line = r.answer_line ?? '';
    assert.ok(
      line.length >= 30 && line.length <= 60,
      `${r.node_id} 第 ${r.ordinal} 题 answer_line 长度 ${line.length} 越界`,
    );
    assert.ok(!/详见|参阅|阅读原文|见原文/.test(line), `${r.node_id} 的 answer_line 把学习推回了外链`);
  }
});

test('每个节点至少 2 道客观题', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const map = await app.get('/api/map?view=all');
  const ids = map.body.layers.flatMap((l) => l.nodes.map((n) => n.id));
  assert.equal(ids.length, 48);
  for (const id of ids) {
    const { body } = await app.get(`/api/node/${id}`);
    assert.ok(body.lesson, `${id} 没有课`);
    assert.ok(body.lesson.quiz.length >= 2, `${id} 的客观题少于 2 道`);
  }
});

/**
 * 判读接口（用户 2026-12-13 拍板「接一个模型来真判」）。
 *
 * 这里只测「没有模型时也不坏」这一半 —— 真调模型的那一半在 tests/judge.test.mjs 里
 * 用假服务测。两条都必要：接口层要保证 Key 不回流到浏览器、没配 Key 不是 4xx。
 */
test('GET /api/settings 只给掩码，明文 Key 一个字都不许出现在响应里', async (t) => {
  const app = await boot();
  t.after(() => app.close());

  const before = await app.get('/api/settings');
  assert.equal(before.status, 200);
  assert.equal(before.body.hasKey, false);
  assert.equal(before.body.baseUrl, JUDGE_DEFAULTS.baseUrl, '默认值只从 contracts 取，页面不许另抄一份');

  const saved = await app.post('/api/settings', { apiKey: 'sk-abcdef1234567890' });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.hasKey, true);

  const after = await app.get('/api/settings');
  const raw = JSON.stringify(after.body);
  assert.ok(!raw.includes('sk-abcdef1234567890'), '明文 Key 漏进了 GET /api/settings');
  assert.equal(after.body.hasKey, true);
  assert.ok(after.body.keyMask.includes('•'), after.body.keyMask);

  // 只改模型名，Key 必须还在 —— 否则「改个设置就要重填 Key」。
  await app.post('/api/settings', { model: 'another' });
  assert.equal((await app.get('/api/settings')).body.hasKey, true);
});

test('没配 Key 时 /api/answer/judge 返回 200 + unconfigured，不是 4xx', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const r = await app.post('/api/answer/judge', { nodeId: 'f-prd', ordinal: 1, text: '我写了一段答案' });
  // 没配 Key 是正常状态：页面要能照常学下去，所以不能是错误码。
  assert.equal(r.status, 200);
  assert.equal(r.body.state, 'unconfigured');
  assert.deepEqual(r.body.missed, []);
});

test('/api/answer/judge 参数不对时说清缺什么', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  assert.equal((await app.post('/api/answer/judge', { ordinal: 1 })).status, 400);
  assert.equal((await app.post('/api/answer/judge', { nodeId: 'f-prd' })).status, 400);
  const missing = await app.post('/api/answer/judge', { nodeId: 'f-prd', ordinal: 99, text: '答案' });
  assert.equal(missing.status, 404);
  assert.ok(missing.body.error.includes('99'), missing.body.error);
});

// ── 能力自测（2026-12-16）──────────────────────────────────
test('GET /api/self-test：15 题、五维各 3 题、每题 4 个选项，符合契约', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const r = await app.get('/api/self-test');
  assert.equal(r.status, 200);
  assert.deepEqual(validateSelfTestPayload(r.body), []);
  assert.equal(r.body.questions.length, 15);
  assert.equal(r.body.last, null);
});

test('POST /api/self-test：全选最内行得 100 分、给出起点；缺一题 400；越界下标 400', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { body } = await app.get('/api/self-test');
  const answers = Object.fromEntries(body.questions.map((q) => [q.id, 3]));
  const r = await app.post('/api/self-test', { answers });
  assert.equal(r.status, 200);
  assert.deepEqual(validateSelfTestPayload(r.body), []);
  assert.ok(r.body.last, '交卷后必须带 last');
  for (const d of r.body.last.dims) assert.equal(d.score, 100);
  assert.ok(r.body.last.start?.nodeId, '必须给出起点节点');

  const partial = { ...answers };
  delete partial[body.questions[0].id];
  assert.equal((await app.post('/api/self-test', { answers: partial })).status, 400);
  assert.equal((await app.post('/api/self-test', { answers: { ...answers, [body.questions[0].id]: 4 } })).status, 400);
});

test('POST /api/self-test 全选最外行得 0 分；第二次交卷替换第一次的「最近一次」', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const { body } = await app.get('/api/self-test');
  const zero = Object.fromEntries(body.questions.map((q) => [q.id, 0]));
  const r1 = await app.post('/api/self-test', { answers: zero });
  assert.equal(r1.body.last.dims.every((x) => x.score === 0), true);
  const top = Object.fromEntries(body.questions.map((q) => [q.id, 3]));
  const r2 = await app.post('/api/self-test', { answers: top });
  assert.equal(r2.body.last.dims.every((x) => x.score === 100), true);
  const after = await app.get('/api/self-test');
  assert.equal(after.body.last.dims.every((x) => x.score === 100), true);
});

test('GET /api/plan 的每个节点都带 deliverable 字段（空串也是字符串）', async (t) => {
  const app = await boot();
  t.after(() => app.close());
  const r = await app.get('/api/plan?view=all&hours=1.5');
  assert.equal(r.status, 200);
  const nodes = r.body.days.flatMap((d) => d.nodes);
  assert.ok(nodes.length > 0);
  for (const n of nodes) assert.equal(typeof n.deliverable, 'string');
});
