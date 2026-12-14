/**
 * 冒烟：一个新人从打开首页到「学完一个节点、错题进本、复习排上队」的全程。
 *
 * 为什么要有这一条：单个功能的冒烟都绿，不等于用户的流程是通的。2026-12-14 用户原话：
 * 「整体不是完整的……现在请你测试跑通完整流程，看看用户流程是否是闭环、是不是顺的」。
 * 所以这里不用任何预填答案，全部从空白开始，按一个真人的顺序走：
 * 首页 → 点卡片 → 先猜 → 读课 → 自测题（写→判→勾→看答案）→ 客观题 → 复述 → 打分 →
 * 真题（写→判→勾→看答案）→ 错题本 → 回首页看复习队列。
 *
 * 默认自己起一台一次服务器（真库副本，Key 已清空），不往用户的学习记录里写东西。
 *
 *     node scripts/smoke-full-flow.mjs [baseUrl]
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { startTestServer } from './lib/test-server.mjs';

const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const PORT = 9336;

const results = [];
const notes = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `  ${detail}` : ''}`);
};
/** 不是断言，是「这一处顺不顺」的观察，最后一起给人看。 */
const note = (text) => {
  notes.push(text);
  console.log(`  · ${text}`);
};

const testServer = process.argv[2] ? null : await startTestServer({ name: 'smoke-flow' });
const BASE = process.argv[2] ?? testServer.url;

const edge = spawn(
  EDGE,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + process.cwd() + '/.run/edge-flow',
    `${BASE}/`,
  ],
  { stdio: 'ignore' }
);

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  let seq = 0;
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    }
  });
  const ready = new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', rej);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  return { ready, send, close: () => ws.close() };
}

async function evaluate(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? '页面里抛错了');
  return r.result.value;
}

/** 等某个条件成立再继续 —— 页面都是异步渲染的，睡固定时长要么慢要么抢跑。 */
async function waitFor(cdp, expr, label, tries = 80) {
  for (let i = 0; i < tries; i += 1) {
    if (await evaluate(cdp, expr)) return true;
    await sleep(150);
  }
  throw new Error(`等不到：${label}`);
}

async function goto(cdp, url) {
  await cdp.send('Page.navigate', { url });
  await sleep(400);
  await waitFor(cdp, 'document.readyState === "complete"', url);
}

let cdp;
try {
  let target = null;
  for (let i = 0; i < 40 && !target; i += 1) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {
      /* 端口还没起来 */
    }
  }
  if (!target) throw new Error('等不到浏览器打开首页');

  cdp = connect(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');

  // ── 1. 首页 ──────────────────────────────────────────────────────
  await waitFor(cdp, 'document.querySelectorAll("#map .node").length > 0', '首页地图');
  // 复习队列是异步拉的。不等它落地就断言，读到的是「正在读取…」——
  // 这正是「测试比页面快」产生的假红。
  await waitFor(cdp, '!/正在读取/.test(document.querySelector("#due-list")?.textContent ?? "")', '首页复习队列');
  const home = await evaluate(
    cdp,
    `(() => {
       const cards = [...document.querySelectorAll('#map .node')];
       return {
         cards: cards.length,
         weeksFilled: (document.querySelector('#weeks-block')?.textContent ?? '').includes('周'),
         dueText: (document.querySelector('#due-list')?.textContent ?? '').trim().slice(0, 40),
         dueCount: document.querySelector('#due-count')?.textContent ?? '',
         firstHref: cards[0]?.querySelector('.node-title a')?.getAttribute('href') ?? '',
         firstTitle: cards[0]?.querySelector('.node-title a')?.textContent.trim() ?? '',
       };
     })()`
  );
  check('首页：地图卡片渲染出来了', home.cards > 0, `${home.cards} 张`);
  check('首页：推进表有内容', home.weeksFilled);
  check('首页：复习队列说清了「现在是空的，怎么才会排上队」', /没有到期|排队/.test(home.dueText), home.dueText);
  check('首页：卡片能点进节点页', /^\/node\.html\?id=/.test(home.firstHref), home.firstHref);

  // ── 2. 点卡片进节点页 ────────────────────────────────────────────
  const nodeHref = home.firstHref;
  const nodeId = decodeURIComponent(nodeHref.split('id=')[1].split('#')[0]);
  await goto(cdp, `${BASE}${nodeHref}`);
  await waitFor(cdp, 'document.querySelectorAll("#detail .section-title").length > 0', '节点页正文');

  const sections = await evaluate(
    cdp,
    `[...document.querySelectorAll('#detail .section-title')].map(e => e.textContent.trim())`
  );
  check(
    '节点页：章节顺序是「读课 → 自测 → 客观 → 复述 → 打分 → 真题」',
    sections.indexOf('自测题') > -1 &&
      sections.indexOf('客观题') > sections.indexOf('自测题') &&
      sections.indexOf('三句话复述') > sections.indexOf('客观题') &&
      sections.indexOf('这次复习') > sections.indexOf('三句话复述'),
    sections.join(' / ')
  );

  // ── 3. 先猜一下 ──────────────────────────────────────────────────
  const guess = await evaluate(
    cdp,
    `(() => {
       const d = document.querySelector('#detail details');
       if (!d) return { exists: false };
       d.open = true;
       return { exists: true, answer: (d.textContent ?? '').trim().slice(0, 24) };
     })()`
  );
  check('节点页：先猜一下那题能展开看自己猜得差多远', guess.exists && guess.answer.length > 6, guess.answer);

  // ── 4. 自测题：写 → 判（没配 Key）→ 勾 → 存 → 看答案 ──────────────
  const qaCount = await evaluate(cdp, 'document.querySelectorAll("#detail .qa[data-ordinal]").length');
  check('节点页：自测题渲染出来了', qaCount > 0, `${qaCount} 题`);

  const emptyGuard = await evaluate(
    cdp,
    `(async () => {
       const box = document.querySelector('#detail .qa[data-ordinal]');
       box.querySelector('.qa-reveal').click();
       await new Promise(r => setTimeout(r, 200));
       return {
         checkHidden: box.querySelector('.qa-check').hidden,
         state: box.querySelector('.qa-state').textContent.trim(),
       };
     })()`
  );
  check('自测题：一个字不写点「让 AI 判」不展开要点', emptyGuard.checkHidden, emptyGuard.state);

  const judgeFlow = await evaluate(
    cdp,
    `(async () => {
       const box = document.querySelector('#detail .qa[data-ordinal]');
       const write = box.querySelector('.qa-write');
       write.value = '先定义问题，再看能力和成本，最后说清怎么验。';
       box.querySelector('.qa-reveal').click();
       for (let i = 0; i < 40 && box.querySelector('.qa-check').hidden; i++) {
         await new Promise(r => setTimeout(r, 150));
       }
       const points = [...box.querySelectorAll('input[data-point]')];
       const beforeAnswer = box.querySelector('.qa-answer').hidden;
       return {
         opened: !box.querySelector('.qa-check').hidden,
         judgeNote: box.querySelector('.qa-judge-note').textContent.trim(),
         locked: write.readOnly,
         boxes: points.length,
         presetChecked: points.filter(p => p.checked).length,
         beforeAnswer,
       };
     })()`
  );
  check('自测题：写了才展开要点', judgeFlow.opened);
  check('自测题：没配 Key 时说清原因并退回自己勾', /API Key|自己勾/.test(judgeFlow.judgeNote), judgeFlow.judgeNote);
  check('自测题：展开后正文锁成只读（不能边看要点边改）', judgeFlow.locked);
  check('自测题：要点一个都不预勾（勾是用户的事）', judgeFlow.presetChecked === 0, `预勾 ${judgeFlow.presetChecked} 条`);
  check('自测题：存之前看不到答案', judgeFlow.beforeAnswer);

  const saveFlow = await evaluate(
    cdp,
    `(async () => {
       const box = document.querySelector('#detail .qa[data-ordinal]');
       const points = [...box.querySelectorAll('input[data-point]')];
       points[0].checked = true;                       // 用户只认下第一条
       box.querySelector('.qa-save').click();
       for (let i = 0; i < 40 && box.querySelector('.qa-answer').hidden; i++) {
         await new Promise(r => setTimeout(r, 150));
       }
       return {
         answerShown: !box.querySelector('.qa-answer').hidden,
         answerLine: (box.querySelector('.answer-line')?.textContent ?? '').trim().slice(0, 40),
         result: box.querySelector('.qa-result').textContent.trim(),
         wrong: /错题本/.test(box.querySelector('.qa-result').textContent),
       };
     })()`
  );
  check('自测题：存了才给答案', saveFlow.answerShown, saveFlow.answerLine);
  check('自测题：漏了要点会明说进了错题本', saveFlow.wrong, saveFlow.result);

  // ── 5. 客观题 ────────────────────────────────────────────────────
  const quiz = await evaluate(
    cdp,
    `(async () => {
       const box = document.querySelector('#detail .quiz');
       if (!box) return { exists: false };
       const opts = [...box.querySelectorAll('.opt')];
       opts[0].click();
       await new Promise(r => setTimeout(r, 400));
       const v = box.querySelector('.quiz-verdict');
       const first = { shown: !v.hidden, text: v.textContent.trim().slice(0, 60), locked: opts[0].disabled };
       const again = box.querySelectorAll('.opt')[1];
       again.click();
       await new Promise(r => setTimeout(r, 300));
       return { exists: true, first, second: { text: v.textContent.trim().slice(0, 60), locked: again.disabled } };
     })()`
  );
  check('客观题：点一下当场判对错并给解释', quiz.exists && quiz.first.shown && quiz.first.text.length > 4, quiz.first?.text);
  // 选项**不该**锁死：错题本按「最后一次作答」判，答错的人必须能当场再点一次。
  check('客观题：判完当场标出对错与解释', quiz.first?.shown === true && quiz.first?.locked === false, `hidden=${!quiz.first?.shown} locked=${quiz.first?.locked}`);
  check('客观题：那之后还能改答案重做（否则错了就永无翻身）', quiz.second?.locked === false, quiz.second?.text ?? '重做后没读到结论');

  // ── 6. 复述 ──────────────────────────────────────────────────────
  const recap = await evaluate(
    cdp,
    `(async () => {
       const t = document.querySelector('#recap-text');
       if (!t) return { exists: false };
       t.value = '它解决的是「需求还没想清楚就开工」。做法是先写清问题、能力边界和验收。做对了的标志是别人照着能做决定。';
       const checks = [...document.querySelectorAll('input[data-check]')];
       checks.forEach((c, i) => { c.checked = i === 0; });
       document.querySelector('#recap-save').click();
       for (let i = 0; i < 30 && !/已保存|失败/.test(document.querySelector('#recap-state').textContent); i++) {
         await new Promise(r => setTimeout(r, 150));
       }
       return { exists: true, state: document.querySelector('#recap-state').textContent.trim(), checks: checks.length };
     })()`
  );
  check('复述：写三句话 + 自评勾选能存上', recap.exists && /已保存/.test(recap.state), recap.state);

  // ── 7. 打分（间隔重复的入口）────────────────────────────────────
  const grade = await evaluate(
    cdp,
    `(async () => {
       const btn = document.querySelector('[data-grade="2"]');
       if (!btn) return { exists: false };
       btn.click();
       for (let i = 0; i < 40 && !/记下了|失败/.test(document.querySelector('#grade-state').textContent); i++) {
         await new Promise(r => setTimeout(r, 150));
       }
       return { exists: true, state: document.querySelector('#grade-state').textContent.trim() };
     })()`
  );
  check('打分：打完立刻说清「下次什么时候再见」', grade.exists && /下次复习/.test(grade.state), grade.state);

  // 打完分应该当场递上「标记已学」。原来要滚回页顶去点，走完整条流程的人不会那么干。
  const finish = await evaluate(
    cdp,
    `(async () => {
       const btn = document.querySelector('#finish-node');
       if (!btn) return { exists: false, state: '' };
       btn.click();
       for (let i = 0; i < 40 && document.querySelector('#finish-node'); i++) {
         await new Promise(r => setTimeout(r, 150));
       }
       const st = await fetch('/api/node/' + encodeURIComponent(${JSON.stringify(nodeId)})).then(r => r.json());
       return { exists: true, state: st.node ? st.node.status : '' };
     })()`
  );
  check('打分之后当场出现「这个节点学完了」', finish.exists, finish.exists ? '有' : '没有，得自己滚回页顶');
  check('点它之后接口里这个节点确实是 done', finish.state === 'done', finish.state || '(空)');

  // ── 8. 面试真题 ──────────────────────────────────────────────────
  const iv = await evaluate(
    cdp,
    `(async () => {
       const groups = [...document.querySelectorAll('#interview .iv-qa[data-doc-id]')].filter(b => b.querySelector('.qa-write'));
       if (!groups.length) return { exists: false };
       const box = groups[0];
       box.querySelector('.qa-write').value = '先看数据漏斗，定位是哪一步掉的，再谈方案。';
       box.querySelector('.qa-self').click();
       await new Promise(r => setTimeout(r, 200));
       const points = [...box.querySelectorAll('input[data-point]')];
       const preset = points.filter(p => p.checked).length;
       points[0].checked = true;
       const beforeAnswer = box.querySelector('.qa-answer').hidden;
       box.querySelector('.qa-save').click();
       for (let i = 0; i < 40 && box.querySelector('.qa-answer').hidden; i++) {
         await new Promise(r => setTimeout(r, 150));
       }
       return {
         exists: true,
         groups: groups.length,
         preset,
         beforeAnswer,
         answerShown: !box.querySelector('.qa-answer').hidden,
         result: box.querySelector('.qa-result').textContent.trim(),
       };
     })()`
  );
  if (iv.exists) {
    check('真题：节点页上能当场练', true, `${iv.groups} 道可练`);
    check('真题：要点不预勾', iv.preset === 0, `预勾 ${iv.preset} 条`);
  }
  if (!iv.exists) {
    // 这条路线上的节点没挂真题。那就换一个挂了真题的节点来走这一段，
    // 否则「真题这一段不见了」会被当成「通过」。
    const hit = await evaluate(
      cdp,
      `(async () => {
         const r = await fetch('/api/plan?view=all&hours=1.5').then(x => x.json());
         const id = r.days.flatMap(d => d.nodes).find(n => n.interviewHits > 0)?.id ?? null;
         return id;
       })()`
    );
    if (hit) {
      await goto(cdp, `${BASE}/node.html?id=${encodeURIComponent(hit)}`);
      await waitFor(cdp, 'document.querySelectorAll("#detail .section-title").length > 0', '真题节点正文');
      const iv2 = await evaluate(
        cdp,
        `(async () => {
           const groups = [...document.querySelectorAll('#interview .iv-qa[data-doc-id]')].filter(b => b.querySelector('.qa-write'));
           if (!groups.length) return { exists: false };
           const box = groups[0];
           box.querySelector('.qa-write').value = '先看数据漏斗，定位是哪一步掉的，再谈方案。';
           box.querySelector('.qa-self').click();
           await new Promise(r => setTimeout(r, 200));
           const points = [...box.querySelectorAll('input[data-point]')];
           const preset = points.filter(p => p.checked).length;
           points[0].checked = true;
           const beforeAnswer = box.querySelector('.qa-answer').hidden;
           box.querySelector('.qa-save').click();
           for (let i = 0; i < 40 && box.querySelector('.qa-answer').hidden; i++) {
             await new Promise(r => setTimeout(r, 150));
           }
           return { exists: true, groups: groups.length, preset, beforeAnswer, answerShown: !box.querySelector('.qa-answer').hidden };
         })()`
      );
      check('真题：换到挂了真题的节点上也能当场练', iv2.exists, `${hit} → ${iv2.groups ?? 0} 道`);
      check('真题：要点不预勾（换节点后）', iv2.preset === 0, `预勾 ${iv2.preset} 条`);
      check('真题：存了才给参考答案（换节点后）', iv2.beforeAnswer === true && iv2.answerShown === true, `before=${iv2.beforeAnswer} after=${iv2.answerShown}`);
      await goto(cdp, `${BASE}/node.html?id=${encodeURIComponent(nodeId)}`);
      await waitFor(cdp, 'document.querySelectorAll("#detail .section-title").length > 0', '回到主线节点');
    } else {
      note('全图里一个挂了真题的节点都没有 —— 真题这一段没法验');
    }
  }
  if (iv.exists) check('真题：存了才给参考答案', iv.beforeAnswer === true && iv.answerShown === true, iv.result);

  // ── 9. 错题本 ────────────────────────────────────────────────────
  await goto(cdp, `${BASE}/wrong.html`);
  await waitFor(cdp, 'document.querySelector("#questions") && document.querySelector("#counts")', '错题本');
  await sleep(600);
  const wrong = await evaluate(
    cdp,
    `(() => {
       const ANCHOR_RE = /#(q-|z-|iv-)/;
       const text = document.body.innerText;
       const links = [...document.querySelectorAll('a[href*="node.html"]')];
       return {
         hasSelf: /问答题/.test(text) && /客观题/.test(text),
         hasInterview: /面试真题/.test(text),
         links: links.length,
         firstHref: links[0]?.getAttribute('href') ?? '',
         anchored: links.some(function (a) { return ANCHOR_RE.test(a.getAttribute('href') ?? ''); }),
         empty: /没有|空空/.test(text.slice(0, 200)),
       };
    })()`
  );
  check('错题本：自测题与真题分开记', wrong.hasSelf && wrong.hasInterview);
  check('错题本：每条能点回节点页', wrong.links > 0 && /node\.html/.test(wrong.firstHref), wrong.firstHref);
  check('错题本：回跳能直接落在那道题上', wrong.anchored, wrong.anchored ? '带题号锚点' : '只有节点页地址，要自己再翻');

  const backToNode = wrong.firstHref ? `${BASE}${wrong.firstHref}` : null;
  if (backToNode) {
    await goto(cdp, backToNode);
    await waitFor(cdp, 'document.querySelectorAll("#detail .section-title").length > 0', '从错题本回到节点页');
    const landed = await evaluate(cdp, 'location.pathname + location.hash');
    note(`从错题本点回来落在 ${landed}`);
  }

  // ── 10. 回首页：复习队列里该有它了 ───────────────────────────────
  await goto(cdp, `${BASE}/`);
  await waitFor(cdp, 'document.querySelectorAll("#map .node").length > 0', '首页地图');
  await sleep(800);
  const after = await evaluate(
    cdp,
    `(() => {
       const due = document.querySelector('#due-list')?.textContent.trim() ?? '';
       const card = document.querySelector('#map .node[data-node="' + ${JSON.stringify(nodeId)} + '"]');
       return {
         dueHasNode: due.includes(${JSON.stringify(nodeId)}) || !/没有到期/.test(due),
         dueText: due.slice(0, 60),
         doneBadge: Boolean(card?.querySelector('.badge-accent')),
         pressed: card ? [...card.querySelectorAll('[data-status]')].find(b => b.getAttribute('aria-pressed') === 'true')?.textContent : '',
       };
     })()`
  );
  // 「记得」= 明天再见，所以今天队列里**不该**有它。队列里一打完分就出现，说明间隔调度没生效。
  check('闭环：打完「记得」，今天队列里不该有它（排到了明天）', !after.dueHasNode, after.dueText);
  check('闭环：地图上看得出这个节点的进度状态', Boolean(after.pressed), after.pressed || '没读到状态');
  check('闭环：盖过章之后地图上就是「已完成」', after.pressed === '已完成', after.pressed || '没读到状态');
  // 再走一遍「忘了」：当天回炉，必须真的回到今天的队列里 —— 这才是闭环闭合的那一步。
  await goto(cdp, `${BASE}/node.html?id=${encodeURIComponent(nodeId)}`);
  await waitFor(cdp, 'document.querySelectorAll("#detail .section-title").length > 0', '节点页（再走一遍）');
  const forgot = await evaluate(
    cdp,
    `(async () => {
       const btn = document.querySelector('[data-grade="0"]');
       if (!btn) return { ok: false };
       btn.click();
       for (let i = 0; i < 40 && !/记下了|失败/.test(document.querySelector('#grade-state').textContent); i++) {
         await new Promise(r => setTimeout(r, 150));
       }
       return { ok: true, state: document.querySelector('#grade-state').textContent.trim() };
     })()`
  );
  check('打分：点「忘了」当天回炉', forgot.ok && /下次复习/.test(forgot.state), forgot.state ?? '没有「忘了」按钮');

  await goto(cdp, `${BASE}/`);
  await waitFor(cdp, 'document.querySelectorAll("#map .node").length > 0', '首页地图（回炉后）');
  await sleep(800);
  const back = await evaluate(
    cdp,
    `(() => {
       const due = document.querySelector('#due-list')?.textContent.trim() ?? '';
       return { has: due.includes(${JSON.stringify(nodeId)}), text: due.slice(0, 60), count: document.querySelector('#due-count')?.textContent.trim() };
     })()`
  );
  check('闭环：忘了的卡当天回到「今天该复习」', back.has, `count=${back.count} ${back.text}`);

  if (!after.doneBadge && after.pressed !== '已学') {
    note(`地图卡片的状态还是「${after.pressed}」—— 学了一整轮但没标「已学」，界面上看不出学过`);
  }
} finally {
  cdp?.close();
  edge.kill();
  await testServer?.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
if (failed.length) {
  console.log('失败项：');
  for (const f of failed) console.log(`  ✗ ${f.name}  ${f.detail}`);
  process.exitCode = 1;
}
if (notes.length) {
  console.log('\n观察（不是断言，是顺不顺）：');
  for (const n of notes) console.log(`  · ${n}`);
}
