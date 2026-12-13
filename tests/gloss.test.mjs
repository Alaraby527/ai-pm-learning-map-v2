import test from 'node:test';
import assert from 'node:assert/strict';
import { describeCandidate, glossedRepos, ROLES, ROLE_LABELS } from '../apps/api/gloss.mjs';
import { LAYER_IDS as LAYER_ID_LIST } from '../packages/contracts/index.mjs';

/**
 * 这一组测试守的是「翻译层不许糊弄」。
 *
 * 用户原话（2026-12-13）：「候选资源池现在全部是英文名，我没法判断这个是干嘛的，
 * 以及对我有什么意义，是哪一块内容」。所以每条判读必须真的回答那三个问题，
 * 而不是拿仓库名、拿英文描述、拿一句「值得一看」冒充。
 */

const CJK = /[\u4e00-\u9fa5]/;
const LAYER_IDS = new Set(LAYER_ID_LIST);

const rows = glossedRepos().map((full_name) => ({
  full_name,
  description: '',
  topics_json: '[]',
  ...describeCandidate({ full_name, description: '', topics_json: '[]' }),
}));

test('每个已判读的仓库都回答了「这是什么」和「对你有什么用」，且是中文', () => {
  assert.ok(rows.length > 0, '判读表是空的');
  for (const r of rows) {
    assert.ok(r.what.length >= 15, `${r.full_name} 的「这是什么」太短：${JSON.stringify(r.what)}`);
    assert.ok(r.why.length >= 15, `${r.full_name} 的「对你有什么用」太短：${JSON.stringify(r.why)}`);
    assert.match(r.what, CJK, `${r.full_name} 的「这是什么」不是中文`);
    assert.match(r.why, CJK, `${r.full_name} 的「对你有什么用」不是中文`);
  }
});

test('「这是什么」不许把仓库名复述一遍当解释', () => {
  for (const r of rows) {
    const name = r.full_name.split('/')[1].toLowerCase();
    // 允许在解释里提到项目名，但不允许整句就是它。
    assert.notEqual(r.what.trim().toLowerCase(), name, `${r.full_name} 的说明就是仓库名本身`);
  }
});

test('层只能落在五个能力层里，或者明确是 null', () => {
  for (const r of rows) {
    if (r.layer === null) continue;
    assert.ok(LAYER_IDS.has(r.layer), `${r.full_name} 的层 ${r.layer} 不在五个层里`);
  }
});

test('用法只能是四个取值之一，且每个取值都有中文标签', () => {
  for (const r of rows) {
    assert.ok(ROLES.includes(r.role), `${r.full_name} 的用法 ${r.role} 非法`);
    assert.match(ROLE_LABELS[r.role], CJK);
  }
});

test('标成「跟你无关」的必须说清为什么无关，不能只说一句无关', () => {
  const skips = rows.filter((r) => r.role === 'skip');
  assert.ok(skips.length > 0, '一条「跟你无关」都没有，那这个判读层等于没在筛');
  for (const r of skips) {
    assert.ok(r.why.length >= 15, `${r.full_name} 只说无关，没说为什么`);
  }
});

test('判读表里不许出现重复仓库名', () => {
  const names = glossedRepos();
  assert.equal(new Set(names).size, names.length);
});

test('没判读过的仓库不许编中文：what/why 必须留空、known 为 false', () => {
  const g = describeCandidate({ full_name: 'nobody/nothing-here', description: 'some repo', topics_json: '[]' });
  assert.equal(g.known, false);
  assert.equal(g.what, '');
  assert.equal(g.why, '');
});

test('兜底规则只猜层，不猜中文', () => {
  const g = describeCandidate({
    full_name: 'acme/llm-eval-harness',
    description: 'benchmark and tracing for LLM apps',
    topics_json: '["eval"]',
  });
  assert.equal(g.known, false);
  assert.equal(g.layer, 'eval-engineering');
  assert.equal(g.what, '');
});

test('兜底判不出来时层是 null，不硬塞一个', () => {
  const g = describeCandidate({ full_name: 'foo/bar', description: 'a random thing', topics_json: '[]' });
  assert.equal(g.layer, null);
});
