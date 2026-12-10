#!/usr/bin/env node
/**
 * 把 `apps/api/seed/wiki-map.mjs` 的映射落到 `node_wiki` 表（整表重建，可反复跑）。
 *
 * 映射是编辑决策，属于种子数据：改映射走「改文件 → 重跑脚本」，而不是让运行时能改内容归属。
 * 但**重挂这个动作**必须和站内「拉取上游新篇目」用同一份实现，否则命令行的结果和页面的
 * 结果会悄悄分岔 —— 所以逻辑在 `apps/api/wiki.mjs` 的 `linkNodes()`，这里只是把它跑起来。
 */
import { fileURLToPath } from 'node:url';
import { openDb, ensureWikiTables } from '../apps/api/db.mjs';
import { linkNodes } from '../apps/api/wiki.mjs';

const ROOT = new URL('../', import.meta.url);
const db = openDb(fileURLToPath(new URL('data/app.db', ROOT)));
ensureWikiTables(db);

const docsInDb = db.prepare('SELECT COUNT(*) AS c FROM wiki_docs').get().c;
if (docsInDb === 0) {
  console.error('wiki_docs 是空的 —— 先跑 node scripts/import-wiki.mjs。');
  process.exit(1);
}

let result;
try {
  result = await linkNodes(db);
} catch (err) {
  console.error(`还没有可用的 apps/api/seed/wiki-map.mjs —— ${err.message}`);
  process.exit(1);
}

console.log('映射结果：');
console.log(`  挂载 ${result.linked} 条（节点 ↔ 原文）`);
console.log(`  映射表里有、库里没有的 path：${result.unknownDocs.length} 个${result.unknownDocs.length ? ' → ' + result.unknownDocs.slice(0, 5).join(', ') : ''}`);
console.log(`  映射表里不存在的 node id：${result.unknownNodes.length} 个${result.unknownNodes.length ? ' → ' + result.unknownNodes.join(', ') : ''}`);

const coverage = db
  .prepare(
    `SELECT n.id,
            (SELECT COUNT(*) FROM node_wiki w WHERE w.node_id = n.id) AS docs
       FROM nodes n ORDER BY docs DESC, n.layer_id, n.id`
  )
  .all();
const zero = coverage.filter((c) => c.docs === 0);
console.log(`  有原文可读的节点：${coverage.length - zero.length}/${coverage.length}；0 篇的：${zero.length}${zero.length ? ' → ' + zero.map((z) => z.id).join(' ') : ''}`);
console.log(`  单个节点最多：${coverage[0]?.docs ?? 0} 篇（${coverage[0]?.id ?? '-'}）`);
console.log(`  node_wiki 总行数：${db.prepare('SELECT COUNT(*) AS c FROM node_wiki').get().c}`);
