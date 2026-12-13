/**
 * 站内原文的新鲜度：核对上游知识库、补齐缺的篇目、把映射重挂一遍。
 *
 * 为什么要有这个模块：用户最初的要求是「后续能实时更新，以便不会过时」。资源那一侧
 * （star / 推送时间）已经有每天自动同步，但**原文这一侧一直是手动脚本** ——
 * 页面上看不出「我看的东西是不是最新的」，而用户不可能记着去敲命令。
 *
 * 设计上守两条：
 *   1. 核对与拉取分开。核对只打 2 次 GitHub（文件树 + 最新提交），很便宜，可以自动跑；
 *      拉取要逐篇下载正文，必须由人按一下。
 *   2. 只增不删。上游删掉的篇目只报出来，不自动从站内移除 —— 站内可能已经有人在读它。
 */
import { renderMarkdown } from '../../scripts/import-wiki.mjs';
import { getUpstreamCheck, saveUpstreamCheck, linkWikiDocs } from './db.mjs';

export const UPSTREAM = Object.freeze({
  repo: 'archlizheng/AIPM-Wiki',
  branch: 'main',
  dir: 'docs',
  license: 'CC BY-NC-SA 4.0',
  url: 'https://github.com/archlizheng/AIPM-Wiki',
});

/** 核对结果多久算「还新鲜」。比这更旧就在开首页时顺手重核一次。 */
export const CHECK_MAX_AGE_HOURS = 12;

function localPaths(db) {
  return new Set(db.prepare('SELECT path FROM wiki_docs').all().map((r) => r.path));
}

/**
 * 核对上游与站内的差集，结果落库（单行覆盖）。
 * 失败也落库：页面上显示「上次核对失败：原因」比假装成功有价值。
 */
export async function checkUpstream(db, client, { now = new Date() } = {}) {
  const local = localPaths(db);
  const tree = await client.tree(UPSTREAM.repo, UPSTREAM.branch);
  if (!tree.ok) {
    const row = {
      checkedAt: now.toISOString(),
      sha: null,
      commitAt: null,
      upstreamCount: null,
      localCount: local.size,
      missing: [],
      removed: [],
      error: tree.error ?? '取上游文件树失败',
    };
    saveUpstreamCheck(db, row);
    return row;
  }

  const upstream = tree.data.paths
    .filter((p) => p.startsWith(`${UPSTREAM.dir}/`) && p.endsWith('.md'))
    .map((p) => p.slice(UPSTREAM.dir.length + 1));
  const upstreamSet = new Set(upstream);

  const commit = await client.latestCommit(UPSTREAM.repo, UPSTREAM.branch);

  const row = {
    checkedAt: now.toISOString(),
    sha: commit.ok ? commit.data.sha : null,
    commitAt: commit.ok ? commit.data.commitAt : null,
    upstreamCount: upstream.length,
    localCount: local.size,
    missing: upstream.filter((p) => !local.has(p)).sort(),
    removed: [...local].filter((p) => !upstreamSet.has(p)).sort(),
    // 树被截断时必须说清楚：否则「本地都齐了」可能是假的
    error: tree.data.truncated ? '上游文件树被 GitHub 截断，差集可能不全' : null,
  };
  saveUpstreamCheck(db, row);
  return row;
}

/** 缓存是否还够新。没核对过、或核对失败过，都算不够新。 */
export function checkIsFresh(check, { now = new Date(), maxAgeHours = CHECK_MAX_AGE_HOURS } = {}) {
  if (!check?.checkedAt || check.error) return false;
  const t = Date.parse(check.checkedAt);
  if (Number.isNaN(t)) return false;
  return now.getTime() - t < maxAgeHours * 3600_000;
}

function titleOf(markdown, path) {
  const heading = String(markdown).match(/^#\s+(.+)$/m);
  return heading ? heading[1].trim() : path.split('/').pop().replace(/\.md$/, '');
}

/**
 * 把上游多出来的篇目拉进站内。逐篇失败不中断整轮（与资源同步同一条规矩）。
 * 返回 { added, failed, total }。
 */
export async function pullMissing(db, client, { now = new Date(), log = () => {}, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const check = getUpstreamCheck(db) ?? (await checkUpstream(db, client, { now }));
  const missing = check.missing ?? [];
  if (!missing.length) return { added: [], failed: [], total: 0 };

  const exists = db.prepare('SELECT id, markdown, html, source, title FROM wiki_docs WHERE path = ?');
  const ins = db.prepare(
    `INSERT INTO wiki_docs (path, section, title, chars, source, license, source_url, markdown, html, imported_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  );
  const upd = db.prepare(
    `UPDATE wiki_docs SET section=?, title=?, chars=?, source=?, license=?, source_url=?, markdown=?, html=?, imported_at=? WHERE id=?`
  );

  const source = `${UPSTREAM.repo}（${now.toISOString().slice(0, 10)} 直接取自上游仓库）`;
  const at = now.toISOString();
  const added = [];
  const failed = [];

  for (const path of missing) {
    const raw = await client.rawFile(UPSTREAM.repo, `${UPSTREAM.dir}/${path}`, UPSTREAM.branch);
    if (!raw.ok) {
      // 单篇取不回来只记账：下次再跑一遍就补上了，不该毁掉整轮
      failed.push({ path, error: raw.error ?? '取正文失败' });
      log(`  跳过 ${path}：${raw.error}`);
      continue;
    }
    const markdown = raw.text;
    const html = renderMarkdown(markdown, { docPath: path });
    const row = {
      path,
      section: path.split('/')[0],
      title: titleOf(markdown, path),
      chars: markdown.length,
      source,
      license: UPSTREAM.license,
      sourceUrl: UPSTREAM.url,
      markdown,
      html,
    };
    const prev = exists.get(path);
    if (!prev) {
      ins.run(row.path, row.section, row.title, row.chars, row.source, row.license, row.sourceUrl, row.markdown, row.html, at);
    } else {
      upd.run(row.section, row.title, row.chars, row.source, row.license, row.sourceUrl, row.markdown, row.html, at, prev.id);
    }
    added.push(path);
    log(`  取回 ${path}（${markdown.length} 字）`);
    // 别把 GitHub 打急：连发时 API 会整片回 404（次级限流）
    await sleep(400);
  }

  // 拉完立刻重核一次：让页面上的「上游还有几篇没拉」马上归零，而不是留着旧数字骗人
  await checkUpstream(db, client, { now });
  return { added, failed, total: missing.length };
}

/**
 * 用种子里的映射表整表重建 node_wiki。
 * 放在这里而不是各脚本里，是为了让「页面上的拉取」和「命令行的重挂」永远走同一份实现。
 */
export async function linkNodes(db) {
  const mod = await import('./seed/wiki-map.mjs');
  return linkWikiDocs(db, mod.WIKI_NODE_MAP ?? {}, mod.WIKI_MAP_NOTES ?? {});
}

/**
 * 给页面用的汇总：站内有多少、上游有多少、差在哪、资源侧同步到什么时候。
 * 只读，不发网络请求 —— 开首页不该等 GitHub。
 */
export function freshnessSummary(db, { now = new Date() } = {}) {
  const check = getUpstreamCheck(db);
  const localCount = db.prepare('SELECT COUNT(*) AS c FROM wiki_docs').get().c;
  const linkedNodes = db.prepare('SELECT COUNT(DISTINCT node_id) AS c FROM node_wiki').get().c;
  const totalNodes = db.prepare('SELECT COUNT(*) AS c FROM nodes').get().c;
  return {
    wiki: {
      local: localCount,
      linkedNodes,
      totalNodes,
      upstream: check?.upstreamCount ?? null,
      checkedAt: check?.checkedAt ?? null,
      commitAt: check?.commitAt ?? null,
      sha: check?.sha ?? null,
      missing: check?.missing ?? [],
      removed: check?.removed ?? [],
      error: check?.error ?? null,
      // 有原文可读、但没挂到任何学习节点的篇目数 —— 拉取之后要靠它提醒「还没编进你的路径」
      unlinked: db
        .prepare('SELECT COUNT(*) AS c FROM wiki_docs d WHERE NOT EXISTS (SELECT 1 FROM node_wiki w WHERE w.doc_id = d.id)')
        .get().c,
      fresh: checkIsFresh(check, { now }),
    },
  };
}
