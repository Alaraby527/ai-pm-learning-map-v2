#!/usr/bin/env node
/**
 * 把 `apps/api/seed/wiki-map.mjs` 的映射落到 `node_wiki` 表（整表重建，可反复跑）。
 *
 * 为什么不放进服务端：映射是编辑决策，属于种子数据。API 只负责读，
 * 改映射应该走「改文件 → 重跑脚本」，而不是让运行时能改内容归属。
 */
import { fileURLToPath } from 'node:url';
import { openDb, ensureWikiTables, linkWikiDocs } from '../apps/api/db.mjs';

const ROOT = new URL('../', import.meta.url);
const db = openDb(fileURLToPath(new URL('data/app.db', ROOT)));
ensureWikiTables(db);

let mod;
try {
  mod = await import('../apps/api/seed/wiki-map.mjs');
} catch {
  console.error('还没有 apps/api/seed/wiki-map.mjs —— 先让映射表生成好再跑这个脚本。');
  process.exit(1);
}

const docsInDb = db.prepare('SELECT COUNT(*) AS c FROM wiki_docs').get().c;
if (docsInDb === 0) {
  console.error('wiki_docs 是空的 —— 先跑 node scripts/import-wiki.mjs。');
  process.exit(1);
}

const result = linkWikiDocs(db, mod.WIKI_NODE_MAP, mod.WIKI_MAP_NOTES ?? {});
console.log('映射结果：');
console.log(`  挂载 ${result.linked} 条（节点 ↔ 原文）`);
console.log(`  映射表里有、库里没有的 path：${result.unknownDocs.length} 个${result.unknownDocs.length ? ' → ' + result.unknownDocs.slice(0, 5).join(', ') : ''}`);
console.log(`  映射表里不存在的 node id：${result.unknownNodes.length} 个${result.unknownNodes.length ? ' → ' + result.unknownNodes.join(', ') : ''}`);

const coverage = db
  .prepare(
    `SELECT n.id, n.title, n.layer_id AS layerId,
            (SELECT COUNT(*) FROM node_wiki w WHERE w.node_id = n.id) AS docs
       FROM nodes n ORDER BY docs DESC, n.layer_id, n.id`
  )
  .all();
const zero = coverage.filter((c) => c.docs === 0);
const multi = coverage.filter((c) => c.docs >= 1).length;
console.log(`  有原文可读的节点：${multi}/${coverage.length}；0 篇的：${zero.length}${zero.length ? ' → ' + zero.map((z) => z.id).join(' ') : ''}`);
console.log(`  单个节点最多：${coverage[0]?.docs ?? 0} 篇（${coverage[0]?.id ?? '-'}）`);
console.log(`  node_wiki 总行数：${db.prepare('SELECT COUNT(*) AS c FROM node_wiki').get().c}`);
