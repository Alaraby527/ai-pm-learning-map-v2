/**
 * 一个常驻的无头浏览器，按需取「执行完 JS 之后」的 DOM。
 *
 * 为什么不是每次跑一个 `--dump-dom` 进程：实测那样取到的常常是 Edge 自己的
 * 「新建标签页」或上一页的 DOM（title 对不上、链接 0 条），重试三次也还是它。
 * 每次新起进程 + 新 profile，启动期的竞态在脚本里没法控制；改成一次启动、
 * 一个 CDP 会话里反复 `Page.navigate`，就只剩「等页面画出来」这一件事。
 *
 * 用法：
 *   const browser = await openBrowser({ base: 'http://127.0.0.1:4317' });
 *   const html = await browser.dom('/wiki.html', { ready: /wiki\.html\?path=/ });
 *   await browser.close();
 * 没有可用浏览器时 openBrowser 返回 null，调用方据此跳过页面断言。
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BROWSERS = [
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  let seq = 0;
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  });
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  return { ready, send, close: () => ws.close() };
}

export async function openBrowser({ base, port = 9411, profileDir = '.run/edge-acceptance' } = {}) {
  const bin = BROWSERS.find((b) => existsSync(b));
  if (!bin) return null;

  const profile = join(process.cwd(), profileDir);
  mkdirSync(profile, { recursive: true });

  const child = spawn(
    bin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let target = null;
  for (let i = 0; i < 80 && !target; i += 1) {
    await sleep(150);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {
      /* 端口还没起来 */
    }
  }
  if (!target) {
    child.kill('SIGKILL');
    return null;
  }

  const cdp = connect(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const evaluate = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? '页面里抛错了');
    return r.result.value;
  };

  /**
   * 打开一页并等到 `ready` 匹配为止。ready 是**画面出来没有**的判据：
   * 页面都是拉完数据再渲染的，只等 `readyState === 'complete'` 拿到的是空壳。
   * 等不到就返回当时的 DOM，让断言自己去红 —— 不要把超时吞成「通过」。
   */
  async function dom(path, { ready = /<\/html>/, timeoutMs = 20000 } = {}) {
    const url = path.startsWith('http') ? path : base + path;
    await cdp.send('Page.navigate', { url });
    const deadline = Date.now() + timeoutMs;
    let html = '';
    while (Date.now() < deadline) {
      await sleep(120);
      try {
        html = await evaluate('document.documentElement.outerHTML');
      } catch {
        continue; // 导航中执行上下文被换掉，下一轮再取
      }
      if (html && ready.test(html)) return html;
    }
    return html;
  }

  return {
    dom,
    evaluate,
    close: () => {
      try {
        cdp.close();
      } catch {
        /* 已经关了 */
      }
      child.kill('SIGKILL');
    },
  };
}
