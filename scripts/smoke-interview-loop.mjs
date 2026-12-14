/**
 * 冒烟：面试真题的闭环，真的用浏览器走一遍。
 *
 * 为什么要开浏览器：`--dump-dom` 只能证明「作答框画出来了」，证不了
 * 「空着点不动 → 写了才判 → 要点锁成只读 → 存上了才给答案」这条时序。
 * 它是四段 JS 事件链，静态 DOM 一条都验不到。而这条时序正是用户退回这一版的原因
 * （2026-12-13 原话：「正常的顺序应该是，我输入答案，然后 AI 根据我的回答判断有什么是我没答到的点，
 * 然后展示正确答案」）—— 直接给答案就是他要的那个缺陷。
 *
 * **不花用户的 token**：只有「没配 Key」时才点「让 AI 判」，验的是它优雅退回自己勾；
 * 配了 Key 就只走「不用 AI，我自己勾」那条路。拿他的 Key 跑回归是不允许的。
 *
 * 零依赖：Node 22 自带 fetch 与 WebSocket，够说 CDP。它不进 `node --test`（要服务 + 浏览器）。
 *
 *     node scripts/smoke-interview-loop.mjs
 *
 * 默认打的是**真库副本**（`scripts/lib/test-server.mjs`）：冒烟要写真题作答，
 * 但那份作答不是用户写的，绝不能落进他的学习记录里。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { startTestServer } from './lib/test-server.mjs';

const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const PORT = 9334;
const NODE_ID = 'a-rag';

// 默认自己起一台一次服务器（真库的副本，Key 已清空）；显式传 baseUrl 才打已有的服务。
const testServer = process.argv[2] ? null : await startTestServer({ name: 'smoke-iv' });
const BASE = process.argv[2] ?? testServer.url;

const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `  ${detail}` : ''}`);
};

const edge = spawn(
  EDGE,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + process.cwd() + '/.run/edge-iv-loop',
    `${BASE}/node.html?id=${NODE_ID}#interview`,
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

/** 把「点一下 → 等它做完 → 读状态」写成一句话，免得每一步都手抄一遍 setTimeout。 */
const GROUPS = `(() => [...document.querySelectorAll('#interview .iv-qa[data-doc-id]')])()`;

let cdp;
try {
  let target = null;
  for (let i = 0; i < 40 && !target; i += 1) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && t.url.includes('node.html'));
    } catch {
      /* 端口还没起来 */
    }
  }
  if (!target) throw new Error('等不到浏览器打开节点页');

  cdp = connect(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');

  // ── 1. 区块在，且标题带命中数 ────────────────────────────────────
  const head = await evaluate(
    cdp,
    `(async () => {
       for (let i = 0; i < 60; i++) {
         if (document.querySelector('#interview .iv-qa')) break;
         await new Promise(r => setTimeout(r, 200));
       }
       const sec = document.querySelector('#interview');
       return {
         exists: Boolean(sec),
         title: sec?.querySelector('.section-title')?.textContent.trim() ?? '',
         groups: ${GROUPS}.length,
         practice: ${GROUPS}.filter(b => b.querySelector('.qa-write')).length,
         readonlyOnly: ${GROUPS}.filter(b => b.dataset.readonly === '1').length,
       };
     })()`
  );
  check('节点页有 #interview 区块', head.exists);
  check('标题里带命中数', /被问过\s*\d+\s*次/.test(head.title), head.title);
  check('真题条目渲染出来了', head.groups > 0, `${head.groups} 条，其中可判 ${head.practice} 条`);
  check('只有可判的篇目才有作答框', head.groups === head.practice + head.readonlyOnly,
    `可判 ${head.practice} + 只读 ${head.readonlyOnly} = ${head.groups}`);

  // ── 2. 先把这一条复位到「没答过」，否则整段测试的起点取决于上一轮跑过什么 ──
  // 上一次冒烟会留下作答（这是它的本来用途），于是作答框一上来就带着上次的文字、锁着只读 ——
  // 那样「空着点会怎样」根本测不到，测的是「有字的时候会怎样」。
  const reset = await evaluate(
    cdp,
    `(async () => {
       const box = ${GROUPS}.find(b => b.querySelector('.qa-redo:not([hidden])'));
       if (!box) return { needed: false };
       box.querySelector('.qa-redo').click();
       await new Promise(r => setTimeout(r, 300));
       return { needed: true, text: box.querySelector('.qa-write').value };
     })()`
  );
  check('上一次的作答已复位', reset.text === '' , reset.needed ? '清空成功' : '本来就没答过');

  // ── 2. 空着点「让 AI 判」必须不动：还是不许直接看要点 ──────────────
  const blank = await evaluate(
    cdp,
    `(async () => {
       const box = ${GROUPS}.find(b => b.querySelector('.qa-write'));
       box.querySelector('.qa-reveal').click();
       await new Promise(r => setTimeout(r, 800));
       return {
         checkHidden: box.querySelector('.qa-check').hidden,
         state: box.querySelector('.qa-state').textContent.trim(),
         readOnly: box.querySelector('.qa-write').readOnly,
       };
     })()`
  );
  check('空着点「让 AI 判」不展开要点', blank.checkHidden === true);
  check('空着点会提示先写', /先写/.test(blank.state), blank.state);
  check('空着点时正文没被锁', blank.readOnly === false);

  // ── 3. 没配 Key 时：写了再点，要优雅退回自己勾 ──────────────────────
  const settings = await (await fetch(`${BASE}/api/settings`)).json();
  if (!settings.hasKey) {
    const noKey = await evaluate(
      cdp,
      `(async () => {
         const box = ${GROUPS}.find(b => b.querySelector('.qa-write'));
         const ta = box.querySelector('.qa-write');
         ta.value = '我先看漏斗，定位是哪一步掉的，再看转人工阈值。';
         box.querySelector('.qa-reveal').click();
         for (let i = 0; i < 40; i++) {
           if (!box.querySelector('.qa-check').hidden) break;
           await new Promise(r => setTimeout(r, 200));
         }
         return {
           checkShown: !box.querySelector('.qa-check').hidden,
           note: box.querySelector('.qa-judge-note').textContent.trim(),
           noteShown: !box.querySelector('.qa-judge-note').hidden,
           readOnly: ta.readOnly,
           points: box.querySelectorAll('input[data-point]').length,
           revealHidden: box.querySelector('.qa-reveal').hidden,
           answerEmpty: box.querySelector('.qa-answer').innerHTML === '',
         };
       })()`
    );
    check('没配 Key 也展开要点（退回自己勾）', noKey.checkShown);
    check('没配 Key 说清原因', /还没填 API Key/.test(noKey.note), noKey.note.slice(0, 40));
    check('判定后正文锁成只读', noKey.readOnly === true);
    check('要点变成可勾的清单', noKey.points >= 2, `${noKey.points} 条`);
    check('判完把「让 AI 判」按钮收起来', noKey.revealHidden === true);
    check('判完这一步仍然不给答案', noKey.answerEmpty === true);
  } else {
    console.log('· 已配 Key，跳过「模型判读」这一路（不拿用户的 token 做回归）');
  }

  // ── 4. 重做要真的清干净（包括 DOM 里的答案） ────────────────────────
  const redo = await evaluate(
    cdp,
    `(async () => {
       const box = ${GROUPS}.find(b => b.querySelector('.qa-write'));
       box.querySelector('.qa-redo').click();
       await new Promise(r => setTimeout(r, 300));
       return {
         text: box.querySelector('.qa-write').value,
         readOnly: box.querySelector('.qa-write').readOnly,
         checkHidden: box.querySelector('.qa-check').hidden,
         answerEmpty: box.querySelector('.qa-answer').innerHTML === '',
       };
     })()`
  );
  check('重做清空正文', redo.text === '');
  check('重做解开只读', redo.readOnly === false);
  check('重做收起要点', redo.checkHidden === true);
  check('重做把答案从 DOM 里删掉', redo.answerEmpty === true);

  // ── 5. 自己勾 → 存 → 这时才给答案 ─────────────────────────────────
  const save = await evaluate(
    cdp,
    `(async () => {
       const box = ${GROUPS}.find(b => b.querySelector('.qa-write'));
       const ta = box.querySelector('.qa-write');
       ta.value = '先拆漏斗定位瓶颈，再按 ROI 排优先级。';
       box.querySelector('.qa-self').click();
       await new Promise(r => setTimeout(r, 300));
       const before = box.querySelector('.qa-answer').innerHTML === '';
       box.querySelector('input[data-point="0"]').checked = true;
       box.querySelector('.qa-save').click();
       for (let i = 0; i < 40; i++) {
         if (!box.querySelector('.qa-answer').hidden) break;
         await new Promise(r => setTimeout(r, 200));
       }
       const ans = box.querySelector('.qa-answer');
       return {
         before,
         shown: !ans.hidden,
         hasLine: Boolean(ans.querySelector('.answer-line')),
         lineText: ans.querySelector('.answer-line')?.textContent.trim().slice(0, 80) ?? '',
         hasBody: Boolean(ans.querySelector('.qa-answer-body')?.textContent.trim()),
         result: box.querySelector('.qa-result').textContent.trim(),
       };
     })()`
  );
  check('存之前 DOM 里没有答案', save.before === true);
  check('存之后才显示答案', save.shown === true);
  check('答案带「正确答案」一行', save.hasLine, save.lineText);
  check('答案带原文正文', save.hasBody === true);
  check('存完说明进没进错题本', /错题本/.test(save.result), save.result);

  // ── 6. 刷新后仍然闭卷：答案不自动露出来，但上次写的还在 ──────────────
  await evaluate(cdp, 'location.reload()');
  await sleep(2500);
  const afterReload = await evaluate(
    cdp,
    `(async () => {
       for (let i = 0; i < 60; i++) {
         if (document.querySelector('#interview .iv-qa')) break;
         await new Promise(r => setTimeout(r, 200));
       }
       const box = ${GROUPS}.find(b => b.querySelector('.qa-write'));
       return {
         text: box.querySelector('.qa-write').value.slice(0, 12),
         answerEmpty: box.querySelector('.qa-answer').innerHTML === '',
         hint: box.querySelector('.qa-state').textContent.trim(),
       };
     })()`
  );
  check('刷新后上次写的还在', afterReload.text.length > 0, afterReload.text);
  check('刷新后答案仍然没露出来', afterReload.answerEmpty === true);
  check('刷新后提示怎么重做', /重做/.test(afterReload.hint), afterReload.hint);

  // ── 7. 错题本里真的有一条 ────────────────────────────────────────
  const wrong = await (await fetch(`${BASE}/api/wrong`)).json();
  check('错题本里有面试真题', (wrong.interview ?? []).length > 0, `${
    (wrong.interview ?? []).length
  } 条 / 合计 ${wrong.total}`);

  // ── 8. 入口在，旧页不在 ─────────────────────────────────────────
  // 地图是前端渲染的：用 fetch 抓 HTML 只会拿到空壳，永远看不到卡片。
  // 所以换到首页、等渲染完再读 DOM —— 这条以前踩过：静态源码证明不了「画出来了」。
  await evaluate(cdp, `location.href = '${BASE}/'`);
  const map = await evaluate(
    cdp,
    `(async () => {
       for (let i = 0; i < 60; i++) {
         if (document.querySelector('.node[data-node]')) break;
         await new Promise(r => setTimeout(r, 200));
       }
       const cards = [...document.querySelectorAll('.node[data-node]')];
       const anchor = (c) => [...c.querySelectorAll('a')].find(a => (a.getAttribute('href') || '').includes('#interview'));
       const linked = cards.filter(anchor);
       return {
         cards: cards.length,
         linked: linked.length,
         hot: cards.filter(c => c.classList.contains('iv-hot')).length,
         badge: cards.some(c => c.querySelector('.badge-iv')),
         href: linked.length ? anchor(linked[0]).getAttribute('href') : '',
       };
     })()`
  );
  check('地图卡片渲染出来了', map.cards > 0, `${map.cards} 张`);
  check('有真题的卡片带「#interview」链接', map.linked > 0, `${map.linked} 张，例：${map.href}`);
  check('地图上有「面试题 N」徽章', map.badge === true);
  check('命中多的卡片被高亮', map.hot > 0, `${map.hot} 张描边`);

  for (const p of ['/interview.html', '/api/interview']) {
    const r = await fetch(`${BASE}${p}`);
    check(`旧入口 ${p} 已下线`, r.status === 404, `HTTP ${r.status}`);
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
