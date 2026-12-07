/**
 * 同步与发现。两条主线：
 *   1. metadata  —— 把已收录仓库的 star / 推送时间 / 归档状态刷新一遍
 *   2. discovery —— 搜索新仓库，打分，进候选池等人确认
 * 两条都必须满足：单条失败不中断整轮。
 */
import {
  insertSyncRun,
  finishSyncRun,
  updateResourceMeta,
  recomputeStale,
  insertCandidate,
} from './db.mjs';

/**
 * 发现任务的检索词。
 *
 * 为什么刻意只有 10 条：未认证的 GitHub 搜索额度是 **10 次/分钟**，数组一旦超过 10 条，
 * 每轮发现都会在第 11 条撞上限流并提前中止 —— 覆盖反而变差。10 是能一轮跑完的上限。
 *
 * 前 8 条覆盖「AI 产品经理 / 产品管理 / Agent / 评测 / 提示词 / RAG / 中文资源」；
 * 后 2 条是补上的缺口：只搜概念类关键词，永远搜不到「亲手把它搭出来」和
 * 「怎么把一个玩具变成能上生产的东西」这两类材料 —— 而这恰好是本项目要回答的问题。
 */
export const DISCOVERY_QUERIES = [
  'ai product manager in:name,description',
  'topic:product-management ai in:description',
  'awesome ai agents in:name,description',
  'llm evaluation in:name,description',
  'prompt engineering guide in:name,description',
  'rag course in:name,description',
  'ai产品经理 in:name,description',
  'awesome llm in:name,description',
  // 缺口 1：动手搭建（从零跑通，而不是读别人总结）
  'agent deployment production in:name,description',
  // 缺口 2：企业级工程化（可观测、可回归、可管控）
  'llm observability tracing in:name,description',
];

const TOPIC_KEYWORDS = [
  'ai', 'llm', 'agent', 'prompt', 'rag', 'eval', 'product', 'pm',
  'generative', 'gpt', 'claude', '模型', '产品', '评测', '提示词',
];

/** 对数压缩：100 star 到 1000 star 的差距，比 85k 到 145k 更有意义。 */
export function starScore(stars) {
  const s = Math.max(0, Number(stars) || 0);
  return Math.min(Math.log10(s + 1) / 5, 1);
}

/** 90 天内 = 1，180 天 = 0.6，365 天 = 0.3，更久 = 0。未知按 0.5 处理（不奖励也不惩罚）。 */
export function recencyScore(pushedAt, now = new Date()) {
  if (!pushedAt) return 0.5;
  const t = Date.parse(pushedAt);
  if (Number.isNaN(t)) return 0.5;
  const days = (now.getTime() - t) / 86400000;
  if (days <= 90) return 1;
  if (days <= 180) return 0.6;
  if (days <= 365) return 0.3;
  return 0;
}

export function topicScore(repo) {
  const hay = `${repo.description ?? ''} ${repo.full_name ?? ''} ${(repo.topics ?? []).join(' ')}`.toLowerCase();
  if (!hay.trim()) return 0;
  const hits = TOPIC_KEYWORDS.filter((k) => hay.includes(k)).length;
  return Math.min(hits / 4, 1);
}

export function scoreCandidate(repo, now = new Date()) {
  const score = 0.5 * starScore(repo.stars) + 0.3 * recencyScore(repo.pushed_at, now) + 0.2 * topicScore(repo);
  return Math.round(score * 1000) / 1000;
}

export function verdictFor(score) {
  if (score >= 0.75) return 'accepted';
  if (score >= 0.55) return 'pending';
  return 'rejected';
}

export function explain(repo, score, now = new Date()) {
  const parts = [
    `star ${repo.stars ?? 0}（${starScore(repo.stars).toFixed(2)}）`,
    `新鲜度 ${recencyScore(repo.pushed_at, now).toFixed(2)}`,
    `主题匹配 ${topicScore(repo).toFixed(2)}`,
    `综合 ${score.toFixed(3)}`,
  ];
  if (repo.archived) parts.push('仓库已归档');
  return parts.join('，');
}

/**
 * 刷新所有已收录仓库的元数据。
 * 返回 { runId, fetched, changed, failed, errors }。
 */
export async function runMetadataSync(db, client, { now = new Date(), log = () => {} } = {}) {
  const runId = insertSyncRun(db, 'metadata', { now });
  const rows = db.prepare('SELECT id, full_name, stars, pushed_at FROM resources ORDER BY id').all();
  const errors = [];
  let fetched = 0;
  let changed = 0;
  let failed = 0;
  let aborted = null;

  for (const row of rows) {
    if (aborted) {
      failed += 1;
      continue;
    }
    const res = await client.repo(row.full_name);
    if (!res.ok) {
      failed += 1;
      errors.push(`${row.full_name}: ${res.error}`);
      if (res.rateLimited) aborted = res.error;
      continue;
    }
    fetched += 1;
    const d = res.data;
    if (d.stars !== row.stars || d.pushed_at !== row.pushed_at) changed += 1;
    updateResourceMeta(
      db,
      row.id,
      { stars: d.stars, pushed_at: d.pushed_at, license: d.license, archived: d.archived, synced_at: now.toISOString() },
      { now }
    );
    log(`  ✓ ${row.full_name} ${d.stars}★`);
  }

  recomputeStale(db, { now });
  finishSyncRun(
    db,
    runId,
    { fetched, changed, failed, error: aborted ? `同步提前中止：${aborted}` : errors.length ? errors.slice(0, 5).join(' | ') : null },
    { now: new Date() }
  );
  return { runId, fetched, changed, failed, errors, aborted };
}

/**
 * 发现新仓库。已收录的、以及曾被拒绝过的，都不再重复进候选池。
 */
export async function runDiscovery(db, client, { now = new Date(), perPage = 10, log = () => {} } = {}) {
  const runId = insertSyncRun(db, 'discovery', { now });
  const known = new Set(db.prepare('SELECT full_name FROM resources').all().map((r) => r.full_name));
  const rejected = new Set(
    db.prepare("SELECT full_name FROM candidates WHERE verdict='rejected'").all().map((r) => r.full_name)
  );

  const seen = new Set();
  const errors = [];
  let fetched = 0;
  let inserted = 0;
  let failed = 0;
  let aborted = null;

  for (const q of DISCOVERY_QUERIES) {
    if (aborted) break;
    const res = await client.searchRepos(q, { perPage });
    if (!res.ok) {
      failed += 1;
      errors.push(`搜索「${q}」失败：${res.error}`);
      if (res.rateLimited) aborted = res.error;
      continue;
    }
    fetched += res.data.length;
    for (const repo of res.data) {
      if (known.has(repo.full_name) || rejected.has(repo.full_name) || seen.has(repo.full_name)) continue;
      if (repo.archived) continue;
      seen.add(repo.full_name);

      const score = scoreCandidate(repo, now);
      const verdict = verdictFor(score);
      const reason = explain(repo, score, now);
      const id = insertCandidate(
        db,
        { full_name: repo.full_name, stars: repo.stars, pushed_at: repo.pushed_at, score, verdict, reason },
        { now }
      );
      if (id) inserted += 1;
      log(`  ${verdict.padEnd(8)} ${repo.full_name} ${score}`);
    }
  }

  finishSyncRun(
    db,
    runId,
    {
      fetched,
      changed: inserted,
      failed,
      error: aborted ? `发现任务提前中止：${aborted}` : errors.length ? errors.slice(0, 5).join(' | ') : null,
    },
    { now: new Date() }
  );
  return { runId, fetched, inserted, failed, errors, aborted };
}

/** 启动补跑判断：超过 20 小时没同步就认为该跑一次。 */
export function needsSync(lastRun, { now = new Date(), maxAgeHours = 20 } = {}) {
  if (!lastRun) return true;
  const t = Date.parse(lastRun.started_at);
  if (Number.isNaN(t)) return true;
  return now.getTime() - t > maxAgeHours * 3600 * 1000;
}
