import test from 'node:test';
import assert from 'node:assert/strict';
import { initDb, setProgress } from '../apps/api/db.mjs';
import { topoSort, packDays, buildPlan } from '../apps/api/plan.mjs';
import { validatePlanPayload, TRACK_MAX_ORDINAL } from '../packages/contracts/index.mjs';

const fresh = () => initDb(':memory:', { now: new Date('2026-11-25T00:00:00Z') });

const orderOf = (plan) => plan.days.flatMap((d) => d.nodes.map((n) => n.id));

test('topoSort：前置一定排在后面节点之前', () => {
  const nodes = [
    { id: 'a', layer_id: 'l1', est_minutes: 10 },
    { id: 'b', layer_id: 'l1', est_minutes: 10 },
    { id: 'c', layer_id: 'l2', est_minutes: 10 },
  ];
  const edges = [{ prev_id: 'a', next_id: 'b' }, { prev_id: 'b', next_id: 'c' }];
  const order = topoSort(nodes, edges).map((n) => n.id);
  assert.deepEqual(order, ['a', 'b', 'c']);
});

test('topoSort：同层内先排长任务', () => {
  const nodes = [
    { id: 'short', layer_id: 'l1', est_minutes: 10 },
    { id: 'long', layer_id: 'l1', est_minutes: 90 },
  ];
  assert.deepEqual(topoSort(nodes, []).map((n) => n.id), ['long', 'short']);
});

test('topoSort：有环时报错并指出节点', () => {
  const nodes = [{ id: 'a', layer_id: 'l1', est_minutes: 1 }, { id: 'b', layer_id: 'l1', est_minutes: 1 }];
  const edges = [{ prev_id: 'a', next_id: 'b' }, { prev_id: 'b', next_id: 'a' }];
  assert.throws(() => topoSort(nodes, edges), /存在环/);
});

test('packDays：装不下就顺延，不切分节点', () => {
  const ordered = [
    { id: 'a', est_minutes: 50 },
    { id: 'b', est_minutes: 50 },
    { id: 'c', est_minutes: 30 },
  ];
  const days = packDays(ordered, 90);
  assert.equal(days.length, 2);
  assert.deepEqual(days[0].nodes.map((n) => n.id), ['a']);
  assert.deepEqual(days[1].nodes.map((n) => n.id), ['b', 'c']);
  assert.ok(days[0].totalMinutes <= 90);
  assert.ok(days[1].totalMinutes <= 90);
  assert.equal(days.flatMap((d) => d.nodes).length, 3);
});

test('packDays：单节点超过容量时独占一天', () => {
  const days = packDays([{ id: 'big', est_minutes: 240 }, { id: 'small', est_minutes: 30 }], 90);
  assert.equal(days.length, 2);
  assert.equal(days[0].nodes[0].id, 'big');
  assert.equal(days[0].totalMinutes, 240);
});

test('buildPlan：每个视图都覆盖对应层级的全部必学节点', () => {
  const db = fresh();
  for (const track of ['beginner', 'advanced', 'career']) {
    const plan = buildPlan(db, { hours: 1.5, track });
    const expected = db
      .prepare(
        `SELECT COUNT(*) AS c FROM nodes n JOIN layers l ON l.id=n.layer_id
         WHERE l.ordinal <= ? AND n.depth='core'`
      )
      .get(TRACK_MAX_ORDINAL[track]).c;
    assert.equal(plan.nodeCount, expected, `${track} 视图节点数不符`);
    assert.equal(plan.days.length, plan.totalDays);
  }
});

test('buildPlan：生成结果通过契约校验（无前置倒挂、无超容量）', () => {
  const db = fresh();
  for (const hours of [1, 1.5, 2]) {
    for (const track of ['beginner', 'advanced', 'career']) {
      const plan = buildPlan(db, { hours, track });
      assert.deepEqual(validatePlanPayload(plan), [], `${track}/${hours}h 计划未通过校验`);
    }
  }
});

test('buildPlan：容量越大天数越少', () => {
  const db = fresh();
  const one = buildPlan(db, { hours: 1, track: 'career' }).totalDays;
  const two = buildPlan(db, { hours: 2, track: 'career' }).totalDays;
  assert.ok(two < one, `2 小时应比 1 小时天数少，实际 ${two} vs ${one}`);
});

test('buildPlan：前置关系在真实图上也成立', () => {
  const db = fresh();
  const plan = buildPlan(db, { hours: 1.5, track: 'career' });
  const pos = new Map();
  orderOf(plan).forEach((id, i) => pos.set(id, i));
  const edges = db.prepare('SELECT prev_id, next_id FROM node_deps').all();
  for (const { prev_id, next_id } of edges) {
    if (!pos.has(prev_id) || !pos.has(next_id)) continue;
    assert.ok(pos.get(prev_id) < pos.get(next_id), `${prev_id} 应排在 ${next_id} 之前`);
  }
});

test('buildPlan：每个节点都带可读的排序理由', () => {
  const db = fresh();
  const plan = buildPlan(db, { hours: 1.5, track: 'career' });
  for (const day of plan.days) {
    for (const n of day.nodes) {
      assert.ok(n.why.length > 4, `${n.id} 缺少理由`);
    }
  }
});

test('buildPlan：已完成的节点仍出现在计划里，但计数正确', () => {
  const db = fresh();
  setProgress(db, 'f-role', 'done');
  const plan = buildPlan(db, { hours: 1.5, track: 'career' });
  assert.equal(plan.doneCount, 1);
  assert.ok(orderOf(plan).includes('f-role'));
});

test('buildPlan：非法时长与视图被拒绝', () => {
  const db = fresh();
  assert.throws(() => buildPlan(db, { hours: 0 }), /每日时长必须是正数/);
  assert.throws(() => buildPlan(db, { hours: 1, track: 'expert' }), /未知视图/);
});

test('buildPlan：列出的前置全部可在计划里找到', () => {
  const db = fresh();
  const plan = buildPlan(db, { hours: 1.5, track: 'advanced' });
  const ids = new Set(orderOf(plan));
  for (const day of plan.days) {
    for (const n of day.nodes) {
      for (const p of n.prereqs) assert.ok(ids.has(p), `${n.id} 的前置 ${p} 不在计划中`);
    }
  }
});
