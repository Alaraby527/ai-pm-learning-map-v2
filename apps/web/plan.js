import { VIEW_SCOPE, VIEW_DEFAULT, VIEWS, LAYER_IDS } from '/contracts.js';
import { validatePlanPayload } from '/contracts.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const params = new URLSearchParams(location.search);
const requested = params.get('view') ?? params.get('track');
const state = {
  hours: Number(params.get('hours') || 1.5),
  view: VIEWS.includes(requested) ? requested : VIEW_DEFAULT,
};

const $ = (sel) => document.querySelector(sel);

function render(plan) {
  const errors = validatePlanPayload(plan);
  const note = $('#plan-note');
  if (errors.length) {
    note.className = 'note warn';
    note.textContent = `计划校验未通过：${errors.slice(0, 3).join('；')}`;
  } else {
    note.className = 'note';
    const ceilDays = plan.capacity > 0 ? Math.ceil(plan.totalMinutes / plan.capacity) : null;
    // 天数不一定是 ceil(总时长 / 每日时长)：单个节点是 40–90 分钟、按依赖顺序不能拆开，
    // 容量 90 装不下两个 60 分钟的节点，那天就会空出 30 分钟。与其让你自己发现「怎么多出几天」，
    // 不如把差在哪说清楚。
    const packNote =
      ceilDays && plan.totalDays > ceilDays
        ? ` 比「总时长 ÷ 每日时长」算出的 ${ceilDays} 天多 ${plan.totalDays - ceilDays} 天——节点是 40–90 分钟的整块、按依赖顺序不能拆开，有些天的容量装不满。`
        : '';
    // 带上层数范围：三档是**范围互斥**的，光写「面试与晋升」会让人以为这里排的是全部 48 个节点。
    const scope = VIEW_SCOPE[plan.view];
    const scopeText = scope ? `${scope.button} · ${scope.span}` : plan.view;
    note.innerHTML = `共 ${plan.nodeCount} 个必学节点、${plan.totalMinutes} 分钟，按每天 ${(plan.capacity / 60).toFixed(1)} 小时切成 ${plan.totalDays} 天（${scopeText}）。已完成 ${plan.doneCount} 个。${packNote}`;
  }

  $('#plan').innerHTML = plan.days
    .map((d) => {
      // 容量条：一眼看出这天是排满了还是有大块空白。单节点超容量时封顶 100%，不画成越界。
      return `
      <section class="day">
        <div class="day-head">
          <span class="day-num">DAY ${d.day}</span>
          <span class="day-bar"><progress class="progress progress-primary" value="${d.totalMinutes}" max="${plan.capacity}"></progress></span>
          <span class="day-total">${d.totalMinutes} / ${plan.capacity} 分钟</span>
        </div>
        ${d.nodes
          .map(
            (n) => `
          <div class="plan-item">
            <div>
              <div class="t"><a href="/node.html?id=${encodeURIComponent(n.id)}">${esc(n.title)}</a></div>
              <div class="w">${esc(n.why)}</div>
              ${n.deliverable ? `<div class="dlv">产出 · ${esc(n.deliverable)}</div>` : ''}
            </div>
            <span class="m">${n.est_minutes}′</span>
            ${n.interviewHits > 0 ? `<a class="iv-chip" href="/node.html?id=${encodeURIComponent(n.id)}#interview" title="这一节点被面试真题问到过 ${n.interviewHits} 次">真题 ${n.interviewHits}</a>` : ''}
          </div>`
          )
          .join('')}
      </section>`;
    })
    .join('');
}

async function load() {
  const res = await fetch(`/api/plan?hours=${state.hours}&view=${state.view}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  render(data);
  const url = new URL(location.href);
  url.searchParams.set('hours', String(state.hours));
  url.searchParams.set('view', state.view);
  history.replaceState(null, '', url);
}

function syncPressed() {
  document.querySelectorAll('[data-hours]').forEach((b) =>
    b.setAttribute('aria-pressed', String(Number(b.dataset.hours) === state.hours))
  );
  document.querySelectorAll('[data-view]').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.view === state.view))
  );
}

document.addEventListener('click', async (e) => {
  const h = e.target.closest('[data-hours]');
  const t = e.target.closest('[data-view]');
  if (!h && !t) return;
  if (h) state.hours = Number(h.dataset.hours);
  if (t) state.view = t.dataset.view;
  syncPressed();
  try {
    await load();
  } catch (err) {
    $('#plan').innerHTML = `<p class="muted-row err">${esc(err.message)}</p>`;
  }
});

syncPressed();
load().catch((err) => {
  $('#plan').innerHTML = `<p class="muted-row err">${esc(err.message)}</p>`;
});
