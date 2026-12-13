import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initDb, validateSeed, findCycle, getMap, getNode, getStats, setProgress,
  countRows, confirmCandidate, rejectCandidate, insertCandidate, listCandidates,
  recomputeStale, insertSyncRun, finishSyncRun, lastSyncRun, seed,
} from '../apps/api/db.mjs';
import { NODES, DEPS } from '../apps/api/seed/nodes.mjs';
import { RESOURCES } from '../apps/api/seed/resources.mjs';

const fresh = () => initDb(':memory:', { now: new Date('2026-11-25T00:00:00Z') });

test('种子数据自洽：引用完整、无自环、无环', () => {
  assert.deepEqual(validateSeed(), []);
});

test('种子规模满足验收：5 层、≥40 节点、≥20 资源', () => {
  const db = fresh();
  const rows = countRows(db);
  assert.equal(rows.layers, 5);
  assert.ok(rows.nodes >= 40, `节点只有 ${rows.nodes} 个`);
  assert.ok(rows.resources >= 20, `资源只有 ${rows.resources} 个`);
  assert.ok(rows.node_deps >= 40);
  assert.ok(rows.node_resources >= 40);
});

test('每个节点都至少挂一个资源', () => {
  const db = fresh();
  const orphan = db
    .prepare('SELECT n.id FROM nodes n LEFT JOIN node_resources nr ON nr.node_id = n.id WHERE nr.node_id IS NULL')
    .all();
  assert.deepEqual(orphan, []);
});

test('每个节点都被依赖图连通（除起点外都有前置）', () => {
  const db = fresh();
  const noPrereq = db
    .prepare('SELECT n.id FROM nodes n LEFT JOIN node_deps d ON d.next_id = n.id WHERE d.next_id IS NULL')
    .all()
    .map((r) => r.id)
    .sort();
  assert.deepEqual(noPrereq, ['f-role'], '应该只有 f-role 是全局起点');
});

test('依赖图存在终点，且面试节点是其中一个', () => {
  const db = fresh();
  const dead = db
    .prepare('SELECT n.id FROM nodes n LEFT JOIN node_deps d ON d.prev_id = n.id WHERE d.prev_id IS NULL')
    .all()
    .map((r) => r.id);
  assert.ok(dead.includes('s-interview'), '面试节点应该是终点之一');
  assert.ok(dead.length < 15, `终点过多说明图太松散：${dead.join(',')}`);
});

test('findCycle 能定位环', () => {
  const nodes = ['a', 'b', 'c'];
  assert.equal(findCycle(nodes, [['a', 'b'], ['b', 'c']]), null);
  const cycle = findCycle(nodes, [['a', 'b'], ['b', 'c'], ['c', 'a']]);
  assert.ok(cycle);
  assert.equal(cycle[0], cycle[cycle.length - 1], '环首尾应相同');
});

test('getMap 按层聚合、状态缺省为 todo', () => {
  const db = fresh();
  const map = getMap(db, { view: 'all' });
  assert.equal(map.layers.length, 5);
  assert.deepEqual(map.layers.map((l) => l.id), ['foundation', 'ai-basics', 'ai-design', 'eval-engineering', 'shipping']);
  const first = map.layers[0].nodes[0];
  assert.equal(first.status, 'todo');
  assert.equal(map.stats.nodeCount, NODES.length);
});

test('getMap 未知视图直接报错', () => {
  const db = fresh();
  assert.throws(() => getMap(db, { view: 'expert' }), /未知视图/);
  // 默认视图必须能取到，否则前端不带参数时首屏就 400。
  assert.ok(getMap(db).layers.length > 0);
});

test('入门视图的统计只算前两层', () => {
  const db = fresh();
  const beginner = getMap(db, { view: 'beginner' });
  const expected = NODES.filter((n) => ['foundation', 'ai-basics'].includes(n.layer_id)).length;
  assert.equal(beginner.stats.nodeCount, expected);
  assert.ok(beginner.stats.nodeCount < NODES.length);
  // 统计口径和实际列出的节点必须是同一批。之前 getMap 只在统计里过滤了层、
  // 没有过滤节点列表，于是「入门视图写着 19 个必学却列出 44 个节点」——
  // 只断言 stats 是抓不到这个 bug 的，必须同时核对列表。
  const listed = beginner.layers.reduce((sum, l) => sum + l.nodes.length, 0);
  assert.equal(listed, expected);
  assert.deepEqual(
    beginner.layers.filter((l) => l.nodes.length > 0).map((l) => l.id),
    ['foundation', 'ai-basics']
  );
});

test('三个档位的节点集合两两不相交，并集等于全图', () => {
  // 「内容有重叠」是用户 2026-12-10 的报障原话。这条把「不重叠」钉在 db 层：
  // 即便有人把 VIEW_LAYER_RANGE 改回嵌套，这里也会红，而不是等用户在页面上发现。
  const db = fresh();
  const ids = (v) => getMap(db, { view: v }).layers.flatMap((l) => l.nodes.map((n) => n.id));
  const [b, a, c] = ['beginner', 'advanced', 'career'].map(ids);
  const all = ids('all');

  for (const [x, y, nx, ny] of [[b, a, '入门', '进阶'], [b, c, '入门', '面试与晋升'], [a, c, '进阶', '面试与晋升']]) {
    const dup = x.filter((id) => y.includes(id));
    assert.deepEqual(dup, [], `${nx}与${ny}之间有重叠：${dup}`);
  }
  const union = [...b, ...a, ...c];
  assert.equal(new Set(union).size, union.length, '三档并起来有重复');
  assert.deepEqual([...union].sort(), [...all].sort(), '三档并集必须正好是全图');
  assert.ok(!c.includes('f-role'), '面试与晋升档不该再包含「AI 产品经理到底在做什么」');
});

test('getNode 返回层、前置、解锁与资源', () => {
  const db = fresh();
  const { node, layer, prereqs, unlocks, resources } = getNode(db, 'a-rag');
  assert.equal(node.id, 'a-rag');
  assert.equal(layer.id, 'ai-basics');
  assert.ok(prereqs.includes('a-prompt'));
  assert.ok(unlocks.includes('a-agent'));
  assert.ok(resources.some((r) => r.full_name === 'langchain-ai/rag-from-scratch'));
});

test('getNode 不存在的节点返回 null', () => {
  assert.equal(getNode(fresh(), 'nope'), null);
});

test('progress 写入后可读回，并反映到地图与统计', () => {
  const db = fresh();
  setProgress(db, 'f-role', 'done', { now: new Date('2026-11-25T01:00:00Z') });
  assert.equal(getNode(db, 'f-role').node.status, 'done');
  assert.equal(getStats(db).doneCount, 1);
  setProgress(db, 'f-role', 'doing');
  assert.equal(getStats(db).doneCount, 0);
  assert.equal(getNode(db, 'f-role').node.status, 'doing');
});

test('progress 状态非法会被数据库约束挡住', () => {
  const db = fresh();
  assert.throws(() => setProgress(db, 'f-role', 'finished'), /CHECK|constraint/i);
});

test('progress 对不存在的节点报错', () => {
  assert.throws(() => setProgress(fresh(), 'nope', 'done'), /节点不存在/);
});

test('seed 幂等：重复调用不增加行数、不覆盖进度', () => {
  const db = fresh();
  setProgress(db, 'f-role', 'done');
  const before = countRows(db);
  seed(db);
  assert.deepEqual(countRows(db), before);
  assert.equal(getNode(db, 'f-role').node.status, 'done');
});

test('资源元数据来自真实 GitHub 值，不是空壳', () => {
  const db = fresh();
  const rows = db.prepare('SELECT full_name, stars, pushed_at FROM resources').all();
  assert.ok(rows.every((r) => r.full_name.includes('/')));
  assert.ok(rows.some((r) => r.stars > 1000), '至少应有高星仓库');
  assert.ok(rows.every((r) => r.pushed_at === null || /^\d{4}-\d{2}-\d{2}T/.test(r.pushed_at)));
  const seeded = new Set(RESOURCES.map((r) => r.full_name));
  assert.ok(rows.every((r) => seeded.has(r.full_name)));
});

test('候选 accepted 也不能自动入库，必须人工确认', () => {
  const db = fresh();
  const before = countRows(db).resources;
  const id = insertCandidate(db, {
    full_name: 'someone/brand-new-thing', stars: 99999, pushed_at: '2026-11-20T00:00:00Z',
    score: 0.99, verdict: 'accepted', reason: '测试',
  });
  assert.equal(countRows(db).resources, before, '插入候选不应改变资源数');
  assert.equal(listCandidates(db, { verdict: 'accepted' }).length, 1);

  const out = confirmCandidate(db, id, { now: new Date('2026-11-25T00:00:00Z') });
  assert.equal(countRows(db).resources, before + 1, '确认后才入库');
  assert.equal(out.fullName, 'someone/brand-new-thing');
});

test('确认候选是幂等的：同名资源不会重复插入', () => {
  const db = fresh();
  const c = { full_name: 'x/y', stars: 1, pushed_at: null, score: 0.6, verdict: 'pending', reason: 't' };
  const a = insertCandidate(db, c);
  confirmCandidate(db, a);
  const b = insertCandidate(db, { ...c, discovered_at: undefined });
  if (b) confirmCandidate(db, b);
  const count = db.prepare("SELECT COUNT(*) AS c FROM resources WHERE full_name='x/y'").get().c;
  assert.equal(count, 1);
});

test('被拒绝的候选不能直接确认', () => {
  const db = fresh();
  const id = insertCandidate(db, { full_name: 'a/b', stars: 0, pushed_at: null, score: 0.2, verdict: 'pending', reason: 't' });
  rejectCandidate(db, id);
  assert.throws(() => confirmCandidate(db, id), /已被拒绝/);
});

/**
 * 2026-12-13 改了去重口径：候选表从 `UNIQUE (full_name, discovered_at)` 改成 `UNIQUE (full_name)`。
 *
 * 原因：按旧约束，同一个仓库每被搜到一次就多一行，82 个仓库攒出 276 行，
 * 页面上 `langgenius/dify` 出现 4 次——用户要一个一个决定，决定完还会再来。
 * 改成按 full_name 唯一之后，「拒绝被另一行绕过」这个洞从结构上就不存在了，
 * 所以这条测试改成直接钉住新口径：第二次插入不产生新行，拒绝照样有效。
 */
test('同一仓库重复出现只留一行，且拒绝后不能再进资源库', () => {
  const db = fresh();
  const base = { full_name: 'evil/repo', stars: 100, pushed_at: '2026-11-20T00:00:00Z', score: 0.9, verdict: 'pending', reason: 't' };
  const first = insertCandidate(db, base, { now: new Date('2026-11-20T00:00:00Z') });
  const second = insertCandidate(db, base, { now: new Date('2026-11-21T00:00:00Z') });

  assert.ok(first, '第一次插入应返回新 id');
  assert.equal(second, null, '第二次插入同一个仓库不应产生新行（返回 null 表示不是新增）');
  assert.equal(
    db.prepare('SELECT COUNT(*) AS c FROM candidates WHERE full_name = ?').get('evil/repo').c,
    1,
    '同一个仓库只该有一行候选',
  );

  rejectCandidate(db, first);
  assert.throws(() => confirmCandidate(db, first), /已被拒绝/);
  const inMap = db.prepare('SELECT COUNT(*) AS c FROM resources WHERE full_name = ?').get('evil/repo').c;
  assert.equal(inMap, 0, '被拒绝过的仓库不得出现在资源库里');
});

test('重复插入不会覆盖掉人已经做过的拒绝判定', () => {
  const db = fresh();
  const base = { full_name: 'dup/repo', stars: 10, pushed_at: '2026-11-20T00:00:00Z', score: 0.5, verdict: 'pending', reason: 't' };
  const id = insertCandidate(db, base);
  rejectCandidate(db, id);
  // 下一轮发现任务又搜到它，star 还涨了。verdict 必须还是 rejected。
  insertCandidate(db, { ...base, stars: 9999 }, { now: new Date('2026-12-01T00:00:00Z') });
  const row = db.prepare('SELECT * FROM candidates WHERE full_name = ?').get('dup/repo');
  assert.equal(row.verdict, 'rejected', '人的拒绝不能被机器的新一轮抓取冲掉');
  assert.equal(row.stars, 9999, 'star 仍应更新');
  assert.ok(row.reviewed_at, '处理时间不该被清空');
});

test('recomputeStale 把 366 天前的仓库标为过时', () => {
  const db = fresh();
  const now = new Date('2028-01-01T00:00:00Z');
  const { stale, total } = recomputeStale(db, { now });
  assert.equal(total, RESOURCES.length);
  assert.ok(stale > RESOURCES.length / 2, `应有一半以上过时，实际 ${stale}/${total}`);
});

test('sync_runs 记录完整生命周期', () => {
  const db = fresh();
  const id = insertSyncRun(db, 'metadata', { now: new Date('2026-11-25T00:00:00Z') });
  finishSyncRun(db, id, { fetched: 20, changed: 3, failed: 0 }, { now: new Date('2026-11-25T00:01:00Z') });
  const run = lastSyncRun(db, 'metadata');
  assert.equal(run.fetched, 20);
  assert.equal(run.changed, 3);
  assert.ok(run.finished_at);
});

test('node_deps 主键挡住重复边', () => {
  const db = fresh();
  const [prev, next] = DEPS[0];
  assert.throws(
    () => db.prepare('INSERT INTO node_deps (prev_id,next_id) VALUES (?,?)').run(prev, next),
    /UNIQUE|PRIMARY/i
  );
});

test('nodes.depth 只接受 core/optional', () => {
  const db = fresh();
  assert.throws(
    () => db.prepare("UPDATE nodes SET depth='must' WHERE id='f-role'").run(),
    /CHECK|constraint/i
  );
});
