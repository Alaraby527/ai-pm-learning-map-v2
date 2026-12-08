import { VERDICT_LABELS } from '/contracts.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = (sel) => document.querySelector(sel);

const fmtDate = (iso) => {
  if (!iso) return '未知';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '未知' : d.toLocaleDateString('zh-CN');
};

const VERDICT_CLASS = { accepted: 'badge-success', pending: 'badge-warning', rejected: 'badge-error' };

function row(c) {
  const actionable = c.verdict !== 'rejected' && !c.reviewed_at;
  const vclass = VERDICT_CLASS[c.verdict] ?? '';
  return `
    <tr data-cand="${c.id}">
      <td>
        <a href="https://github.com/${esc(c.full_name)}" target="_blank" rel="noopener noreferrer">${esc(c.full_name)}</a>
        <div class="sub">${esc(c.reason)}</div>
      </td>
      <td class="num">${(c.score ?? 0).toFixed(3)}</td>
      <td class="num">${(c.stars ?? 0).toLocaleString()}</td>
      <td class="nowrap">${esc(fmtDate(c.pushed_at))}</td>
      <td>
        <span class="badge badge-soft ${vclass}">${esc(VERDICT_LABELS[c.verdict] ?? c.verdict)}</span>
        ${c.reviewed_at ? '<div class="sub">已处理</div>' : ''}
      </td>
      <td class="nowrap">
        ${
          actionable
            ? `<div class="row-actions">
                 <button class="btn btn-xs btn-primary" data-confirm="${c.id}">确认收录</button>
                 <button class="btn btn-xs btn-error btn-soft" data-reject="${c.id}">拒绝</button>
               </div>`
            : '—'
        }
      </td>
    </tr>`;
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
  // 同上：失败时 items 是 undefined，下面的 items.filter 会抛 TypeError，
  // 用户看到的是一句 "Cannot read properties of undefined"。
  if (!res.ok) throw new Error(`加载候选池失败：HTTP ${res.status}`);
  const { items } = await res.json();
  const pending = items.filter((c) => c.verdict !== 'rejected');
  const rejected = items.filter((c) => c.verdict === 'rejected');

  $('#counts').textContent = `共 ${items.length} 条候选，其中建议收录 ${pending.filter((c) => c.verdict === 'accepted').length} 条、待观察 ${pending.filter((c) => c.verdict === 'pending').length} 条`;

  if (!items.length) {
    $('#list').innerHTML = '<p class="empty">候选池还是空的。点右上角「发现新仓库」跑一次搜索。</p>';
    return;
  }

  $('#list').innerHTML = `
    <h2 class="section-title">待你决定<span class="count-chip">${pending.length}</span></h2>
    <div class="table-wrap"><table class="table table-zebra">
      <thead><tr><th>仓库</th><th class="num">得分</th><th class="num">Star</th><th>最近推送</th><th>机器判断</th><th>操作</th></tr></thead>
      <tbody>${pending.map(row).join('') || '<tr><td colspan="6" class="sub">没有待处理的候选</td></tr>'}</tbody>
    </table></div>
    <h2 class="section-title">已拒绝（不再重复出现）<span class="count-chip">${rejected.length}</span></h2>
    <div class="table-wrap"><table class="table table-zebra">
      <thead><tr><th>仓库</th><th class="num">得分</th><th class="num">Star</th><th>最近推送</th><th>机器判断</th><th>操作</th></tr></thead>
      <tbody>${rejected.map(row).join('') || '<tr><td colspan="6" class="sub">暂无</td></tr>'}</tbody>
    </table></div>`;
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
      $('#hint').className = 'note';
      $('#hint').textContent = `${data.fullName} 已写入资源库，可以去地图页挂载到节点上。`;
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
