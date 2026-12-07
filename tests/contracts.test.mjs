import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAYER_IDS, DEPTHS, TRACKS, KINDS, ROLES, VERDICTS, SYNC_KINDS, STATUSES,
  TRACK_MAX_ORDINAL, isStale, capacityMinutes, validateMapPayload, validatePlanPayload, assertEnum,
} from '../packages/contracts/index.mjs';

test('枚举取值与 AGENTS.md 锁定的一致', () => {
  assert.deepEqual([...LAYER_IDS], ['foundation', 'ai-basics', 'ai-design', 'eval-engineering', 'shipping']);
  assert.deepEqual([...DEPTHS], ['core', 'optional']);
  assert.deepEqual([...TRACKS], ['beginner', 'advanced', 'career']);
  assert.deepEqual([...KINDS], ['repo', 'course', 'doc']);
  assert.deepEqual([...ROLES], ['required', 'optional']);
  assert.deepEqual([...VERDICTS], ['accepted', 'rejected', 'pending']);
  assert.deepEqual([...SYNC_KINDS], ['metadata', 'discovery']);
  assert.deepEqual([...STATUSES], ['todo', 'doing', 'done']);
});

test('视图覆盖层级：入门 1-2 层，进阶 1-4 层，面试 1-5 层', () => {
  assert.equal(TRACK_MAX_ORDINAL.beginner, 2);
  assert.equal(TRACK_MAX_ORDINAL.advanced, 4);
  assert.equal(TRACK_MAX_ORDINAL.career, 5);
});

test('isStale：归档一律算过时', () => {
  assert.equal(isStale({ archived: 1, pushed_at: new Date().toISOString() }), true);
});

test('isStale：pushed_at 为 null 表示未知，不算过时（不能把未知当过期）', () => {
  assert.equal(isStale({ archived: 0, pushed_at: null }), false);
});

test('isStale：365 天以内不过时，超过则过时', () => {
  const now = new Date('2026-11-25T00:00:00Z');
  const daysAgo = (d) => new Date(now.getTime() - d * 86400000).toISOString();
  assert.equal(isStale({ archived: 0, pushed_at: daysAgo(364) }, now), false);
  assert.equal(isStale({ archived: 0, pushed_at: daysAgo(366) }, now), true);
});

test('capacityMinutes：1.5 小时 = 90 分钟，非法输入抛错', () => {
  assert.equal(capacityMinutes(1.5), 90);
  assert.equal(capacityMinutes(2), 120);
  assert.throws(() => capacityMinutes(0), /每日时长必须是正数/);
  assert.throws(() => capacityMinutes('abc'), /每日时长必须是正数/);
  assert.throws(() => capacityMinutes(13), /不能超过 12 小时/);
});

test('assertEnum 给出可读错误', () => {
  assert.equal(assertEnum('depth', 'core', DEPTHS), 'core');
  assert.throws(() => assertEnum('depth', 'must', DEPTHS), /字段 depth 的取值 "must" 不合法/);
});

test('validateMapPayload 能抓到非法 depth 与缺失 stats', () => {
  const bad = {
    layers: [{ id: 'foundation', ordinal: 1, nodes: [{ id: 'x', depth: 'must', track: 'beginner', est_minutes: 10, status: 'todo' }] }],
  };
  const errs = validateMapPayload(bad);
  assert.ok(errs.some((e) => e.includes('stats 缺失')));
  assert.ok(errs.some((e) => e.includes('depth 非法')));
});

test('validatePlanPayload 抓到「前提出现在后面」', () => {
  const plan = {
    capacity: 90,
    days: [
      { day: 1, totalMinutes: 60, nodes: [{ id: 'b', prereqs: ['a'], est_minutes: 60 }] },
      { day: 2, totalMinutes: 40, nodes: [{ id: 'a', prereqs: [], est_minutes: 40 }] },
    ],
  };
  assert.ok(validatePlanPayload(plan).some((e) => e.includes('前置 a 未在此之前完成')));
});

test('validatePlanPayload 允许单节点独占一天时超容量', () => {
  const plan = { capacity: 60, days: [{ day: 1, totalMinutes: 120, nodes: [{ id: 'a', prereqs: [], est_minutes: 120 }] }] };
  assert.deepEqual(validatePlanPayload(plan), []);
});

test('validatePlanPayload 抓到天数编号错位', () => {
  const plan = { capacity: 90, days: [{ day: 2, totalMinutes: 10, nodes: [{ id: 'a', prereqs: [] }] }] };
  assert.ok(validatePlanPayload(plan).some((e) => e.includes('天数编号')));
});
