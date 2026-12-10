#!/usr/bin/env node
/**
 * 把 AIPM-Wiki 的 197 篇中文文档导进本站，供节点页「站内直接读」。
 *
 * 为什么这么做：用户要的是「老师掰开揉碎」，不是把学习推回外链。但这些文档是别人写的、
 * 质量不错的中文正文，与其让用户点出去看，不如渲染进站内 —— 同时**原链接与署名必须保留**。
 *
 * 许可：源仓库 archlizheng/AIPM-Wiki，CC BY-NC-SA 4.0（署名 / 非商用 / 相同方式共享）。
 * 每篇文档的来源与许可写在行里（source / license 列），页面底部也要显示。若本站对外分发，
 * 本页内容必须同样以 CC BY-NC-SA 4.0 提供并保留署名。
 *
 * 用法：
 *   node scripts/import-wiki.mjs            写入 data/app.db
 *   node scripts/import-wiki.mjs --dry      只渲染、只报统计，不写库
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDb, ensureWikiTables } from '../apps/api/db.mjs';

const ROOT = new URL('../', import.meta.url);
const SRC = new URL('.run/ref-aipm-map/data/vendor/wiki.json', ROOT);
const DB_PATH = fileURLToPath(new URL('data/app.db', ROOT));

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 相对链接按文档所在目录解析成 wiki 内的绝对 path。 */
function resolvePath(docPath, href) {
  const dir = docPath.includes('/') ? docPath.slice(0, docPath.lastIndexOf('/')) : '';
  const parts = (dir ? dir.split('/') : []).concat(href.split('/'));
  const out = [];
  for (const p of parts) {
    if (p === '..') out.pop();
    else if (p !== '.' && p !== '') out.push(p);
  }
  return out.join('/');
}

/**
 * 极简 Markdown → HTML。只覆盖这些文档实际用到的构造：
 * 标题 / 段落 / 无序有序列表（含一层缩进）/ 围栏代码 / 引用 / 表格 / 分隔线 /
 * 行内代码 / 粗体 / 斜体 / 删除线 / 链接 / 图片 / 裸 URL / 任务清单。
 * 顺序：先整体转义，再按块解析，最后才把标签插进去 —— 任何用户文本都不进标签内部。
 */
export function renderMarkdown(md, { docPath = '', census = null } = {}) {
  const bump = (k, n = 1) => {
    if (census) census[k] = (census[k] ?? 0) + n;
  };
  const src = String(md ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '  ');

  // 1) 先抠出围栏代码块，避免里面的 # 和 | 被当成结构
  const fences = [];
  const body = src.replace(/^[ \t]*```([^\n]*)\n([\s\S]*?)^[ \t]*```[ \t]*$/gm, (_m, info, code) => {
    fences.push({ info: info.trim(), code });
    bump('fence');
    return `\u0000FENCE${fences.length - 1}\u0000`;
  });

  const inline = (text) => {
    // 行内代码先占位，免得它里面的 ** 被当成粗体
    const codes = [];
    let t = String(text).replace(/`([^`]+)`/g, (_m, c) => {
      codes.push(c);
      bump('inlineCode');
      return `\u0000CODE${codes.length - 1}\u0000`;
    });
    t = esc(t);
    t = t.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, inside) => {
      bump('image');
      // 括号里允许空格（原文里真有「ai prd guide.md」这种带空格的文件名），只切掉末尾的引号标题
      const href = inside.replace(/\s+(?:&quot;[^&]*&quot;|"[^"]*")\s*$/, '').trim();
      const abs = /^(https?:)?\/\//.test(href) ? href : resolvePath(docPath, href);
      return `<img src="${abs}" alt="${alt}" loading="lazy">`;
    });
    t = t.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, inside) => {
      const href = inside.replace(/\s+(?:&quot;[^&]*&quot;|"[^"]*")\s*$/, '').trim();
      if (/^#/.test(href)) return `<a href="${href}">${label}</a>`;
      if (/^(https?:)?\/\//.test(href)) {
        bump('extLink');
        return `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      }
      bump('relLink');
      return `<a href="/wiki.html?path=${encodeURIComponent(resolvePath(docPath, href))}">${label}</a>`;
    });
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
    t = t.replace(/(^|[\s(（])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    t = t.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    t = t.replace(/(^|[\s(（])(https?:\/\/[^\s<）)]+)/g, (_m, pre, url) => {
      bump('bareUrl');
      return `${pre}<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
    });
    t = t.replace(/\u0000CODE(\d+)\u0000/g, (_m, i) => `<code>${esc(codes[Number(i)])}</code>`);
    return t;
  };

  const lines = body.split('\n');
  const out = [];
  let i = 0;
  let para = [];

  const flushPara = () => {
    if (!para.length) return;
    bump('paragraph');
    out.push(`<p>${para.map((l) => inline(l)).join('<br>')}</p>`);
    para = [];
  };

  const isTableSep = (l) => /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(l) && l.includes('-');

  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*$/.test(line)) {
      flushPara();
      i += 1;
      continue;
    }

    const fenceRef = line.match(/^\u0000FENCE(\d+)\u0000$/);
    if (fenceRef) {
      flushPara();
      const f = fences[Number(fenceRef[1])];
      out.push(
        `<pre class="md-pre"><code${f.info ? ` data-lang="${esc(f.info)}"` : ''}>${esc(f.code.replace(/\n$/, ''))}</code></pre>`
      );
      i += 1;
      continue;
    }

    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flushPara();
      const lv = Math.min(h[1].length + 1, 6); // 页面自己已有 h1，正文降一级
      bump('heading');
      out.push(`<h${lv}>${inline(h[2].trim())}</h${lv}>`);
      i += 1;
      continue;
    }

    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushPara();
      bump('hr');
      out.push('<hr>');
      i += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      flushPara();
      const inner = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        inner.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      bump('quote');
      out.push(`<blockquote>${renderMarkdown(inner.join('\n'), { docPath, census })}</blockquote>`);
      continue;
    }

    if (/^\s*\|/.test(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      flushPara();
      const cells = (l) =>
        l
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(cells(lines[i]));
        i += 1;
      }
      bump('table');
      out.push(
        `<div class="md-table-wrap"><table class="md-table"><thead><tr>${head
          .map((c) => `<th>${inline(c)}</th>`)
          .join('')}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`
      );
      continue;
    }

    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      flushPara();
      const items = [];
      while (i < lines.length && (/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) || /^\s{2,}\S/.test(lines[i]))) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (m) {
          items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), text: m[3] });
          i += 1;
        } else if (items.length) {
          items[items.length - 1].text += ` ${lines[i].trim()}`;
          i += 1;
        } else break;
      }
      bump('list');
      const rendered = items.map((it) => {
        let t = it.text;
        const task = t.match(/^\[([ xX])\]\s*(.*)$/);
        if (task) t = `${task[1].toLowerCase() === 'x' ? '☑' : '☐'} ${task[2]}`;
        return { ...it, html: inline(t) };
      });
      const build = (list, depth) => {
        const ordered = list[0]?.ordered;
        let html = ordered ? '<ol>' : '<ul>';
        for (let k = 0; k < list.length; k += 1) {
          html += `<li>${list[k].html}`;
          const nested = [];
          let j = k + 1;
          while (j < list.length && list[j].indent > list[k].indent) {
            nested.push(list[j]);
            j += 1;
          }
          if (nested.length && depth < 3) {
            html += build(nested, depth + 1);
            k = j - 1;
          }
          html += '</li>';
        }
        return `${html}${ordered ? '</ol>' : '</ul>'}`;
      };
      out.push(build(rendered, 0));
      continue;
    }

    para.push(line.trim());
    i += 1;
  }
  flushPara();
  return out.join('\n');
}

// ── 主流程 ────────────────────────────────────────────────────────────
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const dry = process.argv.includes('--dry');
  const { meta, docs } = JSON.parse(readFileSync(SRC, 'utf8'));
  const census = {};
  const rendered = docs.map((d) => ({
    ...d,
    html: renderMarkdown(d.markdown, { docPath: d.path, census }),
  }));
  const empty = rendered.filter((d) => !d.html.trim() || d.html.trim().length < 20);
  const noText = rendered.filter((d) => !String(d.markdown ?? '').trim());
  const totalChars = rendered.reduce((n, d) => n + String(d.markdown ?? '').length, 0);

  console.log(`来源：${meta.source}`);
  console.log(`许可：${meta.license}`);
  console.log(`文档：${rendered.length} 篇 / 正文 ${totalChars} 字 / 渲染后 HTML ${rendered.reduce((n, d) => n + d.html.length, 0)} 字节`);
  console.log('构造统计：', JSON.stringify(census));
  console.log(`空正文：${noText.length} 篇；渲染异常(<20 字节)：${empty.length} 篇${empty.length ? ' → ' + empty.map((d) => d.path).join(', ') : ''}`);
  const bySection = {};
  for (const d of rendered) bySection[d.section] = (bySection[d.section] ?? 0) + 1;
  console.log('分区：', JSON.stringify(bySection));

  if (!dry) {
    const db = openDb(DB_PATH);
    ensureWikiTables(db);
    const now = new Date().toISOString();
    const exists = db.prepare('SELECT id, markdown, html, source, title FROM wiki_docs WHERE path = ?');
    const ins = db.prepare(
      `INSERT INTO wiki_docs (path, section, title, chars, source, license, source_url, markdown, html, imported_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    );
    // 署名与许可也放进 UPDATE：改了来源说明（例如从第三方镜像改成直接取自上游）重跑时必须铺得进去，
    // 否则库里会留着一份过期署名 —— 这是许可义务，不是可选项。
    const upd = db.prepare('UPDATE wiki_docs SET section=?, title=?, chars=?, source=?, license=?, source_url=?, markdown=?, html=?, imported_at=? WHERE id=?');
    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    db.exec('BEGIN');
    for (const d of rendered) {
      // 单篇可以自带 source（补齐进来的那批来自上游仓库本体，跟镜像批次不是同一条来源）
      const src = d.source ?? meta.source;
      const row = exists.get(d.path);
      if (!row) {
        ins.run(d.path, d.section, d.title, d.chars ?? d.markdown.length, src, meta.license, meta.url, d.markdown, d.html, now);
        inserted += 1;
      } else if (
        row.markdown !== d.markdown ||
        row.html !== d.html ||
        row.source !== src ||
        row.title !== (d.title ?? row.title)
      ) {
        // 正文、渲染结果、署名、标题，任何一样变了都要重铺
        upd.run(d.section, d.title, d.chars ?? d.markdown.length, src, meta.license, meta.url, d.markdown, d.html, now, row.id);
        updated += 1;
      } else {
        skipped += 1;
      }
    }
    db.exec('COMMIT');
    const total = db.prepare('SELECT COUNT(*) AS c FROM wiki_docs').get().c;
    console.log(`写库：新增 ${inserted} / 更新 ${updated} / 未变 ${skipped}；wiki_docs 现有 ${total} 行`);
  }
}
