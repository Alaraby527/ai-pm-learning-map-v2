import test from 'node:test';
import assert from 'node:assert/strict';
import { initDb, setProgress } from '../apps/api/db.mjs';
import { topoSort, packDays, buildPlan, buildWeeks } from '../apps/api/plan.mjs';
import { validatePlanPayload, validateWeeksPayload, VIEWS, viewRange } from '../packages/contracts/index.mjs';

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
  for (const view of VIEWS) {
    const plan = buildPlan(db, { hours: 1.5, view });
    // 档位改成互斥后，「本档必学数」不再能用 `ordinal <= N` 算 —— 那正是「进阶包含入门」
    // 的老口径。必须按层区间取，测试和实现用同一个区间定义。
    const { min, max } = viewRange(view);
    const expected = db
      .prepare(
        `SELECT COUNT(*) AS c FROM nodes n JOIN layers l ON l.id=n.layer_id
         WHERE l.ordinal BETWEEN ? AND ? AND n.depth='core'`
      )
      .get(min, max).c;
    assert.equal(plan.nodeCount, expected, `${view} 视图节点数不符`);
    assert.equal(plan.days.length, plan.totalDays);
  }
});

test('buildPlan：生成结果通过契约校验（无前置倒挂、无超容量）', () => {
  const db = fresh();
  for (const hours of [1, 1.5, 2]) {
    for (const view of VIEWS) {
      const plan = buildPlan(db, { hours, view });
      assert.deepEqual(validatePlanPayload(plan), [], `${view}/${hours}h 计划未通过校验`);
    }
  }
});

test('buildPlan：容量越大天数越少', () => {
  const db = fresh();
  const one = buildPlan(db, { hours: 1, view: 'career' }).totalDays;
  const two = buildPlan(db, { hours: 2, view: 'career' }).totalDays;
  assert.ok(two < one, `2 小时应比 1 小时天数少，实际 ${two} vs ${one}`);
});

test('buildPlan：前置关系在真实图上也成立', () => {
  const db = fresh();
  const plan = buildPlan(db, { hours: 1.5, view: 'career' });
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
  const plan = buildPlan(db, { hours: 1.5, view: 'career' });
  for (const day of plan.days) {
    for (const n of day.nodes) {
      assert.ok(n.why.length > 4, `${n.id} 缺少理由`);
    }
  }
});

test('buildPlan：已完成的节点仍出现在计划里，但计数正确', () => {
  const db = fresh();
  setProgress(db, 'f-role', 'done');

  // 全图档里，学过的节点不消失，只是被数进 doneCount。
  const all = buildPlan(db, { hours: 1.5, view: 'all' });
  assert.equal(all.doneCount, 1);
  assert.ok(orderOf(all).includes('f-role'));

  // 档位互斥的直接体现：f-role 在第 1 层，面试与晋升档只看第 5 层，
  // 它不应该出现在这一档的计划里，也不该把这一档的 doneCount 抬起来。
  const career = buildPlan(db, { hours: 1.5, view: 'career' });
  assert.equal(career.doneCount, 0);
  assert.ok(!orderOf(career).includes('f-role'), '面试与晋升档不该再排「AI 产品经理到底在做什么」');
});

test('buildPlan：非法时长与视图被拒绝', () => {
  const db = fresh();
  assert.throws(() => buildPlan(db, { hours: 0 }), /每日时长必须是正数/);
  assert.throws(() => buildPlan(db, { hours: 1, view: 'expert' }), /未知视图/);
});

test('buildPlan：列出的前置全部可在计划里找到', () => {
  const db = fresh();
  const plan = buildPlan(db, { hours: 1.5, view: 'advanced' });
  const ids = new Set(orderOf(plan));
  for (const day of plan.days) {
    for (const n of day.nodes) {
      for (const p of n.prereqs) assert.ok(ids.has(p), `${n.id} 的前置 ${p} 不在计划中`);
    }
  }
});

// ── 12 周推进表 ────────────────────────────────────────────────
// 这组测试真正要保住的是三件事：周表与日计划覆盖同一批节点、顺序不倒挂、
// 以及「周数」是从真实时间算出来的而不是写死的 12。

const weekOrder = (w) => w.weeks.flatMap((k) => k.nodes.map((n) => n.id));

test('buildWeeks：周表与日计划覆盖同一批节点，且顺序一致', () => {
  const db = fresh();
  for (const view of VIEWS) {
    const plan = buildPlan(db, { hours: 1.5, view });
    const weeks = buildWeeks(db, { hours: 1.5, daysPerWeek: 5, view });
    assert.equal(weeks.nodeCount, plan.nodeCount, `${view} 周表与日计划节点数不符`);
    assert.deepEqual(weekOrder(weeks), orderOf(plan), `${view} 周表与日计划顺序不一致`);
  }
});

test('buildWeeks：结果通过契约校验（无重复、无超容量、无前置倒挂）', () => {
  const db = fresh();
  for (const view of VIEWS) {
    for (const [hours, daysPerWeek] of [[1, 3], [1.5, 5], [2, 7]]) {
      const w = buildWeeks(db, { hours, daysPerWeek, view });
      assert.deepEqual(validateWeeksPayload(w), [], `${view}/${hours}h/${daysPerWeek}天 未通过校验`);
    }
  }
});

test('buildWeeks：周数 = ceil(总天数 / 每周天数)，不是写死的 12', () => {
  const db = fresh();
  const few = buildWeeks(db, { hours: 1, daysPerWeek: 2, view: 'career' });
  const many = buildWeeks(db, { hours: 2, daysPerWeek: 7, view: 'career' });
  assert.ok(few.totalWeeks > many.totalWeeks, `投入少应该周数多，实际 ${few.totalWeeks} vs ${many.totalWeeks}`);
  for (const w of [few, many]) {
    assert.equal(w.totalWeeks, Math.ceil(buildPlan(db, { hours: w.hours, view: 'career' }).totalDays / w.daysPerWeek));
    assert.deepEqual(w.weeks.flatMap((k) => k.days), Array.from({ length: w.totalDays }, (_, i) => i + 1));
  }
});

test('buildWeeks：pace 给的是「按目标周数收工需要每天学多久」', () => {
  const db = fresh();
  const w = buildWeeks(db, { hours: 2, daysPerWeek: 5, view: 'career', targetWeeks: 12 });
  assert.equal(w.pace.weeksAtCurrentPace, w.totalWeeks);
  assert.equal(w.pace.minutesPerWeekForTarget, Math.ceil(w.totalMinutes / 12));
  assert.equal(w.pace.minutesPerDayForTarget, Math.ceil(w.pace.minutesPerWeekForTarget / 5));
  assert.equal(w.pace.deltaMinutesPerDay, w.pace.minutesPerDayForTarget - w.capacityPerDay);
  assert.equal(w.meetsTarget, w.totalWeeks <= 12);
});

test('buildWeeks：每层的收尾周给出该层出口产物，且不早于该层最后一个节点', () => {
  const db = fresh();
  const w = buildWeeks(db, { hours: 1.5, daysPerWeek: 5, view: 'career' });
  const artifacts = new Map(db.prepare('SELECT id, exit_artifact FROM layers').all().map((l) => [l.id, l.exit_artifact]));
  for (const k of w.weeks) {
    for (const closed of k.closedLayers) {
      assert.equal(closed.exit_artifact, artifacts.get(closed.id), `${closed.id} 的出口产物对不上`);
      assert.ok(k.milestone.includes(closed.exit_artifact), `${k.label} 的 milestone 少了 ${closed.id}`);
    }
  }
  // 每一层至少被收尾一次
  const closedIds = new Set(w.weeks.flatMap((k) => k.closedLayers.map((c) => c.id)));
  const inPlanLayers = new Set(w.weeks.flatMap((k) => k.layerIds));
  assert.deepEqual([...inPlanLayers].filter((id) => !closedIds.has(id)), [], '有层从头到尾没被收尾');
});

test('buildWeeks：周三周内每个节点的层标题都能查到', () => {
  const db = fresh();
  const w = buildWeeks(db, { hours: 1.5, daysPerWeek: 5, view: 'career' });
  const titles = new Map(db.prepare('SELECT id, title FROM layers').all().map((l) => [l.id, l.title]));
  for (const k of w.weeks) {
    for (const n of k.nodes) {
      assert.equal(n.layer_title, titles.get(n.layer_id), `${n.id} 的层标题对不上`);
      assert.equal(k.layerTitles.includes(n.layer_title), true, `${k.label} 的 layerTitles 少了 ${n.layer_title}`);
    }
  }
});

test('buildWeeks：日期按周一为起点，逐周递增 7 天', () => {
  const db = fresh();
  const w = buildWeeks(db, { hours: 1.5, daysPerWeek: 5, view: 'career', start: new Date('2026-12-10T09:00:00+08:00') });
  assert.equal(w.weeks[0].start, '2026-12-07', '12-10 是周四，所在周的周一应为 12-07');
  assert.equal(w.weeks[0].end, '2026-12-13');
  for (let i = 1; i < w.weeks.length; i += 1) {
    const prev = new Date(`${w.weeks[i - 1].start}T00:00:00Z`).getTime();
    const cur = new Date(`${w.weeks[i].start}T00:00:00Z`).getTime();
    assert.equal((cur - prev) / 86400000, 7, `第 ${i + 1} 周起点与上一周差 ${(cur - prev) / 86400000} 天`);
  }
});

test('buildWeeks：当前周跟着进度走，全部学完就没有当前周', () => {
  const db = fresh();
  const before = buildWeeks(db, { hours: 1.5, daysPerWeek: 5, view: 'career' });
  assert.equal(before.currentWeek, 1, '什么都没学时当前周应为第 1 周');
  assert.equal(before.weeks[0].status, 'current');

  const firstWeekIds = before.weeks[0].nodes.map((n) => n.id);
  for (const id of firstWeekIds) setProgress(db, id, 'done');
  const after = buildWeeks(db, { hours: 1.5, daysPerWeek: 5, view: 'career' });
  assert.equal(after.weeks[0].status, 'done', '第一周学完后状态应为 done');
  assert.equal(after.currentWeek, 2, '当前周应前进到第 2 周');
  assert.equal(after.doneCount, firstWeekIds.length);

  const all = buildWeeks(db, { hours: 1.5, daysPerWeek: 5, view: 'career' });
  for (const n of weekOrder(all)) setProgress(db, n, 'done');
  const finished = buildWeeks(db, { hours: 1.5, daysPerWeek: 5, view: 'career' });
  assert.equal(finished.currentWeek, null, '全学完后不该还有「当前周」');
  assert.equal(finished.weeks.every((k) => k.status === 'done'), true);
});

test('buildWeeks：非法输入被拒绝', () => {
  const db = fresh();
  assert.throws(() => buildWeeks(db, { daysPerWeek: 0 }), /每周学习天数/);
  assert.throws(() => buildWeeks(db, { daysPerWeek: 9 }), /每周学习天数/);
  assert.throws(() => buildWeeks(db, { targetWeeks: 0 }), /目标周数/);
  assert.throws(() => buildWeeks(db, { hours: 0 }), /每日时长必须是正数/);
  assert.throws(() => buildWeeks(db, { view: 'expert' }), /未知视图/);
});
