/**
 * 冒烟：真的用浏览器走一遍问答题的闭卷闭环。
 *
 * 要证的不是「题画出来了」（那 `--dump-dom` 就能证），而是这条链：
 *   写下答案 → 对要点（**此刻答案仍不可见**）→ 点「对完了，看答案」→ 答案才出现 → 进错题本 → 节点回复习队列。
 *
 * 中间那一步「对要点之后、看答案之前，答案仍然不可见」是这一页最重要的不变量 ——
 * 它正是用户 2026-12-13 报的那个缺陷（「自测题你直接给了正确答案」）。
 * 用 `--dump-dom` 只能看到答案在 DOM 里，看不出它是**什么时候**露出来的，所以必须开浏览器执行 JS 看时序。
 *
 * 零依赖：Node 22 自带 fetch 与 WebSocket。它不进 `node --test`（要跑着的服务 + 本机 Edge）。
 * 跑法：
 *
 *     node apps/api/server.mjs &          # 或已经在跑
 *     node scripts/smoke-answer.mjs
 *
 * 会往当前库的 f-role 写一条作答记录（错题本本来就是这个用途）。重复跑也成立：
 * 开头发现是回放态就先点「重做这题」回到闭卷起点。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const PORT = 9336;
const NODE_ID = 'f-role';
const BASE = 'http://127.0.0.1:4317';

const edge = spawn(
  EDGE,
  [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + process.cwd() + '/.run/edge-answer',
    `${BASE}/node.html?id=${NODE_ID}`,
  ],
  { stdio: 'ignore' }
);

/** CDP 的帧是 JSON，一次 send 可能收到多条事件帧 —— 按 id 挑，别拿第一条当答案。 */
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

const checks = [];
const check = (name, pass, detail) => {
  checks.push({ name, pass });
  console.log(`  ${pass ? '✓' : '✗'} ${name}${detail === undefined ? '' : ` → ${JSON.stringify(detail)}`}`);
};

let cdp;
try {
  let target = null;
  for (let i = 0; i < 40 && !target; i += 1) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && t.url.includes('node.html'));
    } catch {
      /* 端口还没起来，继续等 */
    }
  }
  if (!target) throw new Error('等不到浏览器打开节点页');

  cdp = connect(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Runtime.enable');

  const rendered = await evaluate(
    cdp,
    `(async () => {
       for (let i = 0; i < 60; i++) {
         if (document.querySelectorAll('.qa[data-ordinal]').length > 0) return document.querySelectorAll('.qa[data-ordinal]').length;
         await new Promise(r => setTimeout(r, 200));
       }
       return 0;
     })()`
  );
  if (!rendered) throw new Error('等了 12 秒，问答题没渲染出来');
  console.log(`页面上有 ${rendered} 道问答题\n`);

  // 回到闭卷起点（重复跑时上一次的作答会以回放态渲染出来）。
  const reset = await evaluate(
    cdp,
    `(() => {
       const box = document.querySelector('.qa[data-ordinal="1"]');
       const redo = box.querySelector('.qa-redo');
       const wasOpen = !box.querySelector('.qa-answer').hidden;
       if (wasOpen) redo.click();
       return { wasOpen, resetTo: !box.querySelector('.qa-answer').hidden ? 'answer visible' : 'closed' };
     })()`
  );
  console.log(`起点：${reset.wasOpen ? '上次的作答被点掉，回到闭卷' : '本来就是闭卷'}\n`);

  // ① 闭卷：一个字没写时，答案不能在页面上。
  const closed = await evaluate(
    cdp,
    `(() => {
       const box = document.querySelector('.qa[data-ordinal="1"]');
       return {
         answerHidden: box.querySelector('.qa-answer').hidden,
         checkHidden: box.querySelector('.qa-check').hidden,
         revealShown: !box.querySelector('.qa-reveal').hidden,
         answerTextInDom: box.querySelector('.qa-answer').textContent.trim().length,
       };
     })()`
  );
  check('① 一进来答案不可见', closed.answerHidden && closed.checkHidden, closed);
  // 2026-12-13 改成真闭卷：没作答的题，服务端根本不下发答案（见 db.mjs getLesson）。
  // 所以这里必须断言「页面里没有答案」，而不是原来那句「反正藏不住，藏它只是骗自己」。
  check('① 答案根本不在页面里（不是用 hidden 挡住的）', closed.answerTextInDom === 0, closed.answerTextInDom);

  // ①′ 「让 AI 判我漏了什么」这条路：没配 Key 时必须说清原因并退回自己勾，而不是卡住。
  // 只在**没配 Key** 时跑 —— 配了 Key 就会真花他的 token，冒烟脚本不该干这事。
  // 用第 2 道题，免得把第 1 道题的状态搅乱（后面几步全靠它）。
  const settings = await (await fetch(`${BASE}/api/settings`)).json();
  if (settings.hasKey) {
    console.log('  · ①′ 跳过：你配了 Key，冒烟不花你的 token\n');
  } else {
    const ai = await evaluate(
      cdp,
      `(async () => {
         const box = document.querySelector('.qa[data-ordinal="2"]');
         if (!box) return { missing: true };
         const ta = box.querySelector('.qa-write');
         ta.value = '我写一段话试试模型能不能判。';
         ta.dispatchEvent(new Event('input', { bubbles: true }));
         const label = box.querySelector('.qa-reveal').textContent.trim();
         box.querySelector('.qa-reveal').click();
         await new Promise(r => setTimeout(r, 1200));
         return {
           label,
           checkHidden: box.querySelector('.qa-check').hidden,
           note: box.querySelector('.qa-judge-note').textContent.trim(),
           noteHidden: box.querySelector('.qa-judge-note').hidden,
           answerHidden: box.querySelector('.qa-answer').hidden,
         };
       })()`
    );
    if (ai.missing) {
      console.log('  · ①′ 跳过：这个节点没有第 2 道题\n');
    } else {
      check('①′ 按钮上写的就是「让 AI 判我漏了什么」', ai.label.includes('让 AI 判'), ai.label);
      check(
        '①′ 没配 Key 时 AI 判读退回自己勾，且说清为什么',
        !ai.checkHidden && !ai.noteHidden && ai.note.includes('Key') && ai.answerHidden,
        ai
      );
      // 复位，免得影响后面的步骤（这几步都不碰第 2 道题，但别留一个展开的面板）。
      await evaluate(cdp, `(() => { const b = document.querySelector('.qa[data-ordinal="2"]'); b && b.querySelector('.qa-redo').click(); return true; })()`);
    }
  }

  // ② 空着不写就想展开要点，应当被拦住。
  const guard = await evaluate(
    cdp,
    `(async () => {
       const box = document.querySelector('.qa[data-ordinal="1"]');
       box.querySelector('.qa-reveal').click();
       await new Promise(r => setTimeout(r, 200));
       return { checkHidden: box.querySelector('.qa-check').hidden, state: box.querySelector('.qa-state').textContent.trim() };
     })()`
  );
  check('② 空着不写不给展开要点', guard.checkHidden && guard.state.includes('先写点什么'), guard.state);

  // ③ 写了之后展开要点：此时要点可见，**答案仍不可见**。这是这一页的核心不变量。
  const revealed = await evaluate(
    cdp,
    `(async () => {
       const box = document.querySelector('.qa[data-ordinal="1"]');
       const ta = box.querySelector('.qa-write');
       ta.value = '能力边界、评测标准、单位成本三条。';
       ta.dispatchEvent(new Event('input', { bubbles: true }));
       box.querySelector('.qa-self').click();
       await new Promise(r => setTimeout(r, 250));
       return {
         checkHidden: box.querySelector('.qa-check').hidden,
         answerHidden: box.querySelector('.qa-answer').hidden,
         pointCount: box.querySelectorAll('input[data-point]').length,
         readonly: ta.readOnly,
         revealHidden: box.querySelector('.qa-reveal').hidden,
       };
     })()`
  );
  check('③ 对要点时答案仍然不可见（用户报的就是这一条）', !revealed.checkHidden && revealed.answerHidden, revealed);
  check('③ 要点清单列了出来，正文锁成只读', revealed.pointCount > 0 && revealed.readonly, revealed);

  // ④ 只勾第一条 → 点「对完了，看答案」→ 答案出现，且报出漏了几条。
  const saved = await evaluate(
    cdp,
    `(async () => {
       const box = document.querySelector('.qa[data-ordinal="1"]');
       const boxes = [...box.querySelectorAll('input[data-point]')];
       boxes[0].checked = true;
       box.querySelector('.qa-save').click();
       for (let i = 0; i < 40; i++) {
         if (!box.querySelector('.qa-answer').hidden) break;
         await new Promise(r => setTimeout(r, 200));
       }
       return {
         answerHidden: box.querySelector('.qa-answer').hidden,
         answerLine: box.querySelector('.qa-answer .answer-line').textContent.trim().slice(0, 40),
         result: box.querySelector('.qa-result').textContent.trim(),
         missed: boxes.length - 1,
       };
     })()`
  );
  check('④ 点「对完了，看答案」之后答案才出现', !saved.answerHidden && saved.answerLine.includes('正确答案'), saved.answerLine);
  check('④ 报出漏了几条并说明去向', saved.result.includes(`漏了 ${saved.missed} 条`) && saved.result.includes('错题本'), saved.result);

  // ⑤ 界面说的和库里记的必须是一回事。
  const wrong = await (await fetch(`${BASE}/api/wrong`)).json();
  const mine = wrong.questions.filter((w) => w.nodeId === NODE_ID && w.ordinal === 1);
  check('⑤ 这道题进了错题本（问答题那半本）', mine.length === 1, { total: wrong.total, questions: wrong.questions.length });
  check('⑤ 错题本记下了「我写的」和「我漏的」', mine[0]?.text?.includes('能力边界') && mine[0]?.missed?.length === saved.missed, {
    text: mine[0]?.text, missed: mine[0]?.missed, keyPoints: mine[0]?.keyPoints?.length,
  });

  // ⑥ 漏了要点 → 这个节点被排回今天的复习队列。
  const review = await (await fetch(`${BASE}/api/review`)).json();
  const due = review.items.find((r) => r.nodeId === NODE_ID);
  check('⑥ 这个节点回到了今天的复习队列（错题与复习队列之间的那根线）', Boolean(due), due && { dueAt: due.dueAt, state: due.state, today: review.today });

  // ⑦ 刷新：回放上次写的与勾的，且仍可重做。
  await cdp.send('Page.enable');
  await evaluate(cdp, 'location.reload()');
  await sleep(2500);
  const afterReload = await evaluate(
    cdp,
    `(async () => {
       for (let i = 0; i < 60; i++) {
         const box = document.querySelector('.qa[data-ordinal="1"]');
         if (box && !box.querySelector('.qa-answer').hidden) {
           return {
             text: box.querySelector('.qa-write').value,
             checked: [...box.querySelectorAll('input[data-point]')].map(c => c.checked),
             result: box.querySelector('.qa-result').textContent.trim(),
             redoShown: !box.querySelector('.qa-redo').hidden,
           };
         }
         await new Promise(r => setTimeout(r, 200));
       }
       return null;
     })()`
  );
  check('⑦ 刷新后还原上次的作答与勾选', afterReload?.text?.includes('能力边界') && afterReload?.checked?.[0] === true, afterReload);
  check('⑦ 仍是回放态，且给得出「重做这题」（不锁死）', Boolean(afterReload?.redoShown) && afterReload?.result.includes('漏了'), afterReload?.result);

  // ⑧ 点「重做这题」应当回到闭卷起点：清空、取消勾选、答案重新藏起来。
  const redone = await evaluate(
    cdp,
    `(async () => {
       const box = document.querySelector('.qa[data-ordinal="1"]');
       box.querySelector('.qa-redo').click();
       await new Promise(r => setTimeout(r, 200));
       return {
         text: box.querySelector('.qa-write').value,
         checked: [...box.querySelectorAll('input[data-point]')].some(c => c.checked),
         answerHidden: box.querySelector('.qa-answer').hidden,
         readonly: box.querySelector('.qa-write').readOnly,
       };
     })()`
  );
  check('⑧ 「重做这题」回到闭卷起点', redone.text === '' && !redone.checked && redone.answerHidden && !redone.readonly, redone);

  // ⑨ 错题本页：这道题得在那儿，而且「我写的 / 我漏的 / 正确答案」三层都要看得见。
  //    只验 API 不够 —— `/api/quiz/wrong` 当初就是「有接口、有测试、没页面」，这次不能再犯。
  await evaluate(cdp, `location.href = '${BASE}/wrong.html'`);
  await sleep(2500);
  const wrongPage = await evaluate(
    cdp,
    `(async () => {
       for (let i = 0; i < 60; i++) {
         if (document.querySelectorAll('#questions .qa').length > 0) break;
         await new Promise(r => setTimeout(r, 200));
       }
       const card = [...document.querySelectorAll('#questions .qa')].find((c) => c.innerHTML.includes('能力边界'));
       return {
         counts: document.querySelector('#counts').textContent.trim(),
         cards: document.querySelectorAll('#questions .qa').length,
         mine: card?.querySelector('.wrong-mine')?.textContent.trim() ?? null,
         missed: card?.querySelector('.wrong-missed li')?.textContent.trim() ?? null,
         answer: card?.querySelector('.answer-line')?.textContent.trim() ?? null,
         back: card?.querySelector('.wrong-foot a')?.getAttribute('href') ?? null,
       };
     })()`
  );
  check('⑨ 错题本页把这道题列了出来', wrongPage.cards > 0 && wrongPage.mine?.includes('能力边界'), wrongPage.counts);
  check('⑨ 「我写的 / 我漏的 / 正确答案」三层都在', Boolean(wrongPage.missed) && wrongPage.answer?.includes('正确答案'), {
    missed: wrongPage.missed, answer: wrongPage.answer,
  });
  check('⑨ 能点回节点重做', wrongPage.back === `/node.html?id=${NODE_ID}`, wrongPage.back);
} finally {
  try {
    cdp?.close();
  } catch {
    /* 关不掉就算了 */
  }
  edge.kill('SIGKILL');
}

const failed = checks.filter((c) => !c.pass);
console.log(`\n${failed.length ? '❌' : '✅'} ${checks.length - failed.length}/${checks.length} 项通过`);
if (failed.length) console.log(`失败：${failed.map((c) => c.name).join('；')}`);
process.exitCode = failed.length ? 1 : 0;
