/**
 * 知识库页：把 archlizheng/AIPM-Wiki 的中文原文搬进站内直接读。
 *
 * 这一页的底线（AGENTS.md「外部知识库原文的许可」）：
 * 正文在这里读完，但署名、许可、原文链接必须显眼 ——
 * 用户原话是「不要做成资源整合站，但原链接还是要有的」。
 * 所以外链只出现在正文顶上的署名条，正文里不出现任何「去看原文」的指路。
 *
 * 地址栏是唯一状态源：?path= 读一篇，?q= / ?section= 过滤列表。
 *
 * 2026-12-10 加左侧目录树（用户原话：「没有飞书文档那种导航栏，非常非常不方便」）。
 * 三条设计约束：
 * 1. 目录树**在服务端算**（GET /api/wiki/tree），前端不按列表自己拼 —— 拼出来的树
 *    在列表被截断时会静默少篇目，页面看着完全正常，只有数数才发现。
 * 2. 点目录里的篇目**不整页刷新**，只换正文。否则每翻一篇，左栏滚动位置都会归零，
 *    215 篇的目录每次都要重新找一遍，比没有导航还烦。
 * 3. 刷新/分享仍然靠地址栏：客户端跳转走 pushState，浏览器前进后退能用。
 */
import { wikiSectionLabel } from '/contracts.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SOURCE_REPO = 'archlizheng/AIPM-Wiki';
const LICENSE = 'CC BY-NC-SA 4.0';

const $ = (sel) => document.querySelector(sel);
const sectionLabel = wikiSectionLabel;
const sectionShort = sectionLabel;

/** 列表接口一次最多 500 条，全库 215 篇，所以一次拿全，前端再过滤，计数才是真的。 */
const LIST_LIMIT = 400;

/** 页内状态。树只取一次；展平后的顺序用来算「上一篇 / 下一篇」。 */
const state = {
  tree: null,
  flat: [],
  path: '',
};

/** 目录的展开状态。只记「用户改过的」，没改过的走默认值。 */
const openOverrides = new Map();
const isOpen = (key, fallback) => (openOverrides.has(key) ? openOverrides.get(key) : fallback);

async function fetchJSON(url) {
  const res = await fetch(url);
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) throw new Error(body?.error ?? `接口返回 HTTP ${res.status}`);
  return body;
}

const params = () => new URLSearchParams(location.search);

/** 改条件时只换地址栏，不刷新页面；分享出去的链接就是当前看到的东西。 */
function applyState({ q, section, path, push = false }) {
  const next = new URLSearchParams();
  if (path) next.set('path', path);
  if (q) next.set('q', q);
  if (section) next.set('section', section);
  const qs = next.toString();
  const url = qs ? `/wiki.html?${qs}` : '/wiki.html';
  if (push) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
}

/* ------------------------------- 左侧目录树 ------------------------------- */

function setNavHint(text, isErr = false) {
  const el = $('#wiki-nav-hint');
  // 用 innerHTML：提示里的数字要加粗（.wiki-nav-hint b）。动态部分调用方已经 esc 过。
  el.innerHTML = text;
  el.classList.toggle('err', isErr);
}

/** 当前这篇在树的哪一格；没在读某一篇时返回空。 */
function currentSlot() {
  if (!state.path) return { section: '', dir: '' };
  const parts = String(state.path).replace(/^docs\//, '').split('/');
  return { section: parts[0], dir: parts.slice(1, -1).join('/') };
}

/** 把一篇原文所在的分区与目录标成「展开」—— 不然打开一篇正文，左栏却是收着的。 */
function openAncestors(pathName) {
  const parts = String(pathName).replace(/^docs\//, '').split('/');
  openOverrides.set(`sec:${parts[0]}`, true);
  openOverrides.set(`dir:${parts[0]}/${parts.slice(1, -1).join('/')}`, true);
}

/** 按关键词收窄树。命中分区名 → 整个分区留下；命中目录名 → 整个目录留下；否则只看标题。 */
function filterTree(tree, needle) {
  if (!needle) return tree;
  const hit = (s) => String(s).toLowerCase().includes(needle);
  const sections = [];
  for (const s of tree.sections) {
    const wholeSec = hit(s.label) || hit(s.section);
    const dirs = [];
    for (const d of s.dirs) {
      const wholeDir = wholeSec || hit(d.label) || hit(d.dir);
      const docs = wholeDir ? d.docs : d.docs.filter((x) => hit(x.title));
      if (docs.length) dirs.push({ ...d, docs, count: docs.length });
    }
    if (dirs.length) sections.push({ ...s, dirs, count: dirs.reduce((n, d) => n + d.docs.length, 0) });
  }
  return { total: sections.reduce((n, s) => n + s.count, 0), sections };
}

function nvDoc(doc) {
  const current = doc.path === state.path;
  return `<a class="nv-doc" href="/wiki.html?path=${encodeURIComponent(doc.path)}"${
    current ? ' aria-current="page"' : ''
  } title="${esc(doc.title)}">${esc(doc.title)}</a>`;
}

function nvDir(sec, d, docs, filtering) {
  const key = `dir:${sec.section}/${d.dir}`;
  // 打开一篇正文时，它所在的目录要自己展开；筛选时全部展开，不然命中的篇目还藏在收起的目录里
  const open = filtering ? true : isOpen(key, d.dir === currentSlot().dir && sec.section === currentSlot().section);
  return `<details class="nv-dir" data-key="${esc(key)}"${open ? ' open' : ''}>
    <summary class="nv-dir-head"><span class="nv-caret" aria-hidden="true">▶</span><span>${esc(d.label)}</span><span class="nv-n">${docs.length}</span></summary>
    <div class="nv-docs">${docs.map(nvDoc).join('')}</div>
  </details>`;
}

function nvSection(sec, filtering) {
  const key = `sec:${sec.section}`;
  const open = filtering ? true : isOpen(key, true);
  // 一个分区里只有「散篇」一组时，不画目录这一层 —— 多一层缩进却没有多一分信息
  const onlyRoot = sec.dirs.length === 1 && sec.dirs[0].dir === '';
  const body = onlyRoot
    ? `<div class="nv-docs">${sec.dirs[0].docs.map(nvDoc).join('')}</div>`
    : sec.dirs.map((d) => nvDir(sec, d, d.docs, filtering)).join('');
  return `<details class="nv-sec" data-key="${esc(key)}"${open ? ' open' : ''}>
    <summary class="nv-sec-head"><span class="nv-caret" aria-hidden="true">▶</span><span>${esc(sec.label)}</span><span class="nv-n">${sec.count}</span></summary>
    <div class="nv-sec-body">${body}</div>
  </details>`;
}

function renderNav() {
  if (!state.tree) return;
  const needle = ($('#wiki-nav-filter').value ?? '').trim().toLowerCase();
  const view = filterTree(state.tree, needle);

  if (!view.sections.length) {
    $('#wiki-nav-tree').innerHTML = `<p class="nv-empty">没有和「${esc(needle)}」有关的篇目。</p>`;
    setNavHint(`全库 ${state.tree.total} 篇，没有命中`);
    return;
  }

  $('#wiki-nav-tree').innerHTML = view.sections.map((s) => nvSection(s, !!needle)).join('');
  setNavHint(
    needle
      ? `找到 <b>${view.total}</b> 篇（全库 ${state.tree.total} 篇）`
      : `${state.tree.sections.length} 个分区 · 共 <b>${state.tree.total}</b> 篇`
  );
}

/**
 * 把当前这一篇滚进左栏视野。
 * 用 getBoundingClientRect 自己算偏移，而不是 element.scrollIntoView：后者会顺带把整页也滚一下，
 * 读正文读到一半时左栏一动，整页跟着跳，很烦。
 * onlyIfOutside：点的是左栏里本来就看得见的那一篇时，不要挪动左栏。
 */
function scrollNavToCurrent({ onlyIfOutside = false } = {}) {
  const el = $('#wiki-nav-tree').querySelector('[aria-current="page"]');
  const box = $('#wiki-nav');
  if (!el || !box || !box.clientHeight) return;
  const r = el.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  if (onlyIfOutside && r.top >= b.top && r.bottom <= b.bottom) return;
  box.scrollTop += r.top - b.top - box.clientHeight / 2 + r.height / 2;
}

/** 展平成一条顺序线：上一篇 / 下一篇就是这条线上的前后一格。 */
function flatten(tree) {
  return tree.sections.flatMap((s) =>
    s.dirs.flatMap((d) => d.docs.map((x) => ({ ...x, section: s.section, sectionLabel: s.label, dirLabel: d.label })))
  );
}

function bindNav() {
  $('#wiki-nav-filter').addEventListener('input', renderNav);

  // toggle 事件不冒泡，只能在容器上以捕获方式接
  $('#wiki-nav-tree').addEventListener(
    'toggle',
    (e) => {
      const el = e.target;
      if (!el?.dataset?.key) return;
      openOverrides.set(el.dataset.key, el.open);
    },
    true
  );

  $('#wiki-nav-toggle').addEventListener('click', () => {
    const nav = $('#wiki-nav');
    const open = nav.dataset.open !== 'true';
    nav.dataset.open = String(open);
    $('#wiki-nav-toggle').setAttribute('aria-expanded', String(open));
  });
}

/**
 * 页面内跳转：换成 pushState，让浏览器前进后退能用，也**不整页刷新**。
 * 整页刷新会丢掉左栏的滚动位置 —— 215 篇的目录每次都要重新找一遍。
 */
function go(href, { push = false } = {}) {
  const url = new URL(href, location.origin);
  const next = `${url.pathname}${url.search}`;
  // 窄屏的抽屉：选完一篇就收起来，否则正文被它挡着
  const nav = $('#wiki-nav');
  if (nav.dataset.open === 'true') {
    nav.dataset.open = 'false';
    $('#wiki-nav-toggle').setAttribute('aria-expanded', 'false');
  }
  if (`${location.pathname}${location.search}` === next) return;
  if (push) history.pushState(null, '', next);
  else history.replaceState(null, '', next);
  run().catch(renderError);
}

function bindLinks() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="/wiki.html"]');
    if (!a || e.defaultPrevented) return;
    // 中键、新标签、带修饰键的点击走浏览器默认行为，不要抢
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(a.getAttribute('href'), { push: true });
  });
  window.addEventListener('popstate', () => run().catch(renderError));
}

/* ------------------------------- 搜索栏与分区 ------------------------------- */

function renderSections(sections, active, total) {
  const all = `<button class="wiki-chip" data-section="" aria-pressed="${!active}">全部 <b>${total}</b></button>`;
  const rest = sections
    .map(
      (s) =>
        `<button class="wiki-chip" data-section="${esc(s.section)}" aria-pressed="${s.section === active}">${esc(
          sectionShort(s.section)
        )} <b>${s.count}</b></button>`
    )
    .join('');
  $('#wiki-sections').innerHTML = all + rest;
}

function setCount(text, isErr = false) {
  const el = $('#wiki-count');
  el.innerHTML = text;
  el.classList.toggle('err', isErr);
}

/* ---------------------------------- 列表 ---------------------------------- */

function listItem(it) {
  const snippet = it.snippet ? `<p class="wiki-snippet">${esc(it.snippet.slice(0, 140))}…</p>` : '';
  return `<li class="wiki-item">
    <a class="wiki-item-link" href="/wiki.html?path=${encodeURIComponent(it.path)}">
      <span class="wiki-item-head">
        <span class="wiki-item-title">${esc(it.title)}</span>
        <span class="badge badge-soft">${esc(sectionShort(it.section))}</span>
      </span>
      <span class="wiki-item-meta">${esc(it.chars)} 字</span>
    </a>
    ${snippet}
  </li>`;
}

function renderList({ q, section, items }) {
  const active = section ? items.filter((i) => i.section === section) : items;

  if (!active.length) {
    const why = q ? `没有和「${q}」匹配的原文` : section ? '这个分区下暂时没有原文' : '目录是空的';
    setCount(q ? `「${esc(q)}」没有命中` : '没有可显示的原文');
    return emptyBlock(
      `${why}。`,
      q ? '换个关键词试试，比如「评测」「Agent」「用户访谈」。' : '换一个分区，或者点「全部」看看。'
    );
  }
  return `<ul class="wiki-list">${active.map(listItem).join('')}</ul>`;
}

function emptyBlock(title, hint) {
  return `<div class="empty"><p class="wiki-empty-title">${esc(title)}</p><p class="mt-1">${esc(hint)}</p></div>`;
}

/* ---------------------------------- 正文 ---------------------------------- */

/** 署名条：全站唯一允许放外链的地方，来源 / 许可 / 原文链接一个都不能少。 */
function creditBar(doc) {
  return `<div class="wiki-credit">
    <span class="wiki-credit-src">来源 <b>${esc(SOURCE_REPO)}</b></span>
    <span class="wiki-credit-sep" aria-hidden="true">·</span>
    <span>许可 <b>${esc(doc.license || LICENSE)}</b></span>
    <span class="wiki-credit-sep" aria-hidden="true">·</span>
    <a class="wiki-credit-link" href="${esc(doc.sourceUrl)}" target="_blank" rel="noopener noreferrer">看原文</a>
    <span class="wiki-credit-note">正文已在站内排好，点开只是为了核对出处与最新版本。</span>
  </div>`;
}

function nodeLinks(nodes) {
  if (!nodes?.length) {
    return emptyBlock('这篇没有明确对应的学习节点', '它属于知识库的通读材料，可以直接读完，不一定挂在某个节点上。');
  }
  return `<ul class="wiki-nodes">${nodes
    .map(
      (n) =>
        `<li><a class="wiki-node-link" href="/node.html?id=${encodeURIComponent(n.id)}">${esc(n.title)}</a></li>`
    )
    .join('')}</ul>`;
}

/**
 * 上一篇 / 下一篇：按左栏目录的同一顺序走。
 * 顺序与目录一致很重要 —— 导航里看到的邻居就是翻页翻到的邻居，两套顺序等于没有顺序。
 */
function pager(pathName) {
  const i = state.flat.findIndex((d) => d.path === pathName);
  if (i === -1) return '';
  const prev = state.flat[i - 1];
  const next = state.flat[i + 1];
  const cell = (doc, cls, label) =>
    doc
      ? `<a class="${cls}" href="/wiki.html?path=${encodeURIComponent(doc.path)}"><span class="k">${label} · ${esc(
          doc.sectionLabel
        )} / ${esc(doc.dirLabel)}</span><span class="t">${esc(doc.title)}</span></a>`
      : '<span class="off" aria-hidden="true"></span>';
  return `<nav class="wiki-pager" aria-label="上一篇 / 下一篇">
    ${cell(prev, 'prev', '上一篇')}
    ${cell(next, 'next', '下一篇')}
  </nav>`;
}

function renderDoc(doc) {
  const i = state.flat.findIndex((d) => d.path === doc.path);
  const at = i === -1 ? '' : `<span class="wiki-pos">目录第 ${i + 1} / ${state.flat.length} 篇</span>`;
  return `<article class="wiki-doc">
    <p class="crumb">知识库 · ${esc(sectionLabel(doc.section))}</p>
    ${creditBar(doc)}
    <div class="md-body" id="doc-body">${doc.html}</div>
    <div class="wiki-foot">
      <span class="wiki-foot-meta">${esc(doc.chars)} 字 · 收录于 ${esc(String(doc.importedAt ?? '').slice(0, 10))}</span>
      ${at}
    </div>
    <section class="wiki-node-block">
      <h2 class="section-title">这篇原文挂在这些节点上</h2>
      ${nodeLinks(doc.nodes)}
    </section>
    ${pager(doc.path)}
  </article>`;
}

/**
 * 正文是服务端渲染好落库的 HTML，直接 innerHTML 是唯一做法（不在这里解析 Markdown）。
 * 但它是外部内容，所以渲染后统一做三件事：
 * 1. 去掉任何内联事件属性 —— 静态内容不需要，留着只是风险；
 * 2. 外链一律新标签打开 + noopener，别把这一页顶掉；
 * 3. 图挂了就换一行说明，不留一个碎图标。
 */
function hardenBody(root) {
  for (const el of root.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
    }
  }
  for (const a of root.querySelectorAll('a[href]')) {
    if (/^https?:/i.test(a.getAttribute('href'))) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  }
  for (const img of root.querySelectorAll('img')) {
    img.addEventListener('error', () => {
      img.hidden = true;
      img.insertAdjacentElement('afterend', Object.assign(document.createElement('p'), {
        className: 'wiki-img-missing',
        textContent: '这张配图没有随原文一起收录进来，读正文不影响理解。',
      }));
    });
  }
}

/* ------------------------------- 本文大纲 -------------------------------
 * 左栏是「库的目录」（215 篇之间怎么走），右栏是「这一篇的目录」（一篇之内怎么走）。
 *
 * 服务端渲染正文时没有给标题生成 id，所以在这里补。用「第几个标题」而不是标题文字来
 * 生成 id：标题里全是全角冒号、空格和中文标点，按文字 slugify 早晚会撞车，或者生成一串
 * %E4%B8%AD 这样的地址。序号只取决于标题在文中的位置，同一篇每次打开都一样，链接可分享。
 */
const TOC_MIN = 3; // 少于 3 个标题就别占一栏了，正文滚两下就看到底

let tocHeads = [];

function clearToc() {
  tocHeads = [];
  $('#wiki-toc').hidden = true;
  $('#wiki-main').classList.remove('has-toc');
  $('#wiki-toc-list').innerHTML = '';
}

function buildToc(doc) {
  const body = $('#doc-body');
  if (!body) return clearToc();

  // 导入时正文整体降了一级（原文的 # 变成页面的 h2），所以从 h2 起收
  const heads = [...body.querySelectorAll('h2, h3, h4')]
    .map((el, i) => ({ el, id: `h-${i}`, level: Number(el.tagName.slice(1)), text: el.textContent.trim() }))
    // 第一个大标题就是文章标题，抬头已经有面包屑和出处条，再列一遍是噪音
    .filter((h) => h.text && h.text !== doc.title.trim());

  if (heads.length < TOC_MIN) return clearToc();

  // 缩进按「这篇里最浅的标题」算，不按绝对级别：有的篇目从 h2 起、有的从 h3 起
  // （原文的 # 被降级成 h2、## 降成 h3），写死级别会让大半篇目的第一层就缩进。
  const min = Math.min(...heads.map((h) => h.level));
  const depth = (lv) => Math.min(Math.max(lv - min, 0), 2);

  for (const h of heads) h.el.id = h.id;
  $('#wiki-toc-list').innerHTML = heads
    .map((h) => {
      const d = depth(h.level);
      return `<a class="toc-link${d ? ` toc-lv-${d}` : ''}" data-toc="${h.id}" href="#${h.id}">${esc(h.text)}</a>`;
    })
    .join('');
  $('#wiki-toc-n').textContent = heads.length;
  $('#wiki-toc').hidden = false;
  $('#wiki-main').classList.add('has-toc');
  tocHeads = heads;
  // 带着 #h-3 进来时正文是后注入的，浏览器不会自己滚，这里补一次
  if (!scrollToHash()) paintToc();
}

/**
 * 当前读到哪一节：取「最后一条已经滚过表头下沿」的标题。
 * 用滚动位置而不是 IntersectionObserver：长标题（两行）与短标题交替时，观察器的
 * 「谁在视野里」会给出一串来回跳的答案，而「哪条线在上面」只有一个答案。
 */
function paintToc() {
  if (!tocHeads.length) return;
  const line = 96; // 表头 4rem + 一点余量
  let cur = tocHeads[0].el;
  for (const h of tocHeads) {
    if (h.el.getBoundingClientRect().top <= line) cur = h.el;
    else break;
  }
  for (const a of $('#wiki-toc-list').querySelectorAll('.toc-link')) {
    a.setAttribute('aria-current', String(a.dataset.toc === cur.id));
  }
  // 大纲自己也要能滚：长文 40 个标题放不下，当前项得留在视野里
  const box = $('#wiki-toc');
  const active = $('#wiki-toc-list').querySelector('[aria-current="true"]');
  if (!active || box.scrollHeight <= box.clientHeight + 8) return;
  const a = active.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  if (a.top < b.top || a.bottom > b.bottom) {
    box.scrollTop += a.top - b.top - box.clientHeight / 2 + a.height / 2;
  }
}

function scrollToHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  const el = id ? document.getElementById(id) : null;
  if (!el) return false;
  el.scrollIntoView({ block: 'start' });
  paintToc();
  return true;
}

/* ---------------------------------- 入口 ---------------------------------- */

async function showDoc(pathName) {
  $('#wiki-view').innerHTML = '<p class="loading"><span class="inline-block size-4 animate-spin rounded-full border-2 border-hair border-t-ink"></span>正在加载原文…</p>';
  const { doc } = await fetchJSON(`/api/wiki/doc?path=${encodeURIComponent(pathName)}`);
  document.title = `${doc.title} · 知识库 · AI 产品经理学习地图`;
  $('#wiki-view').innerHTML = renderDoc(doc);
  hardenBody($('#doc-body'));
  buildToc(doc);
  setCount(`正在读：<b>${esc(doc.title)}</b> · ${esc(sectionShort(doc.section))} · ${esc(doc.chars)} 字`);
  scrollNavToCurrent({ onlyIfOutside: true });
  if (!location.hash) window.scrollTo(0, 0);
}

async function showList({ q, section }) {
  clearToc(); // 列表页没有「本文」，哪来的本文大纲
  const url = `/api/wiki?limit=${LIST_LIMIT}&q=${encodeURIComponent(q)}&section=${encodeURIComponent(section)}`;
  const body = await fetchJSON(url);

  // 接口对 section 的过滤不保证生效，而且列表接口的 count 是命中数、total 才是全库总数，
  // 所以命中的判断与计数都在这里做，页面上显示的数字才和列表条数对得上。
  const items = body.items.filter((i) => {
    if (section && i.section !== section) return false;
    if (!q) return true;
    const needle = q.toLowerCase();
    return i.title.toLowerCase().includes(needle) || (i.snippet ?? '').toLowerCase().includes(needle);
  });

  renderSections(body.sections, section, body.total);
  $('#wiki-view').innerHTML = renderList({ q, section, items });
  // 计数只在真的有结果时覆盖，空态由 renderList 自己写更准的话。
  if (items.length) {
    const scope = section ? `分区「${sectionShort(section)}」` : '全部分区';
    setCount(
      q
        ? `在${scope}里找到 <b>${items.length}</b> 篇和「${esc(q)}」有关的原文（全库 ${body.total} 篇）`
        : `${scope}共 <b>${items.length}</b> 篇原文`
    );
  } else if (!items.length && !q && !section) {
    // 全库为空：接口没问题，只是还没导入原文，别把它说成「找不到」。
    setCount('知识库里还没有原文');
  }
  document.title = q ? `搜索「${q}」· 知识库 · AI 产品经理学习地图` : '知识库 · AI 产品经理学习地图';
}

function bindSearch() {
  const form = $('#wiki-search');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#q').value.trim();
    const section = params().get('section') ?? '';
    applyState({ q, section });
    run().catch(renderError);
  });
  $('#wiki-sections').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-section]');
    if (!btn) return;
    const section = btn.dataset.section;
    const q = params().get('q') ?? '';
    applyState({ q, section });
    run().catch(renderError);
  });
}

function renderError(err) {
  const msg = esc(err?.message ?? '未知错误');
  $('#wiki-view').innerHTML = `<div class="err-box">
    <p class="font-extrabold">知识库没读出来。</p>
    <p class="mt-1">接口说：${msg}</p>
    <p class="mt-1">本地服务可能刚重启，刷新一次通常就好；还不行就检查 <code>127.0.0.1:4317</code> 是否在跑。</p>
  </div>`;
  setCount('读取失败', true);
}

async function run() {
  const p = params();
  const q = (p.get('q') ?? '').trim();
  const section = p.get('section') ?? '';
  const path = p.get('path') ?? '';
  $('#q').value = q;
  state.path = path;
  if (path) openAncestors(path);
  renderNav();
  if (path) return showDoc(path);
  return showList({ q, section });
}

async function main() {
  bindSearch();
  bindNav();
  bindLinks();
  // 大纲的高亮跟着滚动走。用 rAF 合并，滚动时每帧最多算一次。
  let raf = 0;
  window.addEventListener(
    'scroll',
    () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        paintToc();
      });
    },
    { passive: true }
  );
  try {
    state.tree = await fetchJSON('/api/wiki/tree');
    state.flat = flatten(state.tree);
    $('#wiki-nav-total').textContent = state.tree.total;
  } catch (err) {
    setNavHint(`目录没读出来：${err?.message ?? '未知错误'}`, true);
    $('#wiki-nav-hint').classList.add('err');
  }
  await run();
  // 首屏进正文时，左栏要先把当前篇摆到眼前（内层跳转则不打扰已经看得见的目录）
  scrollNavToCurrent({ onlyIfOutside: false });
}

main().catch(renderError);
