import { CANDIDATE_USE_LABELS } from '/contracts.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = (sel) => document.querySelector(sel);

const fmtDate = (iso) => {
  if (!iso) return '未知';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '未知' : d.toLocaleDateString('zh-CN');
};

const fmtStars = (n) => (n == null ? '未知' : n.toLocaleString());

/**
 * 四组的顺序就是「你该按什么顺序看」。
 * 用户原话（2026-12-13）：「候选资源池现在全部是英文名，我没法判断这个是干嘛的，
 * 以及对我有什么意义，是哪一块内容」——所以分组按「用法」切，不按得分切。
 * 得分 0.998 和 0.997 的差别对他毫无意义，「跟着学」和「当目录查」的差别才是决定性的。
 */
const GROUPS = [
  {
    key: 'act',
    title: '先看这些：能跟着学、能直接上手',
    lead: '这类仓库读完/跑完会真的长本事。一条一条决定要不要。',
    pick: (c) => c.glossed && (c.gloss.role === 'learn' || c.gloss.role === 'tool'),
  },
  {
    key: 'ref',
    title: '当目录查，别通读',
    lead: '这类是「清单的清单」。收藏起来，需要找东西的时候搜一次，不要指望读完。',
    pick: (c) => c.glossed && c.gloss.role === 'ref',
  },
  {
    key: 'skip',
    title: '建议直接拒绝',
    lead: '跟你成为 AI 产品经理这件事没有关系。拒绝掉，以后就不会再冒出来烦你。',
    pick: (c) => c.glossed && c.gloss.role === 'skip',
  },
  {
    key: 'unknown',
    title: '还没人写过中文判读',
    lead: '下面是 GitHub 的原始英文描述。判不出来是哪一块，需要你自己点开看。',
    pick: (c) => !c.glossed,
  },
];

const ROLE_BADGE = {
  learn: 'bg-success-bg text-success',
  tool: 'bg-primary text-white',
  ref: 'bg-paper-2 text-ink-soft',
  skip: 'bg-white text-muted',
};

function card(c) {
  const g = c.gloss;
  const actionable = c.verdict !== 'rejected' && !c.reviewed_at && !c.inMap;
  const tags = [];

  if (g?.layerTitle) {
    tags.push(`<span class="border-2 border-ink bg-white px-1.5 py-0.5 text-[11px] font-extrabold">${esc(g.layerTitle)}</span>`);
  }
  if (g?.role) {
    tags.push(
      `<span class="border-2 border-ink px-1.5 py-0.5 text-[11px] font-extrabold ${ROLE_BADGE[g.role] ?? ''}">${esc(
        CANDIDATE_USE_LABELS[g.role] ?? g.role,
      )}</span>`,
    );
  }
  if (c.inMap) tags.push('<span class="border-2 border-success bg-success-bg px-1.5 py-0.5 text-[11px] font-extrabold text-success">已在图里</span>');
  if (c.verdict === 'rejected') tags.push('<span class="border-2 border-hair bg-paper px-1.5 py-0.5 text-[11px] font-extrabold text-muted">已拒绝</span>');
  // 分数低要说清「低在哪」，否则用户会以为机器在替他判断价值（它以前真的这么干过）。
  if (c.lowScore) {
    tags.push('<span class="border-2 border-hair bg-paper px-1.5 py-0.5 text-[11px] font-extrabold text-muted" title="按 star 数和最近更新算的，跟内容好坏无关">star 少或更新慢，不代表没用</span>');
  }

  // 没有中文判读时，把 GitHub 原始描述摆出来，并明说这是原文——不许拿英文冒充中文。
  const body = c.glossed
    ? `<p class="mt-2 text-sm leading-relaxed"><b class="font-extrabold">这是什么：</b>${esc(g.what)}</p>
       <p class="mt-1.5 text-sm leading-relaxed"><b class="font-extrabold">对你有什么用：</b>${esc(g.why)}</p>`
    : `<p class="mt-2 border-l-4 border-hair pl-3 text-sm leading-relaxed text-ink-soft">
         ${esc(c.description || '（GitHub 上这个仓库没写描述）')}
         <span class="mt-1 block text-xs text-muted">↑ GitHub 原始描述，未翻译</span>
       </p>`;

  return `
    <article class="border-2 border-ink bg-white p-4 shadow-hard-sm" data-cand="${c.id}">
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <a class="font-extrabold underline decoration-2 underline-offset-2 hover:text-primary"
           href="https://github.com/${esc(c.full_name)}" target="_blank" rel="noopener noreferrer">${esc(c.full_name)}</a>
        <span class="text-xs text-muted">★ ${esc(fmtStars(c.stars))} · ${esc(fmtDate(c.pushed_at))} 有更新</span>
      </div>
      ${body}
      <div class="mt-3 flex flex-wrap items-center gap-1.5">${tags.join('')}</div>
      ${
        actionable
          ? `<div class="mt-3 flex gap-2">
               <button class="border-2 border-ink bg-primary px-3 py-1 text-sm font-bold text-white shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" data-confirm="${c.id}">收录进资源库</button>
               <button class="border-2 border-ink bg-white px-3 py-1 text-sm font-bold shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" data-reject="${c.id}">拒绝</button>
             </div>`
          : ''
      }
    </article>`;
}

const KIND_LABEL = { metadata: '元数据同步', discovery: '发现新仓库' };

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('zh-CN', { hour12: false });
}

function runRow(r) {
  const status = r.error ? '<span class="badge badge-soft badge-error">失败</span>' : r.finished_at ? '完成' : '进行中';
  const detail =
    r.kind === 'discovery'
      ? `抓取 ${r.fetched ?? 0} · 新增 ${r.changed ?? 0}`
      : `抓取 ${r.fetched ?? 0} · 变更 ${r.changed ?? 0}`;
  return `
    <tr>
      <td class="nowrap">${esc(KIND_LABEL[r.kind] ?? r.kind)}</td>
      <td class="nowrap">${esc(fmtTime(r.started_at))}</td>
      <td>${status}</td>
      <td class="num">${detail}</td>
      <td>${r.failed ? `<span class="badge badge-soft badge-error">${r.failed} 条失败</span>` : '—'}</td>
      <td><span class="sub">${esc(r.error ?? '')}</span></td>
    </tr>`;
}

async function loadSyncRuns() {
  const res = await fetch('/api/sync');
  // 不判 res.ok 的话，失败时解构出来是 undefined，页面会把「加载失败」说成「还没有同步记录」。
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { runs, syncing } = await res.json();
  const box = $('#sync-runs');
  if (!runs?.length) {
    box.innerHTML = '<p class="empty">还没有同步记录。</p>';
    return;
  }
  box.innerHTML = `
    ${syncing ? '<p class="note">当前有同步任务进行中…</p>' : ''}
    <div class="table-wrap"><table class="table table-zebra">
      <thead><tr><th>类型</th><th>开始时间</th><th>状态</th><th class="num">明细</th><th>失败</th><th>错误</th></tr></thead>
      <tbody>${runs.map(runRow).join('')}</tbody>
    </table></div>`;
}

async function load() {
  const res = await fetch('/api/candidates');
  // 同上：失败时 items 是 undefined，下面的 filter 会抛 TypeError，
  // 用户看到的是一句 "Cannot read properties of undefined"。
  if (!res.ok) throw new Error(`加载候选池失败：HTTP ${res.status}`);
  const { items } = await res.json();

  if (!items.length) {
    $('#counts').textContent = '';
    $('#list').innerHTML = '<p class="empty">候选池还是空的。点右上角「发现新仓库」跑一次搜索。</p>';
    return;
  }

  const open = items.filter((c) => c.verdict !== 'rejected');
  const done = items.filter((c) => c.verdict === 'rejected');
  // `accepted` 是机器按分数给的推荐，不是入库；只有人点了「收录」才进资源库。
  // 所以这里说「推荐先看」，不能说「已收录」。
  const recommended = open.filter((c) => c.verdict === 'accepted').length;

  $('#counts').textContent = `共 ${items.length} 个仓库 · 机器推荐先看 ${recommended} 个 · 已拒绝 ${done.length} 个`;

  // 每个仓库只出现在一组里。组内按「值得看的程度」排：能学的排前面，其次 star 高的。
  const used = new Set();
  const sections = GROUPS.map((g) => {
    const rows = open
      .filter((c) => !used.has(c.id) && g.pick(c))
      .sort((a, b) => {
        const ra = a.gloss?.role === 'learn' ? 0 : a.gloss?.role === 'tool' ? 1 : 2;
        const rb = b.gloss?.role === 'learn' ? 0 : b.gloss?.role === 'tool' ? 1 : 2;
        return ra - rb || (b.stars ?? 0) - (a.stars ?? 0);
      });
    rows.forEach((c) => used.add(c.id));
    if (!rows.length) return '';
    return `
      <section class="mt-8">
        <h2 class="text-lg font-extrabold">${esc(g.title)}<span class="ml-2 border-2 border-ink bg-accent px-1.5 py-0.5 text-xs font-extrabold">${rows.length}</span></h2>
        <p class="mt-1 text-sm text-ink-soft">${esc(g.lead)}</p>
        <div class="mt-3 grid gap-3">${rows.map(card).join('')}</div>
      </section>`;
  }).join('');

  const rejected = done.length
    ? `<section class="mt-10 border-t-4 border-ink pt-4">
         <h2 class="text-base font-extrabold text-muted">已拒绝（${done.length}）</h2>
         <p class="mt-1 text-xs text-muted">拒绝过的仓库不会再进入候选池。想让它回来，得先在数据库里改掉那条判定——这是故意的。</p>
         <details class="mt-2"><summary class="cursor-pointer text-sm font-bold">展开看是哪些</summary>
           <div class="mt-2 grid gap-2">${done.map(card).join('')}</div>
         </details>
       </section>`
    : '';

  $('#list').innerHTML = sections + rejected;
}

function bind() {
  $('#list').addEventListener('click', async (e) => {
    const ok = e.target.closest('[data-confirm]');
    const no = e.target.closest('[data-reject]');
    if (!ok && !no) return;
    const id = (ok ?? no).dataset[ok ? 'confirm' : 'reject'];
    const action = ok ? 'confirm' : 'reject';
    const res = await fetch(`/api/candidates/${id}/${action}`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data.error ?? '操作失败');
      return;
    }
    if (action === 'confirm') {
      $('#hint').className = 'mt-5 border-2 border-success bg-success-bg px-3 py-2 text-sm font-bold text-success';
      $('#hint').textContent = `${data.fullName} 已进资源库。但它还没挂到任何节点上——去地图页的节点里把它挂上，才算真的进了学习路径。`;
    }
    await load();
  });

  $('#sync-toggle').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const box = $('#sync-runs');
    const open = box.hidden;
    box.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  });

  $('#btn-discover').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '搜索中…';
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'discovery' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? '搜索失败');
      btn.textContent = `新增 ${data.inserted} 条候选 ✓`;
      await load();
    } catch (err) {
      btn.textContent = `失败：${err.message}`;
    } finally {
      setTimeout(() => {
        btn.textContent = '发现新仓库';
        btn.disabled = false;
      }, 3000);
    }
  });
}

bind();
loadSyncRuns().catch(() => {
  $('#sync-runs').innerHTML = '<p class="err">同步记录加载失败</p>';
});
load().catch((err) => {
  $('#list').innerHTML = `<p class="muted-row err">${esc(err.message)}</p>`;
});
