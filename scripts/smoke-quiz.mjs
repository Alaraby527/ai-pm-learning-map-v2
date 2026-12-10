/**
 * 冒烟：真的用浏览器点一次客观题。
 *
 * 为什么非要开浏览器：`--dump-dom` 只能证明题**画出来了**，证不了「点一下会判对错、会记进错题本」——
 * 那是三道 JS 事件链（click → paintQuiz → POST /api/quiz/attempt）。用 CDP 直接执行点击，
 * 再把界面上的判词和数据库里的记录**对起来看**，才算验完。
 *
 * 零依赖：Node 22 自带 fetch 和 WebSocket，正好够说 CDP。但**它不进 `node --test`**：
 * 它要一个已经跑着的服务（4317）和本机 Edge，`node --test` 必须在没有浏览器、没有服务的
 * 环境里也能全绿。跑法：
 *
 *     node apps/api/server.mjs &          # 或已经在跑
 *     node scripts/smoke-quiz.mjs
 *
 * 会往当前库的 f-role 写两条作答记录（错题本本来就是这个用途）。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const PORT = 9333;
const NODE_ID = 'f-role';
const BASE = 'http://127.0.0.1:4317';

const edge = spawn(
  EDGE,
  [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + process.cwd() + '/.run/edge-cdp',
    `${BASE}/node.html?id=${NODE_ID}`,
  ],
  { stdio: 'ignore' }
);

/** CDP 的帧是 JSON，但一次 send 可能收到多条事件帧 —— 按 id 挑，别拿第一条当答案。 */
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

let cdp;
try {
  // 等浏览器把调试端口开起来。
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

  // 等前端把节点数据取回来并渲染完。
  const rendered = await evaluate(
    cdp,
    `(async () => {
       for (let i = 0; i < 60; i++) {
         if (document.querySelectorAll('.quiz .opt').length >= 6) return document.querySelectorAll('.quiz').length;
         await new Promise(r => setTimeout(r, 200));
       }
       return 0;
     })()`
  );
  if (!rendered) throw new Error('等了 12 秒，客观题没渲染出来');
  console.log(`✓ 页面上有 ${rendered} 道客观题`);

  // 第 1 道（单选）：故意选错，看界面判词。
  const wrongClick = await evaluate(
    cdp,
    `(async () => {
       const box = document.querySelector('.quiz[data-ordinal="1"]');
       const answer = Number(box.dataset.answer);
       const wrong = [...box.querySelectorAll('.opt')].find(b => Number(b.dataset.i) !== answer);
       const wrongKey = wrong.querySelector('.opt-key').textContent;
       wrong.click();
       await new Promise(r => setTimeout(r, 600));
       return {
         verdict: box.querySelector('.quiz-verdict').textContent.trim(),
         wrongKey,
         markedRight: box.querySelector('.opt.right')?.querySelector('.opt-key').textContent ?? null,
         allDisabled: [...box.querySelectorAll('.opt')].every(b => b.disabled),
         stored: document.querySelector('.quiz-verdict').textContent.includes('没存上'),
       };
     })()`
  );
  console.log('  第 1 道选错后：', JSON.stringify(wrongClick, null, 0));

  // 第 2 道（判断）：选对。
  const rightClick = await evaluate(
    cdp,
    `(async () => {
       const box = document.querySelector('.quiz[data-ordinal="2"]');
       const answer = Number(box.dataset.answer);
       [...box.querySelectorAll('.opt')].find(b => Number(b.dataset.i) === answer).click();
       await new Promise(r => setTimeout(r, 600));
       return { verdict: box.querySelector('.quiz-verdict').textContent.trim() };
     })()`
  );
  console.log('  第 2 道选对后：', JSON.stringify(rightClick));

  // 刷新一次：答过的那道应当仍然显示当时的结果（数据来自服务端，不是内存里的残留）。
  await cdp.send('Page.enable');
  await evaluate(cdp, 'location.reload()');
  await sleep(2500);
  const afterReload = await evaluate(
    cdp,
    `(async () => {
       for (let i = 0; i < 60; i++) {
         const box = document.querySelector('.quiz[data-ordinal="1"]');
         if (box && !box.querySelector('.quiz-verdict').hidden) {
           return { verdict: box.querySelector('.quiz-verdict').textContent.trim(),
                    replayable: [...box.querySelectorAll('.opt')].every((b) => !b.disabled),
                    retryHint: box.querySelector('.quiz-verdict').textContent.includes('再点一次') };
         }
         await new Promise(r => setTimeout(r, 200));
       }
       return { verdict: '(刷新后没有还原)', replayable: false, retryHint: false };
     })()`
  );
  console.log('  刷新后第 1 道：', JSON.stringify(afterReload));

  // 界面说的，和数据库里记的，必须是一回事。
  const wrong = await (await fetch(`${BASE}/api/quiz/wrong`)).json();
  console.log(`\n服务端错题本共 ${wrong.total} 条：`);
  for (const w of wrong.items) console.log(`  ${w.nodeId} #${w.ordinal} 选了 ${w.chosen}（正确 ${w.answer}）${w.q.slice(0, 24)}`);

  const expectStored = !wrongClick.verdict.includes('没存上');
  const ok =
    wrongClick.verdict.includes('答错了') &&
    wrongClick.markedRight !== null &&
    wrongClick.allDisabled &&
    rightClick.verdict.includes('答对了') &&
    afterReload.verdict.includes('答错了') &&
    afterReload.replayable &&
    afterReload.retryHint &&
    (!expectStored || wrong.items.some((w) => w.nodeId === NODE_ID && w.ordinal === 1));
  console.log(ok ? '\n✅ 点选 → 判对错 → 落库 → 刷新还原，整条链通' : '\n❌ 有一环没通，见上面');
  process.exitCode = ok ? 0 : 1;
} finally {
  try {
    cdp?.close();
  } catch {
    /* 关不掉就算了 */
  }
  edge.kill('SIGKILL');
}
