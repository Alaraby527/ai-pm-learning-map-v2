/**
 * 真题倒推页。
 *
 * 只做一件事：把「被问到过几次」摊开。数字来自 node_wiki 里人工挂的真题映射，
 * 每一条都能点开原文核对——所以这里不解释、不排序理由写一屏，只给事实。
 */
import { validateInterviewPayload } from '/contracts.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const $ = (sel) => document.querySelector(sel);

const STATUS_LABEL = { todo: '没学', doing: '在学', done: '学完' };

const state = { filter: 'all', expanded: new Set(), data: null };

const docHref = (path) => `/wiki.html?path=${encodeURIComponent(path)}`;

function renderNote() {
  const note = $('#iv-note');
  const { totalDocs, nodes, meta } = state.data;
  const shown = nodes.length;
  const learned = nodes.filter((n) => n.status === 'done').length;
  const metaNote = meta?.length
    ? ` ${meta.map((m) => `「${m.title}」的 ${m.hitCount} 篇是「怎么面试」，不参与排序——它考的不是知识点。`).join('')}`
    : '';
  note.className = 'note';
  // 一道真题常同时挂 2 个知识点（同一场面试连着问的那几个），所以命中总数会比篇数多。
  // 不写这句，读者会拿「N 道」去加，加出 155 就对不上 94，然后开始怀疑数字是编的。
  const sum = nodes.reduce((a, n) => a + n.hitCount, 0) + (meta ?? []).reduce((a, m) => a + m.hitCount, 0);
  note.innerHTML =
    `共 <b>${totalDocs}</b> 道面试真题，挂到 <b>${shown}</b> 个知识点上，其中 ${learned} 个已学完。` +
    `一道真题常同时挂 2 个知识点，所以下面的「N 道」加起来是 <b>${sum}</b> 次，不是 ${totalDocs} 道。` +
    metaNote;
}

function render() {
  const list = $('#iv-list');
  const all = state.data.nodes;
  const rows = state.filter === 'unlearned' ? all.filter((n) => n.status !== 'done') : all;

  if (!rows.length) {
    list.innerHTML = `<p class="empty">这一档里没有知识点——换个筛选试试。</p>`;
    return;
  }

  list.innerHTML = rows
    .map((n, i) => {
      const open = state.expanded.has(n.id);
      // 排名按「全部」里的位次，不随筛选跳动：筛掉前几名后，第 4 名还是第 4 名，
      // 否则同一个知识点在两种筛选下有两个名次，谁也记不住它在第几。
      const rank = all.indexOf(n) + 1;
      return `
      <section class="iv-item">
        <div class="iv-head">
          <span class="iv-rank">${rank}</span>
          <span class="iv-main">
            <a class="iv-title" href="/node.html?id=${encodeURIComponent(n.id)}">${esc(n.title)}</a>
            <span class="iv-meta">第 ${n.layerOrdinal} 层 · ${STATUS_LABEL[n.status] ?? n.status} · ${n.estMinutes} 分钟</span>
          </span>
          <span class="iv-count">${n.hitCount} 道</span>
          <button class="iv-toggle" type="button" data-toggle="${esc(n.id)}" aria-expanded="${open}">${open ? '收起' : '看原题'}</button>
        </div>
        ${
          open
            ? `<div class="iv-docs">${n.docs
                .map(
                  (d) => `<div class="iv-doc"><span class="iv-tag">真题</span><a href="${docHref(d.path)}">${esc(d.title)}</a></div>`
                )
                .join('')}</div>`
            : ''
        }
      </section>`;
    })
    .join('');
}

function syncPressed() {
  for (const b of document.querySelectorAll('[data-filter]')) {
    b.setAttribute('aria-pressed', String(b.dataset.filter === state.filter));
  }
}

async function load() {
  try {
    const res = await fetch('/api/interview');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const errors = validateInterviewPayload(data);
    if (errors.length) throw new Error(`数据自相矛盾：${errors.slice(0, 3).join('；')}`);
    state.data = data;
    renderNote();
    render();
  } catch (err) {
    $('#iv-note').className = 'note warn';
    $('#iv-note').textContent = `真题倒推加载失败：${err.message}`;
    $('#iv-list').innerHTML = '';
  }
}

document.addEventListener('click', (e) => {
  const toggle = e.target.closest('[data-toggle]');
  if (toggle) {
    const id = toggle.dataset.toggle;
    if (state.expanded.has(id)) state.expanded.delete(id);
    else state.expanded.add(id);
    render();
    return;
  }
  const filter = e.target.closest('[data-filter]');
  if (filter) {
    state.filter = filter.dataset.filter;
    syncPressed();
    render();
  }
});

syncPressed();
load();
