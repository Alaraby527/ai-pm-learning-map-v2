import test from 'node:test';
import assert from 'node:assert/strict';
import { initDb } from '../apps/api/db.mjs';
import {
  starScore, recencyScore, topicScore, scoreCandidate, verdictFor, LOW_SCORE,
  runMetadataSync, runDiscovery, needsSync, DISCOVERY_QUERIES,
} from '../apps/api/sync.mjs';

const fresh = () => initDb(':memory:', { now: new Date('2026-11-25T00:00:00Z') });
const NOW = new Date('2026-11-25T00:00:00Z');

const okRepo = (name, stars = 1000, pushed = '2026-11-20T00:00:00Z') => ({
  ok: true,
  data: { full_name: name, stars, pushed_at: pushed, license: 'MIT', archived: false, topics: ['llm'] },
});

test('starScore 单调递增且封顶 1', () => {
  assert.equal(starScore(0), 0);
  assert.ok(starScore(100) < starScore(10000));
  assert.ok(starScore(200000) <= 1);
  assert.equal(starScore(-5), 0, '负数当 0，不产生负分');
});

test('recencyScore：90/180/365 天分档，未知按 0.5', () => {
  const daysAgo = (d) => new Date(NOW.getTime() - d * 86400000).toISOString();
  assert.equal(recencyScore(daysAgo(10), NOW), 1);
  assert.equal(recencyScore(daysAgo(120), NOW), 0.6);
  assert.equal(recencyScore(daysAgo(300), NOW), 0.3);
  assert.equal(recencyScore(daysAgo(400), NOW), 0);
  assert.equal(recencyScore(null, NOW), 0.5);
});

test('topicScore 看描述与 topics 的关键词命中', () => {
  assert.equal(topicScore({ description: '', full_name: 'a/b', topics: [] }), 0);
  assert.ok(topicScore({ description: 'LLM evaluation for agents', topics: ['rag'] }) > 0);
  assert.ok(topicScore({ description: 'llm agent rag prompt eval product', topics: [] }) <= 1);
});

test('scoreCandidate 是三项加权，落在 0-1', () => {
  const s = scoreCandidate({ full_name: 'a/b', stars: 50000, description: 'llm agent product', topics: ['rag'], pushed_at: '2026-11-20T00:00:00Z' }, NOW);
  assert.ok(s > 0.5 && s <= 1, `得分异常：${s}`);
});

/**
 * 机器只能「推荐」，不能「丢弃」。
 *
 * 2026-12-13 真出过事：这里原来 0.54 返回 'rejected'，于是 16 个仓库被自动丢掉，
 * 用户一次都没见过，其中包含「Resources for AI product managers」这种最贴题的资源。
 * 现在低分一律 pending，靠 LOW_SCORE 标记排到后面去。
 */
test('verdictFor 只会推荐或留着，永远不会自己拒掉', () => {
  assert.equal(verdictFor(0.9), 'accepted');
  assert.equal(verdictFor(0.75), 'accepted');
  assert.equal(verdictFor(0.6), 'pending');
  assert.equal(verdictFor(0.54), 'pending');
  assert.equal(verdictFor(0), 'pending');
  for (const s of [0, 0.1, 0.3, 0.5, 0.55, 0.7, 0.75, 0.9, 1]) {
    assert.notEqual(verdictFor(s), 'rejected', `score ${s} 不该被机器判成拒绝`);
  }
});

test('runMetadataSync 全成功：fetched 计数等于资源数', async () => {
  const db = fresh();
  const total = db.prepare('SELECT COUNT(*) AS c FROM resources').get().c;
  const client = { repo: async (name) => okRepo(name, 12345) };
  const r = await runMetadataSync(db, client, { now: NOW });
  assert.equal(r.fetched, total);
  assert.equal(r.failed, 0);
  const stars = db.prepare('SELECT DISTINCT stars FROM resources').all();
  assert.deepEqual(stars.map((s) => s.stars), [12345]);
  const run = db.prepare('SELECT * FROM sync_runs WHERE id = ?').get(r.runId);
  assert.ok(run.finished_at);
  assert.equal(run.fetched, total);
});

test('单条失败不中断整轮：failed 计数、其余照常更新', async () => {
  const db = fresh();
  const total = db.prepare('SELECT COUNT(*) AS c FROM resources').get().c;
  let calls = 0;
  const client = {
    repo: async (name) => {
      calls += 1;
      if (calls === 2) return { ok: false, status: 404, error: '仓库不存在或已改名' };
      return okRepo(name, 777);
    },
  };
  const r = await runMetadataSync(db, client, { now: NOW });
  assert.equal(calls, total, '所有仓库都应该被请求一遍');
  assert.equal(r.failed, 1);
  assert.equal(r.fetched, total - 1);
  assert.ok(r.errors[0].includes('仓库不存在'));
});

test('触发限流时提前中止并记录原因，其余记为失败', async () => {
  const db = fresh();
  const total = db.prepare('SELECT COUNT(*) AS c FROM resources').get().c;
  let calls = 0;
  const client = {
    repo: async () => {
      calls += 1;
      if (calls === 3) return { ok: false, status: 403, error: '触发限流，配额重置时间 xxx', rateLimited: true };
      return okRepo('x/y', 100);
    },
  };
  const r = await runMetadataSync(db, client, { now: NOW });
  assert.equal(calls, 3, '限流后不应继续请求');
  assert.ok(r.aborted);
  assert.equal(r.fetched + r.failed, total);
  const run = db.prepare('SELECT error FROM sync_runs WHERE id = ?').get(r.runId);
  assert.ok(run.error.includes('提前中止'));
});

test('元数据同步会把归档仓库标为过时', async () => {
  const db = fresh();
  const client = {
    repo: async (name) => ({ ok: true, data: { full_name: name, stars: 10, pushed_at: NOW.toISOString(), license: null, archived: true, topics: [] } }),
  };
  await runMetadataSync(db, client, { now: NOW });
  const stale = db.prepare('SELECT COUNT(*) AS c FROM resources WHERE stale = 1').get().c;
  const total = db.prepare('SELECT COUNT(*) AS c FROM resources').get().c;
  assert.equal(stale, total);
});

test('runDiscovery 只收新仓库，且不重复插入', async () => {
  const db = fresh();
  const known = db.prepare('SELECT full_name FROM resources LIMIT 1').get().full_name;
  const client = {
    searchRepos: async () => ({
      ok: true,
      data: [
        { full_name: known, stars: 9999, pushed_at: NOW.toISOString(), archived: false, description: 'llm', topics: [] },
        { full_name: 'brand/new-1', stars: 5000, pushed_at: NOW.toISOString(), archived: false, description: 'llm agent', topics: ['rag'] },
        { full_name: 'brand/new-2', stars: 3, pushed_at: '2020-01-01T00:00:00Z', archived: false, description: 'nothing', topics: [] },
        { full_name: 'brand/archived', stars: 9000, pushed_at: NOW.toISOString(), archived: true, description: 'llm', topics: [] },
      ],
    }),
  };
  const r = await runDiscovery(db, client, { now: NOW });
  const names = db.prepare('SELECT full_name FROM candidates').all().map((x) => x.full_name);
  assert.ok(!names.includes(known), '已收录的不应再进候选');
  assert.ok(!names.includes('brand/archived'), '归档仓库不进候选');
  assert.ok(names.includes('brand/new-1'));
  assert.ok(r.inserted >= 1);

  // 第二轮同一结果不应重复插入
  const before = db.prepare('SELECT COUNT(*) AS c FROM candidates').get().c;
  await runDiscovery(db, client, { now: NOW });
  const after = db.prepare('SELECT COUNT(*) AS c FROM candidates').get().c;
  assert.ok(after - before <= 1, `同批结果不应重复入库，新增 ${after - before}`);
});

test('runDiscovery 遇到低分仓库：留着等人看，不替人拒掉', async () => {
  const db = fresh();
  const client = {
    searchRepos: async () => ({
      ok: true,
      data: [{ full_name: 'low/score', stars: 0, pushed_at: '2019-01-01T00:00:00Z', archived: false, description: '', topics: [] }],
    }),
  };
  await runDiscovery(db, client, { now: NOW });
  const c = db.prepare("SELECT verdict, reviewed_at, score FROM candidates WHERE full_name='low/score'").get();
  assert.equal(c.verdict, 'pending', '低分也要留在待你决定里，不能替人拒掉');
  assert.equal(c.reviewed_at, null, '没人点过，就不能有处理时间');
  assert.ok(c.score < LOW_SCORE, '分数仍要记下来，好排到后面去');
});

test('runDiscovery 搜索失败不抛异常，记录到 sync_runs.error', async () => {
  const db = fresh();
  const client = { searchRepos: async () => ({ ok: false, status: 0, error: '网络错误：ENOTFOUND' }) };
  const r = await runDiscovery(db, client, { now: NOW });
  assert.equal(r.failed, DISCOVERY_QUERIES.length, '每条查询都应尝试');
  const run = db.prepare('SELECT error FROM sync_runs WHERE id = ?').get(r.runId);
  assert.ok(run.error.includes('网络错误'));
});

test('needsSync：无记录、超 20 小时、刚同步过', () => {
  assert.equal(needsSync(null, { now: NOW }), true);
  assert.equal(needsSync({ started_at: new Date(NOW.getTime() - 3600000).toISOString() }, { now: NOW }), false);
  assert.equal(needsSync({ started_at: new Date(NOW.getTime() - 25 * 3600000).toISOString() }, { now: NOW }), true);
  assert.equal(needsSync({ started_at: 'not-a-date' }, { now: NOW }), true);
});
