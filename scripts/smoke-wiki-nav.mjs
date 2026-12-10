/**
 * 冒烟：真的用浏览器点一次左栏目录。
 *
 * 为什么非要开浏览器：`--dump-dom` 能证明目录**画出来了**，证不了「点一篇会换成那一篇，
 * 而且整页没有重新加载」。后者恰恰是这次改动的全部意义 —— 整页刷新会丢掉左栏滚动位置，
 * 215 篇的目录每翻一篇就要重找一遍，那还不如没有导航。
 *
 * 判「没整页刷新」靠一个页面内变量：刷新会把它抹掉，jsdom 之类也伪造不出来。
 *
 * 零依赖（Node 22 自带 fetch 与 WebSocket 说 CDP）。**不进 `node --test`**：
 * 它要一个已经跑着的服务（4317）和本机 Edge。跑法：
 *
 *     node apps/api/server.mjs &        # 或已经在跑
 *     node scripts/smoke-wiki-nav.mjs
 *
 * 只读，不写数据库。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const PORT = 9334;
const BASE = 'http://127.0.0.1:4317';

const edge = spawn(
  EDGE,
  [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    '--window-size=1400,1000',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + process.cwd() + '/.run/edge-wiki-cdp',
    `${BASE}/wiki.html`,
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

const fails = [];
function check(name, ok, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) fails.push(name);
}

let cdp;
try {
  let target = null;
  for (let i = 0; i < 40 && !target; i += 1) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && t.url.includes('wiki.html'));
    } catch {
      /* 端口还没起来，继续等 */
    }
  }
  if (!target) throw new Error('等不到浏览器打开知识库页');

  cdp = connect(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Runtime.enable');

  // 1) 左栏目录画出来了，而且收录了多少篇一目了然
  const nav = await evaluate(
    cdp,
    `(async () => {
       for (let i = 0; i < 60; i++) {
         if (document.querySelectorAll('.nv-doc').length > 0) break;
         await new Promise(r => setTimeout(r, 200));
       }
       return {
         docs: document.querySelectorAll('.nv-doc').length,
         secs: document.querySelectorAll('.nv-sec').length,
         dirs: document.querySelectorAll('.nv-dir').length,
         total: document.getElementById('wiki-nav-total').textContent,
         // 判「slug 漏出来了」看连字符：这个仓库的目录名全带连字符（ai-product-operations、
         // model-evaluation…），而合法的英文名（AIGC、Vibe Coding）不带。再数一遍中文名，
         // 确保真的是翻译过而不是整棵树压根没渲染出中文。
         hyphenated: [...document.querySelectorAll('.nv-sec-head > span:nth-child(2), .nv-dir-head > span:nth-child(2)')]
           .map((s) => s.textContent).filter((t) => t.includes('-')),
         chinese: [...document.querySelectorAll('.nv-sec-head > span:nth-child(2), .nv-dir-head > span:nth-child(2)')]
           .filter((s) => /[\\u4e00-\\u9fa5]/.test(s.textContent)).length,
       };
     })()`
  );
  check('左栏渲染出全部篇目', nav.docs > 200, `${nav.secs} 个分区 / ${nav.dirs} 个子目录 / ${nav.docs} 篇`);
  check('目录名都翻译过了，没有裸露的 slug', nav.hyphenated.length === 0, `含连字符的名字 ${nav.hyphenated.length} 个；${nav.chinese} 个名字是中文`);

  // 2) 挑一篇「藏在收起目录里」的，点它 —— 顺便验「打开正文会自动展开它所在的目录」
  const clicked = await evaluate(
    cdp,
    `(async () => {
       // 留个记号：整页一旦刷新，这个变量就没了
       window.__noReload = 'alive';
       const link = [...document.querySelectorAll('.nv-doc')].find(a => {
         const d = a.closest('details.nv-dir');
         return d && !d.hasAttribute('open');
       });
       const dir = link.closest('details.nv-dir');
       const wasClosed = !dir.hasAttribute('open');
       link.click();
       for (let i = 0; i < 60; i++) {
         if (document.getElementById('doc-body')) break;
         await new Promise(r => setTimeout(r, 200));
       }
       const cur = document.querySelector('.nv-doc[aria-current="page"]');
       return {
         href: link.getAttribute('href'),
         wasClosed,
         // 必须重新查一次：renderNav 会整棵重画，点之前那个 details 节点已经不在文档里了，
         // 拿旧引用去问 hasAttribute('open') 永远问不出结果。
         dirOpenNow: !!cur?.closest('details.nv-dir')?.hasAttribute('open'),
         marker: window.__noReload ?? '(变量没了)',
         path: new URL(location.href).searchParams.get('path'),
         hasBody: !!document.getElementById('doc-body'),
         bodyChars: document.getElementById('doc-body')?.textContent.trim().length ?? 0,
         current: cur?.getAttribute('href') ?? null,
         title: document.title,
         pagerNext: document.querySelector('.wiki-pager .next')?.getAttribute('href') ?? null,
       };
     })()`
  );
  const wantHref = '/wiki.html?path=' + encodeURIComponent(clicked.path ?? '');
  check('点目录能读到正文', clicked.hasBody && clicked.bodyChars > 200, `${clicked.bodyChars} 字`);
  check('整页没有重新加载', clicked.marker === 'alive', `记号 = ${clicked.marker}`);
  check('地址栏记住了这一篇', !!clicked.path && clicked.path.includes('/'), clicked.path ?? '(空)');
  check('当前篇在目录里高亮', clicked.current === wantHref, clicked.current ?? '(没高亮)');
  check('自动展开了它所在的收起目录', clicked.wasClosed && clicked.dirOpenNow);
  check('正文标题成了页面标题', clicked.title.includes('知识库'), clicked.title);

  // 3) 下一篇：顺序必须跟目录一致，不能是另一套顺序
  const next = await evaluate(
    cdp,
    `(async () => {
       const a = document.querySelector('.wiki-pager .next');
       if (!a) return { skipped: true };
       a.click();
       for (let i = 0; i < 60; i++) {
         await new Promise(r => setTimeout(r, 200));
         if (new URL(location.href).searchParams.get('path') !== ${JSON.stringify(clicked.path)}) break;
       }
       return {
         href: a.getAttribute('href'),
         path: new URL(location.href).searchParams.get('path'),
         marker: window.__noReload ?? '(变量没了)',
         current: document.querySelector('.nv-doc[aria-current="page"]')?.getAttribute('href') ?? null,
       };
     })()`
  );
  check('「下一篇」翻到了目录里的下一格', !next.skipped && next.href === '/wiki.html?path=' + encodeURIComponent(next.path ?? ''), `${clicked.path} → ${next.path}`);
  check('翻页也没有整页刷新', next.marker === 'alive');
  check('高亮跟着翻到新的一篇', next.current === next.href, next.current ?? '(没高亮)');

  // 4) 浏览器后退键要能用（pushState 而不是 replaceState）
  const back = await evaluate(
    cdp,
    `(async () => {
       history.back();
       for (let i = 0; i < 60; i++) {
         await new Promise(r => setTimeout(r, 200));
         if (new URL(location.href).searchParams.get('path') === ${JSON.stringify(clicked.path)}) break;
       }
       return { path: new URL(location.href).searchParams.get('path'), marker: window.__noReload ?? '(变量没了)' };
     })()`
  );
  check('浏览器后退能回到上一篇', back.path === clicked.path, back.path ?? '(空)');
  check('后退同样没有整页刷新', back.marker === 'alive');

  // 5) 栏内过滤：只收窄目录，不动正文
  const filtered = await evaluate(
    cdp,
    `(async () => {
       const box = document.getElementById('wiki-nav-filter');
       box.value = '面试';
       box.dispatchEvent(new Event('input', { bubbles: true }));
       await new Promise(r => setTimeout(r, 300));
       const before = document.querySelectorAll('.nv-doc').length;
       box.value = 'zzzz-没有这种篇目';
       box.dispatchEvent(new Event('input', { bubbles: true }));
       await new Promise(r => setTimeout(r, 300));
       const none = {
         empty: !!document.querySelector('.nv-empty'),
         hint: document.getElementById('wiki-nav-hint').textContent.trim(),
       };
       box.value = '';
       box.dispatchEvent(new Event('input', { bubbles: true }));
       await new Promise(r => setTimeout(r, 300));
       return { before, none, restored: document.querySelectorAll('.nv-doc').length, marker: window.__noReload ?? '(变量没了)' };
     })()`
  );
  check('栏内过滤收窄了目录', filtered.before > 0 && filtered.before < nav.docs, `「面试」命中 ${filtered.before} 篇 / 共 ${nav.docs} 篇`);
  check('过滤不到时给的是空态不是空白', filtered.none.empty, filtered.none.hint);
  check('清空过滤后目录复原', filtered.restored === nav.docs, `${filtered.restored} 篇`);
  check('过滤不碰正文（也没刷新）', filtered.marker === 'alive');

  // 5.5) 本文大纲（右栏）：左栏管「215 篇之间怎么走」，右栏管「这一篇之内怎么走」
  //     挑用户点名的那篇（11 个标题、两层），大纲不出来或层级算错都会在这里现形
  const toc = await evaluate(
    cdp,
    `(async () => {
       window.__noReload = 'alive';
       history.pushState(null, '', '/wiki.html?path=03-case-studies/chatbot-assistant/doubao.md');
       dispatchEvent(new PopStateEvent('popstate'));
       for (let i = 0; i < 60; i++) {
         if (document.querySelectorAll('.toc-link').length) break;
         await new Promise(r => setTimeout(r, 200));
       }
       const links = [...document.querySelectorAll('.toc-link')];
       const heads = [...document.querySelectorAll('#doc-body h2, #doc-body h3, #doc-body h4')];
       return {
         hidden: document.getElementById('wiki-toc').hidden,
         n: links.length,
         counter: document.getElementById('wiki-toc-n').textContent,
         texts: links.map(a => a.textContent.trim()),
         depths: links.map(a => (a.className.match(/toc-lv-(\\d)/) || [null, '0'])[1]),
         ids: links.map(a => a.dataset.toc),
         hrefs: links.map(a => a.getAttribute('href')),
         headIds: heads.map(h => h.id),
         docTitle: heads[0]?.textContent.trim() ?? '',
         cols: getComputedStyle(document.getElementById('wiki-main')).gridTemplateColumns,
         marker: window.__noReload ?? '(变量没了)',
       };
     })()`
  );
  check('正文右边出现本文大纲', !toc.hidden && toc.n >= 8, `${toc.n} 个小节，计数显示 ${toc.counter}`);
  check('大纲条数与大标题一一对应', toc.ids.every((id) => toc.headIds.includes(id)), `标题 id：${toc.headIds.filter(Boolean).length} 个`);
  check('每个大纲条目都指向文中真实存在的标题', toc.hrefs.every((h, i) => h === `#${toc.ids[i]}`) && toc.ids.every((id) => toc.headIds.includes(id)));
  check('文章标题本身没有被重复列进大纲', toc.docTitle !== '' && !toc.texts.includes(toc.docTitle), `文章标题「${toc.docTitle}」`);
  check('两层标题都按层级缩进了', toc.depths.includes('0') && toc.depths.includes('1'), `各层个数 ${JSON.stringify(toc.depths.reduce((m, d) => (m[d] = (m[d] ?? 0) + 1, m), {}))}`);
  check('有大纲时正文让出第三栏', toc.cols.split(' ').length === 3, `栏宽 ${toc.cols}`);
  check('渲染大纲没有整页刷新', toc.marker === 'alive');

  // 5.6) 点大纲：跳到那一节、地址栏记下锚点、高亮跟着走
  const tocClick = await evaluate(
    cdp,
    `(async () => {
       const a = document.querySelectorAll('.toc-link')[7];
       const want = a.dataset.toc;
       const before = location.hash;
       a.click();
       await new Promise(r => setTimeout(r, 800));
       const el = document.getElementById(location.hash.slice(1));
       return {
         want, before, after: location.hash,
         top: el ? Math.round(el.getBoundingClientRect().top) : null,
         scrollY: Math.round(window.scrollY),
         current: document.querySelector('.toc-link[aria-current="true"]')?.dataset.toc ?? null,
         marker: window.__noReload ?? '(变量没了)',
       };
     })()`
  );
  check('点大纲跳到那一节，锚点写进地址栏', tocClick.after === `#${tocClick.want}`, `${tocClick.before || '(空)'} → ${tocClick.after}`);
  check('跳到的标题停在表头下面，没被压住', tocClick.top !== null && tocClick.top > 40 && tocClick.top < 140, `距顶部 ${tocClick.top}px`);
  check('跳转后当前小节高亮跟过去了', tocClick.current === tocClick.want, `高亮在 ${tocClick.current}`);
  check('点大纲也没有整页刷新', tocClick.marker === 'alive');

  const tocSpy = await evaluate(
    cdp,
    `(async () => {
       window.scrollTo(0, 0);
       await new Promise(r => setTimeout(r, 700));
       return {
         current: document.querySelector('.toc-link[aria-current="true"]')?.dataset.toc ?? null,
         first: document.querySelector('.toc-link')?.dataset.toc ?? null,
       };
     })()`
  );
  check('滚回顶部，高亮回到第一条', tocSpy.current === tocSpy.first && tocSpy.first !== null, `高亮在 ${tocSpy.current}`);

  // 5.7) 标题太少的篇目：不许硬凑一栏，也不许留一栏空白
  const tocGone = await evaluate(
    cdp,
    `(async () => {
       history.pushState(null, '', '/wiki.html?path=00-roadmap/README.md');
       dispatchEvent(new PopStateEvent('popstate'));
       await new Promise(r => setTimeout(r, 1800));
       const main = document.getElementById('wiki-main');
       return {
         hidden: document.getElementById('wiki-toc').hidden,
         links: document.querySelectorAll('.toc-link').length,
         hasClass: main.classList.contains('has-toc'),
         cols: getComputedStyle(main).gridTemplateColumns,
         marker: window.__noReload ?? '(变量没了)',
       };
     })()`
  );
  check('标题少的篇目不硬凑大纲', tocGone.hidden && tocGone.links === 0 && !tocGone.hasClass);
  check('没有大纲时正文吃满两栏，不留空白', tocGone.cols.split(' ').length === 2, `栏宽 ${tocGone.cols}`);
  check('切换篇目时大纲收掉也没有整页刷新', tocGone.marker === 'alive');

  // 6) 窄屏：左栏收成抽屉，点「目录」拉出来，选完一篇自动收起
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 520, height: 900, deviceScaleFactor: 2, mobile: true });
  const drawer = await evaluate(
    cdp,
    `(async () => {
       await new Promise(r => setTimeout(r, 300));
       const nav = document.getElementById('wiki-nav');
       const closed = getComputedStyle(nav).display;
       document.getElementById('wiki-nav-toggle').click();
       await new Promise(r => setTimeout(r, 100));
       const opened = getComputedStyle(nav).display;
       document.querySelector('.nv-doc').click();
       await new Promise(r => setTimeout(r, 600));
       return { closed, opened, after: nav.dataset.open, marker: window.__noReload ?? '(变量没了)' };
     })()`
  );
  check('窄屏默认收起左栏', drawer.closed === 'none', `display: ${drawer.closed}`);
  check('点「目录」能拉出抽屉', drawer.opened !== 'none', `display: ${drawer.opened}`);
  check('选完一篇抽屉自动收起', drawer.after === 'false', `data-open=${drawer.after}`);
  check('窄屏这一串操作也没有整页刷新', drawer.marker === 'alive');

  console.log(fails.length ? `\n❌ 有 ${fails.length} 项没通过：${fails.join('；')}` : '\n✅ 左栏目录 + 右栏本文大纲：点开、高亮、翻页、后退、过滤、跳小节、窄屏抽屉，全部走通且不刷页');
  process.exitCode = fails.length ? 1 : 0;
} finally {
  try {
    cdp?.close();
  } catch {
    /* 关不掉就算了 */
  }
  edge.kill('SIGKILL');
}
