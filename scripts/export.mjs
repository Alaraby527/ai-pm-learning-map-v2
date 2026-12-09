#!/usr/bin/env node
/**
 * 把数据库里的学习地图导出成可以带走、可以给别人看的文件。
 *
 * 为什么需要它：这个站是给你自己在浏览器里学的，但地图的价值不止在浏览器里 ——
 * 你想要一份能贴进 Notion / 打印 / 发给别人的清单，或者想在 GitHub 上直接看结构。
 * 参照的那一版（Alaraby527/ai-pm-learning-map）就是这么干的：把同一份数据投影成
 * 9 种产物。这里只做最有用的四种，全部从 data/app.db 生成，不另建一份真相源。
 *
 * 用法：node scripts/export.mjs [输出目录，默认 docs/exports]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../apps/api/db.mjs';
import { TRACK_LABELS } from '../packages/contracts/index.mjs';

const OUT = process.argv[2] ?? fileURLToPath(new URL('../docs/exports', import.meta.url));
const db = openDb(fileURLToPath(new URL('../data/app.db', import.meta.url)));
mkdirSync(OUT, { recursive: true });

const layers = db.prepare('SELECT id, title, ordinal, entry_criteria, exit_artifact FROM layers ORDER BY ordinal').all();
const nodes = db
  .prepare(
    `SELECT n.id, n.layer_id, n.title, n.summary, n.est_minutes, n.depth, n.track, n.updated_at,
            (SELECT COUNT(*) FROM node_lessons l WHERE l.node_id = n.id) AS has_lesson
       FROM nodes n ORDER BY n.layer_id, n.id`
  )
  .all();
const deps = db.prepare('SELECT prev_id, next_id FROM node_deps').all();
const links = db
  .prepare(
    `SELECT nr.node_id, nr.role, r.full_name, r.title, r.url, r.kind, r.stars, r.pushed_at, r.license, r.archived, r.stale
       FROM node_resources nr JOIN resources r ON r.id = nr.resource_id
      ORDER BY nr.node_id, nr.role, r.full_name`
  )
  .all();
const stats = {
  generatedAt: new Date().toISOString(),
  layers: layers.length,
  nodes: nodes.length,
  coreNodes: nodes.filter((n) => n.depth === 'core').length,
  deps: deps.length,
  resources: new Set(links.map((l) => l.full_name)).size,
  lessons: nodes.filter((n) => n.has_lesson).length,
};

const esc = (v) => (v === null || v === undefined ? '' : String(v));
const csvCell = (v) => {
  const s = esc(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvRow = (cells) => cells.map(csvCell).join(',');

// ── 1. resources.csv：一行一个仓库，带实时元数据与它被挂在哪 ──────────
{
  const usedIn = new Map();
  for (const l of links) usedIn.set(l.full_name, [...(usedIn.get(l.full_name) ?? []), `${l.node_id}(${l.role})`]);
  const rows = [
    csvRow(['full_name', 'title', 'url', 'kind', 'stars', 'pushed_at', 'license', 'archived', 'stale', 'used_in']),
    ...[...new Set(links.map((l) => l.full_name))]
      .sort()
      .map((name) => {
        const r = links.find((l) => l.full_name === name);
        return csvRow([r.full_name, r.title, r.url, r.kind, r.stars, r.pushed_at, r.license, r.archived ? 1 : 0, r.stale ? 1 : 0, usedIn.get(name).join(' ')]);
      }),
  ];
  writeFileSync(join(OUT, 'resources.csv'), rows.join('\n') + '\n');
}

// ── 2. curriculum.json：机器可读的整张图（含课程覆盖情况）────────────
{
  const payload = {
    meta: { ...stats, note: 'star/pushed_at 来自 GitHub API 实时同步；NULL 表示未知，不等于 0' },
    layers: layers.map((l) => ({
      id: l.id,
      ordinal: l.ordinal,
      title: l.title,
      entryCriteria: l.entry_criteria,
      exitArtifact: l.exit_artifact,
      nodes: nodes
        .filter((n) => n.layer_id === l.id)
        .map((n) => ({
          id: n.id,
          title: n.title,
          summary: n.summary,
          estMinutes: n.est_minutes,
          depth: n.depth,
          track: n.track,
          hasLesson: n.has_lesson === 1,
          prereqs: deps.filter((d) => d.next_id === n.id).map((d) => d.prev_id),
          resources: links
            .filter((r) => r.node_id === n.id)
            .map((r) => ({ fullName: r.full_name, url: r.url, kind: r.kind, role: r.role, stars: r.stars, pushedAt: r.pushed_at, stale: r.stale === 1 })),
        })),
    })),
  };
  writeFileSync(join(OUT, 'curriculum.json'), JSON.stringify(payload, null, 2) + '\n');
}

// ── 3. map.mmd：Mermaid 依赖图，层做子图，一眼看出解锁关系 ────────────
{
  const sanitize = (id) => id.replace(/[^A-Za-z0-9_]/g, '_');
  const label = (id) => {
    const n = nodes.find((x) => x.id === id);
    return n ? `${n.title}${n.has_lesson ? '' : '（还没写课）'}` : id;
  };
  const lines = ['graph LR'];
  for (const l of layers) {
    lines.push(`  subgraph L${l.ordinal}_${sanitize(l.id)}["L${l.ordinal} ${l.title}"]`);
    for (const n of nodes.filter((x) => x.layer_id === l.id)) lines.push(`    ${sanitize(n.id)}["${label(n.id)}"]`);
    lines.push('  end');
  }
  for (const d of deps) lines.push(`  ${sanitize(d.prev_id)} --> ${sanitize(d.next_id)}`);
  writeFileSync(join(OUT, 'map.mmd'), lines.join('\n') + '\n');
}

// ── 4. learning-map.md：给人看的那一份（带原链接）───────────────────
{
  const md = [];
  md.push('# AI 产品经理学习地图', '');
  md.push(
    `自动导出 ${stats.generatedAt}：${stats.layers} 层 / ${stats.nodes} 节点（必学 ${stats.coreNodes}）/ ${stats.deps} 条前置关系 / ${stats.resources} 个 GitHub 资源，其中 ${stats.lessons} 个节点已写了课。`
  );
  md.push('', '> 资源里的 star 与推送时间来自 GitHub API 的实时同步；显示「未知」表示还没同步到，不等于 0。', '');
  for (const l of layers) {
    md.push(`## L${l.ordinal} ${l.title}`, '');
    md.push(`- 入口标准：${esc(l.entry_criteria)}`);
    md.push(`- 出口产物：${esc(l.exit_artifact)}`, '');
    for (const n of nodes.filter((x) => x.layer_id === l.id)) {
      const mark = n.has_lesson ? '有课' : '还没写课';
      md.push(`### ${n.title} \`${n.id}\``, '');
      md.push(`- ${n.summary}`);
      md.push(`- ${n.est_minutes} 分钟 · ${n.depth === 'core' ? '必学' : '选学'} · ${TRACK_LABELS[n.track] ?? n.track} · ${mark}`);
      const prereqs = deps.filter((d) => d.next_id === n.id).map((d) => `\`${d.prev_id}\``);
      if (prereqs.length) md.push(`- 前置：${prereqs.join('、')}`);
      const rs = links.filter((r) => r.node_id === n.id);
      if (rs.length) {
        md.push('- 资源：');
        for (const r of rs) {
          const stars = r.stars === null ? '未知' : `${r.stars} ★`;
          md.push(`  - [${r.full_name}](${r.url}) — ${r.title} · ${r.role === 'required' ? '必读' : '选读'} · ${stars} · 最近推送 ${r.pushed_at ?? '未知'}${r.stale ? ' · **可能过时**' : ''}`);
        }
      }
      md.push('');
    }
  }
  writeFileSync(join(OUT, 'learning-map.md'), md.join('\n'));
}

console.log(`导出完成 → ${OUT}`);
for (const f of ['learning-map.md', 'curriculum.json', 'resources.csv', 'map.mmd']) {
  const full = join(OUT, f);
  console.log(`  ${f}`);
}
