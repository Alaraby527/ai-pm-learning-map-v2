/**
 * 「AI 判我漏了哪几条」的测试。
 *
 * 这一层要守住的不是「能调通模型」，而是三条不变量：
 *   1. **判不了就说判不了**：没 Key、超时、401、回包是废话 —— 全都必须是 `state !== 'ok'`，
 *      绝不许拿空数组冒充「全对」。判错了比不判更坏，因为它会让人跳过真正没学会的那条。
 *   2. **Key 不回流到浏览器**：`getSettings` 只给掩码；错误消息里也不许出现 Key 或 headers。
 *   3. **没配 Key 不是错误**：`state='unconfigured'`，流程照常往下走。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { openDb, migrate, seed, getSettings, saveSettings, getJudgeConfig, recordJudgeRun, lastJudgeRun } from '../apps/api/db.mjs';
import { judgeAnswer, pingModel } from '../apps/api/judge.mjs';
import { JUDGE_DEFAULTS } from '../packages/contracts/index.mjs';

const KEY_POINTS = ['先写清楚目标用户是谁', '说清楚它在什么环节省了时间', '给出一个能验证的指标'];

/** 假模型服务：一个 OpenAI 兼容的 /v1/chat/completions。行为按用例给。 */
async function fakeModel(handler) {
  const seen = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      seen.push({ url: req.url, auth: req.headers.authorization, body: raw ? JSON.parse(raw) : null });
      handler(req, res, raw);
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { base: `http://127.0.0.1:${server.address().port}`, seen, close: () => server.close() };
}

const contentOf = (text) => (req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ message: { content: text } }] }));
};

test('没配 Key：返回 unconfigured，一次网络都不发', async () => {
  let called = 0;
  const r = await judgeAnswer({
    config: { baseUrl: JUDGE_DEFAULTS.baseUrl, model: 'x', apiKey: '' },
    question: 'q',
    keyPoints: KEY_POINTS,
    text: '我写了一段答案',
    fetchImpl: async () => {
      called += 1;
      throw new Error('不该被调用');
    },
  });
  assert.equal(r.state, 'unconfigured');
  assert.equal(called, 0, '没 Key 还去打网络，等于拿空 Key 去撞接口');
  assert.deepEqual(r.missed, []);
});

test('判成了：covered 按模型说的给，missed 是补集', async () => {
  const m = await fakeModel(contentOf('{"covered":[0,2],"note":"第二条只说了一半"}'));
  try {
    const r = await judgeAnswer({
      config: { baseUrl: m.base, model: 'fake', apiKey: 'sk-test' },
      question: '这题问什么',
      keyPoints: KEY_POINTS,
      text: '我的答案',
    });
    assert.equal(r.state, 'ok');
    assert.deepEqual(r.covered, [0, 2]);
    assert.deepEqual(r.missed, [1]);
    assert.equal(r.note, '第二条只说了一半');
    assert.equal(m.seen.length, 1);
    assert.equal(m.seen[0].auth, 'Bearer sk-test');
    assert.equal(m.seen[0].url, '/v1/chat/completions');
    // 提示词里必须有题、要点、答案三样，否则模型无从判起。
    const prompt = m.seen[0].body.messages[0].content;
    for (const s of ['这题问什么', '0. 先写清楚目标用户是谁', '2. 给出一个能验证的指标', '我的答案']) {
      assert.ok(prompt.includes(s), `提示词里缺「${s}」`);
    }
  } finally {
    m.close();
  }
});

test('模型把 JSON 包在代码块里也认（包装不同不等于判错）', async () => {
  const m = await fakeModel(contentOf('好的，结果如下：\n```json\n{"covered":[1],"note":"ok"}\n```'));
  try {
    const r = await judgeAnswer({
      config: { baseUrl: m.base, model: 'fake', apiKey: 'sk-test' },
      question: 'q',
      keyPoints: KEY_POINTS,
      text: '我的答案',
    });
    assert.equal(r.state, 'ok');
    assert.deepEqual(r.covered, [1]);
  } finally {
    m.close();
  }
});

test('越界与重复的下标被丢掉，但一条都不剩也不算失败之外的编造', async () => {
  const m = await fakeModel(contentOf('{"covered":[0,0,99,-1,"x",2],"note":""}'));
  try {
    const r = await judgeAnswer({
      config: { baseUrl: m.base, model: 'fake', apiKey: 'sk-test' },
      question: 'q',
      keyPoints: KEY_POINTS,
      text: '我的答案',
    });
    assert.deepEqual(r.covered, [0, 2], '越界与重复必须被清掉');
    assert.deepEqual(r.missed, [1]);
  } finally {
    m.close();
  }
});

test('回包是废话：判成 failed，不许把空数组当「全对」', async () => {
  const m = await fakeModel(contentOf('我觉得答得挺好的'));
  try {
    const r = await judgeAnswer({
      config: { baseUrl: m.base, model: 'fake', apiKey: 'sk-test' },
      question: 'q',
      keyPoints: KEY_POINTS,
      text: '我的答案',
    });
    assert.equal(r.state, 'failed');
    assert.ok(r.error.includes('没说人话'), r.error);
  } finally {
    m.close();
  }
});

test('401 要说「Key 不对」，而不是干巴巴一个状态码', async () => {
  const m = await fakeModel((req, res) => {
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'invalid api key' }));
  });
  try {
    const r = await judgeAnswer({
      config: { baseUrl: m.base, model: 'fake', apiKey: 'sk-bad' },
      question: 'q',
      keyPoints: KEY_POINTS,
      text: '我的答案',
    });
    assert.equal(r.state, 'failed');
    assert.ok(r.error.includes('Key 不对'), r.error);
    assert.ok(!r.error.includes('sk-bad'), '错误消息里不许带 Key —— 它会被原样显示在页面上');
  } finally {
    m.close();
  }
});

test('连不上：failed，且不把 Key 漏进错误消息', async () => {
  // 端口 1 上没人监听，稳定复现「连不上」。
  const r = await judgeAnswer({
    config: { baseUrl: 'http://127.0.0.1:1', model: 'fake', apiKey: 'sk-secret-abcdef' },
    question: 'q',
    keyPoints: KEY_POINTS,
    text: '我的答案',
  });
  assert.equal(r.state, 'failed');
  assert.ok(r.error.startsWith('连不上模型'), r.error);
  assert.ok(!r.error.includes('sk-secret-abcdef'), r.error);
});

test('空答案不浪费一次调用', async () => {
  let called = 0;
  const r = await judgeAnswer({
    config: { baseUrl: 'http://127.0.0.1:1', model: 'fake', apiKey: 'sk-test' },
    question: 'q',
    keyPoints: KEY_POINTS,
    text: '  ',
    fetchImpl: async () => {
      called += 1;
      throw new Error('不该被调用');
    },
  });
  assert.equal(r.state, 'failed');
  assert.equal(called, 0);
  assert.ok(r.error.includes('先写点什么'), r.error);
});

test('pingModel 不通时说清原因，通时说清模型回了什么', async () => {
  const bad = await pingModel({ config: { baseUrl: 'http://127.0.0.1:1', model: 'fake', apiKey: 'sk-test' } });
  assert.equal(bad.ok, false);
  assert.ok(!bad.error.includes('sk-test'));

  const m = await fakeModel(contentOf('ok'));
  try {
    const good = await pingModel({ config: { baseUrl: m.base, model: 'fake', apiKey: 'sk-test' } });
    assert.equal(good.ok, true);
    assert.equal(good.said, 'ok');
  } finally {
    m.close();
  }
});

// ── 设置的存与读 ────────────────────────────────────────────────
function freshDb() {
  const db = openDb(':memory:');
  migrate(db);
  seed(db);
  return db;
}

test('设置：读出来的永远不含明文 Key，只给掩码', () => {
  const db = freshDb();
  saveSettings(db, { baseUrl: 'https://api.deepseek.com/', model: 'deepseek-chat', apiKey: 'sk-1234567890abcdef' });
  const s = getSettings(db);
  assert.equal(s.hasKey, true);
  assert.ok(!JSON.stringify(s).includes('sk-1234567890abcdef'), '明文 Key 漏进了给浏览器的设置');
  assert.ok(s.keyMask.startsWith('sk-1'), s.keyMask);
  assert.ok(s.keyMask.endsWith('cdef'), s.keyMask);
  // 末尾的斜杠要削掉，否则拼出来是 //v1/chat/completions
  assert.equal(s.baseUrl, 'https://api.deepseek.com');
  assert.equal(getJudgeConfig(db).apiKey, 'sk-1234567890abcdef');
});

test('设置：不传 apiKey 不动原值，传空串才清空', () => {
  const db = freshDb();
  saveSettings(db, { apiKey: 'sk-keepme' });
  saveSettings(db, { model: 'another-model' });
  assert.equal(getJudgeConfig(db).apiKey, 'sk-keepme', '只改模型名把 Key 弄没了，等于每次改设置都要重填');
  assert.equal(getJudgeConfig(db).model, 'another-model');
  saveSettings(db, { apiKey: '' });
  assert.equal(getJudgeConfig(db).apiKey, '');
  assert.equal(getSettings(db).hasKey, false);
});

test('判读留痕：失败也记，且读得回来', () => {
  const db = freshDb();
  recordJudgeRun(db, { nodeId: 'f-prd', ordinal: 1, covered: [0], missed: [1, 2], note: '缺了后两条', model: 'm', error: null });
  recordJudgeRun(db, { nodeId: 'f-prd', ordinal: 1, covered: [], missed: [], note: '', model: 'm', error: '连不上模型：超时' });
  const last = lastJudgeRun(db, 'f-prd', 1);
  assert.equal(last.error, '连不上模型：超时', '最近一次是失败，就该读到失败');
  assert.deepEqual(last.covered, []);
  assert.equal(lastJudgeRun(db, 'f-prd', 2), null);
});

/**
 * 端到端：真实 HTTP 路由 → 判读 → 落库，中间那段模型换成本地假服务。
 *
 * 上面那些测的是 judge.mjs 这个函数；这条测的是**接线**：路由有没有把要点从库里取对、
 * 有没有把结果记进 judge_runs、错题本读不读得到。函数对而接线错，是最容易漏的一类。
 */
test('端到端：配好 Key 后判读真的跑通，结果进 judge_runs', async () => {
  const { createApp } = await import('../apps/api/server.mjs');
  const app = createApp({ dbPath: ':memory:', log: () => {} });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const post = async (p, body) => {
    const res = await fetch(base + p, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };

  const m = await fakeModel(contentOf('{"covered":[0],"note":"只答到了第一条"}'));
  try {
    // 先把接口指向假模型。`/v1/chat/completions` 由 judge.mjs 拼上。
    await post('/api/settings', { baseUrl: m.base, model: 'fake', apiKey: 'sk-e2e' });

    // f-role 第 1 题有 2 条要点 → covered=[0] 意味着 missed=[1]。
    const r = await post('/api/answer/judge', { nodeId: 'f-role', ordinal: 1, text: '我答了第一条的意思。' });
    assert.equal(r.status, 200);
    assert.equal(r.body.state, 'ok', JSON.stringify(r.body));
    assert.deepEqual(r.body.covered, [0]);
    assert.deepEqual(r.body.missed, [1]);

    // 提示词里的要点必须来自库里那一行，不能是别处的副本。
    const sent = m.seen[0].body.messages[0].content;
    assert.ok(sent.includes('能力边界'), '要点没从 node_questions.key_points 取出来');

    // 留痕：错题本靠它回答「模型当时说漏了哪几条」。
    const last = lastJudgeRun(app.db, 'f-role', 1);
    assert.equal(last.note, '只答到了第一条');
    assert.deepEqual(last.missed, [1]);
    assert.equal(last.error, null);
  } finally {
    m.close();
    app.server.close();
    await once(app.server, 'close');
  }
});

/**
 * 没配 Key 那次**不能留痕**。
 *
 * 留了就成一条假证据：错题本会写「deepseek-chat 当时说：（只给了勾，没给理由）」，
 * 而实际上一个字都没发出去。这条踩过 —— 验收脚本跑完，错题本里就多出这么一句。
 */
test('端到端：没配 Key 的判读不写 judge_runs', async () => {
  const { createApp } = await import('../apps/api/server.mjs');
  const app = createApp({ dbPath: ':memory:', log: () => {} });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const res = await fetch(`${base}/api/answer/judge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nodeId: 'f-role', ordinal: 1, text: '我写了一段答案。' }),
    });
    const body = await res.json();
    assert.equal(body.state, 'unconfigured');
    assert.equal(lastJudgeRun(app.db, 'f-role', 1), null, '没调模型却留了一条判读记录');
  } finally {
    app.server.close();
    await once(app.server, 'close');
  }
});
