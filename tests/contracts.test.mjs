import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAYER_IDS, DEPTHS, TRACKS, KINDS, ROLES, VERDICTS, SYNC_KINDS, STATUSES,
  VIEWS, VIEW_DEFAULT, VIEW_LAYER_RANGE, VIEW_SCOPE, viewRange, isView,
  isStale, capacityMinutes, validateMapPayload, validatePlanPayload, assertEnum,
  validateInterviewPayload, INTERVIEW_SECTION,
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

test('视图覆盖层级：入门 1-2、进阶 3-4、面试 5、全图 1-5', () => {
  assert.deepEqual([...VIEW_LAYER_RANGE.beginner], [1, 2]);
  assert.deepEqual([...VIEW_LAYER_RANGE.advanced], [3, 4]);
  assert.deepEqual([...VIEW_LAYER_RANGE.career], [5, 5]);
  assert.deepEqual([...VIEW_LAYER_RANGE.all], [1, 5]);
});

test('三档互斥：层区间两两不相交，合起来正好是「全图」', () => {
  // 上面那条锁的是数字，这条锁的是**关系**。用户 2026-12-10 的反馈本体就是「内容有重叠」，
  // 所以这里必须证明：任意两个档位的层区间没有交集，且三档并集 = all。
  const three = ['beginner', 'advanced', 'career'].map(viewRange);
  for (let i = 0; i < three.length; i += 1) {
    for (let j = i + 1; j < three.length; j += 1) {
      const overlap = Math.min(three[i].max, three[j].max) - Math.max(three[i].min, three[j].min);
      assert.ok(overlap < 0, `第 ${i} 档与第 ${j} 档的层区间重叠了 ${overlap + 1} 层`);
    }
  }
  const covered = new Set(three.flatMap((r) => Array.from({ length: r.max - r.min + 1 }, (_, k) => r.min + k)));
  const allRange = viewRange('all');
  const allLayers = Array.from({ length: allRange.max - allRange.min + 1 }, (_, k) => allRange.min + k);
  assert.deepEqual([...covered].sort((a, b) => a - b), allLayers, '三档合起来必须正好盖住全图');

  // 「全图」是三档的并集，不能自己再圈进别的层。
  assert.equal(allRange.min, Math.min(...three.map((r) => r.min)));
  assert.equal(allRange.max, Math.max(...three.map((r) => r.max)));
});

test('未知视图抛错，三个档位与全图都在白名单里', () => {
  assert.deepEqual([...VIEWS], ['beginner', 'advanced', 'career', 'all']);
  assert.ok(VIEWS.includes(VIEW_DEFAULT), '默认视图必须在白名单里，否则首屏就 400');
  assert.throws(() => viewRange('expert'), /未知视图/);
  assert.equal(isView('expert'), false);
  assert.equal(isView('all'), true);
  // 「全图」是视图，不是节点属性，所以它不该出现在 nodes.track 的枚举里。
  assert.equal(TRACKS.includes('all'), false);
});

test('每个视图都有按钮文案与说明，且按钮文案点明了覆盖哪几层', () => {
  for (const v of VIEWS) {
    const scope = VIEW_SCOPE[v];
    assert.ok(scope, `缺少 ${v} 的 VIEW_SCOPE`);
    for (const key of ['button', 'span', 'note']) {
      assert.ok(scope[key] && scope[key].length > 0, `${v}.${key} 不能为空`);
    }
    // 「第 1–2 层 / 全 5 层」这几个字是这次反馈的修复本体：三档互斥之后，
    // 用户必须一眼看出点下去会看到哪几层，否则又会以为分类错了。
    assert.match(scope.span, /^(第 \d+–\d+ 层|第 \d+ 层|全 \d+ 层)$/, `${v}.span 必须是「第 N–M 层」「第 N 层」或「全 N 层」`);
  }
});

test('地图页与计划页的按钮文字和 VIEW_SCOPE 一致', async () => {
  // 文案散在两个 html 里，靠这条钉住；改 contracts 忘了改 html 会在这里红，而不是等用户发现。
  const { readFile } = await import('node:fs/promises');
  for (const file of ['index.html', 'plan.html']) {
    const html = await readFile(new URL(`../apps/web/${file}`, import.meta.url), 'utf8');
    for (const v of VIEWS) {
      const text = `${VIEW_SCOPE[v].button} · ${VIEW_SCOPE[v].span}`;
      assert.ok(html.includes(`>${text}</button>`), `${file} 里 ${v} 的按钮应写着「${text}」`);
      assert.ok(html.includes(`data-view="${v}"`), `${file} 里缺 ${v} 的按钮`);
    }
    // 旧的三档按钮不许留一个：留了就会出现「点了没反应」的死按钮。
    assert.equal(/data-track="/.test(html), false, `${file} 里还留着旧的 data-track 按钮`);
  }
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

// ---------------------------------------------------------------------------
// 知识库目录名（2026-12-10 加左栏导航时补）
// ---------------------------------------------------------------------------
test('知识库目录名：六个分区都有中文名，且没有重名', async () => {
  const { WIKI_SECTION_LABELS } = await import('../packages/contracts/index.mjs');
  assert.deepEqual(Object.keys(WIKI_SECTION_LABELS), [
    '00-roadmap', '01-ai-basics', '02-pm-skills', '03-case-studies', '04-interview', '05-resources',
  ]);
  const labels = Object.values(WIKI_SECTION_LABELS);
  const hasChinese = new RegExp('[\\u4e00-\\u9fa5]');
  assert.ok(labels.every((v) => hasChinese.test(v)), '每个分区都得有个说得出口的中文名');
  assert.equal(new Set(labels).size, labels.length, '两个分区不能叫同一个名字');
});

test('知识库目录名：翻译的是 slug，不是把 slug 抄一遍', async () => {
  const { WIKI_DIR_LABELS, wikiDirLabel, wikiSectionLabel } = await import('../packages/contracts/index.mjs');
  // 连字符是这个仓库 slug 的特征。名字里带连字符 = 没翻，或者把 slug 原样填了进来。
  const withHyphen = Object.entries(WIKI_DIR_LABELS).filter(([, v]) => v.includes('-'));
  assert.deepEqual(withHyphen, [], `这些目录名还是 slug：${withHyphen.map(([k]) => k).join(', ')}`);
  assert.equal(WIKI_DIR_LABELS[''], '散篇', '分区根下的散篇得有个名字，不能显示成空白');
  // AIGC、Vibe Coding 这类真实名字带空格没问题，只要不是 slug 形状
  for (const v of Object.values(WIKI_DIR_LABELS)) assert.ok(v.trim().length > 0);
  // 译不出来时退回 slug —— 宁可显示英文，也不能让一篇原文从导航里消失
  assert.equal(wikiDirLabel('brand-new-dir'), 'brand-new-dir');
  assert.equal(wikiSectionLabel('99-unknown'), '99-unknown');
  assert.equal(wikiSectionLabel('04-interview'), '面试题库');
});

test('知识库导航：页面不许再抄一份目录名，id 必须和契约对得上', async () => {
  const { readFile } = await import('node:fs/promises');
  const root = new URL('../', import.meta.url);
  const js = await readFile(new URL('apps/web/wiki.js', root), 'utf8');
  const html = await readFile(new URL('apps/web/wiki.html', root), 'utf8');

  // 唯一翻译处。wiki.js 里再出现一份目录名，同一个目录早晚会在两处叫两个名字。
  for (const slug of ['04-interview', 'ai-product-operations', 'product-design']) {
    assert.ok(!js.includes(slug), `wiki.js 里又写死了目录名 ${slug}，应当从 /contracts.js 取`);
  }
  assert.ok(js.includes("from '/contracts.js'"), 'wiki.js 要从 /contracts.js 取目录名');
  for (const id of ['wiki-nav', 'wiki-nav-tree', 'wiki-nav-filter', 'wiki-nav-hint', 'wiki-nav-total']) {
    assert.ok(html.includes(`id="${id}"`), `wiki.html 里缺 id="${id}"，wiki.js 会找不到它`);
    assert.ok(js.includes(`#${id}`), `wiki.js 没用到 #${id}`);
  }
  // 左栏不能只活在宽屏上：窄屏要留一个能拉开它的入口
  assert.ok(html.includes('id="wiki-nav-toggle"'), '窄屏要有「目录」按钮');
});

test('validateInterviewPayload：计数与清单对不上就是错', () => {
  const ok = { totalDocs: 3, nodes: [{ id: 'a-rag', estMinutes: 45, hitCount: 1, docs: [{ path: 'x.md', title: 'x' }] }] };
  assert.deepEqual(validateInterviewPayload(ok), []);
  assert.ok(validateInterviewPayload({ ...ok, nodes: [{ id: 'a-rag', estMinutes: 45, hitCount: 2, docs: [{ path: 'x.md', title: 'x' }] }] }).length > 0);
});

test('validateInterviewPayload：字段缺失一律报出来，而不是静默当 0', () => {
  assert.ok(validateInterviewPayload({}).length > 0);
  assert.ok(validateInterviewPayload({ totalDocs: 1, nodes: [{ id: 'a' }] }).length > 0);
  assert.ok(validateInterviewPayload({ totalDocs: 1.5, nodes: [] }).length > 0);
});

test('INTERVIEW_SECTION 是面试真题分区，不是随手写的字面量', () => {
  assert.equal(INTERVIEW_SECTION, '04-interview');
});
