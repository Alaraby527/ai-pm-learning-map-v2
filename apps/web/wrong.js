/**
 * 错题本页：把两半本合在一页看。
 *
 * 两半本**判定方式不同**，所以不硬拼成一个列表：
 *  - 问答题：要点是学习者自己勾的（用户 2026-12-13 拍板选了「不做机器判分」）
 *  - 客观题：下标是机器比的
 * 但「算不算错」的规则相同：只看**最后一次作答**，答对一次就自己消失。
 *
 * 服务端已经把 missed 与 chosen 算好，这里只负责画；哪一半取不到都不让整页白屏。
 */
import { QUESTION_LEVEL_LABELS, QUIZ_KIND_LABELS } from '/contracts.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const $ = (sel) => document.querySelector(sel);
const KEYS = ['A', 'B', 'C', 'D', 'E'];
const key = (i) => KEYS[i] ?? String(i + 1);
const nodeHref = (id, anchor) => `/node.html?id=${encodeURIComponent(id)}${anchor ? '#' + anchor : ''}`;
const day = (at) => esc(String(at ?? '').slice(0, 10));

/**
 * 模型当时说了什么。
 *
 * 判错了要能事后查得到 —— 不然「它说我漏了这条」永远只是一句印象，翻不了账。
 * 没判过（自己勾的）就一个字都不显示，别在错题本里塞一行「（无）」占地方。
 */
function judgeLine(j) {
  if (!j) return '';
  if (j.error) {
    return `<p class="wrong-judge" data-tone="warn">模型这次没判成：${esc(j.error)}</p>`;
  }
  const note = String(j.note ?? '').trim();
  const when = j.at ? day(j.at) : '';
  return `<p class="wrong-judge">${esc(j.model || '模型')} 当时说：${esc(note || '（只给了勾，没给理由）')}${when ? ` · ${when}` : ''}</p>`;
}

function questionCard(w) {
  const mine = String(w.text ?? '').trim();
  return `<div class="qa">
    <div class="qa-head">
      <span class="badge">${esc(QUESTION_LEVEL_LABELS[w.level] ?? w.level)}</span>
      <span class="qa-q">${esc(w.q)}</span>
    </div>
    <div class="qa-body">
      <div class="wrong-mine"><b>我上次写的</b>${mine ? esc(mine) : '（空着交的）'}</div>
      ${judgeLine(w.judge)}
      <div class="wrong-missed">
        <p class="wrong-lead">漏掉的 ${w.missed.length} 条要点</p>
        <ul>${w.missed.map((i) => `<li>${esc(w.keyPoints[i] ?? '')}</li>`).join('')}</ul>
      </div>
      <p class="answer-line"><b>正确答案</b>${esc(w.answerLine)}</p>
      <p>${esc(w.a)}</p>
      <div class="wrong-foot">出自 <a href="${nodeHref(w.nodeId, 'q-' + w.ordinal)}">${esc(w.nodeTitle)}</a> 第 ${w.ordinal} 题 · 上次作答 ${day(w.at)}<a class="wrong-redo" href="${nodeHref(w.nodeId, 'q-' + w.ordinal)}">回去重做 →</a></div>
    </div>
  </div>`;
}

/**
 * 真题卡：与自测题卡的区别只有「参考答案是整节原文」。
 *
 * 这里不需要再「先写」—— 错题本本来就是答完之后才进来的，
 * 所以他看到的必然是自己那一版答案，配着模型判漏了哪几条。
 */
function interviewCard(z) {
  const hit = new Set(z.hit ?? []);
  const points = (z.keyPoints ?? [])
    .map(
      (point, j) =>
        `<li class="${hit.has(j) ? 'ok' : 'err'}">${hit.has(j) ? '答到了' : '漏了'}：${esc(point)}</li>`
    )
    .join('');
  return `<div class="qa">
    <div class="qa-head">
      <span class="badge">面试题</span>
      <span class="qa-q">${esc(z.title)}</span>
      <span class="due-line">${day(z.at)}</span>
    </div>
    <div class="qa-body">
      <p class="sub">你当时写的：</p>
      <p class="qa-write-ro">${esc(z.text)}</p>
      <ul class="qa-points">${points}</ul>
      ${z.note ? `<p class="qa-judge-note">模型当时的判断：「${esc(z.note)}」</p>` : ''}
      ${z.answerLine ? `<p class="answer-line"><b>正确答案</b>${esc(z.answerLine)}</p>` : ''}
      ${z.answerHtml ? `<div class="qa-answer-body">${z.answerHtml}</div>` : ''}
      <p class="table-note">${
        z.nodeId ? `<a href="${nodeHref(z.nodeId, 'iv-' + z.docId)}">回节点页重做 →</a> · ` : ''
      }<a href="/wiki.html?path=${encodeURIComponent(z.path)}">读原文 →</a></p>
    </div>
  </div>`;
}

function quizCard(z) {
  return `<div class="quiz">
    <div class="quiz-head">
      <span class="badge badge-soft">${esc(QUIZ_KIND_LABELS[z.kind] ?? z.kind)}</span>
      <span class="qa-q">${esc(z.q)}</span>
    </div>
    <div class="quiz-body">
      <div class="quiz-options">${(z.options ?? [])
        .map((o, i) => {
          const cls = i === z.answer ? ' right' : i === z.chosen ? ' wrong' : '';
          return `<div class="wrong-opt${cls}"><span class="opt-key">${key(i)}</span><span>${esc(o)}</span></div>`;
        })
        .join('')}</div>
      <p class="quiz-verdict">你选了 <span class="err">${key(z.chosen)}</span>，正确是 <span class="ok">${key(z.answer)}</span>。${esc(z.explain)}</p>
      <div class="wrong-foot">出自 <a href="${nodeHref(z.nodeId, 'z-' + z.ordinal)}">${esc(z.nodeTitle)}</a> 第 ${z.ordinal} 题 · 上次作答 ${day(z.at)}<a class="wrong-redo" href="${nodeHref(z.nodeId, 'z-' + z.ordinal)}">回去重做 →</a></div>
    </div>
  </div>`;
}

const empty = (text) => `<div class="note">${esc(text)}</div>`;

async function main() {
  const res = await fetch('/api/wrong');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  const questions = body.questions ?? [];
  const quiz = body.quiz ?? [];
  const interview = body.interview ?? [];

  $('#counts').textContent =
    questions.length + quiz.length + interview.length === 0
      ? '现在没有错题。'
      : `共 ${body.total} 条：问答题 ${questions.length} 条，客观题 ${quiz.length} 条，面试真题 ${interview.length} 条。`;

  const paint = (selector, list, card, blank) => {
    try {
      $(selector).innerHTML = list.length ? list.map(card).join('') : blank;
    } catch (err) {
      // 哪一半取不到都不让整页白屏：坏掉的那一半自己把原因说出来，另外两半照常画。
      $(selector).innerHTML = `<div class="note">这一半暂时画不出来：${esc(err.message)}</div>`;
    }
  };
  paint('#questions', questions, questionCard, empty('问答题这一半是空的 —— 要么还没做过闭卷自测，要么每次都把要点答全了。'));
  paint('#interview', interview, interviewCard, '<p class="empty">没有答漏过的面试真题。答过就漏、漏了就进来 —— 这里空着说明真题你都答到了。</p>');
  paint('#quiz', quiz, quizCard, empty('客观题这一半是空的 —— 要么还没答过，要么最后一轮都答对了。'));
}

main().catch((err) => {
  $('#counts').textContent = `读错题本失败：${err.message}`;
});
