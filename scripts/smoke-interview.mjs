/**
 * 冒烟：真的用浏览器点一遍真题倒推页。
 *
 * `--dump-dom` 只能证明「条目画出来了」，证不了三件事：
 *   1. 点一下真的展开、再点一下真的收起（渲染函数与点击处理是两条路）；
 *   2. 展开出来的原题条数 == 那一行的「N 道」（数字与清单会不会对不上）；
 *   3. 换筛选后，名次**不跟着跳**（筛掉前几名后，第 4 名还是第 4 名）。
 *
 * 零依赖：Node 22 自带 fetch 与 WebSocket。不进 `node --test`（要跑着的服务 + 本机 Edge）。
 * 跑法：
 *
 *     node apps/api/server.mjs &          # 或已经在跑
 *     node scripts/smoke-interview.mjs
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const PORT = 9337;
const BASE = 'http://127.0.0.1:4317';

const edge = spawn(
  EDGE,
  [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + process.cwd() + '/.run/edge-interview',
    `${BASE}/interview.html`,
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
  // 以接口为准，不信页面上写的数字：两边对不上正是要抓的东西。
  const api = await (await fetch(`${BASE}/api/interview`)).json();
  const total = api.nodes.length;
  const unlearned = api.nodes.filter((n) => n.status !== 'done').length;
  console.log(`接口：${total} 个知识点，其中 ${unlearned} 个没学完\n`);

  let target = null;
  for (let i = 0; i < 40 && !target; i += 1) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && t.url.includes('interview.html'));
    } catch {
      /* 端口还没起来，继续等 */
    }
  }
  if (!target) throw new Error('等不到浏览器打开真题倒推页');

  cdp = connect(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Runtime.enable');

  const rendered = await evaluate(
    cdp,
    `(async () => {
       for (let i = 0; i < 60; i++) {
         if (document.querySelectorAll('.iv-item').length > 0) return document.querySelectorAll('.iv-item').length;
         await new Promise(r => setTimeout(r, 200));
       }
       return 0;
     })()`
  );
  check('① 条目数 == 接口返回的节点数', rendered === total, { dom: rendered, api: total });
  if (!rendered) throw new Error('等了 12 秒，条目没渲染出来');

  // ② 展开：点第一行，原题条数必须等于那一行写的「N 道」。
  // 标题是链接、展开是按钮 —— 链接不能套在 button 里，所以这两件事必须是两个元素。
  const opened = await evaluate(
    cdp,
    `(() => {
       const first = document.querySelector('.iv-item');
       const titleEl = first.querySelector('.iv-title');
       const btn = first.querySelector('.iv-toggle');
       btn.click();
       const after = document.querySelector('.iv-item');
       return {
         expanded: after.querySelector('.iv-toggle').getAttribute('aria-expanded'),
         countText: after.querySelector('.iv-count').textContent.trim(),
         docs: after.querySelectorAll('.iv-doc').length,
         firstHref: after.querySelector('.iv-doc a')?.getAttribute('href') ?? null,
         title: titleEl.textContent.trim(),
         titleTag: titleEl.tagName,
         titleHref: titleEl.getAttribute('href'),
         nested: Boolean(first.querySelector('button a, a button')),
         meta: after.querySelector('.iv-meta').textContent.trim(),
       };
     })()`
  );
  check('② 标题能点去学（是链接，不是死文字）', opened.titleTag === 'A' && String(opened.titleHref).startsWith('/node.html?id='), opened.titleHref);
  check('② 链接没有套在按钮里（嵌套交互元素是无效 HTML）', opened.nested === false, '');
  check('② 行上写了时长，不是「undefined 分钟」', /\d+ 分钟/.test(opened.meta), opened.meta);
  check('② 点一下真的展开', opened.expanded === 'true' && opened.docs > 0, { title: opened.title, docs: opened.docs });
  check('② 展开出的原题条数 == 那一行写的「N 道」',
    opened.docs === Number(opened.countText.replace(/[^\d]/g, '')),
    { docs: opened.docs, countText: opened.countText });
  check('② 原题链到站内知识库，不是外链', String(opened.firstHref ?? '').startsWith('/wiki.html?path='), opened.firstHref);

  // ③ 再点一下收起。
  const closed = await evaluate(
    cdp,
    `(() => {
       const btn = document.querySelector('.iv-item .iv-toggle');
       btn.click();
       const after = document.querySelector('.iv-item');
       return {
         expanded: after.querySelector('.iv-toggle').getAttribute('aria-expanded'),
         docs: after.querySelectorAll('.iv-doc').length,
         label: after.querySelector('.iv-toggle').textContent.trim(),
       };
     })()`
  );
  check('③ 再点一下收起', closed.expanded === 'false' && closed.docs === 0, closed);
  check('③ 按钮文字跟着变（看原题 / 收起）', closed.label === '看原题', closed.label);

  // ④ 筛选：切到「只看还没学的」，条数与接口对得上，且**名次不跳**。
  const filtered = await evaluate(
    cdp,
    `(() => {
       document.querySelector('[data-filter="unlearned"]').click();
       const items = [...document.querySelectorAll('.iv-item')];
       return {
         count: items.length,
         pressed: document.querySelector('[data-filter="unlearned"]').getAttribute('aria-pressed'),
         ranks: items.slice(0, 3).map(el => Number(el.querySelector('.iv-rank').textContent.trim())),
         firstTitle: items[0]?.querySelector('.iv-title')?.textContent.trim() ?? null,
       };
     })()`
  );
  check('④ 换筛选后条数 == 接口里没学完的节点数', filtered.count === unlearned, { dom: filtered.count, api: unlearned });
  check('④ 按钮状态跟着变', filtered.pressed === 'true', filtered.pressed);

  // 名次取的是「全部」里的位次，所以筛选后第一名的名次可能不是 1 —— 那正是对的。
  const expectedFirstRank = api.nodes.findIndex((n) => n.title === filtered.firstTitle) + 1;
  check('④ 筛选后名次不跳（还是它在全量里的位次）', filtered.ranks[0] === expectedFirstRank,
    { dom: filtered.ranks[0], 全量位次: expectedFirstRank, title: filtered.firstTitle });

  // ⑤ 切回全部，条数恢复。
  const back = await evaluate(
    cdp,
    `(() => {
       document.querySelector('[data-filter="all"]').click();
       return document.querySelectorAll('.iv-item').length;
     })()`
  );
  check('⑤ 切回「全部知识点」条数恢复', back === total, { dom: back, api: total });

  // ⑥ 提示条不是错误态（数据自相矛盾时这里会是 .note.warn）。
  const note = await evaluate(cdp, `(() => ({ cls: document.querySelector('#iv-note').className, text: document.querySelector('#iv-note').textContent.trim() }))()`);
  check('⑥ 提示条正常（不是 warn）', !String(note.cls).includes('warn'), note.text.slice(0, 60));
  const sum = api.nodes.reduce((a, n) => a + n.hitCount, 0) + (api.meta ?? []).reduce((a, m) => a + m.hitCount, 0);
  check('⑥ 提示条把「N 道加起来」的总数说清了', note.text.includes(String(sum)), { 应含: sum, 实为: note.text.match(/加起来是 (\d+)/)?.[1] });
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
