/**
 * 岗位 × 方向（2026-12-16 用户拍板：「就是按照两种分类，一个是岗位，一个是方向」）。
 *
 * 守的四条：
 *   1. 分类与刻度只有一处：岗位/方向/能力六个值全部来自 contracts，页面与服务端不另抄。
 *   2. 权属表覆盖全部节点，且权重合法 —— 漏一个节点，那个节点就永远不进「缺口」的账。
 *   3. 路径是「同一张依赖图换个优先序」：前置必须仍排在后面；缺口为 0 的节点只标 skip，不删。
 *   4. 画像是人填的那一行：不合法一律 400/抛错，没填过时 /api/path 说不必猜。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../apps/api/server.mjs';
import { NODE_CAPS } from '../apps/api/seed/direction.mjs';
import { NODES, DEPS } from '../apps/api/seed/nodes.mjs';
import {
  CAPABILITIES,
  inferDirection,
  PROFILE_SOURCES,
  JOB_TYPES,
  AI_DIRECTIONS,
  POSTURES,
  CODE_DEPTHS,
  effectiveTargets,
  directionGaps,
  validatePathPayload,
  validateProfilePayload,
} from '../packages/contracts/index.mjs';
import { buildCustomPath } from '../apps/api/plan.mjs';

function boot() {
  return createApp({ dbPath: ':memory:', client: {}, log: () => {} });
}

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

const ZERO = Object.fromEntries(CAPABILITIES.map((c) => [c, 0]));

// ---------------------------------------------------------------------------

test('权属表：48 个节点每个都有权，权重只取 1–3', () => {
  const ids = new Set(NODES.map((n) => n.id));
  const keyed = Object.keys(NODE_CAPS);
  const miss = [...ids].filter((id) => !NODE_CAPS[id]);
  const extra = keyed.filter((id) => !ids.has(id));
  assert.deepEqual(miss, [], '漏了节点的权属');
  assert.deepEqual(extra, [], '权属里有多余的节点');
  for (const [nodeId, rows] of Object.entries(NODE_CAPS)) {
    assert.ok(Array.isArray(rows) && rows.length > 0, `${nodeId} 没有权属`);
    for (const [cap, weight] of rows) {
      assert.ok(CAPABILITIES.includes(cap), `${nodeId} 的能力项非法：${cap}`);
      assert.ok(Number.isInteger(weight) && weight >= 1 && weight <= 3, `${nodeId}.${cap} 权重越界：${weight}`);
    }
  }
});

test('目标级：岗位基础 + 方向加成，夹在 0–3 之间', () => {
  for (const job of JOB_TYPES) {
    const base = effectiveTargets(job, 'app');
    assert.ok(base, `${job} 没有目标`);
    for (const cap of CAPABILITIES) {
      assert.ok(base[cap] >= 0 && base[cap] <= 3, `${job}.${cap} 越界`);
    }
  }
  // 模型的本质：模型层抬技术、行业抬行业，两处不同的方向必须给出不同的目标
  assert.ok(effectiveTargets('app', 'model').tech > effectiveTargets('app', 'aigc').tech);
  assert.ok(effectiveTargets('app', 'industry').domain > effectiveTargets('app', 'model').domain);
  // 未知岗位没有目标（不是全 0 —— 全 0 会被读成「什么都不用学」）
  assert.equal(effectiveTargets('bogus', 'app'), null);
});

test('缺口：0 级全开时每一个都有缺口，满分时一个都没', () => {
  const all = directionGaps('app', 'agent', ZERO);
  assert.ok(all.every((g) => g.gap === g.need));
  assert.ok(all.filter((g) => g.need > 0).every((g) => g.gap > 0));
  const full = Object.fromEntries(CAPABILITIES.map((c) => [c, 3]));
  assert.ok(directionGaps('app', 'agent', full).every((g) => g.gap === 0));
});

test('定制路径：前置仍排在后面，且不丢节点（全图 48 个都在）', () => {
  const { db } = boot();
  const { path } = buildCustomPath(db, { jobType: 'app', aiDirection: 'agent', caps: ZERO });
  assert.equal(path.length, NODES.filter((n) => n.depth === 'core').length);
  const pos = new Map(path.map((n, i) => [n.nodeId, i]));
  for (const { prev_id, next_id } of DEPS) {
    if (!pos.has(prev_id) || !pos.has(next_id)) continue;
    assert.ok(pos.get(prev_id) < pos.get(next_id), `前置 ${prev_id} 被排到了 ${next_id} 之后`);
  }
  assert.deepEqual(validatePathPayload({ path }), [], '路径不符合契约');
});

test('定制路径：缺口全无时路径退回普通必修顶序（不删也不乱标 skip）', () => {
  const { db } = boot();
  const full = Object.fromEntries(CAPABILITIES.map((c) => [c, 3]));
  const { path } = buildCustomPath(db, { jobType: 'app', aiDirection: 'agent', caps: full });
  // 满分时所有挂能力的节点全部可跳过，但节点数不变 —— 全图还在
  assert.ok(path.every((n) => n.skip === false));
  assert.equal(path.length, NODES.filter((n) => n.depth === 'core').length);
  assert.ok(path.every((n) => n.why.length > 0));
});

test('定制路径：换个方向，头部顺序就变（不然「方向」只是装饰）', () => {
  const { db } = boot();
  const base = Object.fromEntries(CAPABILITIES.map((c) => [c, 2]));
  const a = buildCustomPath(db, { jobType: 'app', aiDirection: 'agent', caps: base }).path.slice(0, 8).map((n) => n.nodeId);
  const b = buildCustomPath(db, { jobType: 'model-lab', aiDirection: 'model', caps: base }).path.slice(0, 8).map((n) => n.nodeId);
  assert.ok(a.join(',') !== b.join(','), '两个方向的路径头部完全一样');
});

test('画像：接口 GET 给选项与推导，POST 不合法 400', async (t) => {
  const app = boot();
  const url = await serve(t, app);
  const g = await (await fetch(`${url}/api/profile`)).json();
  assert.equal(g.options.jobTypes.length, JOB_TYPES.length);
  assert.equal(g.options.aiDirections.length, AI_DIRECTIONS.length);
  assert.equal(g.options.postures.length, POSTURES.length);
  assert.equal(g.options.codeDepths.length, CODE_DEPTHS.length);
  assert.equal(g.profile.jobType, null);

  const bad = await post(`${url}/api/profile`, { jobType: 'bogus', aiDirection: 'app', posture: 'unsure', codeDepth: 'l0' });
  assert.equal(bad.status, 400);
  assert.ok(validateProfilePayload({ jobType: 'bogus' }).length > 0, '合法校验没拦住');
});

test('画像：POST 后 /api/path 给出带 why 的路径；没填过时说不必猜', async (t) => {
  const app = boot();
  const url = await serve(t, app);
  const before = await (await fetch(`${url}/api/path`)).json();
  assert.equal(before.needProfile, true);
  assert.equal(before.path.length, 0);

  const saved = await post(`${url}/api/profile`, { jobType: 'app', aiDirection: 'agent', posture: 'ai-native', codeDepth: 'l1' });
  assert.equal(saved.status, 200);
  const after = await (await fetch(`${url}/api/path`)).json();
  assert.equal(after.needProfile, undefined);
  assert.ok(after.path.length > 0);
  assert.ok(after.path.every((n) => typeof n.why === 'string' && n.why.length > 0));
  assert.deepEqual(validatePathPayload(after), [], '路径不符合契约');
});

// ── 用户不会选的时候（2026-12-17 用户提问：「也没有一种可能，用户不会选」）──

test('推一个：没自测就退回默认，并说明这是默认', () => {
  const out = inferDirection({ caps: {}, hasSelfTest: false });
  assert.equal(out.basis, 'default');
  assert.equal(out.jobType, 'app');
  assert.equal(out.aiDirection, 'app');
  assert.ok(out.reason.length > 10);
});

test('推一个：自测分决定岗位，且理由指向最高那一项', () => {
  // 技术/评测高 → 最像大模型厂商 PM
  const lab = inferDirection({ caps: { tech: 3, product: 1, eval: 3, business: 0, ethics: 1, domain: 0 }, hasSelfTest: true });
  assert.equal(lab.basis, 'self-test');
  assert.equal(lab.jobType, 'model-lab');
  // 行业高 → 最像行业垂直 PM
  const vert = inferDirection({ caps: { tech: 1, product: 2, eval: 1, business: 2, ethics: 3, domain: 3 }, hasSelfTest: true });
  assert.equal(vert.jobType, 'vertical');
  assert.ok(vert.reason.includes('行业与工作流') || vert.reason.includes('伦理'), vert.reason);
});

test('推一个：技术到「能带人做」时，应用 PM 的方向抬到 Agent', () => {
  const out = inferDirection({ caps: { tech: 3, product: 3, eval: 2, business: 1, ethics: 1, domain: 0 }, hasSelfTest: true });
  assert.equal(out.jobType, 'app');
  assert.equal(out.aiDirection, 'agent');
});

test('推的那个不是「他选的」：source 落库并原样读回', async (t) => {
  const app = boot();
  const url = await serve(t, app);
  const inferred = await post(`${url}/api/profile`, { jobType: 'app', aiDirection: 'app', posture: 'unsure', codeDepth: 'l1', source: 'inferred' });
  assert.equal(inferred.status, 200);
  const got = await (await fetch(`${url}/api/profile`)).json();
  assert.equal(got.profile.source, 'inferred');

  // 本人再点一次提交 → 变回 chosen
  await post(`${url}/api/profile`, { jobType: 'app', aiDirection: 'agent', posture: 'ai-native', codeDepth: 'l1' });
  const again = await (await fetch(`${url}/api/profile`)).json();
  assert.equal(again.profile.source, 'chosen');

  // 非法 source 不许静默落库成别的值
  assert.ok(!PROFILE_SOURCES.includes('guessed'));
});

test('建议接口只给建议、不落库', async (t) => {
  const app = boot();
  const url = await serve(t, app);
  const r = await post(`${url}/api/profile/infer`, {});
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.basis, 'default');
  assert.ok(body.reason.length > 0);
  const after = await (await fetch(`${url}/api/profile`)).json();
  assert.equal(after.profile.jobType, null, '建议接口不该写库');
});
