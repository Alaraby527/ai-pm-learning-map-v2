/**
 * 数据层唯一入口。所有 SQL 都收敛在这个文件里，替换数据库实现时只改这里。
 * 使用 Node 22 内置 node:sqlite，无第三方依赖。
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { LAYERS } from './seed/layers.mjs';
import { NODES, DEPS } from './seed/nodes.mjs';
import { RESOURCES, NODE_RESOURCES, VERIFIED_AT } from './seed/resources.mjs';
import { isStale, TRACK_MAX_ORDINAL } from '../../packages/contracts/index.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS layers (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  ordinal INTEGER NOT NULL UNIQUE,
  entry_criteria TEXT NOT NULL,
  exit_artifact TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY,
  layer_id TEXT NOT NULL REFERENCES layers(id),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  est_minutes INTEGER NOT NULL CHECK (est_minutes > 0),
  depth TEXT NOT NULL CHECK (depth IN ('core','optional')),
  track TEXT NOT NULL CHECK (track IN ('beginner','advanced','career')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS node_deps (
  prev_id TEXT NOT NULL REFERENCES nodes(id),
  next_id TEXT NOT NULL REFERENCES nodes(id),
  PRIMARY KEY (prev_id, next_id),
  CHECK (prev_id <> next_id)
);

CREATE TABLE IF NOT EXISTS resources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('repo','course','doc')),
  stars INTEGER,
  pushed_at TEXT,
  license TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT,
  stale INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS node_resources (
  node_id TEXT NOT NULL REFERENCES nodes(id),
  resource_id INTEGER NOT NULL REFERENCES resources(id),
  role TEXT NOT NULL CHECK (role IN ('required','optional')),
  PRIMARY KEY (node_id, resource_id)
);

CREATE TABLE IF NOT EXISTS candidates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  stars INTEGER NOT NULL,
  pushed_at TEXT,
  score REAL NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('accepted','rejected','pending')),
  reason TEXT NOT NULL,
  discovered_at TEXT NOT NULL,
  reviewed_at TEXT,
  UNIQUE (full_name, discovered_at)
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('metadata','discovery')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  fetched INTEGER NOT NULL DEFAULT 0,
  changed INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  error TEXT
);

CREATE TABLE IF NOT EXISTS progress (
  node_id TEXT PRIMARY KEY REFERENCES nodes(id),
  status TEXT NOT NULL CHECK (status IN ('todo','doing','done')),
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nodes_layer ON nodes(layer_id);
CREATE INDEX IF NOT EXISTS idx_deps_next ON node_deps(next_id);
CREATE INDEX IF NOT EXISTS idx_candidates_verdict ON candidates(verdict);
`;

/**
 * 依赖环检测（DFS 三色标记）。返回环上的节点路径，无环返回 null。
 * 抽成纯函数，测试可以直接喂假数据。
 */
export function findCycle(nodeIds, edges) {
  const adj = new Map(nodeIds.map((id) => [id, []]));
  for (const [prev, next] of edges) {
    if (!adj.has(prev) || !adj.has(next)) continue;
    adj.get(prev).push(next);
  }
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map(nodeIds.map((id) => [id, WHITE]));
  const stack = [];

  const visit = (id) => {
    color.set(id, GRAY);
    stack.push(id);
    for (const next of adj.get(id) ?? []) {
      const c = color.get(next);
      if (c === GRAY) {
        const start = stack.indexOf(next);
        return [...stack.slice(start), next];
      }
      if (c === WHITE) {
        const found = visit(next);
        if (found) return found;
      }
    }
    color.set(id, BLACK);
    stack.pop();
    return null;
  };

  for (const id of nodeIds) {
    if (color.get(id) === WHITE) {
      const found = visit(id);
      if (found) return found;
    }
  }
  return null;
}

/** 装载前先验证种子自身合法：引用存在、无自环、无环、每层都有节点。 */
export function validateSeed() {
  const layerIds = new Set(LAYERS.map((l) => l.id));
  const nodeById = new Map(NODES.map((n) => [n.id, n]));
  const problems = [];

  for (const n of NODES) {
    if (!layerIds.has(n.layer_id)) problems.push(`节点 ${n.id} 指向不存在的层 ${n.layer_id}`);
  }
  for (const [prev, next] of DEPS) {
    if (!nodeById.has(prev)) problems.push(`依赖边引用了不存在的节点 ${prev}`);
    if (!nodeById.has(next)) problems.push(`依赖边引用了不存在的节点 ${next}`);
    if (prev === next) problems.push(`节点 ${prev} 依赖了自己`);
  }
  for (const r of RESOURCES) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(r.full_name)) problems.push(`资源 full_name 格式不合法：${r.full_name}`);
  }
  for (const [nodeId, refs] of Object.entries(NODE_RESOURCES)) {
    if (!nodeById.has(nodeId)) problems.push(`node_resources 引用了不存在的节点 ${nodeId}`);
    for (const [fullName, role] of refs) {
      if (!RESOURCES.some((r) => r.full_name === fullName)) problems.push(`节点 ${nodeId} 挂载了不存在的资源 ${fullName}`);
      if (role !== 'required' && role !== 'optional') problems.push(`节点 ${nodeId} 的资源 ${fullName} role 非法`);
    }
  }
  const cycle = findCycle(NODES.map((n) => n.id), DEPS);
  if (cycle) problems.push(`依赖关系存在环：${cycle.join(' → ')}`);
  return problems;
}

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  return db;
}

export function migrate(db) {
  db.exec(SCHEMA);
  return db;
}

/** 幂等装载：已存在则跳过，不覆盖用户进度。 */
export function seed(db, { now = new Date() } = {}) {
  const problems = validateSeed();
  if (problems.length) throw new Error(`种子数据不合法：\n- ${problems.join('\n- ')}`);

  const ts = now.toISOString();
  const layerCount = db.prepare('SELECT COUNT(*) AS c FROM layers').get().c;
  if (layerCount === 0) {
    const insLayer = db.prepare('INSERT INTO layers (id,title,ordinal,entry_criteria,exit_artifact) VALUES (?,?,?,?,?)');
    for (const l of LAYERS) insLayer.run(l.id, l.title, l.ordinal, l.entry_criteria, l.exit_artifact);

    const insNode = db.prepare(
      'INSERT INTO nodes (id,layer_id,title,summary,est_minutes,depth,track,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)'
    );
    for (const n of NODES) {
      insNode.run(n.id, n.layer_id, n.title, n.summary, n.est_minutes, n.depth, n.track, ts, ts);
    }

    const insDep = db.prepare('INSERT OR IGNORE INTO node_deps (prev_id,next_id) VALUES (?,?)');
    for (const [prev, next] of DEPS) insDep.run(prev, next);
  }

  const resCount = db.prepare('SELECT COUNT(*) AS c FROM resources').get().c;
  if (resCount === 0) {
    const insRes = db.prepare(
      'INSERT INTO resources (full_name,title,url,kind,stars,pushed_at,license,archived,synced_at,stale) VALUES (?,?,?,?,?,?,?,?,?,?)'
    );
    const idByFullName = new Map();
    for (const r of RESOURCES) {
      const stale = isStale(r, now) ? 1 : 0;
      const info = insRes.run(
        r.full_name, r.title, r.url, r.kind, r.stars, r.pushed_at, r.license, r.archived, r.verifiedAt ?? VERIFIED_AT, stale
      );
      idByFullName.set(r.full_name, Number(info.lastInsertRowid));
    }

    const insLink = db.prepare('INSERT OR IGNORE INTO node_resources (node_id,resource_id,role) VALUES (?,?,?)');
    for (const [nodeId, refs] of Object.entries(NODE_RESOURCES)) {
      for (const [fullName, role] of refs) {
        insLink.run(nodeId, idByFullName.get(fullName), role);
      }
    }
  }
  return db;
}

export function initDb(file, opts = {}) {
  const db = openDb(file);
  migrate(db);
  seed(db, opts);
  return db;
}

// ── 读 ───────────────────────────────────────────────────────────

/** 一次取出地图全部数据。进度用 LEFT JOIN，缺省为 todo。 */
export function getMap(db, { track = 'career' } = {}) {
  const maxOrdinal = TRACK_MAX_ORDINAL[track];
  if (!maxOrdinal) throw new Error(`未知视图：${track}`);

  const layers = db
    .prepare('SELECT id,title,ordinal,entry_criteria,exit_artifact FROM layers ORDER BY ordinal')
    .all()
    .map((l) => ({ ...l, nodes: [] }));

  const nodeRows = db
    .prepare(
      `SELECT n.*, COALESCE(p.status,'todo') AS status,
              (SELECT COUNT(*) FROM node_resources nr WHERE nr.node_id = n.id) AS resource_count
       FROM nodes n LEFT JOIN progress p ON p.node_id = n.id
       JOIN layers l ON l.id = n.layer_id
       WHERE l.ordinal <= ?
       ORDER BY l.ordinal, n.est_minutes DESC, n.id`
    )
    .all(maxOrdinal);

  const byLayer = new Map(layers.map((l) => [l.id, l]));
  for (const n of nodeRows) {
    const { created_at, updated_at, ...rest } = n;
    byLayer.get(n.layer_id)?.nodes.push(rest);
  }

  const stats = getStats(db, { maxOrdinal });
  return {
    track,
    maxOrdinal,
    layers,
    stats,
    syncedAt: latestSyncedAt(db),
  };
}

/** 只统计该视图覆盖到的层，避免「入门视图进度永远是 30%」这种误导。 */
export function getStats(db, { maxOrdinal = 5 } = {}) {
  const row = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM nodes n JOIN layers l ON l.id=n.layer_id WHERE l.ordinal <= ?) AS nodeCount,
         (SELECT COUNT(*) FROM nodes n JOIN layers l ON l.id=n.layer_id WHERE l.ordinal <= ? AND n.depth='core') AS coreCount,
         (SELECT COUNT(*) FROM progress p JOIN nodes n ON n.id=p.node_id JOIN layers l ON l.id=n.layer_id
            WHERE l.ordinal <= ? AND p.status='done') AS doneCount,
         (SELECT COUNT(*) FROM resources) AS resourceCount,
         (SELECT COUNT(*) FROM resources WHERE stale=1) AS staleCount,
         (SELECT COUNT(*) FROM candidates WHERE verdict='pending') AS pendingCandidates
      `
    )
    .get(maxOrdinal, maxOrdinal, maxOrdinal);
  return {
    nodeCount: row.nodeCount,
    coreCount: row.coreCount,
    doneCount: row.doneCount,
    resourceCount: row.resourceCount,
    staleCount: row.staleCount,
    pendingCandidates: row.pendingCandidates,
  };
}

export function getNode(db, id) {
  const node = db.prepare('SELECT * FROM nodes WHERE id = ?').get(id);
  if (!node) return null;
  const layer = db.prepare('SELECT * FROM layers WHERE id = ?').get(node.layer_id);
  const prereqs = db
    .prepare('SELECT prev_id FROM node_deps WHERE next_id = ? ORDER BY prev_id')
    .all(id)
    .map((r) => r.prev_id);
  const unlocks = db
    .prepare('SELECT next_id FROM node_deps WHERE prev_id = ? ORDER BY next_id')
    .all(id)
    .map((r) => r.next_id);
  const resources = db
    .prepare(
      `SELECT r.*, nr.role FROM node_resources nr JOIN resources r ON r.id = nr.resource_id
       WHERE nr.node_id = ? ORDER BY nr.role, r.stars DESC`
    )
    .all(id);
  const progress = db.prepare('SELECT status FROM progress WHERE node_id = ?').get(id);
  return { node: { ...node, status: progress?.status ?? 'todo' }, layer, prereqs, unlocks, resources };
}

export function getGraph(db) {
  const nodes = db.prepare('SELECT id, layer_id, title, est_minutes, depth, track FROM nodes').all();
  const edges = db.prepare('SELECT prev_id, next_id FROM node_deps').all();
  return { nodes, edges };
}

export function listResources(db, { staleOnly = false } = {}) {
  const sql = `SELECT r.*, GROUP_CONCAT(nr.node_id) AS node_ids
               FROM resources r LEFT JOIN node_resources nr ON nr.resource_id = r.id
               ${staleOnly ? 'WHERE r.stale = 1' : ''}
               GROUP BY r.id ORDER BY r.stars DESC`;
  return db.prepare(sql).all();
}

export function latestSyncedAt(db) {
  const row = db.prepare('SELECT MAX(synced_at) AS t FROM resources').get();
  return row?.t ?? null;
}

// ── 写 ───────────────────────────────────────────────────────────

export function setProgress(db, nodeId, status, { now = new Date() } = {}) {
  const exists = db.prepare('SELECT 1 FROM nodes WHERE id = ?').get(nodeId);
  if (!exists) throw new Error(`节点不存在：${nodeId}`);
  db.prepare(
    `INSERT INTO progress (node_id,status,updated_at) VALUES (?,?,?)
     ON CONFLICT(node_id) DO UPDATE SET status=excluded.status, updated_at=excluded.updated_at`
  ).run(nodeId, status, now.toISOString());
  return { nodeId, status };
}

export function getProgress(db) {
  return db.prepare('SELECT node_id, status, updated_at FROM progress ORDER BY node_id').all();
}

export function updateResourceMeta(db, id, meta, { now = new Date() } = {}) {
  const stale = isStale(meta, now) ? 1 : 0;
  const info = db
    .prepare(
      `UPDATE resources SET stars=?, pushed_at=?, license=?, archived=?, synced_at=?, stale=?
       WHERE id=?`
    )
    .run(
      meta.stars ?? null,
      meta.pushed_at ?? null,
      meta.license ?? null,
      meta.archived ? 1 : 0,
      meta.synced_at ?? now.toISOString(),
      stale,
      id
    );
  return { changes: info.changes, stale };
}

export function recomputeStale(db, { now = new Date() } = {}) {
  const rows = db.prepare('SELECT id, archived, pushed_at FROM resources').all();
  const upd = db.prepare('UPDATE resources SET stale = ? WHERE id = ?');
  let stale = 0;
  for (const r of rows) {
    const s = isStale(r, now) ? 1 : 0;
    stale += s;
    upd.run(s, r.id);
  }
  return { total: rows.length, stale };
}

export function insertSyncRun(db, kind, { now = new Date() } = {}) {
  const info = db
    .prepare('INSERT INTO sync_runs (kind,started_at,fetched,changed,failed) VALUES (?,?,0,0,0)')
    .run(kind, now.toISOString());
  return Number(info.lastInsertRowid);
}

export function finishSyncRun(db, id, { fetched, changed, failed, error = null }, { now = new Date() } = {}) {
  db.prepare(
    'UPDATE sync_runs SET finished_at=?, fetched=?, changed=?, failed=?, error=? WHERE id=?'
  ).run(now.toISOString(), fetched, changed, failed, error, id);
}

export function listSyncRuns(db, limit = 20) {
  return db.prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT ?').all(limit);
}

export function lastSyncRun(db, kind) {
  return db.prepare('SELECT * FROM sync_runs WHERE kind = ? ORDER BY id DESC LIMIT 1').get(kind) ?? null;
}

export function insertCandidate(db, c, { now = new Date() } = {}) {
  const info = db
    .prepare(
      `INSERT OR IGNORE INTO candidates (full_name,stars,pushed_at,score,verdict,reason,discovered_at)
       VALUES (?,?,?,?,?,?,?)`
    )
    .run(c.full_name, c.stars ?? 0, c.pushed_at ?? null, c.score, c.verdict, c.reason, now.toISOString());
  // 同一轮里重复的仓库会被 UNIQUE 忽略，此时没有新行，返回 null 让调用方跳过
  return info.changes === 0 ? null : Number(info.lastInsertRowid);
}

export function listCandidates(db, { verdict } = {}) {
  if (verdict) {
    return db.prepare('SELECT * FROM candidates WHERE verdict=? ORDER BY score DESC').all(verdict);
  }
  return db.prepare('SELECT * FROM candidates ORDER BY discovered_at DESC, score DESC').all();
}

export function getCandidate(db, id) {
  return db.prepare('SELECT * FROM candidates WHERE id = ?').get(id);
}

/** 人工确认后才落库。这是 R3.3 与「不做清单第 7 条」的实现点。 */
export function confirmCandidate(db, id, { now = new Date() } = {}) {
  const c = getCandidate(db, id);
  if (!c) throw new Error(`候选不存在：${id}`);
  if (c.verdict === 'rejected') throw new Error(`候选 ${c.full_name} 已被拒绝，不能直接确认`);
  // 同一个仓库可能因为在不同时间被搜到而有不止一行候选（表上只按 full_name+discovered_at 去重）。
  // 只要有人拒绝过这个仓库，它的任何一行都不能再放它进地图，否则「拒绝」会被另一行绕过。
  const rejectedTwin = db
    .prepare("SELECT id FROM candidates WHERE full_name = ? AND verdict = 'rejected' LIMIT 1")
    .get(c.full_name);
  if (rejectedTwin) {
    throw new Error(`候选 ${c.full_name} 曾被拒绝（候选 #${rejectedTwin.id}），不能确认`);
  }

  const existing = db.prepare('SELECT id FROM resources WHERE full_name = ?').get(c.full_name);
  let resourceId = existing?.id;
  if (!resourceId) {
    const stale = isStale({ archived: 0, pushed_at: c.pushed_at }, now) ? 1 : 0;
    const info = db
      .prepare(
        'INSERT INTO resources (full_name,title,url,kind,stars,pushed_at,license,archived,synced_at,stale) VALUES (?,?,?,?,?,?,?,0,?,?)'
      )
      .run(c.full_name, c.full_name, `https://github.com/${c.full_name}`, 'repo', c.stars, c.pushed_at, null, now.toISOString(), stale);
    resourceId = Number(info.lastInsertRowid);
  }
  db.prepare('UPDATE candidates SET reviewed_at=? WHERE id=?').run(now.toISOString(), id);
  return { resourceId, fullName: c.full_name };
}

export function rejectCandidate(db, id, { now = new Date() } = {}) {
  const c = getCandidate(db, id);
  if (!c) throw new Error(`候选不存在：${id}`);
  db.prepare("UPDATE candidates SET verdict='rejected', reviewed_at=? WHERE id=?").run(now.toISOString(), id);
  return { ok: true };
}

export function countRows(db) {
  const t = (table) => db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c;
  return {
    layers: t('layers'),
    nodes: t('nodes'),
    node_deps: t('node_deps'),
    resources: t('resources'),
    node_resources: t('node_resources'),
    candidates: t('candidates'),
    sync_runs: t('sync_runs'),
    progress: t('progress'),
  };
}
