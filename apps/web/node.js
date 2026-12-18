/**
 * 节点页：把一份课教完。
 *
 * 这一页的原则是「老师，不是跳板」（AGENTS.md）：正文全部在站内，
 * 外链只出现在最后的「深入阅读」，而且必须写清看哪几节。
 * 结构：为什么学 / 核心概念 / 精选要点与出处 / 动手任务 / 产出物模板 /
 * 自测题 / 客观题 / 三句话复述，外加开头的「先猜一下」和结尾的复习打分。
 */
import {
  STATUS_LABELS, STATUSES, QUESTION_LEVEL_LABELS, GRADE_LABELS, REVIEW_STATE_LABELS, QUIZ_KIND_LABELS,
  INTERVIEW_SECTION,
} from '/contracts.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const id = new URLSearchParams(location.search).get('id');
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function fmtDate(iso) {
  if (!iso) return '未知';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '未知' : d.toLocaleDateString('zh-CN');
}

/** 复习时间的人话：今天到期的写「今天 23:59」，别让人去比对日期串。 */
function dueLabel(iso) {
  if (!iso) return '未知';
  const d = new Date();
  const pad = (n) => (`0${n}`).slice(-2);
  const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const [date, time = ''] = String(iso).split('T');
  if (date === today) return time ? `今天 ${time.slice(0, 5)}` : '今天';
  return fmtDate(iso);
}

/** 有标题的分段。第四段起都是「学完就读得懂」的内容，不许出现外链。 */
function section(title, body, extra = '', id = '') {
  return `<div class="lesson-block"${id ? ` id="${esc(id)}"` : ''}>
    <div class="section-title">${esc(title)}</div>
    ${extra}
    ${body}
  </div>`;
}

/**
 * 真题这一段连着标题一起给：没有真题就整段不出现。
 *
 * 标题里带命中数（「被问过 7 次」），因为「重不重要」全靠这个数 ——
 * 只写「面试真题」的话，7 次和 1 次看起来一样重。
 */
function interviewBlock(iv) {
  if (!iv?.hitCount) return '';
  return section(
    `面试真题（被问过 ${iv.hitCount} 次）`,
    renderInterview(iv),
    '<p class="sub">这些是真实面试里问到过这个知识点的原题。先写下你的答案，让 AI 判你漏了什么，再对参考答案 —— 没答到的要点会进错题本。要点与参考答案都逐字来自原文，不是模型编的。</p>',
    'interview'
  );
}

function resourceRow(r) {
  const stars = r.stars === null ? '未知' : `${r.stars.toLocaleString()} ★`;
  return `
    <tr>
      <td>
        <a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.full_name)}</a>
        ${r.stale ? '<span class="badge badge-soft badge-error">可能过时</span>' : ''}
        <div class="sub">${esc(r.title)}</div>
      </td>
      <td class="nowrap">${esc(r.kind)}</td>
      <td class="num">${esc(stars)}</td>
      <td class="nowrap">${esc(fmtDate(r.pushed_at))}</td>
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
    <div class="note warn spaced">
      <b>这个节点你标了「已完成」，但它有 ${staleOnes.length} 个资源已被标记为可能过时：</b>
      ${staleOnes.map((r) => esc(r.full_name)).join('、')}。
      建议复查一遍 —— 你已经学到的东西不会白费，但这些资源里的工具和做法可能已经变了。
    </div>`;
}

const REPO_RE = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/;

/**
 * 课程正文里出现「出处：owner/repo（第 3 章）」时，把它变成真链接。
 * 课是老师讲的，出处只是让你能核对；但能点开是底线 ——
 * 用户原话：「不要做成资源整合站，但原链接还是要有的」。
 */
function repoLink(text, urlOf) {
  const m = String(text).match(REPO_RE);
  if (!m) return esc(text);
  const repo = m[1];
  const url = urlOf.get(repo);
  const rest = String(text).slice(repo.length);
  if (!url) return esc(text);
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(repo)}</a>${esc(rest)}`;
}

function titleLink(name, urlOf) {
  const url = urlOf.get(name) ?? urlOf.get(String(name).match(REPO_RE)?.[1] ?? '');
  if (!url) return esc(name);
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`;
}

/** ② 核心概念：编号 + 标题 + 正文（场景 → 人话定义 → 反例）。 */
function renderConcepts(concepts) {
  return concepts
    .map(
      (c, i) => `<div class="concept">
        <div class="concept-head">
          <span class="concept-num">${i + 1}</span>
          <span class="concept-title">${esc(c.title)}</span>
        </div>
        <div class="concept-body">${esc(c.body)}</div>
      </div>`
    )
    .join('');
}

/** ③ 精选要点与出处：要点是我写的中文，出处只用来让你能核对，不是让你去读。 */
function renderPoints(digest, urlOf) {
  return `<div class="points">${digest
    .map(
      (d) => `<div class="point">${esc(d.point)}
        <div class="point-src">出处：${repoLink(d.source, urlOf)}</div>
      </div>`
    )
    .join('')}</div>`;
}

/** ④ 动手任务：30–60 分钟能做完、有可验收产出。 */
function renderTask(task) {
  if (!task?.goal) return '';
  return `<div class="card">
    <b>${esc(task.goal)}</b>
    <ul class="steps">${(task.steps ?? []).map((s) => `<li><span>${esc(s)}</span></li>`).join('')}</ul>
    <div class="task-meta">
      <span>预计 <b>${esc(task.minutes)}</b> 分钟</span>
      <span>产出物：<b>${esc(task.deliverable)}</b></span>
    </div>
  </div>`;
}

/** ⑤ 产出物模板：可填写、可复制成 Markdown 存档（草稿存在本机浏览器里）。 */
function renderTemplate(nodeId, template) {
  if (!template?.title) return '';
  const fields = template.fields ?? [];
  return `<div class="card">
    <b>${esc(template.title)}</b>
    <div class="fields">
      ${fields
        .map(
          (f) => `<label class="field" data-label="${esc(f.label)}">
            <span>${esc(f.label)}</span>
            <textarea rows="2" data-artifact="${esc(f.label)}" placeholder="${esc(f.hint ?? '')}"></textarea>
          </label>`
        )
        .join('')}
    </div>
    <div class="row-actions spaced">
      <button class="btn btn-primary" id="art-save">存草稿</button>
      <button class="btn" id="art-copy">复制成 Markdown</button>
      <span class="due-line" id="art-state"></span>
    </div>
  </div>`;
}

/**
 * ⑥ 自测题：**闭卷**。
 *
 * 顺序是用户定的（2026-12-13 原话）：「我输入答案，然后判断有什么是我没答到的点，
 * 然后展示正确答案，然后这个题目放入错题本」。所以拆成三步，**三步之间答案都不许露头**：
 *   写下自己的答案 → 对着要点清单逐条打勾 → 点「对完了，看答案」才显示正确答案。
 *
 * 为什么不判分：用户在同一天拍板选了「不做机器判分，把要点变成清单自己打勾」。
 * 问答题没有标准选项，拿关键词猜「你答到了没有」只会两头骗人 —— 答对的说你没答到、
 * 答偏的给你绿灯。要点清单本来就是写这份课的人留下的评分标准，把它交回给你自己勾，
 * 比机器装懂准；而且"我到底说到没有"这个判断，本身就是最有效的复习动作。
 */
function renderQuestions(questions, answers = []) {
  if (!questions?.length) return '';
  const byOrdinal = new Map((answers ?? []).map((a) => [a.ordinal, a]));
  return questions
    .map((q, i) => {
      const ordinal = q.ordinal ?? i + 1;
      const prev = byOrdinal.get(ordinal);
      const points = q.key_points ?? [];
      const hit = new Set(prev?.hit ?? []);
      const open = Boolean(prev);
      const missed = points.length - hit.size;
      return `<div class="qa" data-ordinal="${ordinal}" id="q-${ordinal}">
        <div class="qa-head">
          <span class="badge">${esc(QUESTION_LEVEL_LABELS[q.level] ?? q.level)}</span>
          <span class="qa-q">${esc(q.q)}</span>
        </div>
        <div class="qa-body">
          <textarea class="qa-write" rows="5"${open ? ' readonly' : ''} placeholder="先自己写，写完再对要点。想不全就先写你确定的那部分——空着直接看答案，这题就白做了。">${esc(
            prev?.text ?? ''
          )}</textarea>
          <div class="row-actions spaced">
            <button class="btn btn-primary qa-reveal" type="button"${open ? ' hidden' : ''}>写完了，让 AI 判我漏了什么</button>
            <button class="btn qa-self" type="button"${open ? ' hidden' : ''}>不用 AI，我自己勾</button>
            <button class="btn qa-reveal-last" type="button"${open ? '' : ' hidden'}>看上次的答案（只读）</button>
            <button class="btn qa-redo" type="button"${open ? '' : ' hidden'}>重做这题</button>
            <span class="due-line qa-state">${open ? '这是你上次写的。想重写就点「重做这题」。' : ''}</span>
          </div>
          <div class="qa-check"${open ? '' : ' hidden'}>
            <p class="qa-judge-note" hidden></p>
            <p class="qa-lead">这题该说到下面这几条。<b>机器勾过的你也可以改</b> —— 它只读你的字面意思，判错了算它的：漏掉的那几条才是你今天真正该带走的。</p>
            ${points
              .map(
                (p, j) =>
                  `<label class="qa-point"><input type="checkbox" data-point="${j}"${
                    hit.has(j) ? ' checked' : ''
                  }><span>${esc(p)}</span></label>`
              )
              .join('')}
            <div class="row-actions spaced">
              <button class="btn btn-primary qa-save" type="button">对完了，看答案</button>
              <span class="due-line qa-result">${
                open ? (missed ? `上次漏了 ${missed} 条。` : '上次要点全答到了。') : ''
              }</span>
            </div>
          </div>
          <div class="qa-answer"${open ? '' : ' hidden'}>
            ${
              // 没作答过的题，服务端根本不下发答案（见 db.mjs 的 getLesson）。
              // 这块留空，等「对完了，看答案」的响应把内容填进来。
              // **闭合占位**：作答后由 answerLine() 填进这行；空 div 是塌的，划线样式画不出来。
              open
                ? `<p class="answer-line"><b>正确答案</b>${esc(q.answer_line ?? '')}</p><p>${esc(q.a)}</p>`
                : '<p class="answer-line" hidden></p>'
            }
          </div>
        </div>
      </div>`;
    })
    .join('');
}

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'];

/**
 * ⑧ 客观题：点一下就判对错。
 *
 * 答案随 `/api/node` 一起下发（本地单人工具，把正确答案藏进网络请求里只是骗自己），
 * 所以这里当场判，不为了看一个对错往返一趟；同时把这次作答 POST 回服务端，错题本要用。
 */
function renderQuiz(quiz) {
  if (!quiz?.length) return '';
  return quiz
    .map(
      (z) => `<div class="quiz" data-ordinal="${z.ordinal}" id="z-${z.ordinal}" data-answer="${z.answer}">
        <div class="quiz-head">
          <span class="badge badge-soft">${esc(QUIZ_KIND_LABELS[z.kind] ?? z.kind)}</span>
          <span class="qa-q">${esc(z.q)}</span>
        </div>
        <div class="quiz-body">
          <div class="quiz-options">${z.options
            .map(
              (o, i) =>
                `<button class="opt" type="button" data-i="${i}"><span class="opt-key">${
                  OPTION_KEYS[i] ?? i + 1
                }</span><span>${esc(o)}</span></button>`
            )
            .join('')}</div>
          <div class="quiz-verdict" hidden></div>
        </div>
      </div>`
    )
    .join('');
}

/** 把一个节点上的客观题接上点击。答过的题按当时的选择先画出来，刷新不该忘掉错过哪道。 */
function bindQuiz(quiz, nodeId) {
  const byOrdinal = new Map((quiz ?? []).map((z) => [z.ordinal, z]));
  for (const box of document.querySelectorAll('.quiz')) {
    const item = byOrdinal.get(Number(box.dataset.ordinal));
    if (!item) continue;
    for (const btn of box.querySelectorAll('.opt')) {
      btn.addEventListener('click', () => answerQuiz(box, item, nodeId, Number(btn.dataset.i)));
    }
    if (item.lastChosen != null) paintQuiz(box, item, item.lastChosen, { replay: true });
  }
}

/**
 * @param replay 只看不回放。
 *
 * 任何时刻**都不禁用选项**：错题本是按「最后一次作答」判的，第一遍答错的人必须能当场再点一次。
 * 原来判完就把四个选项锁死，要重做只能刷新页面（2026-12-14 走完整流程时发现的）。
 */
function paintQuiz(box, item, chosen, { replay = false } = {}) {
  for (const btn of box.querySelectorAll('.opt')) {
    const i = Number(btn.dataset.i);
    btn.classList.remove('right', 'wrong');
    if (i === item.answer) btn.classList.add('right');
    else if (i === chosen) btn.classList.add('wrong');
  }
  const verdict = box.querySelector('.quiz-verdict');
  verdict.hidden = false;
  const head =
    chosen === item.answer
      ? '<span class="ok">✓ 答对了</span>'
      : `<span class="err">✗ 答错了，正确答案是 ${OPTION_KEYS[item.answer] ?? item.answer + 1}</span>`;
  // 回放时把「可以重做」说出来：颜色标着的答案看起来很像已经定局，不说就没人会再点。
  const tail = chosen === item.answer ? '' : ' <span class="sub">（再点别的选项可以重做）</span>';
  verdict.innerHTML = `${head} ${esc(item.explain ?? '')}${tail}`;
}

async function answerQuiz(box, item, nodeId, chosen) {
  // 只管住「同一次请求还没回来」，回来就放开：答错当场重做，不用刷新页面。
  if (box.dataset.locked) return;
  box.dataset.locked = '1';
  paintQuiz(box, item, chosen);

  try {
    const res = await fetch('/api/quiz/attempt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nodeId, ordinal: item.ordinal, chosen }),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.error ?? `HTTP ${res.status}`);
    }
    const body = await res.json().catch(() => ({}));
    if (body.review) {
      const verdict = box.querySelector('.quiz-verdict');
      if (verdict && !verdict.querySelector('.quiz-review')) {
        verdict.insertAdjacentHTML(
          'beforeend',
          ` <span class="sub quiz-review">${
            body.review.alreadyDue
              ? '这个节点今天本来就在复习队列里。'
              : '这个节点已排进今天的复习队列（今天 23:59 回炉）。'
          }</span>`
        );
      }
    }
  } catch (err) {
    // 界面上的对错已经画出来了，那是我自己算的，仍然有效；存不上只影响错题本，如实说出来。
    box
      .querySelector('.quiz-verdict')
      .insertAdjacentHTML('beforeend', ` <span class="err">（这次作答没存上：${esc(err.message)}）</span>`);
  } finally {
    delete box.dataset.locked;
  }
}

/** ⑦ 三句话复述：自己讲一遍 + 按判据自评，这是「学会」与「看懂」的分界线。 */
/** 发一次 JSON 并统一成 { ok, status, body } —— 三个调用点原本各自写一遍，错一处就多一处漏判。 */
async function postJson(url, payload) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) };
}

/**
 * 「写 → 判 → 勾 → 看答案」的通用内核。
 *
 * 自测题与面试真题走的必须是同一条路（用户 2026-12-13：「真题倒推也是一样的，要有闭环」），
 * 所以内核只认四件事：怎么取 id、往哪判、往哪存、答案长什么样。两者只在最后一步分叉。
 *
 * 四处故意的约束：
 *  1. 一个字都不写就不给展开要点 —— 否则「先写」这一步形同虚设，还是直接看答案。
 *  2. 要点展开后正文锁成只读。看完要点再回去改，改的就是抄，不是回忆。
 *  3. **答案要等服务端点头才给**。连不上就宁可不给 —— 偷偷露出来等于又变回「直接给答案」。
 *  4. 想重写就点「重做这题」：清空重来。第一遍答错的人得翻得了身。
 */
async function bindQa(selector, flow) {
  for (const box of $$(selector)) {
    // 只读卡（面经 / 准备方法）没有作答框，不该进入交互绑定。
    // 以前这里直接取 `.qa-reveal`，第一张只读卡就把整页的后续绑定打断，
    // 因为它没有 await，异常变成 unhandled rejection，后面的可练卡全都点不动。
    if (box.dataset.readonly === '1') continue;
    const write = box.querySelector('.qa-write');
    const reveal = box.querySelector('.qa-reveal');
    const self = box.querySelector('.qa-self');
    const redo = box.querySelector('.qa-redo');
    const lastAnswer = box.querySelector('.qa-reveal-last');
    const check = box.querySelector('.qa-check');
    const answer = box.querySelector('.qa-answer');
    const save = box.querySelector('.qa-save');
    const state = box.querySelector('.qa-state');
    const result = box.querySelector('.qa-result');
    const judgeNote = box.querySelector('.qa-judge-note');
    if (!write || !reveal || !self || !redo || !check || !answer || !save || !state || !result || !judgeNote) continue;
    const points = () => Array.from(box.querySelectorAll('input[data-point]'));
    const id = flow.idOf(box);
    let lastJudge = null;
    // 上一次作答已经存过：保存键先锁住，想再看答案必须走「重做这题」重新写一遍。
    if (write.readOnly) save.disabled = true;

    // 刷新后仍能看回「上次作答后判出的答案」，但答案只由服务端的单独接口给，
    // 且必须已经存过一次作答；不把 answerHtml 放进 /api/node 的首屏数据（闭卷契约）。
    if (lastAnswer) {
      lastAnswer.addEventListener('click', async () => {
        lastAnswer.disabled = true;
        try {
          const r = await fetch(`/api/interview/reveal?docId=${encodeURIComponent(id)}`);
          const body = await r.json().catch(() => ({}));
          if (!r.ok) {
            state.textContent = body.error ?? `读取失败 HTTP ${r.status}`;
            return;
          }
          answer.innerHTML = `<p class="qa-answer-head">${esc(body.answerLine ?? '')}</p><div class="qa-answer-body">${body.answerHtml ?? ''}</div>`;
          answer.hidden = false;
          lastAnswer.hidden = true;
          state.textContent = '这是上次作答后判出的答案（只读）。想真正再练一遍就点「重做这题」。';
        } catch (err) {
          state.textContent = `连不上本站：${err.message}`;
        } finally {
          lastAnswer.disabled = false;
        }
      });
    }

    /** 打开要点清单。`hint` 是「现在该干什么」的一句话。 */
    const openCheck = (hint) => {
      write.readOnly = true;
      check.hidden = false;
      reveal.hidden = true;
      self.hidden = true;
      redo.hidden = false;
      state.textContent = hint;
    };

    const setJudgeNote = (text, tone) => {
      judgeNote.hidden = !text;
      judgeNote.textContent = text;
      judgeNote.dataset.tone = tone ?? '';
    };

    reveal.addEventListener('click', async () => {
      if (!write.value.trim()) {
        state.textContent = '先写点什么再判 —— 一个字不写就展开，还是等于直接看答案。';
        return;
      }
      const label = reveal.textContent;
      reveal.disabled = true;
      reveal.textContent = '正在判…';
      try {
        const { ok, status, body } = await flow.judge(id, write.value);
        if (!ok) {
          lastJudge = null;
          openCheck('判不了，先自己勾。');
          setJudgeNote(`判不了：${body.error ?? status}。先自己勾，不影响后面。`, 'warn');
          return;
        }
        lastJudge = body.state === 'ok' ? { note: body.note ?? null, model: body.model ?? null } : null;
        if (body.state === 'ok') {
          const covered = new Set(body.covered ?? []);
          for (const c of points()) c.checked = covered.has(Number(c.dataset.point));
          openCheck('机器先替你勾了一遍，勾得不对就自己改。改完点「对完了，看答案」。');
          const missed = (body.missed ?? []).length;
          setJudgeNote(
            `模型判：答到了 ${covered.size} 条，漏了 ${missed} 条。${body.note ? `「${body.note}」` : ''} 机器会判错，以你自己的判断为准。`,
            missed ? 'warn' : 'ok'
          );
          return;
        }
        if (body.state === 'unconfigured') {
          openCheck('还没接模型，先自己勾。');
          setJudgeNote('还没填 API Key，模型判不了。去「设置」填一个就能自动判；现在先自己勾。', 'warn');
          return;
        }
        openCheck('模型没判成，先自己勾。');
        setJudgeNote(`模型没判成：${body.error ?? '原因不明'}。先自己勾，不影响后面。`, 'warn');
      } catch (err) {
        openCheck('判不了，先自己勾。');
        setJudgeNote(`连不上本站：${err.message}。先自己勾，不影响后面。`, 'warn');
      } finally {
        reveal.disabled = false;
        reveal.textContent = label;
      }
    });

    // 不用 AI 的那条路。留着是因为：有 Key 也可能想自己判，而模型慢起来要等几十秒。
    self.addEventListener('click', () => {
      if (!write.value.trim()) {
        state.textContent = '先写点什么再对要点 —— 一个字不写就展开，还是等于直接看答案。';
        return;
      }
      openCheck('逐条打勾。打完点「对完了，看答案」。');
    });

    redo.addEventListener('click', () => {
      lastJudge = null;
      delete save.dataset.done;
      save.disabled = false;
      if (lastAnswer) lastAnswer.hidden = true;
      write.readOnly = false;
      write.value = '';
      for (const c of points()) c.checked = false;
      check.hidden = true;
      // 重做必须真的把答案从 DOM 里清掉，不能只 `hidden`。
      // 留着的话，他按 F12 或者随手改一下属性就又能看见 —— 那就等于没闭卷。
      answer.innerHTML = '';
      answer.hidden = true;
      reveal.hidden = false;
      self.hidden = false;
      redo.hidden = true;
      result.textContent = '';
      setJudgeNote('', '');
      state.textContent = '重写一遍，写完再让 AI 判（或者自己勾）。旧的那次仍留在错题本里，这次答全了才会消失。';
      write.focus();
    });

    save.addEventListener('click', async () => {
      if (save.dataset.done) return;
      const hit = points().flatMap((c, j) => (c.checked ? [j] : []));
      save.disabled = true;
      try {
        const { ok, status, body } = await flow.save(id, write.value, hit, lastJudge);
        if (!ok) {
          result.textContent = `存不上：${body.error ?? status}`;
          return;
        }
        // 答案在这时候才到手：服务端对没作答的题不下发答案。
        answer.innerHTML = flow.answer(body);
        answer.hidden = false;
        result.textContent = flow.saved(body);
        write.readOnly = true;
        reveal.hidden = true;
        self.hidden = true;
        redo.hidden = false;
        save.dataset.done = '1';
        state.textContent = '已保存。要重写就点「重做这题」。';
      } catch (err) {
        // 闭卷的代价：答案要等服务端点头才给。存不上就拿不到，只能让他再点一次。
        answer.hidden = true;
        result.textContent = `这次作答没存上，答案也没拿到（${err.message}）。再点一次「对完了，看答案」。`;
      } finally {
        if (!save.dataset.done) save.disabled = false;
      }
    });
  }
}

/** 自测题：按 (nodeId, ordinal) 存，与 node_questions / 错题本同一套键。 */
function bindAnswers(nodeId) {
  return bindQa('.qa[data-ordinal]', {
    idOf: (box) => Number(box.dataset.ordinal),
    judge: (ordinal, text) => postJson('/api/answer/judge', { nodeId, ordinal, text }),
    save: (ordinal, text, hit) => postJson('/api/answer', { nodeId, ordinal, text, hit }),
    answer: (body) =>
      `<p class="answer-line"><b>正确答案</b>${esc(body.answerLine ?? '')}</p><p>${esc(body.answer ?? '')}</p>`,
    saved: (body) =>
      body.wrong
        ? `漏了 ${(body.missed ?? []).length} 条 → 已进错题本${
            body.review
              ? body.review.alreadyDue
                ? '，这个节点今天本来就在复习队列里'
                : '，这个节点也排进了今天的复习队列'
              : ''
          }。`
        : '要点全答到了，这题过关，不进错题本。',
  });
}

/**
 * 面试真题：按 docId 存，与 interview_attempt 同一套键。
 *
 * 与自测题唯一的区别是「答案长什么样」：真题的答案是原文里那一整节参考答案（HTML），
 * 不是一句 a。其余全走同一个内核 —— 两套流程分开写，只会在某天悄悄分叉，不会两边都坏。
 */
function bindInterviewAnswers(nodeId) {
  return bindQa('.qa[data-doc-id]', {
    idOf: (box) => Number(box.dataset.docId),
    judge: (docId, text) => postJson('/api/interview/answer', { docId, text }),
    save: (docId, text, hit, judge) =>
      postJson('/api/interview/check', {
        docId,
        text,
        hit,
        nodeId,
        note: judge?.note ?? null,
        model: judge?.model ?? null,
      }),
    answer: (body) =>
      `${
        body.answerLine ? `<p class="answer-line"><b>正确答案</b>${esc(body.answerLine)}</p>` : ''
      }<div class="qa-answer-body">${body.answerHtml ?? ''}</div>`,
    saved: (body) =>
      (body.missed ?? []).length
        ? `漏了 ${body.missed.length} 条 → 已进错题本，下次它还会出现在这里${
            body.review
              ? body.review.alreadyDue
                ? '；这个节点今天本来就在复习队列里'
                : '；这个节点也排进了今天的复习队列'
              : ''
          }。`
        : '要点全答到了，这道题过关，不进错题本。',
  });
}

function renderRecap(lesson, recap) {
  const checks = lesson.recapChecks ?? [];
  return `<div class="card">
    <b>用三句话把这个节点讲给别人听</b>
    <p class="sub spaced">写不出来就是还没学会 —— 这句话是字面意思，不是修辞。</p>
    <textarea class="recap-box" id="recap-text" rows="4" placeholder="第一句：它解决什么问题。第二句：怎么做。第三句：怎么知道做对了。">${esc(
      recap?.text ?? ''
    )}</textarea>
    <div class="checks">${checks
      .map(
        (c, i) => `<label><input type="checkbox" data-check="${i}" ${recap?.checks?.[i] ? 'checked' : ''}><span>${esc(c)}</span></label>`
      )
      .join('')}</div>
    <div class="row-actions spaced">
      <button class="btn btn-primary" id="recap-save">保存复述</button>
      <span class="due-line" id="recap-state">${recap ? `上次保存：${esc(fmtDate(recap.updatedAt))}` : '还没保存过'}</span>
    </div>
  </div>`;
}

/** 结尾：复习打分。这是间隔重复的入口，打完就知道下次什么时候再见到它。 */
function renderReview(review) {
  return `<div class="card">
    <b>这次学完，感觉怎么样？</b>
    <p class="sub spaced">按真实感受点，不许点「简单」骗自己 —— 打分会决定它隔多久再出现。</p>
    <div class="grades">${[0, 1, 2, 3]
      .map((g) => `<button class="btn" data-grade="${g}">${esc(GRADE_LABELS[g])}</button>`)
      .join('')}</div>
    <div class="due-line" id="grade-state">${
      review ? `当前状态：${esc(REVIEW_STATE_LABELS[review.state] ?? review.state)} / 下次复习：${esc(dueLabel(review.dueAt))}` : ''
    }</div>
  </div>`;
}

/** 深入阅读：全站唯一允许放外链的地方，且必须写清看哪几节。 */
function renderDeepRead(deepRead, urlOf) {
  if (!deepRead?.length) return '';
  const langLabel = (l) => (l === 'zh' ? '【中文】' : l === 'en' ? '【英文】' : `【${l}】`);
  return `<ul class="req">${deepRead
    .map(
      (d) => `<li><span>${esc(langLabel(d.lang))}<b>${titleLink(d.resource, urlOf)}</b></span><span class="who">${esc(d.what)}</span></li>`
    )
    .join('')}</ul>
    <p class="table-note">想核对我的说法时再看这些 —— 正文里的东西已经讲完了，不点开也不影响学完这一节点。</p>`;
}

/**
 * 知识库原文：这一节点的中文原文全文，站内可读，同标签页打开。
 * 和「深入阅读」的区别是：那边是外部的资源仓库，这边是自己知识库里的正文 ——
 * 所以这里不写「看原文」，链接指向站内的 /wiki.html。没有挂原文就整节不出现。
 */
function renderWikiDocs(wiki) {
  // 真题单独成节（renderInterview），这里排除掉，否则同一篇会在一页上出现两次。
  wiki = (wiki ?? []).filter((w) => w.section !== INTERVIEW_SECTION);
  if (!wiki.length) return '';
  return section('知识库原文（站内可读）', `<ul class="req">${wiki
    .map(
      (w) => `<li><a href="/wiki.html?path=${encodeURIComponent(w.path)}">${esc(w.title)}</a>
        <span class="badge badge-soft">${esc(w.section)}</span>
        <span class="who">${esc(w.chars)} 字</span>
        ${w.note ? `<span class="wiki-note">${esc(w.note)}</span>` : ''}</li>`
    )
    .join('')}</ul>
    <p class="table-note">这些是知识库里的中文原文，点进去就在站内读，不用跳走。</p>`);
}

/**
 * 面试真题：这一节在真实面试里被问过几次、具体是哪几道，以及能不能当场练。
 *
 * 用户 2026-12-13 定下两条：
 *   1. 必须有闭环 —— 「先输入答案，然后 AI 判断差什么，然后给正确答案然后错题」；
 *   2. 不许单独成页 —— 它就长在节点页里，只是标出来「这是面试题」。
 *
 * 所以这里渲染成和自测题同一套 .qa 结构，按 docId 存，走同一个判读内核。
 * 只读的篇目（面经 / 准备方法，原文没有「考察点」）不给作答框 —— 假装能判比不给更坏。
 */
function renderInterview(iv) {
  if (!iv?.hitCount) return '';
  const starText = (n) => (n ? '★'.repeat(n) : '');

  const items = iv.docs
    .map((d, i) => {
      const meta = [starText(d.stars), d.difficulty, d.frequency ? `${d.frequency}频` : '']
        .filter(Boolean)
        .map((x) => `<span class="who">${esc(x)}</span>`)
        .join('');

      if (!d.hasAnswer) {
        return `<div class="qa iv-qa" data-doc-id="${d.docId}" data-readonly="1">
          <div class="qa-head">
            <span class="badge badge-soft">面试题 ${i + 1}</span>
            <span class="qa-q">${esc(d.title)}</span>
            ${meta}
          </div>
          <div class="qa-body">
            <p class="sub">这篇没有「考察点 / 参考答案」两节（是面经或准备方法），只能读不能判。
              <a href="/wiki.html?path=${encodeURIComponent(d.path)}">读原文 →</a></p>
          </div>
        </div>`;
      }

      const prev = d.attempt;
      const open = Boolean(prev);
      const hit = new Set(prev?.hit ?? []);
      const missedCount = (prev?.missed ?? []).length;
      const points = d.keyPoints
        .map(
          (point, j) =>
            `<label class="qa-point"><input type="checkbox" data-point="${j}"${
              hit.has(j) ? ' checked' : ''
            }><span>${esc(point)}</span></label>`
        )
        .join('');

      return `<div class="qa iv-qa" data-doc-id="${d.docId}" id="iv-${d.docId}">
        <div class="qa-head">
          <span class="badge">面试题 ${i + 1}</span>
          <span class="qa-q">${esc(d.title)}</span>
          ${meta}
        </div>
        <div class="qa-body">
          <textarea class="qa-write" rows="4"${open ? ' readonly' : ''} placeholder="面试官问你这个，你会怎么答？先写下来再对要点 —— 心里想一遍不算。">${esc(
            prev?.text ?? ''
          )}</textarea>
          <div class="row-actions spaced">
            <button class="btn btn-primary qa-reveal" type="button"${open ? ' hidden' : ''}>写完了，让 AI 判我漏了什么</button>
            <button class="btn qa-self" type="button"${open ? ' hidden' : ''}>不用 AI，我自己勾</button>
            <button class="btn qa-redo" type="button"${open ? '' : ' hidden'}>重做这题</button>
            <span class="due-line qa-state">${open ? '这是你上次写的。想重写就点「重做这题」。' : ''}</span>
          </div>
          <div class="qa-check"${open ? '' : ' hidden'}>
            <p class="qa-judge-note" hidden></p>
            <p class="qa-lead">这道题该说到下面这几条。<b>机器勾过的你也可以改</b> —— 它只读你的字面意思，判错了算它的。</p>
            ${points}
            <div class="row-actions spaced">
              <button class="btn btn-primary qa-save" type="button">对完了，看答案</button>
              <span class="due-line qa-result">${
                open ? (missedCount ? `上次漏了 ${missedCount} 条。` : '上次要点全答到了。') : ''
              }</span>
            </div>
          </div>
          <div class="qa-answer" hidden></div>
          <p class="table-note">
            ${
              open
                ? `上次作答：${esc(fmtDate(prev.at))}${missedCount ? `，漏了 ${missedCount} 条` : '，要点全答到了'}`
                : '还没练过。'
            }
            <a href="/wiki.html?path=${encodeURIComponent(d.path)}">读这道题的原文 →</a>
          </p>
        </div>
      </div>`;
    })
    .join('');

  return `<div class="iv-list">${items}</div>
    <p class="table-note">共 ${iv.hitCount} 道，其中 ${iv.practiceCount} 道能当场练（原文里有「考察点」与「参考答案」）。要点与参考答案都逐字来自原文，不是模型编的。</p>`;
}

async function main() {
  if (!id) {
    $('#detail').innerHTML = '<p class="muted-row err">缺少节点 id，请从地图页进入。</p>';
    return;
  }
  const res = await fetch(`/api/node/${encodeURIComponent(id)}`);
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    $('#detail').innerHTML = `<p class="muted-row err">${esc(e.error ?? `HTTP ${res.status}`)}</p>`;
    return;
  }
  const { node, layer, prereqs, unlocks, resources, lesson, recap, review, wiki, interview } = await res.json();
  const urlOf = new Map(resources.map((r) => [r.full_name, r.url]));

  // 前置/解锁列表拿到的只有节点 id。直接显示 id（比如 a-agent）对人不友好，
  // 所以再取一次地图把 id 换成标题；取不到就退回显示 id，不阻塞主内容。
  let titles = {};
  try {
    const m = await fetch('/api/map?view=all');
    if (m.ok) {
      const body = await m.json();
      titles = Object.fromEntries(body.layers.flatMap((l) => l.nodes.map((n) => [n.id, n.title])));
    }
  } catch {
    titles = {};
  }
  const label = (nid) => titles[nid] ?? nid;

  document.title = `${node.title} · AI 产品经理学习地图`;
  const lessonHTML = lesson
    ? [
        // 先猜一下：预先测试的作用是让后面读到的内容有挂钩，不记分也不给负反馈。
        section(
          '先猜一下',
          `<div class="qa"><div class="qa-head"><span class="badge badge-soft">先猜，别查</span><span class="qa-q">${esc(
            lesson.questions[0].q
          )}</span></div>
            <div class="qa-body"><details><summary class="fold">猜完了，看我猜得差多远</summary><p>${esc(
              lesson.questions[0].a
            )}</p></details></div></div>`,
          '<p class="sub">读完下面再看这题，你会发现「猜错的地方」才是你真正学到的地方。</p>'
        ),
        section('为什么学这个', `<div class="card"><p class="concept-body">${esc(lesson.why)}</p></div>`),
        section('核心概念', renderConcepts(lesson.concepts)),
        section('精选要点与出处', renderPoints(lesson.digest, urlOf)),
        section('动手任务', renderTask(lesson.task)),
        section('产出物模板', renderTemplate(node.id, lesson.template)),
        section(
          '自测题',
          renderQuestions(lesson.questions, lesson.answers),
          '<p class="sub">这里是<b>闭卷</b>：先写下你自己的答案 → 让模型（或你自己）对着要点判一遍 → 才看正确答案。没答到的要点会让这题进错题本。</p>'
        ),
        section(
          '客观题',
          renderQuiz(lesson.quiz),
          '<p class="sub">点一下就判对错，答错的会进错题本。</p>'
        ),
        section('三句话复述', renderRecap(lesson, recap)),
        section('这次复习', renderReview(review)),
        section('深入阅读', renderDeepRead(lesson.deepRead, urlOf)),
        interviewBlock(interview),
        renderWikiDocs(wiki),
      ].join('')
    : [
        section(
          '这一节点还没写课',
          '<div class="note">我先写了前两层共 20 个节点（PM 基本功 8 个 + AI 认知 12 个）的课，这一节点还没轮到 —— 现在以这个节点的课程为准去学，可以先去地图里挑写了课的节点。</div>'
        ),
        interviewBlock(interview),
        renderWikiDocs(wiki),
      ].join('');

  $('#detail').innerHTML = `
    <p class="crumb">L${layer.ordinal} · ${esc(layer.title)}</p>
    <h1>${esc(node.title)}</h1>
    <p class="lede">${esc(node.summary)}</p>
    <div class="stats">
      <div class="stat"><b>${node.est_minutes}</b>预计分钟</div>
      <div class="stat"><b>${node.depth === 'core' ? '必学' : '选学'}</b>权重</div>
      <div class="stat"><b>${resources.length}</b>配套资源</div>
      <div class="stat"><b>${unlocks.length}</b>解锁后续</div>
    </div>
    <div class="statuses spaced" id="prog">
      ${STATUSES.map((s) => `<button data-status="${s}" aria-pressed="${s === node.status}">${STATUS_LABELS[s]}</button>`).join('')}
      <span class="due-line" id="prog-state"></span>
    </div>
    ${renderStaleReview(node, resources)}
    ${lessonHTML}`;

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
    $('#prog-state').textContent = '已保存';
  });

  bindLesson(node);
  bindQuiz(lesson?.quiz, node.id);
  bindAnswers(node.id);
  bindInterviewAnswers(node.id);

  $('#prereqs').innerHTML = prereqs.length
    ? `<h2 class="section-title">先学这些</h2>
       <ul class="req">${prereqs
         .map((p) => `<li><a href="/node.html?id=${encodeURIComponent(p)}">${esc(label(p))}</a><span class="who">${esc(p)}</span></li>`)
         .join('')}</ul>`
    : '<div class="note">这是起点之一，没有前置节点。</div>';

  $('#resources').innerHTML = resources.length
    ? `<div class="table-wrap"><table class="table table-zebra">
         <thead><tr><th>仓库</th><th>类型</th><th class="num">Star</th><th>最近推送</th><th>用法</th></tr></thead>
         <tbody>${resources.map(resourceRow).join('')}</tbody>
       </table></div>
       <p class="table-note">「可能过时」= 已归档或超过 365 天没有推送。Star 与时间为上次 GitHub 同步的真实值。</p>`
    : '<p class="empty">这个节点暂时没有挂载资源。</p>';

  $('#unlocks').innerHTML = unlocks.length
    ? `<ul class="req">${unlocks
        .map((u) => `<li><a href="/node.html?id=${encodeURIComponent(u)}">${esc(label(u))}</a><span class="who">${esc(u)}</span></li>`)
        .join('')}</ul>`
    : '<div class="note">这是终点节点，没有后续依赖。</div>';
}

/** 产出物草稿、复述、复习打分的交互。任何一步失败都只影响它自己，不阻塞别的。 */
function bindLesson(node) {
  const artKey = `artifact:${node.id}`;
  const artFields = $$('textarea[data-artifact]');
  try {
    const saved = JSON.parse(localStorage.getItem(artKey) ?? '{}');
    for (const el of artFields) if (saved[el.dataset.artifact]) el.value = saved[el.dataset.artifact];
  } catch {
    /* 存不上就当成空的，不影响填 */
  }

  const artSave = $('#art-save');
  if (artSave) {
    artSave.addEventListener('click', () => {
      const data = Object.fromEntries(artFields.map((el) => [el.dataset.artifact, el.value]));
      try {
        localStorage.setItem(artKey, JSON.stringify(data));
        $('#art-state').textContent = `已存在本机浏览器（${new Date().toLocaleTimeString('zh-CN')}）`;
      } catch {
        $('#art-state').textContent = '这台浏览器不让存（可能是隐私模式），请用「复制成 Markdown」自己留档。';
      }
    });
  }
  const artCopy = $('#art-copy');
  if (artCopy) {
    artCopy.addEventListener('click', async () => {
      const md = artFields.map((el) => `## ${el.dataset.artifact}\n${el.value || '（待填）'}`).join('\n\n');
      try {
        await navigator.clipboard.writeText(md);
        $('#art-state').textContent = '已复制到剪贴板，粘到你的文档里就能交。';
      } catch {
        $('#art-state').textContent = '剪贴板不可用（只允许在 https 或 localhost 用），请手动选中复制。';
      }
    });
  }

  /**
   * 走完一圈之后，把「这个节点算学完了」这一步递到手上。
   *
   * 打分只决定它什么时候再出现，不改变地图上的状态。原先状态得自己滚回页面顶端去点，
   * 走完整条流程的人根本不会那么干 —— 于是学了一整轮，地图上还是「没学过」。
   */
  const offerFinish = (n) => {
    if (document.querySelector('#finish-node')) return;
    if ($('#prog [data-status="done"]')?.getAttribute('aria-pressed') === 'true') return;
    const btn = document.createElement('button');
    btn.id = 'finish-node';
    btn.type = 'button';
    btn.className = 'btn btn-primary btn-sm spaced';
    btn.textContent = '这个节点学完了，标记已学 →';
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const res = await fetch('/api/progress', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nodeId: n.id, status: 'done' }),
      });
      if (!res.ok) {
        btn.disabled = false;
        btn.textContent = '没标上，再点一次';
        return;
      }
      $('#prog')
        .querySelectorAll('button')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.status === 'done')));
      const done = document.createElement('span');
      done.className = 'due-line spaced';
      done.textContent = '已标记「已学」—— 地图上这张卡会变成「已完成」。';
      btn.replaceWith(done);
    });
    $('#grade-state').after(btn);
  };

  const recapSave = $('#recap-save');
  if (recapSave) {
    recapSave.addEventListener('click', async () => {
      const checks = $$('input[data-check]').map((el) => el.checked);
      const r = await fetch('/api/recap', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nodeId: node.id, text: $('#recap-text').value, checks }),
      });
      const body = await r.json().catch(() => ({}));
      $('#recap-state').textContent = r.ok
        ? `已保存。自评勾了 ${checks.filter(Boolean).length}/${checks.length} 条 —— 没勾上的就是下次要补的。`
        : `保存失败：${body.error ?? r.status}`;
    });
  }

  const grades = $$('[data-grade]');
  if (grades.length) {
    for (const btn of grades) {
      btn.addEventListener('click', async () => {
        const r = await fetch('/api/review', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ nodeId: node.id, grade: Number(btn.dataset.grade) }),
        });
        const card = await r.json().catch(() => ({}));
        $('#grade-state').textContent = r.ok
          ? `记下了：${GRADE_LABELS[card.grade ?? btn.dataset.grade]} → ${REVIEW_STATE_LABELS[card.state] ?? card.state}，下次复习 ${String(
              card.dueAt ?? ''
            ).slice(0, 10)}（间隔 ${card.intervalDays ?? 0} 天）`
          : `打分失败：${card.error ?? r.status}`;
        if (r.ok) offerFinish(node);
      });
    }
  }
}

main().catch((err) => {
  $('#detail').innerHTML = `<p class="muted-row err">${esc(err.message)}</p>`;
});
