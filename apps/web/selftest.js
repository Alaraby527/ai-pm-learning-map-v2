/**
 * 能力自测页：默认是「已经测过」的结果页，只有 ?retest=1（个人中心点重测）或
 * 从第一次引导进来（?onboarding=1）才摆出 15 道题。
 *
 * 三件不许做的事：
 *  - 不许「答完一题就显示对错」：这是诊断，不是考试；给了反馈，人会改卷子。
 *  - 不许先显示结果再让他交卷：空的结果会被读成「全 0 分」。
 *  - 不许把分数四舍五入成「你考了 73 分」：五维各一个 0–100，含义是「该从哪层起」。
 */
import {
  SELF_TEST_DIMENSIONS,
  SELF_TEST_DIM_LABELS as DIM_LABELS,
  SELF_TEST_LEVEL_LABELS as LEVEL_LABELS,
} from '/contracts.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const $ = (sel) => document.querySelector(sel);

const query = new URLSearchParams(location.search);
const forceTest = query.get('retest') === '1' || query.get('onboarding') === '1';
const state = { questions: [], answers: null, last: null, forceTest };

function renderQuestions() {
  $('#st-count').textContent = `共 ${state.questions.length} 道题 · 请全部答完`;
  $('#st-questions').innerHTML = state.questions
    .map(
      (q, i) => `<article class="border-2 border-ink bg-white p-4 shadow-hard-sm" data-q="${esc(q.id)}">
        <div class="flex flex-wrap items-center gap-2">
          <span class="border-2 border-ink bg-paper-2 px-1.5 text-xs font-extrabold">${i + 1}</span>
          <span class="text-xs text-muted">${esc(DIM_LABELS[q.dim] ?? q.dim)}</span>
        </div>
        <p class="mt-2 text-base font-bold">${esc(q.q)}</p>
        <div class="mt-2 flex flex-col gap-1">
          ${q.options
            .map(
              (o, j) => `<label class="flex items-start gap-2 border border-hair px-2.5 py-1.5 text-sm cursor-pointer hover:bg-paper-2">
                <input name="${esc(q.id)}" type="radio" value="${j}">
                <span>${esc(o)}</span>
              </label>`,
            )
            .join('')}
        </div>
      </article>`,
    )
    .join('');
}

async function load() {
  const res = await fetch('/api/self-test');
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  state.questions = data.questions;
  state.last = data.last;
  if (data.last && !forceTest) {
    showResult(data.last, false);
  } else {
    renderQuestions();
    $('#st-question-block').hidden = false;
    $('#st-result-block').hidden = true;
  }
}

/** 画像：五维各一条（分数 + 档位），外加一句「该从哪开始」并链到那个节点。 */
function showResult(last, justNow) {
  const box = $('#st-result');
  const rows = SELF_TEST_DIMENSIONS.map((d) => last.dims.find((x) => x.dim === d)).filter(Boolean);
  box.innerHTML =
    rows
      .map(
        (d) => `<div class="flex flex-wrap items-center gap-3" data-dim="${esc(d.dim)}">
          <span class="w-26 shrink-0 text-sm font-bold">${esc(DIM_LABELS[d.dim] ?? d.dim)}</span>
          <span class="h-3 flex-1 border-2 border-ink bg-paper-2">
            <span class="block h-full ${d.level === 'strong' ? 'bg-primary' : d.level === 'ok' ? 'bg-accent' : 'bg-danger'}" style="width:${d.score}%"></span>
          </span>
          <span class="w-28 shrink-0 text-right text-xs tabular-nums text-muted">${d.score} · ${esc(LEVEL_LABELS[d.level] ?? d.level)}</span>
        </div>`,
      )
      .join('') +
    (last.start
      ? `<p class="mt-3 border-2 border-ink bg-paper-2 px-3 py-2 text-sm">该从第 <b class="font-extrabold">${esc(last.start.layerOrdinal ?? '?')}</b> 层开始 —— 第一站：<a class="font-bold underline" href="/node.html?id=${encodeURIComponent(last.start.nodeId)}">${esc(last.start.nodeTitle)}</a>
          <span class="text-xs text-muted">（依据：最弱且对得上层的一维是「${esc(last.start.dimLabel)}」，${esc(LEVEL_LABELS[rows.find((x) => x.dim === last.start.dim)?.level] ?? '')}）。</span></p>`
      : '');
  $('#st-result-block').hidden = false;
  $('#st-question-block').hidden = true;
  $('#st-actions').innerHTML = `${justNow ? '<p class="text-sm text-ink-soft">刚交的卷子，结果已经存进个人中心。</p>' : ''}
    <a class="border-2 border-ink bg-primary px-3 py-1.5 text-sm font-bold text-white shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" href="/?tab=path">回个人中心看路径</a>
    <a class="border-2 border-ink bg-white px-3 py-1.5 text-sm font-bold shadow-hard-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none" href="/self-test.html?retest=1">重新测一次</a>`;
  $('#st-result-note').textContent = justNow
    ? '刚交的卷子，结果已存进本机。'
    : '这是你上次交的卷子。想重测时再点「重新测一次」，不点就不会重新出题。';
}

async function submit() {
  const err = $('#st-err');
  err.textContent = '';
  const answers = {};
  for (const q of state.questions) {
    const picked = document.querySelector(`input[name="${q.id}"]:checked`);
    if (!picked) {
      err.textContent = `第 ${state.questions.indexOf(q) + 1} 题还没选。15 题全答完才看得到画像。`;
      return;
    }
    answers[q.id] = Number(picked.value);
  }
  const res = await fetch('/api/self-test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ answers }),
  });
  const data = await res.json();
  if (!res.ok) {
    err.textContent = data.error ?? `HTTP ${res.status}`;
    return;
  }
  state.last = data.last;
  // 结果属于个人中心，不留在测试页里堆着。真实浏览器会直接跳走；
  // 无头环境没有导航时退回结果态，至少不让人对着一屏空表单。
  try {
    window.location.href = '/?tab=path&selftest=done';
  } catch {
    showResult(data.last, true);
  }
}

$('#st-submit').addEventListener('click', () => {
  submit().catch((e) => {
    $('#st-err').textContent = e.message;
  });
});

load().catch((e) => {
  $('#st-questions').innerHTML = `<p class="text-sm text-danger">载入失败：${esc(e.message)}</p>`;
  $('#st-count').textContent = '';
});
