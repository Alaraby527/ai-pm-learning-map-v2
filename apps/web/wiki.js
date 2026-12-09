/**
 * 知识库页：把 archlizheng/AIPM-Wiki 的中文原文搬进站内直接读。
 *
 * 这一页的底线（AGENTS.md「外部知识库原文的许可」）：
 * 正文在这里读完，但署名、许可、原文链接必须显眼 ——
 * 用户原话是「不要做成资源整合站，但原链接还是要有的」。
 * 所以外链只出现在正文顶上的署名条，正文里不出现任何「去看原文」的指路。
 *
 * 地址栏是唯一状态源：?path= 读一篇，?q= / ?section= 过滤列表。
 */
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SOURCE_REPO = 'archlizheng/AIPM-Wiki';
const LICENSE = 'CC BY-NC-SA 4.0';

/**
 * 分区中文名。契约文件（packages/contracts）里没有这一项，而这只是展示用的标签，
 * 所以放在页面里；分区 id 本身仍以接口返回的为准，出现没登记过的分区就原样显示 id，不丢东西。
 */
const SECTION_LABELS = {
  '00-roadmap': '学习路线',
  '01-ai-basics': 'AI 基础',
  '02-pm-skills': '产品基本功',
  '03-case-studies': '案例拆解',
  '04-interview': '面试题库',
  '05-resources': '资源与工具',
};

const $ = (sel) => document.querySelector(sel);
const sectionLabel = (id) => SECTION_LABELS[id] ?? id ?? '';
const sectionShort = sectionLabel;

/** 列表接口一次最多 200 条，全库 197 篇，所以一次拿全，前端再过滤，计数才是真的。 */
const LIST_LIMIT = 200;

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
function applyState({ q, section, path }) {
  const next = new URLSearchParams();
  if (path) next.set('path', path);
  if (q) next.set('q', q);
  if (section) next.set('section', section);
  const qs = next.toString();
  history.replaceState(null, '', qs ? `/wiki.html?${qs}` : '/wiki.html');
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
  el.textContent = text;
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
    setCount(q ? `「${q}」没有命中` : '没有可显示的原文');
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

function renderDoc(doc) {
  return `<article class="wiki-doc">
    <p class="crumb">知识库 · ${esc(sectionLabel(doc.section))}</p>
    ${creditBar(doc)}
    <div class="md-body" id="doc-body">${doc.html}</div>
    <div class="wiki-foot">
      <span class="wiki-foot-meta">${esc(doc.chars)} 字 · 收录于 ${esc(String(doc.importedAt ?? '').slice(0, 10))}</span>
    </div>
    <section class="wiki-node-block">
      <h2 class="section-title">这篇原文挂在这些节点上</h2>
      ${nodeLinks(doc.nodes)}
    </section>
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

/* ---------------------------------- 入口 ---------------------------------- */

async function showDoc(pathName) {
  $('#wiki-view').innerHTML = '<p class="loading"><span class="inline-block size-4 animate-spin rounded-full border-2 border-hair border-t-ink"></span>正在加载原文…</p>';
  const { doc } = await fetchJSON(`/api/wiki/doc?path=${encodeURIComponent(pathName)}`);
  document.title = `${doc.title} · 知识库 · AI 产品经理学习地图`;
  $('#wiki-view').innerHTML = renderDoc(doc);
  hardenBody($('#doc-body'));
  setCount(`正在读：<b>${esc(doc.title)}</b> · ${esc(sectionShort(doc.section))} · ${esc(doc.chars)} 字`);
  window.scrollTo(0, 0);
}

async function showList({ q, section }) {
  const url = `/api/wiki?limit=${LIST_LIMIT}&q=${encodeURIComponent(q)}&section=${encodeURIComponent(section)}`;
  const body = await fetchJSON(url);

  // 接口对 section 的过滤不保证生效，而且列表接口的 count 是全库总数、不是命中数，
  // 所以命中的判断与计数都在这里做，页面上显示的数字才和列表条数对得上。
  const items = body.items.filter((i) => {
    if (section && i.section !== section) return false;
    if (!q) return true;
    const needle = q.toLowerCase();
    return i.title.toLowerCase().includes(needle) || (i.snippet ?? '').toLowerCase().includes(needle);
  });

  renderSections(body.sections, section, body.count);
  $('#wiki-view').innerHTML = renderList({ q, section, items });
  // 计数只在真的有结果时覆盖，空态由 renderList 自己写更准的话。
  if (items.length) {
    const scope = section ? `分区「${sectionShort(section)}」` : '全部分区';
    setCount(
      q
        ? `在${scope}里找到 <b>${items.length}</b> 篇和「${esc(q)}」有关的原文（全库 ${body.count} 篇）`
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
  $('#q').value = q;
  $('#wiki-reset').href = '/wiki.html';
  if (p.get('path')) return showDoc(p.get('path'));
  return showList({ q, section });
}

bindSearch();
run().catch(renderError);
