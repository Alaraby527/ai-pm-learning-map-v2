#!/usr/bin/env node
/**
 * 把外部知识库（archlizheng/AIPM-Wiki）的上游内容补齐到本地快照。
 *
 * 为什么会需要这个脚本：本地快照 `.run/ref-aipm-map/data/vendor/wiki.json` 是 197 篇的
 * **子集**（来自第三方镜像的打包数据），上游其实有 215 篇。缺的 18 篇里就有课程引用到的
 * `02-pm-skills/prd-and-design/ai-demand-discovery.md` —— 引用本身是真的，但站内读不到，
 * 违反了「内容站内读完」这条硬规则。当时一度被误判成「编造引用」，教训是
 * **判断引用真假要问上游，不能只问本地那面镜子**。
 *
 * 用法：
 *   node scripts/sync-wiki.mjs            # 只体检：上游多少篇、本地缺哪些
 *   node scripts/sync-wiki.mjs --write    # 补齐缺的篇目并写回快照
 *   node scripts/sync-wiki.mjs --write && node scripts/import-wiki.mjs   # 再铺进数据库
 *
 * 只增不删：上游删掉而本地还有的篇目会被报出来但不移除（站内可能已经有人在读它）。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const SNAPSHOT = fileURLToPath(new URL('.run/ref-aipm-map/data/vendor/wiki.json', ROOT));
const REPO = 'archlizheng/AIPM-Wiki';
const BRANCH = 'main';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim();
  try {
    return readFileSync(fileURLToPath(new URL('.run/github-token', ROOT)), 'utf8').trim();
  } catch {
    return '';
  }
}

const TOKEN = token();
const headers = { 'User-Agent': 'ai-pm-learning-map', Accept: 'application/vnd.github+json' };
if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;

async function api(path) {
  return withRetry(async () => {
    const res = await fetch(`https://api.github.com/${path}`, { headers });
    if (!res.ok) throw new Error(`GitHub ${res.status} ${res.statusText} on ${path}`);
    return res.json();
  }, path);
}

/** 入参是**去掉 docs/ 之后**的相对路径；URL 里那一层 docs/ 由这里补上 */
async function raw(rel) {
  // 走 API 的 contents 端点而不是 raw.githubusercontent.com：后者在这个网络环境下会整片
  // `fetch failed`（第一轮 18 篇只回来 4 篇），前者稳定。
  return withRetry(async () => {
    const res = await fetch(`https://api.github.com/repos/${REPO}/contents/docs/${rel}?ref=${BRANCH}`, {
      headers: { ...headers, Accept: 'application/vnd.github.raw' },
    });
    if (!res.ok) throw new Error(`GitHub raw ${res.status} on ${rel}`);
    return res.text();
  }, rel);
}

/** 网络抖动是常态（第一版就撞上 ECONNRESET 把整轮打挂了），单篇失败不该毁掉整轮同步 */
async function withRetry(fn, what, tries = 4) {
  let last;
  for (let i = 1; i <= tries; i += 1) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      const wait = 400 * i;
      console.error(`  第 ${i}/${tries} 次取 ${what} 失败：${err.message}（${wait}ms 后重试）`);
      await sleep(wait);
    }
  }
  throw last;
}

const snapshot = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
const mine = new Map(snapshot.docs.map((d) => [d.path, d]));

const tree = await api(`repos/${REPO}/git/trees/${BRANCH}?recursive=1`);
const head = (await api(`repos/${REPO}/commits/${BRANCH}`)).sha.slice(0, 12);
const upstream = tree.tree
  .filter((n) => n.type === 'blob' && n.path.startsWith('docs/') && n.path.endsWith('.md'))
  .map((n) => n.path.replace(/^docs\//, ''));

const missing = upstream.filter((p) => !mine.has(p));
const extra = [...mine.keys()].filter((p) => !upstream.includes(p));

console.log(`上游 ${REPO}@${head}：${upstream.length} 篇`);
console.log(`本地快照：${mine.size} 篇`);
console.log(`本地缺：${missing.length} 篇${missing.length ? ' → ' + missing.join(', ') : ''}`);
console.log(`上游已删、本地还留着：${extra.length} 篇${extra.length ? ' → ' + extra.join(', ') : ''}`);

if (!process.argv.includes('--write')) {
  console.log('\n（只体检。要补齐加 --write）');
  process.exit(missing.length ? 1 : 0);
}
if (!missing.length) {
  console.log('\n没有缺的篇目，快照已是最新。');
  process.exit(0);
}

const added = [];
const failed = [];
for (const path of missing) {
  try {
    const markdown = await raw(path);
    const heading = markdown.match(/^#\s+(.+)$/m);
    added.push({
      path,
      section: path.split('/')[0],
      title: heading ? heading[1].trim() : path.split('/').pop().replace(/\.md$/, ''),
      chars: markdown.length,
      markdown,
    });
    console.log(`  取回 ${path}（${markdown.length} 字）`);
  } catch (err) {
    // 单篇取不回来只记账，不毁掉这一轮：下次再跑一遍就补上了
    failed.push(`${path}（${err.message}）`);
    console.error(`  跳过 ${path}：${err.message}`);
  }
  await sleep(600); // 别把 GitHub 打急 —— 120ms 连发时 API 会整片回 404（次级限流），600ms 才稳
}

const merged = [...snapshot.docs, ...added].sort((a, b) => a.path.localeCompare(b.path));
const next = {
  ...snapshot,
  meta: {
    ...snapshot.meta,
    count: merged.length,
    syncedAt: new Date().toISOString(),
    upstreamHead: head,
    // note 是给人读的一句稳定说明；逐次的补篇记录进 syncLog，别往 note 里一次次追加
    note: `内容取自 ${REPO}（CC BY-NC-SA 4.0）；本地快照按上游仓库对齐，缺哪篇补哪篇。`,
    syncLog: [
      ...(snapshot.meta.syncLog ?? []),
      { at: new Date().toISOString(), upstreamHead: head, added: added.length, failed: failed.length },
    ].slice(-10),
  },
  docs: merged,
};
writeFileSync(SNAPSHOT, JSON.stringify(next, null, 2) + '\n');
console.log(`\n写回快照：${snapshot.docs.length} → ${merged.length} 篇`);
if (failed.length) console.log(`本轮没取回 ${failed.length} 篇（再跑一次会补）：${failed.join('；')}`);
console.log('下一步：node scripts/import-wiki.mjs');
