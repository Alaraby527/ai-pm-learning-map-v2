import {
  VIEWS,
  VIEW_DEFAULT,
  VIEW_SCOPE,
  STATUS_LABELS,
  STATUSES,
  INTERVIEW_META_NODES,
  SELF_TEST_DIM_LABELS as DIM_LABELS,
  SELF_TEST_LEVEL_LABELS as LEVEL_LABELS,
  JOB_LABELS,
  JOB_SUMMARIES,
  AI_DIRECTION_LABELS,
  AI_DIRECTION_SUMMARIES,
  POSTURE_LABELS,
  POSTURE_TEST,
  CODE_DEPTH_LABELS,
  CAP_LABELS,
  CAP_LEVEL_LABELS,
} from '/contracts.js';

// URL 里的 view 必须先过白名单。之前直接拿 URL 原值去请求，`?view=bogus` 会让 /api/map 返回 400，
// 而载入失败时 bindEvents 根本不会执行 —— 整个页面卡死，连切换视图都点不动。
const params = new URLSearchParams(location.search);
const requestedView = params.get('view') ?? params.get('track');
const state = {
  view: VIEWS.includes(requestedView) ? requestedView : VIEW_DEFAULT,
  map: null,
  syncing: false,
  staleOpen: false,
  staleItems: null,
  wiki: null,
  wikiOpen: false,
  wikiBusy: false,
};

const $ = (sel) => document.querySelector(sel);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// 四个视图三档互斥 + 一个全图，文案统一从 contracts 取，
// 免得首页说「第 1–2 层」而计划页说「前 2 层」，同一件事两个说法。
const viewScope = (v) => VIEW_SCOPE[v] ?? VIEW_SCOPE[VIEW_DEFAULT];

// 首页分区：一屏一件事。默认只露「今天干什么」，其余按需切 ——
// 全部摊开是一条无限下滑的长卷轴，人只会不知道从哪看起。
const HOME_TABS = ['today', 'path', 'map', 'plan', 'more'];

function showHomeTab(name, write = true) {
  const tab = HOME_TABS.includes(name) ? name : HOME_TABS[0];
  state.homeTab = tab;
  for (const el of document.querySelectorAll('[data-tab]')) {
    const inTab = el.dataset.tab === tab;
    // 面板（过时资源、知识库核对）自己管开合：切走时记住它当时是开是关，
    // 切回来照原样。否则「关掉的面板换个分区就自己弹开」。
    if (el.hasAttribute('data-selfhide')) {
      if (!inTab) el.dataset.selfhidden = el.hidden ? '1' : '0';
      el.hidden = !inTab || el.dataset.selfhidden !== '0';
    } else {
      el.hidden = !inTab;
    }
  }
  for (const b of document.querySelectorAll('[data-tab-btn]')) {
    b.setAttribute('aria-pressed', String(b.dataset.tabBtn === tab));
  }
  if (write) {
    const url = new URL(location.href);
    url.searchParams.set('tab', tab);
    history.replaceState(null, '', url);
  }
}

// 「今天」只回答一个问题：现在该做什么。答案不是一张清单，是一个节点。
async function loadToday() {
  const box = $('#today-main');
  const hint = $('#today-hint');
  if (!box) return;
  let data;
  try {
    const res = await fetch('/api/path');
    data = await res.json();
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  } catch (err) {
    box.innerHTML = `<p class="text-sm text-danger">${esc(err.message)}</p>`;
    return;
  }
  if (data.needProfile) {
    hint.textContent = '还没生成个性化路径';
    box.innerHTML = `<p class="text-sm text-ink-soft">去个人中心：先花 8 分钟做一次能力自测（可选，也可以跳过），再答三个方向问题，就能排出你的下一步。大约 1 分钟。</p>
      <button class="mt-3 border-2 border-ink bg-primary px-3 py-1.5 text-sm font-bold text-white shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" id="today-gopath">去个人中心开始</button>`;
    $('#today-gopath').addEventListener('click', () => showHomeTab('path'));
    return;
  }
  const list = data.path ?? [];
  const must = list.filter((n) => !n.skip);
  // 状态与层名都跟着 /api/path 的节点走：不能再从 state.map（受当前视图过滤）里查，
  // 否则「今天」在非全图视图下会把已学完的节点当成没学，或者把别的节点算成已完成。
  const done = must.filter((n) => n.status === 'done');
  const next = must.find((n) => n.status !== 'done');
  hint.textContent = `必修 ${done.length}/${must.length} 已完成`;
  if (!next) {
    box.innerHTML = `<p class="text-sm text-ink-soft">必修都学完了。现在只回头复习 —— 上面「今天该复习」里有几个就看几个。</p>`;
    return;
  }
  box.innerHTML = `<article class="border-2 border-ink bg-paper-2 p-4">
      <p class="text-xs font-bold tracking-wide text-muted uppercase">下一步</p>
      <h3 class="mt-1 text-xl font-extrabold"><a class="underline" href="/node.html?id=${encodeURIComponent(next.nodeId)}">${esc(next.title)}</a></h3>
      <p class="mt-1 text-sm text-ink-soft">${esc(next.why)}</p>
      <p class="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span>${esc(next.layerTitle ?? '')}</span><span>·</span><span>${esc(next.estMinutes)} 分钟</span>
      </p>
      <a class="mt-3 inline-block border-2 border-ink bg-primary px-3 py-1.5 text-sm font-bold text-white shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" href="/node.html?id=${encodeURIComponent(next.nodeId)}">开始学这一节</a>
    </article>`;
}

function renderStats(stats, syncedAt) {
  $('#s-nodes').textContent = stats.nodeCount;
  $('#s-res').textContent = stats.resourceCount;
  $('#s-done').textContent = stats.doneCount;
  $('#s-stale').textContent = stats.staleCount;
  if (syncedAt) $('#s-sync').textContent = new Date(syncedAt).toLocaleString('zh-CN');
  // 没有过时资源时这个数字点了也没东西看，那就不该让人点。
  $('#s-stale-btn').disabled = stats.staleCount === 0;
}

function dateOnly(s) {
  if (!s) return '未知';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '未知' : d.toLocaleDateString('zh-CN');
}

// node_ids 是逗号分隔的节点 id；标题从当前视图里找，找不到就退回显示 id
// （资源可能挂在不属于当前视图的层上，链接本身仍然有效）。
function nodeLink(id) {
  let title = null;
  for (const l of state.map?.layers ?? []) {
    for (const n of l.nodes) if (n.id === id) title = n.title;
  }
  return `<a href="/node.html?id=${encodeURIComponent(id)}">${esc(title ?? id)}</a>`;
}

function staleItem(r) {
  const reason = r.archived ? '已归档' : '超过 365 天未推送';
  // stars 为 NULL 表示「未知」，不是 0 —— 直接显示 0 会把「没抓到」说成「没人关注」。
  const stars = r.stars === null || r.stars === undefined ? 'star 未知' : `${r.stars} ★`;
  const nodes = String(r.node_ids ?? '')
    .split(',')
    .filter(Boolean)
    .map(nodeLink)
    .join('、');
  return `
    <article class="stale-item">
      <div class="stale-item-head">
        <a href="${esc(r.url)}" target="_blank" rel="noreferrer noopener">${esc(r.full_name)}</a>
        <span class="badge badge-soft badge-error">${esc(reason)}</span>
      </div>
      <p class="stale-meta">${esc(r.title)}</p>
      <p class="stale-meta">${esc(stars)} · 最近推送 ${esc(dateOnly(r.pushed_at))} · 元数据同步于 ${esc(dateOnly(r.synced_at))}</p>
      <p class="stale-meta">挂在：${nodes || '（没有挂在任何节点上）'}</p>
    </article>`;
}

function renderStale() {
  const items = state.staleItems ?? [];
  $('#stale-list').innerHTML = items.length
    ? items.map(staleItem).join('')
    : '<p class="empty">当前没有过时资源。</p>';
}

async function toggleStale() {
  const panel = $('#stale-panel');
  state.staleOpen = !state.staleOpen;
  $('#s-stale-btn').setAttribute('aria-expanded', String(state.staleOpen));
  panel.hidden = !state.staleOpen;
  if (!state.staleOpen) return;
  if (state.staleItems) {
    renderStale();
    return;
  }
  $('#stale-list').innerHTML = '<p class="muted-row"><span class="loading loading-spinner loading-sm"></span>正在读取…</p>';
  try {
    const res = await fetch('/api/resources?stale=1');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.staleItems = data.items ?? [];
    renderStale();
  } catch (err) {
    $('#stale-list').innerHTML = `<p class="muted-row err">读取失败：${esc(err.message)}</p>`;
  }
}

// ── 站内原文的新鲜度 ─────────────────────────────────────────────────
// 为什么要有这块：资源那侧的 star / 推送时间本来就有每天自动同步，但**原文这一侧**
// 一直是手动脚本。用户的原话是「后续需要能实时更新最新的内容，以便不会过时」——
// 看不到「我读的东西是不是最新的」，就等于没有这个能力。
// 这里刻意把「核对」（便宜，2 次 GitHub 调用，可自动）和「拉取」（逐篇下载，会改变你的
// 学习材料）分成两个动作：拉取必须人按一下，否则站内内容会在你不知情时变样。

function relTime(iso) {
  if (!iso) return '从没核对过';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '从没核对过';
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return '刚刚核对过';
  if (mins < 60) return `${mins} 分钟前核对过`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} 小时前核对过`;
  return `${Math.round(hours / 24)} 天前核对过`;
}

function wikiHeadline(w) {
  if (!w) return '正在核对上游…';
  if (w.error) return '上次核对没成功';
  if (w.upstream == null) return '还没核对过上游';
  if (w.missing.length) return `上游多出 ${w.missing.length} 篇`;
  if (w.removed.length) return `上游删了 ${w.removed.length} 篇`;
  return '与上游一致';
}

function renderWikiCard() {
  const w = state.wiki;
  if (!w) return;
  $('#s-wiki').textContent = w.local;
  // 卡片上这行字就是「我读的东西新不新」的答案。有差异时变红底，让它是自己跳出来的，
  // 而不是等用户想起去点按钮。
  const note = $('#s-wiki-note');
  note.textContent = wikiHeadline(w);
  note.classList.toggle('text-warn', w.missing.length > 0 && !w.error);
  note.classList.toggle('font-bold', w.missing.length > 0 && !w.error);
  $('#s-wiki-btn').textContent = w.missing.length ? `看看是哪 ${w.missing.length} 篇` : '核对更新';
}

function wikiList(title, paths, note) {
  if (!paths.length) return '';
  return `<div class="mt-3">
    <p class="text-xs font-extrabold">${esc(title)}（${paths.length}）</p>
    <p class="mt-1 text-[11px] text-muted">${esc(note)}</p>
    <ul class="mt-1 flex flex-col gap-0.5">${paths
      .slice(0, 30)
      .map((p) => `<li class="text-[11px] break-all text-ink-soft"><code>${esc(p)}</code></li>`)
      .join('')}</ul>
    ${paths.length > 30 ? `<p class="mt-1 text-[11px] text-muted">…还有 ${paths.length - 30} 篇</p>` : ''}
  </div>`;
}

function renderWikiPanel() {
  const w = state.wiki;
  const body = $('#wiki-body');
  if (!w) {
    body.innerHTML = '<p class="muted-row"><span class="loading loading-spinner loading-sm"></span>正在读取…</p>';
    return;
  }
  $('#wiki-summary').textContent = `${relTime(w.checkedAt)}${w.commitAt ? ` · 上游最后更新 ${dateOnly(w.commitAt)}` : ''}`;

  const rows = [
    ['站内可读原文', `${w.local} 篇`],
    ['上游仓库', w.upstream == null ? '未知' : `${w.upstream} 篇`],
    ['有原文可读的学习节点', `${w.linkedNodes} / ${w.totalNodes}`],
    ['没挂到任何节点的原文', `${w.unlinked} 篇`],
    ['上次核对', relTime(w.checkedAt)],
  ];

  const err = w.error ? `<p class="mt-2 border-2 border-warn bg-warn-bg px-3 py-2 text-sm text-warn">核对有问题：${esc(w.error)}</p>` : '';

  // 差集为空 = 真的没事可做。这里必须给出「不用管」的明确结论，否则用户会一直怀疑漏了什么。
  const rerun = '<button class="border-2 border-ink bg-white px-3 py-1.5 text-sm font-bold shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" id="wiki-recheck">重新核对上游</button>';
  const verdict = !w.missing.length && !w.removed.length
    ? `<div class="mt-3 flex flex-wrap items-center gap-2">
         <p class="border-2 border-hair bg-paper-2 px-3 py-2 text-sm text-ink-soft"><b class="font-bold">现在不用管。</b>站内原文和上游一致，你读到的是最新的。</p>
         ${rerun}
       </div>`
    : `<div class="mt-3 flex flex-wrap items-center gap-2">
         <button class="border-2 border-ink bg-primary px-3 py-1.5 text-sm font-bold text-white shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none disabled:opacity-50" id="wiki-pull">把上游多出的 ${w.missing.length} 篇拉进来</button>
         ${rerun}
       </div>
       <p class="mt-1 text-[11px] text-muted" id="wiki-pull-note">拉完它们会出现在「知识库」页；已经写好节点归属的，会立刻出现在对应学习节点上。</p>`;

  body.innerHTML = `
    <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      ${rows
        .map(
          ([k, v]) => `<div class="border-2 border-hair bg-white px-3 py-2">
            <p class="text-[11px] font-bold tracking-wide text-muted uppercase">${esc(k)}</p>
            <p class="mt-0.5 text-sm font-extrabold tabular-nums">${esc(v)}</p>
          </div>`
        )
        .join('')}
    </div>
    ${err}
    ${verdict}
    ${wikiList('上游有、站内还没有', w.missing, '这些还没进站内，现在读不到 —— 按上面的按钮拉进来。')}
    ${wikiList('上游删了、站内还留着', w.removed, '只报出来，不自动删 —— 你可能正在读它。')}`;

  const pull = $('#wiki-pull');
  if (pull) pull.addEventListener('click', pullWiki);
  $('#wiki-recheck').addEventListener('click', checkWiki);
}

async function loadFreshness() {
  try {
    const res = await fetch('/api/freshness');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.wiki = (await res.json()).wiki;
    renderWikiCard();
    if (state.wikiOpen) renderWikiPanel();
  } catch (err) {
    const note = $('#s-wiki-note');
    if (note) note.textContent = `读取失败：${err.message}`;
  }
}

async function toggleWiki() {
  const panel = $('#wiki-panel');
  state.wikiOpen = !state.wikiOpen;
  $('#s-wiki-btn').setAttribute('aria-expanded', String(state.wikiOpen));
  panel.hidden = !state.wikiOpen;
  if (!state.wikiOpen) return;
  renderWikiPanel();
}

/** 卡片上的按钮：先真的核对一次，再展开明细。核对只读 GitHub，不会改动站内内容。 */
async function checkAndOpenWiki() {
  if (!state.wikiOpen) await toggleWiki();
  await checkWiki();
}

/** 手动核对一次：核对的代价是 2 次 GitHub 调用，所以允许反复点。 */
async function checkWiki() {
  if (state.wikiBusy) return;
  const btn = $('#s-wiki-btn');
  state.wikiBusy = true;
  btn.disabled = true;
  btn.textContent = '核对中…';
  try {
    const res = await fetch('/api/freshness/check', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? '核对失败');
    state.wiki = data.wiki;
    renderWikiCard();
    if (state.wikiOpen) renderWikiPanel();
  } catch (err) {
    btn.textContent = `核对失败：${err.message}`;
  } finally {
    state.wikiBusy = false;
    btn.disabled = false;
  }
}

/** 拉取：会往站内塞新内容，所以只有在核对过、且真的有差异时才被调用。 */
async function pullWiki() {
  const btn = $('#wiki-pull');
  if (!btn || state.wikiBusy) return;
  const note = $('#wiki-pull-note');
  state.wikiBusy = true;
  btn.disabled = true;
  btn.textContent = '正在逐篇取回…';
  try {
    const res = await fetch('/api/wiki/pull', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? '拉取失败');
    state.wiki = data.wiki;
    renderWikiCard();
    renderWikiPanel();
    if (note) note.textContent = `已取回 ${data.added.length} 篇${data.failed.length ? `，${data.failed.length} 篇失败（再按一次会重试）` : ''}。`;
  } catch (err) {
    if (note) note.textContent = `拉取失败：${err.message}`;
    btn.disabled = false;
    btn.textContent = '重试';
  } finally {
    state.wikiBusy = false;
  }
}

/**
 * 高亮「这个知识点面试真问过」。
 *
 * 元节点（s-interview，题库本身）命中数最高，但它问的是「怎么面试」，不是知识点 ——
 * 一高亮它，地图上最显眼的那张卡就永远是「先学怎么面试」，等于把答案引到元问题上。
 * 判定用契约里的 INTERVIEW_META_NODES，不在前端另写一份名单。
 */
function hotLevel(n) {
  // 元节点问的是「怎么面试」，它命中最多。给它上色，地图上最显眼的永远是「先学怎么面试」。
  if (INTERVIEW_META_NODES.includes(n.id)) return 0;
  const h = n.interviewHits ?? 0;
  if (h >= 5) return 3;
  if (h >= 3) return 2;
  if (h >= 1) return 1;
  return 0;
}

/** 四档颜色 → class。档位与 index.html 的图例、CSS 里的 hot-1..3 必须一一对应。 */
function hotClass(n) {
  const lv = hotLevel(n);
  return lv ? ` hot-${lv}` : '';
}

function nodeCard(n) {
  const status = STATUSES.includes(n.status) ? n.status : 'todo';
  // 状态与权重放右上角当徽章：一眼扫过去能分清「必学/选学」和「做没做」，不用逐字读。
  const tags = [
    `<span class="badge ${n.depth === 'optional' ? 'badge-soft' : 'badge-neutral'}">${n.depth === 'core' ? '必学' : '选学'}</span>`,
    n.interviewHits > 0 ? `<span class="badge badge-iv">面试题 ${n.interviewHits}</span>` : '',
    status === 'done' ? '<span class="badge badge-accent">已完成</span>' : '',
  ]
    .filter(Boolean)
    .join('');
  return `
    <article class="node ${status === 'done' ? 'done' : ''}${hotClass(n)}" data-node="${esc(n.id)}">
      <div class="node-head">
        <div>
          <h3 class="node-title"><a href="/node.html?id=${encodeURIComponent(n.id)}">${esc(n.title)}</a></h3>
          <p class="node-summary">${esc(n.summary)}</p>
        </div>
        <div class="node-tags">${tags}</div>
      </div>
      <div class="node-foot">
        <span class="meta">${n.est_minutes} 分钟</span>
        <span class="meta">${n.resource_count} 个资源</span>
        ${n.interviewHits > 0 ? `<a class="meta iv-hit" href="/node.html?id=${encodeURIComponent(n.id)}#interview">面试题 ${n.interviewHits} 道</a>` : ''}
        <div class="statuses" data-progress="${esc(n.id)}">
          ${STATUSES.map(
            (s) => `<button data-status="${s}" aria-pressed="${s === status}">${STATUS_LABELS[s]}</button>`
          ).join('')}
        </div>
      </div>
    </article>`;
}

function render() {
  const { layers, stats, syncedAt } = state.map;
  renderStats(stats, syncedAt);

  const scope = viewScope(state.view);
  const shown = layers.flatMap((l) => l.nodes);
  const range = layers.length ? `${layers[0].ordinal}–${layers[layers.length - 1].ordinal}` : '—';

  $('#track-note').textContent = scope.note;
  // 三档互斥：一档就是这一档该学的东西，不存在「哪些是这一档新加的」这个问题了。
  // 全图除外 —— 它明确是三档的并集，得说出来。
  $('#track-scope').innerHTML =
    state.view === 'all'
      ? `全图：<b>${shown.length} 个节点</b>，横跨第 ${range} 层。它是入门、进阶、面试与晋升三档拼起来的，` +
        `内容一个字都不重复，每个节点只属于一档。`
      : `${scope.button}视图：<b>${shown.length} 个节点</b>，只含第 ${range} 层。` +
        `三档互不相交，同一个节点不会出现在两个档里。`;

  const html = layers
    .filter((l) => l.nodes.length > 0)
    .map(
      (l) => `
      <section class="layer" data-layer="${esc(l.id)}">
        <div class="layer-head">
          <span class="layer-ord">L${l.ordinal}</span>
          <h2>${esc(l.title)}</h2>
        </div>
        <div class="layer-meta">
          <span><em>入口条件</em>· ${esc(l.entry_criteria)}</span>
          <span><em>出口产物</em>· ${esc(l.exit_artifact)}</span>
        </div>
        <div class="nodes">${l.nodes.map(nodeCard).join('')}</div>
      </section>`
    )
    .join('');

  $('#map').innerHTML = html || '<p class="empty">这个视图下还没有节点。</p>';
}

async function loadMap() {
  const res = await fetch(`/api/map?view=${encodeURIComponent(state.view)}`);
  if (!res.ok) throw new Error(`加载失败：HTTP ${res.status}`);
  state.map = await res.json();
  render();
}

/** plan.md 第 4 层的约定：加载失败要显示错误条，并且能重试，而不是留一块空白。 */
function showError(message) {
  // .loading 现在是 flex + gap，按钮的间距由它给，不需要内联 style。
  $('#map').innerHTML = message
    ? `<p class="muted-row err">${esc(message)}<button class="btn btn-sm btn-soft" data-retry>重试</button></p>`
    : '<p class="muted-row"><span class="loading loading-spinner loading-sm"></span>正在加载地图…</p>';
}

async function reload() {
  showError(null);
  try {
    await loadMap();
    await loadToday();
  } catch (err) {
    showError(err.message);
    console.error(err);
  }
}

async function setProgress(nodeId, status) {
  const res = await fetch('/api/progress', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nodeId, status }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    alert(err.error ?? '保存失败');
    return;
  }
  await loadMap();
  await reloadWeeks();
  await Promise.allSettled([loadToday(), loadDue()]);
}

function bindEvents() {
  // 首页分区切换：只换 hidden，不动 DOM、不删 id —— 验收脚本按 id 对账的那套照旧走。
  const tabs = $('#home-tabs');
  if (tabs) {
    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab-btn]');
      if (btn) showHomeTab(btn.dataset.tabBtn);
    });
  }
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.view === state.view));
    btn.addEventListener('click', async () => {
      state.view = btn.dataset.view;
      document.querySelectorAll('[data-view]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b.dataset.view === state.view))
      );
      const url = new URL(location.href);
      url.searchParams.set('view', state.view);
      history.replaceState(null, '', url);
      // 切视图失败不能变成 unhandled rejection，也不能把旧地图留在屏幕上装作成功。
      await reload();
      await reloadWeeks();
    });
  });

  $('#map').addEventListener('click', (e) => {
    if (e.target.closest('[data-retry]')) {
      reload();
      return;
    }
    const btn = e.target.closest('[data-status]');
    if (!btn) return;
    const wrap = btn.closest('[data-progress]');
    setProgress(wrap.dataset.progress, btn.dataset.status).catch((err) => {
      showError(err.message);
      console.error(err);
    });
  });

  $('#days-per-week').addEventListener('change', reloadWeeks);

  $('#s-stale-btn').addEventListener('click', toggleStale);
  $('#stale-close').addEventListener('click', toggleStale);

  $('#s-wiki-btn').addEventListener('click', checkAndOpenWiki);
  $('#wiki-close').addEventListener('click', toggleWiki);

  $('#btn-sync').addEventListener('click', async () => {
    if (state.syncing) return;
    const btn = $('#btn-sync');
    state.syncing = true;
    btn.disabled = true;
    btn.textContent = '同步中…';
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'metadata' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? '同步失败');
      btn.textContent = `已更新 ${data.changed} 个 ✓`;
      await loadMap();
      setTimeout(() => {
        btn.textContent = '立即同步 GitHub';
        btn.disabled = false;
        state.syncing = false;
      }, 2500);
    } catch (err) {
      btn.textContent = `同步失败：${err.message}`;
      setTimeout(() => {
        btn.textContent = '立即同步 GitHub';
        btn.disabled = false;
        state.syncing = false;
      }, 4000);
    }
  });
}

/** 分钟 → 「1 小时 30 分」，用来把 pace 说成人话。 */
function humanMinutes(mins) {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (!h) return `${rest} 分钟`;
  return rest ? `${h} 小时 ${rest} 分` : `${h} 小时`;
}

/**
 * 12 周推进表。
 * 周数不是写死的：先按「每周几天 × 每天 1.5 小时」把节点装一遍，算出实际要几周，
 * 再告诉你「想压到 12 周，每天得学多久」。写死 12 周就得倒过来编内容，那是在骗人。
 */
function renderWeeks(w) {
  const pace = w.pace;
  $('#weeks-summary').textContent = `目标 ${w.targetWeeks} 周 · 按每周 ${w.daysPerWeek} 天、每天${humanMinutes(w.capacityPerDay)}算，${w.totalDays} 个学习日走完，合计 ${w.totalWeeks} 周（${w.nodeCount} 个必学节点 / ${humanMinutes(w.totalMinutes)}）`;

  const target = w.targetWeeks;
  const delta = pace.deltaMinutesPerDay;
  if (w.meetsTarget) {
    $('#weeks-pace').textContent =
      delta <= 0
        ? `这个节奏 ${w.totalWeeks} 周就能走完，比 ${target} 周还宽裕——想刚好摊满 ${target} 周，每天只要${humanMinutes(pace.minutesPerDayForTarget)}（现在按${humanMinutes(w.capacityPerDay)}算）。`
        : `这个节奏 ${w.totalWeeks} 周走完，正好卡在 ${target} 周以内。`;
  } else {
    $('#weeks-pace').textContent =
      `这个节奏要 ${w.totalWeeks} 周，比 ${target} 周多 ${w.totalWeeks - target} 周。想 ${target} 周收工，每天得学${humanMinutes(pace.minutesPerDayForTarget)}（现在按${humanMinutes(w.capacityPerDay)}算）；或者把每周天数往上加。`;
  }

  const statusBadge = (s) =>
    s === 'current'
      ? '<span class="border-2 border-ink bg-accent px-1.5 text-[11px] font-bold whitespace-nowrap">进行中</span>'
      : s === 'done'
        ? '<span class="border border-hair px-1.5 text-[11px] font-bold text-muted whitespace-nowrap">已完成</span>'
        : '';

  $('#weeks-list').innerHTML = w.weeks
    .map((k) => {
      const nodes = k.nodes
        .map(
          (n) => `<a class="flex items-baseline gap-2 border-b border-hair py-1.5 last:border-b-0 hover:bg-paper-2" href="/node.html?id=${encodeURIComponent(n.id)}">
            <span class="font-bold">${esc(n.title)}</span>
            ${n.deliverable ? `<span class="min-w-0 flex-1 truncate text-[11px] text-muted" title="${esc(n.deliverable)}">产出：${esc(n.deliverable)}</span>` : ''}
            ${n.interviewHits > 0 ? `<span class="shrink-0 border border-hair bg-white px-1 text-[10px] font-bold text-muted">真题 ${n.interviewHits}</span>` : ''}
            <span class="ml-auto shrink-0 text-[11px] text-muted tabular-nums">${humanMinutes(n.est_minutes)}</span>
          </a>`
        )
        .join('');
      const open = k.status === 'current' ? ' open' : '';
      return `<details class="border-2 ${k.status === 'current' ? 'border-primary bg-paper-2' : 'border-ink bg-white'} shadow-hard-sm" data-week="${k.week}"${open}>
        <summary class="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
          <span class="text-sm font-extrabold whitespace-nowrap">${esc(k.label)}</span>
          <span class="text-[11px] text-muted tabular-nums whitespace-nowrap">${esc(k.start.slice(5))} – ${esc(k.end.slice(5))}</span>
          <span class="text-xs text-ink-soft">${esc(k.layerTitles.join(' · '))}</span>
          <span class="ml-auto text-xs font-bold tabular-nums whitespace-nowrap">${k.nodeCount} 个节点 · ${humanMinutes(k.totalMinutes)}</span>
          ${statusBadge(k.status)}
        </summary>
        <div class="border-t-2 ${k.status === 'current' ? 'border-primary' : 'border-ink'} px-3 py-2">
          <div class="flex flex-col">${nodes}</div>
          ${
            k.milestone
              ? `<p class="mt-2 border-2 border-hair bg-white px-2.5 py-2 text-xs text-ink-soft"><b class="font-extrabold">本周收尾的层 · 产出</b>：${esc(k.milestone)}</p>`
              : `<p class="mt-2 text-xs text-muted">这一周不结束任何一层，继续往下推。</p>`
          }
        </div>
      </details>`;
    })
    .join('');
}

/** 周表失败只影响这一块，不拖垮地图和复习队列。 */
async function reloadWeeks() {
  try {
    await loadWeeks();
  } catch (err) {
    const box = $('#weeks-list');
    if (box) box.innerHTML = `<p class="py-2 text-sm text-danger">${esc(err.message)}</p>`;
    console.error(err);
  }
}

async function loadWeeks() {
  const days = Number($('#days-per-week').value) || 5;
  const res = await fetch(`/api/plan/weeks?view=${encodeURIComponent(state.view)}&daysPerWeek=${days}&hours=1.5&targetWeeks=12`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? `周表读取失败：HTTP ${res.status}`);
  }
  renderWeeks(await res.json());
}

/**
 * 今天的复习队列。跨节点混排（不按层也不按顺序），因为交错练习比重读一遍有效。
 * 这一块单独失败不影响地图 —— 学习闭环坏了，地图还得能看。
 */
async function loadDue() {
  const res = await fetch('/api/review?limit=3');
  if (!res.ok) throw new Error(`复习队列读取失败：HTTP ${res.status}`);
  const { counts, items } = await res.json();
  $('#due-count').textContent = String(counts.due_today ?? 0);
  $('#due-list').innerHTML = items.length
    ? `<div class="grid gap-2 sm:grid-cols-3">${items
        .map(
          (r) => `<a class="block border-2 border-ink bg-white p-3 shadow-hard-sm transition hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard" href="/node.html?id=${encodeURIComponent(r.nodeId)}">
            <span class="text-sm font-extrabold">${esc(r.title)}</span>
            <span class="mt-1 block text-[11px] text-muted">${esc(r.nodeId)} · 第 ${r.reps} 次复习${r.state === 'relearning' ? ' · 上次答错' : ''}</span>
          </a>`
        )
        .join('')}</div>
       <p class="mt-2 text-[11px] text-muted">只显示前三张，进任意一个节点页都能看到全部到期项。</p>`
    : '<p class="py-2 text-sm text-muted">今天没有到期的复习卡。学完一个节点、给它打个分，它就会在这里排队。</p>';
}


/**
 * 个人中心里的能力画像卡。
 * 没测过时只给「开始自测 / 跳过」两个出口 —— 自测是可选的入口第一步，不是门禁；
 * 测过之后这里只放画像与「重新测一次」，不默认摆出题目。
 */
async function loadSelfTest() {
  const box = $('#self-test-card');
  if (!box) return;
  try {
    const res = await fetch('/api/self-test');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
    const last = data.last;
    if (!last) {
      box.innerHTML = `<div class="border-2 border-dashed border-hair bg-paper-2 p-4">
        <div class="flex flex-wrap items-center gap-3">
          <h3 class="text-base font-extrabold">第一步 · 能力自测（可选）</h3>
          <span class="border-2 border-ink bg-accent px-1.5 text-[11px] font-bold">15 题 · 约 8 分钟</span>
        </div>
        <p class="mt-2 text-sm text-ink-soft">测一下你在技术、产品、数据、商业、合规五个维度上的位置，以及<b class="font-bold">该从哪一层、哪个节点开始</b>。结果会留在这个个人中心。</p>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <a class="border-2 border-ink bg-primary px-3 py-1.5 text-sm font-bold text-white shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" href="/self-test.html?onboarding=1">开始自测，测出我的起点</a>
          <button type="button" class="border-2 border-ink bg-white px-3 py-1.5 text-sm font-bold shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" id="self-test-skip">跳过自测，直接填方向</button>
          <span class="text-xs text-muted">不做也能生成路径，只是区分度低一些。</span>
        </div>
      </div>`;
      const skip = $('#self-test-skip');
      if (skip) {
        skip.addEventListener('click', () => {
          $('#profile-body')?.scrollIntoView({ behavior: 'smooth' });
        });
      }
      return;
    }
    const when = new Date(last.at).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    const bars = last.dims
      .map(
        (d) => `<div class="flex items-center gap-2">
          <span class="w-24 shrink-0 text-xs font-bold">${esc(DIM_LABELS[d.dim] ?? d.dim)}</span>
          <span class="h-2 flex-1 border border-hair bg-paper-2"><span class="block h-full ${d.level === 'strong' ? 'bg-primary' : d.level === 'ok' ? 'bg-accent' : 'bg-danger'}" style="width:${d.score}%"></span></span>
          <span class="w-20 shrink-0 text-right text-xs tabular-nums text-muted">${d.score} · ${esc(LEVEL_LABELS[d.level] ?? d.level)}</span>
        </div>`,
      )
      .join('');
    const start = last.start
      ? `<p class="mt-3 text-sm">建议起点：<b class="font-extrabold">从第 ${esc(layerOrdinal(last.start.layerId))} 层开始</b> —— <a class="font-bold underline" href="/node.html?id=${encodeURIComponent(last.start.nodeId)}">${esc(last.start.nodeTitle)}</a></p>`
      : '';
    box.innerHTML = `<div class="border-2 border-ink bg-paper-2 p-4">
      <div class="flex flex-wrap items-center gap-3">
        <h3 class="text-base font-extrabold">你的能力画像</h3>
        <span class="text-xs text-muted">上次测于 ${esc(when)}</span>
        <a class="ml-auto border-2 border-ink bg-white px-3 py-1.5 text-sm font-bold shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" href="/self-test.html?retest=1">重新测一次</a>
      </div>
      <div class="mt-3 flex flex-col gap-1.5">${bars}</div>${start}
      <p class="mt-2 text-xs text-muted">不点「重新测一次」就不会重新出题。</p>
    </div>`;
  } catch (err) {
    box.innerHTML = `<p class="text-sm text-danger">读取失败：${esc(err.message)}</p>`;
  }
}

function layerOrdinal(id) {
  return state.map?.layers?.find((l) => l.id === id)?.ordinal ?? '?';
}

/**
 * 五层交付物：每层学完手里多出什么。数据取计划里每个节点的 deliverable
 * （课程文件 task.deliverable 的搬运），按层归拢 —— 另写一份清单，早晚与课程内容对不上。
 */
async function loadDeliverables() {
  const list = $('#deliverables-list');
  if (!list) return;
  try {
    const res = await fetch('/api/plan?view=all&hours=1.5');
    const plan = await res.json();
    if (!res.ok) throw new Error(plan.error ?? `HTTP ${res.status}`);
    const byLayer = new Map();
    for (const n of plan.days.flatMap((d) => d.nodes)) {
      if (!n.deliverable) continue;
      if (!byLayer.has(n.layer_id)) byLayer.set(n.layer_id, []);
      byLayer.get(n.layer_id).push(n);
    }
    const layers = (state.map?.layers ?? []).filter((l) => byLayer.has(l.id));
    const total = [...byLayer.values()].reduce((a, b) => a + b.length, 0);
    $('#deliverables-summary').textContent = `${byLayer.size} 层 · ${total} 项成果（取每节课里写的产出）`;
    list.innerHTML = layers
      .map((l) => {
        const items = byLayer.get(l.id);
        return `<details class="border-2 border-ink bg-white shadow-hard-sm">
          <summary class="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2">
            <span class="text-sm font-extrabold">L${l.ordinal} ${esc(l.title)}</span>
            <span class="text-xs text-muted">${items.length} 项</span>
            <span class="ml-auto text-xs text-ink-soft">出口产物 · ${esc(l.exit_artifact)}</span>
          </summary>
          <ul class="border-t-2 border-ink px-4 py-2 text-sm">
            ${items
              .map(
                (n) =>
                  `<li class="flex gap-2 py-1"><span class="shrink-0 text-muted">·</span><a class="shrink-0 font-bold underline" href="/node.html?id=${encodeURIComponent(n.id)}">${esc(n.title)}</a><span class="min-w-0 flex-1 text-ink-soft">${esc(n.deliverable)}</span></li>`,
              )
              .join('')}
          </ul>
        </details>`;
      })
      .join('');
  } catch (err) {
    list.innerHTML = `<p class="text-sm text-danger">读取失败：${esc(err.message)}</p>`;
  }
}


/**
 * 方向与路径（2026-12-16）：两套分类并列 —— 岗位（这份工作要什么）+ 方向（我做的那层要什么）。
 * 第一次打开时这里是一张表；填过之后是一句话画像 + 排好的前十个节点。
 * 缺口为 0 的节点不删、只在路径里标「可跳过」，因为「全图」还在，人随时能回去看。
 */
function profileForm(data, current = null) {
  const { options = {} } = data;
  const cur = current ?? {};
  const editing = Boolean(current);
  const group = (field, legend, keys, labels, summaries, hint) =>
    `<fieldset class="border-2 border-hair p-3">
      <legend class="px-1 text-sm font-extrabold">${esc(legend)}</legend>
      ${hint ? `<p class="mb-2 text-[11px] text-muted">${esc(hint)}</p>` : ''}
      <div class="grid gap-2 sm:grid-cols-2">${keys
        .map(
          (k) => `<label class="flex cursor-pointer gap-2 border-2 border-ink bg-white p-2 hover:bg-paper-2">
            <input class="mt-1 shrink-0" type="radio" name="${esc(field)}" value="${esc(k)}" ${cur[field] === k ? 'checked' : ''}>
            <span class="min-w-0">
              <span class="block text-sm font-extrabold">${esc(labels[k] ?? k)}</span>
              ${summaries && summaries[k] ? `<span class="mt-0.5 block text-[11px] text-ink-soft">${esc(summaries[k])}</span>` : ''}
            </span>
          </label>`,
        )
        .join('')}</div>
    </fieldset>`;
  return `<form id="pf-form" class="grid gap-3">
    ${group('jobType', '① 岗位：你要拿的那份工作', options.jobTypes ?? [], JOB_LABELS, JOB_SUMMARIES)}
    ${group('aiDirection', '② 方向：你要做的那层东西', options.aiDirections ?? [], AI_DIRECTION_LABELS, AI_DIRECTION_SUMMARIES)}
    ${group('posture', '③ 认知根：拿掉 AI，你的产品还成立吗', options.postures ?? [], POSTURE_LABELS, null, POSTURE_TEST)}
    <div class="flex flex-wrap items-center gap-2 border-2 border-dashed border-hair p-2">
      <button type="button" id="pf-infer" class="border-2 border-ink bg-paper-2 px-3 py-1 text-xs font-extrabold hover:bg-paper">不知道选哪个？按我的情况推一个</button>
      <button type="button" id="pf-default" class="text-xs font-bold underline">先按默认存下来，之后再说</button>
      <span class="text-[11px] text-muted" id="pf-infer-msg">推的不是判定，只是预勾选；你随时能改。</span>
    </div>
    <label class="flex flex-wrap items-center gap-2 border-2 border-hair p-3 text-sm">
      <span class="font-extrabold">代码深</span>
      <select class="border-2 border-ink bg-white px-2 py-1 text-sm" id="pf-codeDepth">
        ${(options.codeDepths ?? []).map((c) => `<option value="${esc(c)}" ${cur.codeDepth === c ? 'selected' : ''}>${esc(CODE_DEPTH_LABELS[c] ?? c)}</option>`).join('')}
      </select>
    </label>
    <div class="flex flex-wrap items-center gap-3">
      <button class="border-2 border-ink bg-primary px-3 py-1.5 text-sm font-extrabold text-white shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" type="submit">存下来，排我的路径</button>
      ${editing ? '<button type="button" id="pf-cancel" class="text-xs font-bold underline">取消</button>' : ''}
      <span class="text-xs text-muted" id="pf-msg"></span>
    </div>
  </form>`;
}

/**
 * 把「推一个 / 按默认存 / 提交 / 取消」四件事绑到当前这份表单上。
 * 首次填与「改方向」共用这一个函数 —— 编辑分支以前只换了 innerHTML，
 * 按钮全部没绑事件，看起来像表单坏了。
 */
function bindProfileForm(data, { onCancel = null } = {}) {
  const inferBtn = $('#pf-infer');
  if (inferBtn) {
    inferBtn.onclick = async () => {
      const msg = $('#pf-infer-msg');
      msg.textContent = '正在推…';
      const res = await fetch('/api/profile/infer', { method: 'POST' });
      const out = await res.json();
      if (!res.ok) {
        msg.textContent = out.error ?? `推不出来 HTTP ${res.status}`;
        return;
      }
      const form = $('#pf-form');
      const pickRadio = (name, value) => {
        const el = form.querySelector(`input[name="${name}"][value="${value}"]`);
        if (el) el.checked = true;
      };
      pickRadio('jobType', out.jobType);
      pickRadio('aiDirection', out.aiDirection);
      if (out.posture) pickRadio('posture', out.posture);
      // 推不出来时至少把认知根停在合法的「不确定」，不让提交被一个空项卡住。
      if (!form.querySelector('input[name="posture"]:checked')) pickRadio('posture', 'unsure');
      msg.textContent = out.reason;
      msg.className = 'text-[11px] text-ink-soft';
    };
  }
  const defaultBtn = $('#pf-default');
  if (defaultBtn) {
    defaultBtn.onclick = async () => {
      $('#pf-msg').textContent = '保存中…';
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jobType: 'app', aiDirection: 'app', posture: 'unsure', codeDepth: 'l1', source: 'inferred' }),
      });
      const out = await res.json();
      if (!res.ok) {
        $('#pf-msg').textContent = out.error ?? `保存失败 HTTP ${res.status}`;
        return;
      }
      await loadProfile();
      await loadToday();
    };
  }
  const formEl = $('#pf-form');
  if (formEl) {
    formEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const pick = (n) => form.querySelector(`input[name="${n}"]:checked`)?.value;
      const payload = {
        jobType: pick('jobType'),
        aiDirection: pick('aiDirection'),
        posture: pick('posture'),
        codeDepth: $('#pf-codeDepth')?.value,
      };
      if (!payload.jobType || !payload.aiDirection || !payload.posture) {
        $('#pf-msg').textContent = '三题都要选。';
        return;
      }
      payload.source = 'chosen';
      $('#pf-msg').textContent = '保存中…';
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const out = await res.json();
      if (!res.ok) {
        $('#pf-msg').textContent = out.error ?? `保存失败 HTTP ${res.status}`;
        return;
      }
      await loadProfile();
      await loadToday();
    });
  }
  const cancel = $('#pf-cancel');
  if (cancel && onCancel) cancel.onclick = onCancel;
}

async function loadProfile() {
  const body = $('#profile-body');
  const summary = $('#profile-summary');
  const editBtn = $('#profile-edit');
  if (!body) return;
  let data;
  try {
    const res = await fetch('/api/profile');
    data = await res.json();
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  } catch (err) {
    summary.textContent = '读取失败';
    body.innerHTML = `<p class="text-sm text-danger">${esc(err.message)}</p>`;
    return null;
  }
  const p = data.profile ?? {};
  if (!p.jobType) {
    summary.textContent = '还没填方向。先答三题，路径才有依据；自测可选。';
    editBtn.hidden = true;
    body.innerHTML = profileForm(data);
    // 两个出口：先推一个（预勾选，仍要人点提交），或干脆先按默认存下来。
    // 推出来的不记成「他选的」—— 「推的」必须能被一眼认出是推的。
    bindProfileForm(data);
    return p;
  }

  const inferred = p.source === 'inferred' ? '（推测，随时可改）' : '';
  summary.textContent = `${JOB_LABELS[p.jobType] ?? p.jobType} · ${AI_DIRECTION_LABELS[p.aiDirection] ?? p.aiDirection} · ${String(POSTURE_LABELS[p.posture] ?? p.posture).split('：')[0]}${inferred}`;
  editBtn.hidden = false;
  editBtn.onclick = () => {
    editBtn.onclick = null;
    editBtn.hidden = true;
    // 改方向要带回原来的选择，否则看起来像「三题又要重答」。
    body.innerHTML = profileForm(data, p);
    bindProfileForm(data, { onCancel: () => loadProfile() });
  };
  const gaps = (data.gaps ?? []).filter((g) => g.gap > 0);
  const gapLine = gaps.length
    ? gaps
        .map(
          (g) =>
            `<span class="border-2 border-ink bg-paper-2 px-1.5 py-0.5 text-[11px] font-bold">${esc(CAP_LABELS[g.cap] ?? g.cap)}：${esc(CAP_LEVEL_LABELS[g.have])} → 目标 ${g.need}</span>`,
        )
        .join('')
    : '<span class="text-xs text-muted">六个能力项都够了 —— 路径只剩必修课。</span>';
  const notTested = data.hasSelfTest
    ? ''
    : '<p class="mt-2 border-2 border-dashed border-hair bg-paper-2 px-3 py-2 text-xs text-ink-soft">还没做能力自测（可选）。现在按 0 级算，路径会比较粗；测一次能把起点和可跳过的节点分开。<a class="font-bold underline" href="/self-test.html?onboarding=1">去测一次</a>，或先这样用。</p>';
  body.innerHTML = `<div class="flex flex-wrap gap-1.5">${gapLine}</div>${notTested}<ol class="mt-3 grid gap-1.5" id="path-list"><li class="text-sm text-muted">正在按缺口排路径…</li></ol>`;
  try {
    const res = await fetch('/api/path');
    const out = await res.json();
    if (!res.ok) throw new Error(out.error ?? `HTTP ${res.status}`);
    const list = out.path ?? [];
    const next = list.filter((n) => !n.skip).slice(0, 10);
    const skipped = list.filter((n) => n.skip).length;
    summary.textContent += ` · 必修 ${list.length - skipped}，可跳过 ${skipped}`;
    $('#path-list').innerHTML = next.length
      ? next
          .map(
            (n, i) => `<li class="flex flex-wrap items-baseline gap-x-2 border-b border-hair py-1 text-sm">
          <span class="w-6 shrink-0 text-right text-xs tabular-nums text-muted">${i + 1}</span>
          <a class="font-extrabold underline" href="/node.html?id=${encodeURIComponent(n.nodeId)}">${esc(n.title)}</a>
          <span class="text-[11px] text-muted">${esc(n.estMinutes)} 分</span>
          <span class="min-w-0 flex-1 text-[11px] text-ink-soft">${esc(n.why)}</span>
        </li>`,
          )
          .join('')
      : '<li class="text-sm text-muted">按当前画像没有缺口，直接挑感兴趣的节点。</li>';
  } catch (err) {
    $('#path-list').innerHTML = `<li class="text-sm text-danger">${esc(err.message)}</li>`;
  }
  return p;
}

(async function main() {
  // 先绑事件再加载数据：这样即使首屏请求失败，视图切换、同步按钮、过时抽屉、重试都还是活的。
  bindEvents();
  const params = new URLSearchParams(location.search);
  const requestedTab = params.get('tab');
  showHomeTab(requestedTab ?? HOME_TABS[0], false);
  try {
    await loadMap();
    if (params.get('stale') === '1') await toggleStale();
  } catch (err) {
    showError(err.message);
    console.error(err);
  }
  // 新鲜度单独拉：它只读本地库，不该被地图请求的失败拖下水，也不该拖慢地图
  await loadFreshness();
  // ?freshness=1 直接把面板摊开。给验收脚本用：无头浏览器点不了按钮，只能靠参数进这一屏，
  // 否则「面板里到底写了什么」永远只有人肉点过才算测过。
  if (params.get('freshness') === '1') await toggleWiki();
  await reloadWeeks();
  // 自测与交付物只读本地库，各自失败不拖垮别的块
  await loadSelfTest();
  const profileData = await loadProfile();
  // 第一次来、还没填方向：先把人放在个人中心的第一块「能力自测（可选）」上，
  // 而不是让他先看到一张「今天」卡再自己找入口。已经填过方向的人仍然落在「今天」。
  if (!requestedTab && !profileData?.jobType) showHomeTab('path', false);
  await loadToday();
  await loadDeliverables();
  try {
  await loadDue();
  } catch (err) {
    const box = $('#due-list');
    if (box) box.innerHTML = `<p class="py-2 text-sm text-danger">${esc(err.message)}</p>`;
  }

  // 从节点页学完返回时，浏览器往往直接用 bfcache 恢复旧 DOM（进度、队列还是旧的）。
  // 只刷新「今天」和「到期」两块，不重载整页，也不碰用户正在填的画像表单。
  const refreshOnReturn = async () => {
    if (document.visibilityState !== 'visible') return;
    await Promise.allSettled([loadToday(), loadDue()]);
  };
  window.addEventListener('pageshow', (e) => { if (e.persisted) refreshOnReturn(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshOnReturn(); });
})();
