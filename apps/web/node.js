import { STATUS_LABELS, STATUSES } from '/contracts.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const id = new URLSearchParams(location.search).get('id');
const $ = (sel) => document.querySelector(sel);

function fmtDate(iso) {
  if (!iso) return '未知';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '未知' : d.toLocaleDateString('zh-CN');
}

function resourceRow(r) {
  const stars = r.stars === null ? '未知' : `${r.stars.toLocaleString()} ★`;
  return `
    <tr>
      <td>
        <a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.full_name)}</a>
        ${r.stale ? '<span class="tag stale" style="margin-left:6px">可能过时</span>' : ''}
        <div style="color:var(--ink-faint);font-size:12px">${esc(r.title)}</div>
      </td>
      <td style="white-space:nowrap">${esc(r.kind)}</td>
      <td class="num">${esc(stars)}</td>
      <td style="white-space:nowrap">${esc(fmtDate(r.pushed_at))}</td>
      <td><span class="${r.role === 'required' ? 'badge-required' : 'badge-optional'}">${r.role === 'required' ? '必读' : '选读'}</span></td>
    </tr>`;
}

/**
 * R5.4：已完成节点若其资源被标记为「可能过时」，必须提示复查。
 * 这一条的意义不是「资源坏了」，而是：你可能在两个月前照着这个节点学完并标了完成，
 * 但那之后模型、工具、做法都可能变了 —— 地图既然承诺不过时，就不能让你以为学过一次就一劳永逸。
 */
function renderStaleReview(node, resources) {
  if (node.status !== 'done') return '';
  const staleOnes = resources.filter((r) => r.stale);
  if (!staleOnes.length) return '';
  return `
    <div class="note warn" style="margin-top:16px">
      <b>这个节点你标了「已完成」，但它有 ${staleOnes.length} 个资源已被标记为可能过时：</b>
      ${staleOnes.map((r) => esc(r.full_name)).join('、')}。
      建议复查一遍 —— 你已经学到的东西不会白费，但这些资源里的工具和做法可能已经变了。
    </div>`;
}

async function main() {
  if (!id) {
    $('#detail').innerHTML = '<p class="loading err">缺少节点 id，请从地图页进入。</p>';
    return;
  }
  const res = await fetch(`/api/node/${encodeURIComponent(id)}`);
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    $('#detail').innerHTML = `<p class="loading err">${esc(e.error ?? `HTTP ${res.status}`)}</p>`;
    return;
  }
  const { node, layer, prereqs, unlocks, resources } = await res.json();

  document.title = `${node.title} · AI 产品经理学习地图`;
  $('#detail').innerHTML = `
    <p style="margin:0 0 6px;font-size:12px;color:var(--ink-faint)">L${layer.ordinal} · ${esc(layer.title)}</p>
    <h1 style="margin-bottom:8px">${esc(node.title)}</h1>
    <p class="lede">${esc(node.summary)}</p>
    <div class="stats">
      <div class="stat"><b>${node.est_minutes}</b>预计分钟</div>
      <div class="stat"><b>${node.depth === 'core' ? '必学' : '选学'}</b>权重</div>
      <div class="stat"><b>${resources.length}</b>配套资源</div>
      <div class="stat"><b>${unlocks.length}</b>解锁后续</div>
    </div>
    <div class="progress" id="prog" style="margin-top:18px">
      ${STATUSES.map(
        (s) => `<button data-status="${s}" aria-pressed="${s === node.status}">${STATUS_LABELS[s]}</button>`
      ).join('')}
    </div>
    ${renderStaleReview(node, resources)}`;

  $('#prog').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-status]');
    if (!btn) return;
    const r = await fetch('/api/progress', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nodeId: node.id, status: btn.dataset.status }),
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      alert(err.error ?? '保存失败');
      return;
    }
    $('#prog').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  });

  $('#prereqs').innerHTML = prereqs.length
    ? `<h2 style="font-size:16px;margin:28px 0 6px">先学这些</h2>
       <ul class="req" style="margin:0;padding-left:20px">${prereqs
         .map((p) => `<li><a href="/node.html?id=${encodeURIComponent(p)}">${esc(p)}</a></li>`)
         .join('')}</ul>`
    : '<div class="note">这是起点之一，没有前置节点。</div>';

  $('#resources').innerHTML = resources.length
    ? `<table>
         <thead><tr><th>仓库</th><th>类型</th><th class="num">Star</th><th>最近推送</th><th>用法</th></tr></thead>
         <tbody>${resources.map(resourceRow).join('')}</tbody>
       </table>
       <p style="font-size:12px;color:var(--ink-faint);margin-top:10px">「可能过时」= 已归档或超过 365 天没有推送。Star 与时间为上次 GitHub 同步的真实值。</p>`
    : '<p class="loading">这个节点暂时没有挂载资源。</p>';

  $('#unlocks').innerHTML = unlocks.length
    ? `<ul class="req" style="margin:0;padding-left:20px">${unlocks
        .map((u) => `<li><a href="/node.html?id=${encodeURIComponent(u)}">${esc(u)}</a></li>`)
        .join('')}</ul>`
    : '<p class="loading">这是终点节点，没有后续依赖。</p>';
}

main().catch((err) => {
  $('#detail').innerHTML = `<p class="loading err">${esc(err.message)}</p>`;
});
