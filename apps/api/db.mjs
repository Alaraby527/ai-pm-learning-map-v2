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
import { loadLessons } from './seed/lessons.mjs';
import { NODE_CAPS } from './seed/direction.mjs';
import {
  isStale,
  viewRange,
  VIEW_DEFAULT,
  wikiSectionLabel,
  wikiDirLabel,
  JUDGE_DEFAULTS,
  INTERVIEW_SECTION,
  SELF_TEST_DIMENSIONS,
  selfTestLevel,
  JOB_TYPES,
  AI_DIRECTIONS,
  POSTURES,
  CODE_DEPTHS,
  PROFILE_SOURCES,
  capsFromSelfTest,
} from '../../packages/contracts/index.mjs';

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
  description TEXT NOT NULL DEFAULT '',
  topics_json TEXT NOT NULL DEFAULT '[]',
  discovered_at TEXT NOT NULL,
  reviewed_at TEXT,
  UNIQUE (full_name)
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

CREATE TABLE IF NOT EXISTS node_lessons (
  node_id TEXT PRIMARY KEY REFERENCES nodes(id),
  why TEXT NOT NULL,
  concepts_json TEXT NOT NULL,
  digest_json TEXT NOT NULL,
  task_json TEXT NOT NULL,
  template_json TEXT NOT NULL,
  recap_checks_json TEXT NOT NULL,
  deep_read_json TEXT NOT NULL,
  authored_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS node_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id TEXT NOT NULL REFERENCES nodes(id),
  q TEXT NOT NULL,
  answer_line TEXT NOT NULL,
  a TEXT NOT NULL,
  key_points TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('remember','understand','apply','analyze')),
  ordinal INTEGER NOT NULL,
  UNIQUE (node_id, ordinal)
);

CREATE TABLE IF NOT EXISTS node_quiz (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id TEXT NOT NULL REFERENCES nodes(id),
  kind TEXT NOT NULL CHECK (kind IN ('single','judge')),
  q TEXT NOT NULL,
  options_json TEXT NOT NULL,
  answer INTEGER NOT NULL,
  explain TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  UNIQUE (node_id, ordinal)
);

CREATE TABLE IF NOT EXISTS quiz_attempt (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id TEXT NOT NULL REFERENCES nodes(id),
  ordinal INTEGER NOT NULL,
  chosen INTEGER NOT NULL,
  correct INTEGER NOT NULL,
  at TEXT NOT NULL
);

-- 问答题作答。问答题没有标准选项，机器不判分：hit_json 是我自己对着要点清单勾的下标。
-- 漏掉的那几条由 hit 的补集算出来，不另存一份「我漏了什么」——两个来源早晚对不上。
CREATE TABLE IF NOT EXISTS question_attempt (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id TEXT NOT NULL REFERENCES nodes(id),
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  hit_json TEXT NOT NULL,
  at TEXT NOT NULL
);

-- 设置：一行一个 key。现在只装「判读用哪个模型」这一组，但做成通用的，
-- 免得以后每加一个开关就再开一张表。
-- value 列里可能存 API Key —— 所以读出来的口子只给掩码（见 getSettings）。
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 判读留痕：模型每次判完都记一行。
-- 为什么要留：模型会判错，而「它上次说我漏了哪几条」是用户唯一能事后复查的证据；
-- 不留痕的话，判错了只能凭印象吵，说不清是模型错还是自己错。
-- covered_json / missed_json 存的是要点下标数组，与 node_questions.key_points 对位。
CREATE TABLE IF NOT EXISTS judge_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id TEXT NOT NULL REFERENCES nodes(id),
  ordinal INTEGER NOT NULL,
  covered_json TEXT NOT NULL DEFAULT '[]',
  missed_json TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  error TEXT,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_judge_runs_node ON judge_runs(node_id, ordinal, at);

CREATE TABLE IF NOT EXISTS node_recap (
  node_id TEXT PRIMARY KEY REFERENCES nodes(id),
  text TEXT NOT NULL,
  checks_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS review_card (
  node_id TEXT PRIMARY KEY REFERENCES nodes(id),
  state TEXT NOT NULL CHECK (state IN ('new','learning','review','relearning')),
  ease REAL NOT NULL,
  interval_days REAL NOT NULL,
  due_at TEXT NOT NULL,
  lapses INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  last_grade INTEGER,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS review_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id TEXT NOT NULL REFERENCES nodes(id),
  grade INTEGER NOT NULL CHECK (grade IN (0,1,2,3)),
  state_before TEXT NOT NULL,
  interval_before REAL NOT NULL,
  at TEXT NOT NULL
);

-- 能力自测：一次测评每个维度一行，同一批行共享 at。没有「第几次」这种列 ——
-- 「最近一次」就是 at 最大的那批，多余的编号会在删记录时错位。
CREATE TABLE IF NOT EXISTS self_test (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dimension TEXT NOT NULL,
  score INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
  level TEXT NOT NULL CHECK (level IN ('weak','ok','strong')),
  at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_self_test_at ON self_test(at);
CREATE INDEX IF NOT EXISTS idx_nodes_layer ON nodes(layer_id);
CREATE INDEX IF NOT EXISTS idx_deps_next ON node_deps(next_id);
CREATE INDEX IF NOT EXISTS idx_candidates_verdict ON candidates(verdict);
CREATE INDEX IF NOT EXISTS idx_questions_node ON node_questions(node_id);
CREATE INDEX IF NOT EXISTS idx_question_attempt ON question_attempt(node_id, ordinal);
CREATE INDEX IF NOT EXISTS idx_review_due ON review_card(due_at);
CREATE INDEX IF NOT EXISTS idx_review_log_node ON review_log(node_id);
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

/**
 * 补列。`CREATE TABLE IF NOT EXISTS` 对**已存在**的表一个字段都不会加，
 * 所以给老库加列必须单独走 ALTER TABLE —— 否则本地那个 data/app.db 里
 * node_questions 会缺 answer_line，seed 一插入就报 "no column named answer_line"。
 */
function addColumnIfMissing(db, table, column, decl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${decl}`);
  }
}

export function migrate(db) {
  db.exec(SCHEMA);
  addColumnIfMissing(db, 'node_questions', 'answer_line', "TEXT NOT NULL DEFAULT ''");
  db.exec('CREATE INDEX IF NOT EXISTS idx_quiz_attempt ON quiz_attempt(node_id, ordinal)');

  // 方向画像与节点权属（2026-12-16）。类目与刻度在 contracts 里，这里只存用户填的那一行与收到的权。
  db.exec(`
    CREATE TABLE IF NOT EXISTS direction_profile (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS node_capabilities (
      node_id TEXT NOT NULL,
      cap TEXT NOT NULL,
      weight INTEGER NOT NULL CHECK (weight >= 1 AND weight <= 3),
      PRIMARY KEY (node_id, cap)
    );
    CREATE INDEX IF NOT EXISTS idx_node_caps_cap ON node_capabilities(cap);
  `);

  // 候选池：先补两列，再收敛成「一个仓库一行」。
  //
  // 顺序不能反：`CREATE UNIQUE INDEX` 在还有重复行时会直接抛错，所以必须先 dedupe。
  // 老表上的 `UNIQUE (full_name, discovered_at)` 挡不住重复 —— 每轮发现都会盖一个新时间戳，
  // 同一个仓库就再进一行（实测 82 个仓库攒出 276 行，页面上同一个 dify 出现四次）。
  // 去重时保留哪一行：**已拒绝的优先**（那是人的决定，不能被后来的一轮同步顶掉），否则留最新的。
  addColumnIfMissing(db, 'candidates', 'description', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'candidates', 'topics_json', "TEXT NOT NULL DEFAULT '[]'");
  db.exec(`
    DELETE FROM candidates WHERE id NOT IN (
      SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (
          PARTITION BY full_name ORDER BY (verdict = 'rejected') DESC, discovered_at DESC, id DESC
        ) AS rn FROM candidates
      ) WHERE rn = 1
    )
  `);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_candidates_full_name ON candidates(full_name)');

  // 把「机器自己拒掉的」候选还给用户。
  //
  // 2026-12-13 发现：`verdictFor()` 原来对 score < 0.55 直接返回 'rejected'，于是 16 个仓库
  // 被机器悄悄丢掉，用户一次都没见过。丢掉的里面有专门写给 AI 产品经理的资源库、1519 star
  // 的中文提示词指南、Advanced RAG 课程——它们只是 star 少、更新慢，公式里 star 占 50%。
  //
  // 判据很干净：`reviewed_at IS NULL` 说明没人点过这个按钮。人手点的「拒绝」一定会写
  // `reviewed_at`（见 rejectCandidate），所以这条 UPDATE 绝不会把人的决定翻回来。
  // 幂等：第二次跑时已经没有满足条件的行。
  db.exec("UPDATE candidates SET verdict = 'pending' WHERE verdict = 'rejected' AND reviewed_at IS NULL");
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

  const lessonReport = seedLessons(db, { now });
  if (lessonReport.skipped.length) {
    for (const s of lessonReport.skipped) {
      console.warn(`[seed] 跳过课程 ${s.file}：${s.problems.join('；')}`);
    }
  }
  return db;
}

/**
 * 装载课程内容。每次调用全量重载（课程是内容，不是用户进度，覆盖安全）。
 * 结构性不合格的文件会被跳过并写进返回报告的 skipped 里——测试断言 skipped 必须为空，
 * 服务端只记一行警告，好让写手还没写完的目录不至于把服务卡住。
 */
export function seedLessons(db, { now = new Date() } = {}) {
  const { lessons, skipped } = loadLessons();
  for (const lesson of lessons) insertLesson(db, lesson, { now });
  return { loaded: lessons.length, skipped };
}

export function initDb(file, opts = {}) {
  const db = openDb(file);
  migrate(db);
  seed(db, opts);
  seedNodeCapabilities(db);
  return db;
}

// ── 读 ───────────────────────────────────────────────────────────

/** 一次取出地图全部数据。进度用 LEFT JOIN，缺省为 todo。视图之间互不相交，见 packages/contracts 的 VIEW_LAYER_RANGE。 */
/**
 * 每个节点被多少道面试真题点到。**派生量，不落列。**
 *
 * 依据是 node_wiki 里人工挂的那 155 条映射（真题 → 节点），不是靠关键词去猜。
 * 猜出来的权重最难查：数字变了，没人能说清是哪篇真题、哪句话把它加上去的。
 *
 * 反过来，这个数也不是「重要性」本身 —— 它是「被问到过几次」。
 * 一道真题常挂 1–2 个节点（同一场面试里连着问的那几个知识点），所以它同时也是
 * 一张「哪几个知识点会被一起问」的图。
 */
export function interviewHits(db) {
  ensureWiki(db);
  const rows = db
    .prepare(
      `SELECT nw.node_id AS nodeId, COUNT(*) AS hits
           FROM node_wiki nw JOIN wiki_docs d ON d.id = nw.doc_id
          WHERE d.section = ?
          GROUP BY nw.node_id`
    )
    .all(INTERVIEW_SECTION);
  return new Map(rows.map((r) => [r.nodeId, r.hits]));
}

/** 某个节点被哪几道真题点到（题目标题本身就是知识点，点开是原文）。 */
export function interviewDocsForNode(db, nodeId) {
  ensureWiki(db);
  return db
    .prepare(
      `SELECT d.id AS docId, d.path, d.title, d.chars, nw.note
           FROM node_wiki nw JOIN wiki_docs d ON d.id = nw.doc_id
          WHERE nw.node_id = ? AND d.section = ?
          ORDER BY d.title`
    )
    .all(nodeId, INTERVIEW_SECTION);
}

export function getMap(db, { view = VIEW_DEFAULT } = {}) {
  const { min, max } = viewRange(view);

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
       WHERE l.ordinal BETWEEN ? AND ?
       ORDER BY l.ordinal, n.est_minutes DESC, n.id`
    )
    .all(min, max);

  const byLayer = new Map(layers.map((l) => [l.id, l]));
  // 面试命中数跟着节点一起下发：卡片上要显示「真题问过几次」，
  // 让前端为每个节点再打一次接口，48 个节点就是 48 次往返。
  const hits = interviewHits(db);
  for (const n of nodeRows) {
    const { created_at, updated_at, ...rest } = n;
    byLayer.get(n.layer_id)?.nodes.push({ ...rest, interviewHits: hits.get(n.id) ?? 0 });
  }

  // 视图没覆盖到的层不返回，否则前端会渲染出「这一档里还有两层」的错觉。
  const stats = getStats(db, { min, max });
  return {
    view,
    layers: layers.filter((l) => l.ordinal >= min && l.ordinal <= max),
    stats,
    syncedAt: latestSyncedAt(db),
  };
}

/** 只统计该视图覆盖到的层，避免「入门视图进度永远是 30%」这种误导。 */
export function getStats(db, { min = 1, max = 5 } = {}) {
  const row = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM nodes n JOIN layers l ON l.id=n.layer_id WHERE l.ordinal BETWEEN ? AND ?) AS nodeCount,
         (SELECT COUNT(*) FROM nodes n JOIN layers l ON l.id=n.layer_id WHERE l.ordinal BETWEEN ? AND ? AND n.depth='core') AS coreCount,
         (SELECT COUNT(*) FROM progress p JOIN nodes n ON n.id=p.node_id JOIN layers l ON l.id=n.layer_id
            WHERE l.ordinal BETWEEN ? AND ? AND p.status='done') AS doneCount,
         (SELECT COUNT(*) FROM resources) AS resourceCount,
         (SELECT COUNT(*) FROM resources WHERE stale=1) AS staleCount,
         (SELECT COUNT(*) FROM candidates WHERE verdict='pending') AS pendingCandidates
      `
    )
    .get(min, max, min, max, min, max);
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
  // 真题清单跟着节点走：节点页要能直接说「这块被问过 N 次，具体是这几道」。
  const interview = { hitCount: 0, practiceCount: 0, docs: [] };
  // 每道真题只带「能不能练 / 几条要点 / 上次练成什么样」，参考答案全文在判读时再取 ——
  // 一个节点最多挂 12 道题，把 12 份正文塞进首屏 payload 只会让页面更慢。
  const docs = interviewDocsForNode(db, id).map((d) => {
    const qa = getInterviewQa(db, d.docId);
    const last = lastInterviewAttempt(db, d.docId);
    return {
      ...d,
      hasAnswer: Boolean(qa?.hasAnswer),
      // 要点要下发：作答框得把这几条画成勾选框，不然「判我漏了哪条」就没有可勾的东西。
      // 参考答案**不**下发 —— 那是要看答案那一步才给的（闭卷）。
      keyPoints: qa?.keyPoints ?? [],
      keyPointCount: qa?.keyPoints?.length ?? 0,
      difficulty: qa?.difficulty ?? null,
      stars: qa?.stars ?? null,
      frequency: qa?.frequency ?? null,
      attempt: last
        ? { text: last.text, hit: last.hit, missed: last.missed, note: last.note, at: last.at, error: last.error }
        : null,
    };
  });
  interview.docs = docs;
  interview.hitCount = docs.length;
  interview.practiceCount = docs.filter((d) => d.hasAnswer).length;
  return { node: { ...node, status: progress?.status ?? 'todo' }, layer, prereqs, unlocks, resources, interview };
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

/**
 * 记一条候选。**按仓库名 upsert，不新增重复行。**
 *
 * 老实现用 `INSERT OR IGNORE`，靠 `UNIQUE(full_name, discovered_at)` 挡重复 —— 可那对约束里带着时间戳，
 * 每轮发现都是新时间戳，等于没挡。于是同一个 dify 攒出四行，候选池从「82 个仓库」长成「276 行」。
 *
 * 现在的规矩：
 *  - 同一个仓库只留一行，star / 推送时间 / 得分 / 描述 / 主题按最新一轮刷新
 *  - `rejected` 是**人的决定**，后面每一轮同步都不许把它改回来（用户拒绝过的噪音不许复活）
 *  - 返回 null 表示「不是新仓库」，调用方据此把 `inserted` 只算新增
 */
export function insertCandidate(db, c, { now = new Date() } = {}) {
  const existing = db.prepare('SELECT id, verdict, reviewed_at FROM candidates WHERE full_name = ?').get(c.full_name);
  const topics = JSON.stringify(c.topics ?? []);
  const description = c.description ?? '';

  if (existing) {
    const keepVerdict = existing.verdict === 'rejected' || existing.reviewed_at !== null;
    db.prepare(
      `UPDATE candidates
          SET stars = ?, pushed_at = ?, score = ?, reason = ?, description = ?, topics_json = ?,
              verdict = CASE WHEN ? THEN verdict ELSE ? END,
              discovered_at = ?
        WHERE id = ?`
    ).run(
      c.stars ?? 0, c.pushed_at ?? null, c.score, c.reason, description, topics,
      keepVerdict ? 1 : 0, c.verdict, now.toISOString(), existing.id
    );
    return null;
  }

  const info = db
    .prepare(
      `INSERT INTO candidates (full_name,stars,pushed_at,score,verdict,reason,description,topics_json,discovered_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(c.full_name, c.stars ?? 0, c.pushed_at ?? null, c.score, c.verdict, c.reason, description, topics, now.toISOString());
  return Number(info.lastInsertRowid);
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
  // 候选表现在按 full_name 唯一（2026-12-13 去重后），同一个仓库只有一行，
  // 所以「拒绝过就能被另一行绕过」这个洞已经堵上。这段保留成一道双保险：
  // 万一将来有人把唯一索引去掉，拒绝仍然不能被绕过。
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

// ---------------------------------------------------------------------------
// 学习闭环：课程 / 自测 / 复述 / 复习调度
//
// 契约见 AGENTS.md「学习法」与 docs/learning-methods.md §6。
// due_at 存成 ISO 字符串（答错时是当天 23:59），比较一律用 substr(due_at,1,10)，
// 这样「当天回炉」和「隔 N 天」能在同一条查询里正确排序。
// ---------------------------------------------------------------------------

/** 本地日期（Asia/Shanghai）的 YYYY-MM-DD。复习队列按天比较，不用 UTC。 */
export function todayStr(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
}

function dayAfter(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function parseJson(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** 写入一个节点的课。同一节点重复写入会整份替换（幂等，供 seed 复跑）。 */
export function insertLesson(db, lesson, { now = new Date() } = {}) {
  const { node_id: nodeId, why, concepts, digest, task, template, recap_checks: recapChecks, deep_read: deepRead } = lesson;
  if (!nodeId || typeof why !== 'string') throw new Error('课缺少 node_id 或 why');
  db.prepare('DELETE FROM node_questions WHERE node_id = ?').run(nodeId);
  db.prepare('DELETE FROM node_quiz WHERE node_id = ?').run(nodeId);
  db.prepare('DELETE FROM node_lessons WHERE node_id = ?').run(nodeId);
  db.prepare(
    `INSERT INTO node_lessons (node_id,why,concepts_json,digest_json,task_json,template_json,recap_checks_json,deep_read_json,authored_at)
     VALUES (?,?,?,?,?,?,?,?,?)`
  ).run(
    nodeId,
    why,
    JSON.stringify(concepts ?? []),
    JSON.stringify(digest ?? []),
    JSON.stringify(task ?? {}),
    JSON.stringify(template ?? {}),
    JSON.stringify(recapChecks ?? []),
    JSON.stringify(deepRead ?? []),
    now.toISOString()
  );
  const questions = lesson.questions ?? [];
  const ins = db.prepare(
    'INSERT INTO node_questions (node_id,q,answer_line,a,key_points,level,ordinal) VALUES (?,?,?,?,?,?,?)'
  );
  questions.forEach((q, i) => {
    ins.run(nodeId, q.q, q.answer_line, q.a, JSON.stringify(q.key_points ?? []), q.level, i + 1);
  });
  const quiz = lesson.quiz ?? [];
  const insQuiz = db.prepare(
    'INSERT INTO node_quiz (node_id,kind,q,options_json,answer,explain,ordinal) VALUES (?,?,?,?,?,?,?)'
  );
  quiz.forEach((item, i) => {
    insQuiz.run(nodeId, item.kind, item.q, JSON.stringify(item.options ?? []), item.answer, item.explain, i + 1);
  });
  ensureReviewCard(db, nodeId, { now });
  return { nodeId, questions: questions.length, quiz: quiz.length };
}

/** 读一个节点的完整课（含题目与客观题）；没有课返回 null。 */
export function getLesson(db, nodeId) {
  const row = db.prepare('SELECT * FROM node_lessons WHERE node_id = ?').get(nodeId);
  if (!row) return null;
  const attempts = new Map(
    db
      .prepare('SELECT ordinal, chosen, correct, at FROM quiz_attempt WHERE node_id = ? ORDER BY id')
      .all(nodeId)
      .map((a) => [a.ordinal, a])
  );
  // 问答题只留最后一次：错题本判的是「最后一次答成什么样」，历史留着只会让回放时不知道显示哪一条。
  const answerRows = db
    .prepare('SELECT ordinal, text, hit_json, at FROM question_attempt WHERE node_id = ? ORDER BY id')
    .all(nodeId);
  const lastAnswer = new Map(answerRows.map((a) => [a.ordinal, a]));
  return {
    nodeId: row.node_id,
    why: row.why,
    concepts: parseJson(row.concepts_json, []),
    digest: parseJson(row.digest_json, []),
    task: parseJson(row.task_json, {}),
    template: parseJson(row.template_json, {}),
    recapChecks: parseJson(row.recap_checks_json, []),
    deepRead: parseJson(row.deep_read_json, []),
    authoredAt: row.authored_at,
    // 闭卷：没作答过的题**不下发答案**。
    //
    // 用户原话（2026-12-13）：「现在的问题是没有闭环，自测题你直接给了正确答案」。
    // 原来答案随页面一起下来、只是用 `hidden` 挡住 —— 那不算闭卷，只是把答案藏在一个
    // 按 Ctrl+U 就能看见的地方。现在没作答的题 `answer_line` / `a` 一律是 null，
    // 答案在「对完了，看答案」这一步由 POST /api/answer 的响应给回来。
    // 作答过的题（重做/回看）照常下发，因为他已经看过一次了。
    questions: db
      .prepare('SELECT id, q, answer_line, a, key_points, level, ordinal FROM node_questions WHERE node_id = ? ORDER BY ordinal')
      .all(nodeId)
      .map((q) => {
        const seen = lastAnswer.has(q.ordinal);
        return {
          ...q,
          key_points: parseJson(q.key_points, []),
          revealed: seen,
          answer_line: seen ? q.answer_line : null,
          a: seen ? q.a : null,
        };
      }),
    // 上次写了什么、勾了哪几条，跟着题目一起给前端 —— 否则刷新一次就把自己写的东西清空了。
    answers: [...lastAnswer.values()]
      .map((a) => ({ ordinal: a.ordinal, text: a.text, hit: parseJson(a.hit_json, []), at: a.at }))
      .sort((x, y) => x.ordinal - y.ordinal),
    // 判过没有、选了什么，跟着题目一起给前端 —— 否则刷新一次就忘了自己错过哪道。
    quiz: db
      .prepare('SELECT id, kind, q, options_json, answer, explain, ordinal FROM node_quiz WHERE node_id = ? ORDER BY ordinal')
      .all(nodeId)
      .map((z) => {
        const a = attempts.get(z.ordinal);
        return {
          ...z,
          options: parseJson(z.options_json, []),
          lastChosen: a?.chosen ?? null,
          lastCorrect: a ? a.correct === 1 : null,
          answeredAt: a?.at ?? null,
        };
      }),
  };
}

/**
 * 记一次客观题作答。客观题是机器判分的，答错要能进错题本，所以每次作答都留痕。
 * `chosen` 越界直接抛错，而不是写进去一条判不出对错的记录。
 */
export function recordQuizAttempt(db, nodeId, ordinal, chosen, { now = new Date() } = {}) {
  const item = db.prepare('SELECT options_json, answer FROM node_quiz WHERE node_id = ? AND ordinal = ?').get(nodeId, ordinal);
  if (!item) throw new Error(`这个节点没有第 ${ordinal} 道客观题：${nodeId}`);
  const count = parseJson(item.options_json, []).length;
  if (!Number.isInteger(chosen) || chosen < 0 || chosen >= count) {
    throw new Error(`选项下标越界：${chosen}（共 ${count} 个选项）`);
  }
  const correct = chosen === item.answer ? 1 : 0;
  db.prepare('INSERT INTO quiz_attempt (node_id,ordinal,chosen,correct,at) VALUES (?,?,?,?,?)').run(
    nodeId,
    ordinal,
    chosen,
    correct,
    now.toISOString()
  );
  // 答错也把节点排回今天的复习队列 —— 客观题、问答题、面试真题三条入口都得接上这一根线，
  // 否则「错题」只进错题本，复习队列却照原来的节奏走。
  const review = correct === 1 ? null : markNodeForReview(db, nodeId, { now });
  return { nodeId, ordinal, chosen, correct: correct === 1, answer: item.answer, review };
}

/** 错题本：只列各节点最后作答为错、且此后没答对过的题。 */
export function listWrongQuiz(db) {
  return db
    .prepare(
      `SELECT z.node_id AS nodeId, z.ordinal, z.q, z.options_json AS optionsJson, z.answer, z.explain,
              n.title AS nodeTitle, a.chosen, a.at
       FROM quiz_attempt a
       JOIN node_quiz z ON z.node_id = a.node_id AND z.ordinal = a.ordinal
       JOIN nodes n ON n.id = z.node_id
       WHERE a.id = (SELECT MAX(id) FROM quiz_attempt b WHERE b.node_id = a.node_id AND b.ordinal = a.ordinal)
         AND a.correct = 0
       ORDER BY a.at DESC`
    )
    .all()
    .map((r) => ({ ...r, options: parseJson(r.optionsJson, []), optionsJson: undefined }));
}

/**
 * 漏掉的要点 = 全部要点 − 我勾上的那几条。
 * 「漏了什么」只在这一处定义：落库时算一次、读错题本时再算一次，
 * 两处各写一遍迟早会分叉（改了一处忘了另一处，错题本和当场的提示就对不上）。
 */
function missedPoints(total, hit) {
  const set = new Set(hit);
  return [...Array(total).keys()].filter((i) => !set.has(i));
}

// ── 判读设置 ────────────────────────────────────────────────────
//
// 用户 2026-12-13 拍板「接一个模型来真判」。这个站零依赖、只连本机，
// 所以模型只能是他自己填的一个 OpenAI 兼容接口。
//
// 两条硬规矩：
//   1. **明文 Key 只在 getJudgeConfig 里出现**，给调用方拿去发请求；任何回到浏览器的
//      路径（getSettings、错误消息、日志）都只给掩码。Key 泄给前端 = 写进了 DevTools
//      和截图里。
//   2. 没配 Key 是**正常状态**，不是错误。整个功能退回「自己勾」，页面照常用。

const SETTING_KEYS = Object.freeze({
  baseUrl: 'judge_base_url',
  model: 'judge_model',
  apiKey: 'judge_api_key',
});

/** 掩码：只留头尾，中间不看。短到没法掩的直接全遮，别漏出一半。 */
function maskKey(key) {
  const s = String(key ?? '');
  if (!s) return '';
  if (s.length <= 12) return '•'.repeat(s.length);
  return `${s.slice(0, 4)}${'•'.repeat(Math.min(12, s.length - 8))}${s.slice(-4)}`;
}

/**
 * 给浏览器看的设置：**永远不含明文 Key**。
 * `hasKey` 才是页面该判断的东西 —— 有 Key 时输入框留空、占位符显示掩码，
 * 用户不重填就保持原值（见 saveSettings 的 `undefined` 语义）。
 */
export function getSettings(db) {
  const rows = db.prepare('SELECT key, value FROM app_settings').all();
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const apiKey = map.get(SETTING_KEYS.apiKey) ?? '';
  return {
    baseUrl: map.get(SETTING_KEYS.baseUrl) || JUDGE_DEFAULTS.baseUrl,
    model: map.get(SETTING_KEYS.model) || JUDGE_DEFAULTS.model,
    hasKey: Boolean(apiKey),
    keyMask: maskKey(apiKey),
  };
}

/**
 * 给发请求的人看：含明文 Key。
 * 只有 judge.mjs 该调这个函数 —— 别在 server.mjs 里顺手拿它去拼响应。
 */
export function getJudgeConfig(db) {
  const rows = db.prepare('SELECT key, value FROM app_settings').all();
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    baseUrl: (map.get(SETTING_KEYS.baseUrl) || JUDGE_DEFAULTS.baseUrl).replace(/\/+$/, ''),
    model: map.get(SETTING_KEYS.model) || JUDGE_DEFAULTS.model,
    apiKey: map.get(SETTING_KEYS.apiKey) ?? '',
  };
}

/**
 * 存设置。
 *
 * `apiKey` 的三态是这里唯一容易搞错的地方：
 *   - `undefined` → **不动**原值（用户没重填，占位符显示的是掩码，不代表他想清空）
 *   - `''`        → 清空（他明确想关掉这个功能）
 *   - 非空字符串   → 覆盖
 * 把 `undefined` 当成空串处理，会导致「改一下模型名，Key 就没了」。
 */
export function saveSettings(db, patch, { now = new Date() } = {}) {
  const ts = now.toISOString();
  const up = db.prepare(
    'INSERT INTO app_settings (key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at'
  );
  if (typeof patch.baseUrl === 'string') {
    const v = patch.baseUrl.trim().replace(/\/+$/, '');
    up.run(SETTING_KEYS.baseUrl, v, ts);
  }
  if (typeof patch.model === 'string') up.run(SETTING_KEYS.model, patch.model.trim(), ts);
  if (patch.apiKey !== undefined) up.run(SETTING_KEYS.apiKey, String(patch.apiKey).trim(), ts);
  return getSettings(db);
}

/** 记一次判读。失败也记 —— 失败的原因本身就是要给他看的东西。 */
export function recordJudgeRun(db, run, { now = new Date() } = {}) {
  db.prepare(
    'INSERT INTO judge_runs (node_id,ordinal,covered_json,missed_json,note,model,error,at) VALUES (?,?,?,?,?,?,?,?)'
  ).run(
    run.nodeId,
    run.ordinal,
    JSON.stringify(run.covered ?? []),
    JSON.stringify(run.missed ?? []),
    run.note ?? '',
    run.model ?? '',
    run.error ?? null,
    now.toISOString()
  );
}

/** 这道题最近一次判读（含失败的）。错题本用它回答「模型当时说漏了哪几条」。 */
export function lastJudgeRun(db, nodeId, ordinal) {
  const row = db
    .prepare('SELECT * FROM judge_runs WHERE node_id = ? AND ordinal = ? ORDER BY id DESC LIMIT 1')
    .get(nodeId, ordinal);
  if (!row) return null;
  return {
    nodeId: row.node_id,
    ordinal: row.ordinal,
    covered: parseJson(row.covered_json, []),
    missed: parseJson(row.missed_json, []),
    note: row.note,
    model: row.model,
    error: row.error,
    at: row.at,
  };
}

/**
 * 记一次问答题作答。
 *
 * 这里**不判分**：问答题没有标准选项，用户拍板的是「不做机器判分，把要点变成清单自己打勾」。
 * 所以 `hit` 是用户对着要点清单勾出来的下标，服务端只做两件事：校验下标合法、算出漏了哪几条。
 * 下标越界直接抛错，而不是写进去一条算不清楚的记录 —— 和 recordQuizAttempt 一个态度。
 */
export function recordQuestionAttempt(db, nodeId, ordinal, text, hit, { now = new Date() } = {}) {
  const item = db
    .prepare('SELECT key_points FROM node_questions WHERE node_id = ? AND ordinal = ?')
    .get(nodeId, ordinal);
  if (!item) throw new Error(`这个节点没有第 ${ordinal} 道问答题：${nodeId}`);
  if (typeof text !== 'string' || !text.trim()) throw new Error('先写下你的回答，再对要点：text 不能为空');
  const total = parseJson(item.key_points, []).length;
  const clean = [...new Set((Array.isArray(hit) ? hit : []).map(Number))].sort((a, b) => a - b);
  for (const i of clean) {
    if (!Number.isInteger(i) || i < 0 || i >= total) {
      throw new Error(`要点下标越界：${i}（这题共 ${total} 条要点）`);
    }
  }
  db.prepare('INSERT INTO question_attempt (node_id,ordinal,text,hit_json,at) VALUES (?,?,?,?,?)').run(
    nodeId,
    ordinal,
    text,
    JSON.stringify(clean),
    now.toISOString()
  );
  const missed = missedPoints(total, clean);
  // 只有漏了要点才回炉。全都答到了还硬拉回复习队列，会让「答对」也变成负担。
  const review = missed.length ? markNodeForReview(db, nodeId, { now }) : null;
  // 答案在这里才交出去 —— 闭卷的实现点。见 getLesson 里那段注释。
  const full = db
    .prepare('SELECT answer_line, a FROM node_questions WHERE node_id = ? AND ordinal = ?')
    .get(nodeId, ordinal);
  return {
    nodeId,
    ordinal,
    text,
    hit: clean,
    missed,
    wrong: missed.length > 0,
    review,
    answerLine: full?.answer_line ?? '',
    answer: full?.a ?? '',
  };
}

/**
 * 错题本（问答题那半本）：只列各节点最后一次作答里**漏了要点**的题，
 * 之后重新答全了的会自己消失 —— 和客观题一样判「最后一次」，不是「曾经错过」。
 */
export function listWrongAnswers(db) {
  return db
    .prepare(
      `SELECT a.node_id AS nodeId, a.ordinal, a.text, a.hit_json AS hitJson, a.at,
              q.q, q.answer_line AS answerLine, q.a, q.key_points AS keyPoints, q.level,
              n.title AS nodeTitle
       FROM question_attempt a
       JOIN node_questions q ON q.node_id = a.node_id AND q.ordinal = a.ordinal
       JOIN nodes n ON n.id = a.node_id
       WHERE a.id = (SELECT MAX(id) FROM question_attempt b WHERE b.node_id = a.node_id AND b.ordinal = a.ordinal)
       ORDER BY a.at DESC`
    )
    .all()
    .map((r) => {
      const keyPoints = parseJson(r.keyPoints, []);
      const hit = parseJson(r.hitJson, []);
      return {
        nodeId: r.nodeId,
        nodeTitle: r.nodeTitle,
        ordinal: r.ordinal,
        q: r.q,
        level: r.level,
        text: r.text,
        answerLine: r.answerLine,
        a: r.a,
        keyPoints,
        hit,
        missed: missedPoints(keyPoints.length, hit),
        at: r.at,
      };
    })
    .filter((r) => r.missed.length > 0);
}

export function getRecap(db, nodeId) {
  const row = db.prepare('SELECT * FROM node_recap WHERE node_id = ?').get(nodeId);
  if (!row) return null;
  return { nodeId: row.node_id, text: row.text, checks: parseJson(row.checks_json, []), updatedAt: row.updated_at };
}

export function setRecap(db, nodeId, text, checks, { now = new Date() } = {}) {
  if (!db.prepare('SELECT 1 FROM nodes WHERE id = ?').get(nodeId)) throw new Error(`节点不存在：${nodeId}`);
  db.prepare(
    `INSERT INTO node_recap (node_id,text,checks_json,updated_at) VALUES (?,?,?,?)
     ON CONFLICT(node_id) DO UPDATE SET text=excluded.text, checks_json=excluded.checks_json, updated_at=excluded.updated_at`
  ).run(nodeId, String(text ?? ''), JSON.stringify(checks ?? []), now.toISOString());
  return getRecap(db, nodeId);
}

/** 没有复习卡就建一张（新卡当天到期，直接进今天的队列）。 */
export function ensureReviewCard(db, nodeId, { now = new Date() } = {}) {
  const existing = db.prepare('SELECT * FROM review_card WHERE node_id = ?').get(nodeId);
  if (existing) return existing;
  db.prepare(
    `INSERT INTO review_card (node_id,state,ease,interval_days,due_at,lapses,reps,last_grade,updated_at)
     VALUES (?,'new',2.5,0,?,0,0,NULL,?)`
  ).run(nodeId, todayStr(now), now.toISOString());
  return db.prepare('SELECT * FROM review_card WHERE node_id = ?').get(nodeId);
}

export function getReviewCard(db, nodeId) {
  const card = db.prepare('SELECT * FROM review_card WHERE node_id = ?').get(nodeId);
  if (!card) return null;
  return {
    nodeId: card.node_id,
    state: card.state,
    ease: card.ease,
    intervalDays: card.interval_days,
    dueAt: card.due_at,
    lapses: card.lapses,
    reps: card.reps,
    lastGrade: card.last_grade,
    updatedAt: card.updated_at,
  };
}

/**
 * 打分并推进复习卡（ease 版 MVP）。
 * 0 忘了 / 1 难 = 答错：ease -0.2（下限 1.3），当天 23:59 回炉，state=relearning。
 * 2 记得 / 3 简单 = 答对：interval = max(1, round(上次间隔 × ease))，3 额外乘 1.3、ease +0.15（上限 2.8）。
 */
export function gradeReview(db, nodeId, grade, { now = new Date() } = {}) {
  const g = Number(grade);
  if (![0, 1, 2, 3].includes(g)) throw new Error(`非法评分：${grade}（只能是 0/1/2/3）`);
  const card = ensureReviewCard(db, nodeId, { now });
  const today = todayStr(now);
  const correct = g >= 2;
  let ease = card.ease;
  let interval;
  let state;
  let lapses = card.lapses;
  if (!correct) {
    ease = Math.max(1.3, ease - 0.2);
    interval = 0;
    state = 'relearning';
    lapses += 1;
  } else {
    if (g === 3) ease = Math.min(2.8, ease + 0.15);
    // 契约（AGENTS.md）：新卡或上次间隔不足 1 天时，先给 1 天——第一次复习不该隔太久。
    const fresh = card.state === 'new' || card.interval_days < 1;
    const next = fresh ? 1 : card.interval_days * ease * (g === 3 ? 1.3 : 1.0);
    interval = Math.min(180, Math.max(1, Math.round(next)));
    state = 'review';
  }
  const dueAt = correct ? dayAfter(today, interval) : `${today}T23:59:00`;
  db.prepare(
    'UPDATE review_card SET state=?,ease=?,interval_days=?,due_at=?,lapses=?,reps=?,last_grade=?,updated_at=? WHERE node_id=?'
  ).run(state, ease, interval, dueAt, lapses, card.reps + 1, g, now.toISOString(), nodeId);
  db.prepare('INSERT INTO review_log (node_id,grade,state_before,interval_before,at) VALUES (?,?,?,?,?)').run(
    nodeId,
    g,
    card.state,
    card.interval_days,
    now.toISOString()
  );
  return getReviewCard(db, nodeId);
}

/**
 * 把节点排回今天的复习队列 —— 错题与复习队列之间的那根线。
 *
 * 之前这两套机制是断的：错题进了错题本，复习队列却按原来的节奏走，
 * 于是「做错的题」和「该复习的节点」是两个互不相干的列表。
 *
 * **今天已经在队列里了就不再扣一次。** 同一个节点上四道题全错会调到这儿四次，
 * 每次都 grade(0) 就会让 ease 连掉四次、lapses 记成 4 —— 那会让这张卡以后几乎不再出现，
 * 恰好和「错的要多看」相反。所以只在它还没排进今天时才算一次「忘了」。
 */
export function markNodeForReview(db, nodeId, { now = new Date() } = {}) {
  ensureReviewCard(db, nodeId, { now });
  const card = getReviewCard(db, nodeId);
  const today = todayStr(now);
  // 新卡 / 从没进过队列的卡（reps === 0）不能算「本来就在队列里」：
  // 首页只列 reps > 0 的卡，若在这里提前返回，它会被标成 alreadyDue 却永远不出现。
  if (card.reps > 0 && card.dueAt.slice(0, 10) <= today) return { ...card, alreadyDue: true };
  return { ...gradeReview(db, nodeId, 0, { now }), alreadyDue: false };
}

/** 今天到期的复习卡（跨节点混排），带节点标题与层，供首页队列直接渲染。 */
export function listDueReviews(db, { today = todayStr(), limit = 20 } = {}) {
  return db
    .prepare(
      `SELECT c.node_id, c.state, c.ease, c.interval_days, c.due_at, c.reps, c.lapses,
              n.title, n.layer_id, n.est_minutes,
              (SELECT COUNT(*) FROM node_lessons l WHERE l.node_id = c.node_id) AS has_lesson
         FROM review_card c
         JOIN nodes n ON n.id = c.node_id
        WHERE substr(c.due_at, 1, 10) <= ?
          -- 没打过分的卡不算「该复习」：它只是还没学过的东西。
          -- 少了这一条，新人打开首页会看到 48 张「第 0 次复习」的卡在排队。
          AND c.reps > 0
        ORDER BY c.due_at, c.node_id
        LIMIT ?`
    )
    .all(today, limit)
    .map((r) => ({
      nodeId: r.node_id,
      title: r.title,
      layerId: r.layer_id,
      estMinutes: r.est_minutes,
      state: r.state,
      ease: r.ease,
      intervalDays: r.interval_days,
      dueAt: r.due_at,
      reps: r.reps,
      lapses: r.lapses,
      hasLesson: r.has_lesson > 0,
    }));
}

export function countLearnRows(db, { today = todayStr() } = {}) {
  const t = (table) => db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c;
  return {
    node_lessons: t('node_lessons'),
    node_questions: t('node_questions'),
    node_recap: t('node_recap'),
    review_card: t('review_card'),
    review_log: t('review_log'),
    due_today: db.prepare('SELECT COUNT(*) AS c FROM review_card WHERE substr(due_at,1,10) <= ? AND reps > 0').get(today).c,
  };
}

// ── 外部知识库原文（AIPM-Wiki，CC BY-NC-SA 4.0）─────────────────────────
// 为什么表在这里建而不是写进 SCHEMA：这批数据是可选的（没有它站点照常跑），
// 而且导入脚本可以随时重跑。用 WeakSet 保证「每个 db 句柄只建一次」，
// 这样 :memory: 的测试库也能直接用。
const WIKI_SCHEMA = `
CREATE TABLE IF NOT EXISTS wiki_docs (
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  section TEXT NOT NULL,
  title TEXT NOT NULL,
  chars INTEGER NOT NULL,
  source TEXT NOT NULL,
  license TEXT NOT NULL,
  source_url TEXT,
  markdown TEXT NOT NULL,
  html TEXT NOT NULL,
  imported_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wiki_section ON wiki_docs(section);
CREATE TABLE IF NOT EXISTS node_wiki (
  node_id TEXT NOT NULL,
  doc_id INTEGER NOT NULL,
  note TEXT,
  PRIMARY KEY (node_id, doc_id)
);
CREATE INDEX IF NOT EXISTS idx_node_wiki_doc ON node_wiki(doc_id);
-- 单行状态表：最近一次「上游知识库有没有变化」的核对结果。
-- 为什么要有它：核对要打 GitHub，不能每次开首页都打一次；把结果落库才能在页面上
-- 显示「上次核对于 X、上游多出 N 篇」并支持「打开就看得见，不用记命令」。
-- missing_json / removed_json 里是相对 docs/ 的路径数组。
CREATE TABLE IF NOT EXISTS wiki_upstream (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  checked_at TEXT NOT NULL,
  sha TEXT,
  commit_at TEXT,
  upstream_count INTEGER,
  local_count INTEGER,
  missing_json TEXT NOT NULL DEFAULT '[]',
  removed_json TEXT NOT NULL DEFAULT '[]',
  error TEXT
);
-- 真题的可判读结构（2026-12-13）：从 wiki_docs.markdown 的「## 考察点 / ## 参考答案」拆出来。
-- 为什么单独成表而不是给 wiki_docs 加列：这两样是**派生数据**，随时可以从 markdown 重算，
-- 而 wiki_docs 是上游原文的快照，它不该被本站的解析结果污染。重算脚本：scripts/parse-interview.mjs
-- has_answer=0 表示「这篇只读」（考察点不足 2 条，或没有参考答案）——不是解析失败。
CREATE TABLE IF NOT EXISTS interview_qa (
  doc_id INTEGER PRIMARY KEY,
  key_points_json TEXT NOT NULL,
  answer_line TEXT,
  answer_html TEXT,
  difficulty TEXT,
  stars INTEGER,
  frequency TEXT,
  has_answer INTEGER NOT NULL DEFAULT 0,
  parsed_at TEXT NOT NULL
);
-- 真题作答（2026-12-13）：与 question_attempt 分开，因为真题的键是 doc_id 不是 ordinal。
-- key_points_json 存**当时那一版**要点：原文改了以后，历史作答仍能对账「当时算我说到了第几条」。
CREATE TABLE IF NOT EXISTS interview_attempt (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  hit_json TEXT NOT NULL,
  key_points_json TEXT NOT NULL,
  note TEXT,
  model TEXT,
  error TEXT,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_interview_attempt ON interview_attempt(doc_id);
`;
const wikiReady = new WeakSet();
function ensureWiki(db) {
  if (!wikiReady.has(db)) {
    db.exec(WIKI_SCHEMA);
    wikiReady.add(db);
  }
}

/** 写入/更新一篇真题的可判读结构。幂等：同一份 markdown 跑两次结果一样。 */
export function upsertInterviewQa(db, docId, qa, { now = new Date() } = {}) {
  ensureWiki(db);
  db.prepare(
    `INSERT INTO interview_qa (doc_id,key_points_json,answer_line,answer_html,difficulty,stars,frequency,has_answer,parsed_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(doc_id) DO UPDATE SET
       key_points_json=excluded.key_points_json, answer_line=excluded.answer_line,
       answer_html=excluded.answer_html, difficulty=excluded.difficulty, stars=excluded.stars,
       frequency=excluded.frequency, has_answer=excluded.has_answer, parsed_at=excluded.parsed_at`
  ).run(
    docId,
    JSON.stringify(qa.keyPoints ?? []),
    qa.answerLine ?? null,
    qa.answerHtml ?? null,
    qa.difficulty ?? null,
    qa.stars ?? null,
    qa.frequency ?? null,
    qa.hasAnswer ? 1 : 0,
    now.toISOString()
  );
}

function interviewQaShape(row) {
  if (!row) return null;
  return {
    docId: row.doc_id,
    path: row.path,
    title: row.title,
    keyPoints: JSON.parse(row.key_points_json ?? '[]'),
    answerLine: row.answer_line ?? null,
    answerHtml: row.answer_html ?? null,
    difficulty: row.difficulty ?? null,
    stars: row.stars ?? null,
    frequency: row.frequency ?? null,
    hasAnswer: Boolean(row.has_answer),
  };
}

/** 一篇真题的可判读结构（不存在返回 null —— 调用方据此退回「只读」）。 */
export function getInterviewQa(db, docId) {
  ensureWiki(db);
  return interviewQaShape(
    db
      .prepare(
        `SELECT q.*, d.path, d.title FROM interview_qa q JOIN wiki_docs d ON d.id = q.doc_id WHERE q.doc_id = ?`
      )
      .get(docId)
  );
}

/** 某个节点挂着的真题，带上可判读结构。顺序与倒推表一致：按标题排，稳。 */
export function listInterviewQaForDocs(db, docIds) {
  ensureWiki(db);
  const ids = (docIds ?? []).filter(Number.isInteger);
  if (!ids.length) return [];
  const marks = ids.map(() => '?').join(',');
  return db
    .prepare(
      `SELECT q.*, d.path, d.title FROM interview_qa q JOIN wiki_docs d ON d.id = q.doc_id
        WHERE q.doc_id IN (${marks}) ORDER BY d.title`
    )
    .all(...ids)
    .map(interviewQaShape);
}

/** 记一次真题作答。判读失败也记 —— 事后要能分清「模型判错」与「我答错」。 */
export function recordInterviewAttempt(db, { docId, text, hit, keyPoints, note, model, error, nodeId = null, now = new Date() }) {
  ensureWiki(db);
  db.prepare(
    `INSERT INTO interview_attempt (doc_id,text,hit_json,key_points_json,note,model,error,at) VALUES (?,?,?,?,?,?,?,?)`
  ).run(
    docId,
    String(text ?? ''),
    JSON.stringify(hit ?? []),
    JSON.stringify(keyPoints ?? []),
    note ?? null,
    model ?? null,
    error ?? null,
    now.toISOString()
  );
  const attempt = lastInterviewAttempt(db, docId);
  // 漏了要点：若前端告诉了我们是在哪一页练的，就把那个节点排回今天的复习队列。
  // nodeId 可选 —— 直接调接口的旧脚本不带它也能记，只是不牵动复习卡。
  const review = attempt?.missed?.length && nodeId ? markNodeForReview(db, nodeId, { now }) : null;
  return { ...attempt, review };
}

export function lastInterviewAttempt(db, docId) {
  ensureWiki(db);
  const row = db
    .prepare('SELECT * FROM interview_attempt WHERE doc_id = ? ORDER BY id DESC LIMIT 1')
    .get(docId);
  if (!row) return null;
  const keyPoints = JSON.parse(row.key_points_json ?? '[]');
  const hit = JSON.parse(row.hit_json ?? '[]');
  return {
    docId: row.doc_id,
    text: row.text,
    keyPoints,
    hit,
    missed: missedPoints(keyPoints.length, hit),
    note: row.note,
    model: row.model,
    error: row.error,
    at: row.at,
  };
}

/**
 * 错题本（真题那半本）：只列「最后一次作答仍漏了要点」的真题。
 * 与问答题同一口径：重答全了就自己消失，不是「曾经错过」。
 */
export function listWrongInterview(db) {
  ensureWiki(db);
  return db
    .prepare(
      `SELECT a.doc_id AS docId, a.text, a.hit_json AS hitJson, a.key_points_json AS kpJson,
              a.note, a.at, d.path, d.title, q.answer_line AS answerLine, q.answer_html AS answerHtml,
              -- 这道题挂在哪几个节点上：错题本要能直接点回原位去重做，
              -- 只给「读原文」等于把复习推回外链。
              (SELECT nw.node_id FROM node_wiki nw WHERE nw.doc_id = a.doc_id ORDER BY nw.node_id LIMIT 1) AS nodeId,
              (SELECT n.title FROM node_wiki nw JOIN nodes n ON n.id = nw.node_id
                WHERE nw.doc_id = a.doc_id ORDER BY nw.node_id LIMIT 1) AS nodeTitle
         FROM interview_attempt a
         JOIN wiki_docs d ON d.id = a.doc_id
         LEFT JOIN interview_qa q ON q.doc_id = a.doc_id
        WHERE a.id = (SELECT MAX(id) FROM interview_attempt b WHERE b.doc_id = a.doc_id)
        ORDER BY a.at DESC`
    )
    .all()
    .map((r) => {
      const keyPoints = JSON.parse(r.kpJson ?? '[]');
      const hit = JSON.parse(r.hitJson ?? '[]');
      return {
        docId: r.docId,
        path: r.path,
        title: r.title,
        text: r.text,
        keyPoints,
        hit,
        missed: missedPoints(keyPoints.length, hit),
        note: r.note,
        answerLine: r.answerLine ?? null,
        answerHtml: r.answerHtml ?? null,
        nodeId: r.nodeId ?? null,
        nodeTitle: r.nodeTitle ?? null,
        at: r.at,
      };
    })
    .filter((r) => r.missed.length > 0);
}

export function countWikiRows(db) {
  ensureWiki(db);
  return {
    wiki_docs: db.prepare('SELECT COUNT(*) AS c FROM wiki_docs').get().c,
    node_wiki: db.prepare('SELECT COUNT(*) AS c FROM node_wiki').get().c,
  };
}

/** 读最近一次上游核对结果；从没核对过返回 null（页面据此显示「还没核对过」）。 */
export function getUpstreamCheck(db) {
  ensureWiki(db);
  const row = db.prepare('SELECT * FROM wiki_upstream WHERE id = 1').get();
  if (!row) return null;
  const parse = (s) => {
    try {
      const v = JSON.parse(s ?? '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };
  return {
    checkedAt: row.checked_at,
    sha: row.sha,
    commitAt: row.commit_at,
    upstreamCount: row.upstream_count,
    localCount: row.local_count,
    missing: parse(row.missing_json),
    removed: parse(row.removed_json),
    error: row.error,
  };
}

/** 写最近一次上游核对结果（单行，覆盖）。error 非空也要落库：把失败也显示出来比假装成功好。 */
export function saveUpstreamCheck(db, r) {
  ensureWiki(db);
  db.prepare(
    `INSERT INTO wiki_upstream (id, checked_at, sha, commit_at, upstream_count, local_count, missing_json, removed_json, error)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       checked_at = excluded.checked_at, sha = excluded.sha, commit_at = excluded.commit_at,
       upstream_count = excluded.upstream_count, local_count = excluded.local_count,
       missing_json = excluded.missing_json, removed_json = excluded.removed_json, error = excluded.error`
  ).run(
    r.checkedAt,
    r.sha ?? null,
    r.commitAt ?? null,
    r.upstreamCount ?? null,
    r.localCount ?? null,
    JSON.stringify(r.missing ?? []),
    JSON.stringify(r.removed ?? []),
    r.error ?? null
  );
}

export function listWikiSections(db) {
  ensureWiki(db);
  return db.prepare('SELECT section, COUNT(*) AS count FROM wiki_docs GROUP BY section ORDER BY section').all();
}

export function listWikiDocsForNode(db, nodeId) {
  ensureWiki(db);
  return db
    .prepare(
      `SELECT d.path, d.section, d.title, d.chars, d.source, d.license, d.source_url AS sourceUrl, nw.note
         FROM node_wiki nw JOIN wiki_docs d ON d.id = nw.doc_id
        WHERE nw.node_id = ? ORDER BY d.section, d.title`
    )
    .all(nodeId);
}

export function getWikiDoc(db, path) {
  ensureWiki(db);
  const doc = db
    .prepare(
      `SELECT id, path, section, title, chars, source, license, source_url AS sourceUrl, html, imported_at AS importedAt
         FROM wiki_docs WHERE path = ?`
    )
    .get(path);
  if (!doc) return null;
  const nodes = db
    .prepare(
      `SELECT n.id, n.title, n.layer_id AS layerId
         FROM node_wiki nw JOIN nodes n ON n.id = nw.node_id
        WHERE nw.doc_id = ? ORDER BY n.layer_id, n.id`
    )
    .all(doc.id);
  const { id, ...rest } = doc;
  return { ...rest, nodes };
}

/** 搜索：标题命中优先，其次正文。摘要片段在 JS 里切，避免 SQL 里做字符串手术。 */
export function searchWikiDocs(db, { q = '', section = '', limit = 30 } = {}) {
  ensureWiki(db);
  const like = `%${q}%`;
  const rows = q
    ? db
        .prepare(
          `SELECT path, section, title, chars, markdown,
                  (CASE WHEN title LIKE ? THEN 0 ELSE 1 END) AS rank
             FROM wiki_docs
            WHERE (title LIKE ? OR markdown LIKE ?) AND (? = '' OR section = ?)
            ORDER BY rank, section, title LIMIT ?`
        )
        .all(like, like, like, section, section, limit)
    : db
        .prepare(
          `SELECT path, section, title, chars, markdown, 0 AS rank FROM wiki_docs
            WHERE (? = '' OR section = ?) ORDER BY section, title LIMIT ?`
        )
        .all(section, section, limit);
  return rows.map((r) => {
    const { markdown, rank, ...rest } = r;
    const clean = (t) => String(t).replace(/[*`>|#\-]/g, ' ').replace(/\s+/g, ' ').trim();
    let snippet = clean(String(markdown).replace(/^#+ .*$/gm, ''));
    if (q) {
      // 命中处开窗，让人一眼看到关键词落在哪句话里
      const at = String(markdown).toLowerCase().indexOf(q.toLowerCase());
      if (at !== -1) snippet = clean(String(markdown).slice(Math.max(0, at - 40), at + 90));
      else snippet = clean(String(markdown).replace(/^#+ .*$/gm, ''));
    }
    if (snippet.length > 120) snippet = `${snippet.slice(0, 120)}…`;
    // 面试真题的正文里带「考察点 / 参考答案」：知识库列表与搜索只给标题与安全提示，
    // 不把答案片段从侧门漏出去；作答闭环留在节点页的「面试真题」区块。
    if (rest.section === INTERVIEW_SECTION) snippet = '面试真题原文：请到对应节点先写下你的回答，保存后再看参考答案。';
    return { ...rest, snippet };
  });
}

export function listAllWikiDocs(db, { section = '', limit = 400 } = {}) {
  ensureWiki(db);
  const sql = section
    ? 'SELECT path, section, title, chars FROM wiki_docs WHERE section = ? ORDER BY section, title LIMIT ?'
    : 'SELECT path, section, title, chars FROM wiki_docs ORDER BY section, title LIMIT ?';
  return section ? db.prepare(sql).all(section, limit) : db.prepare(sql).all(limit);
}

/**
 * 知识库导航树：分区 → 子目录 → 篇目。
 *
 * 为什么在服务端算，而不是让前端拿列表自己拼：树是「有没有漏篇」的唯一裁判。
 * 前端按分页列表拼一棵，某篇被 limit 截掉时页面看着完全正常，没人查得出。
 * 这里直接走全表，总数与每层的和必须自洽（`validateWikiTreePayload` 盯这条）。
 *
 * `dir` 现算不落列：目录本来就写在 path 里（path = 分区/目录/文件名），
 * 再冗余存一列就有两个来源，改了 path 不改 dir 早晚分叉。
 *
 * 排序用中文比较器（拼音序）。SQLite 的默认排序按码点，中文看起来是乱的。
 */
export function wikiTree(db) {
  ensureWiki(db);
  const rows = db.prepare('SELECT path, section, title, chars FROM wiki_docs').all();
  const collator = new Intl.Collator('zh');

  const sections = new Map();
  for (const r of rows) {
    // 兼容上游偶尔带 docs/ 前缀的写法
    const parts = String(r.path).replace(/^docs\//, '').split('/');
    const dir = parts.slice(1, -1).join('/');

    let sec = sections.get(r.section);
    if (!sec) {
      sec = { section: r.section, label: wikiSectionLabel(r.section), count: 0, chars: 0, dirs: new Map() };
      sections.set(r.section, sec);
    }
    let d = sec.dirs.get(dir);
    if (!d) {
      d = { dir, label: wikiDirLabel(dir), count: 0, chars: 0, docs: [] };
      sec.dirs.set(dir, d);
    }

    d.docs.push({ path: r.path, title: r.title, chars: r.chars });
    d.count += 1;
    d.chars += r.chars;
    sec.count += 1;
    sec.chars += r.chars;
  }

  return {
    total: rows.length,
    sections: [...sections.values()]
      .sort((a, b) => collator.compare(a.section, b.section))
      .map((s) => ({
        section: s.section,
        label: s.label,
        count: s.count,
        chars: s.chars,
        dirs: [...s.dirs.values()]
          .sort((a, b) => collator.compare(a.dir, b.dir))
          .map((d) => ({ ...d, docs: d.docs.sort((a, b) => collator.compare(a.title, b.title)) })),
      })),
  };
}

/**
 * 用 `apps/api/seed/wiki-map.mjs` 的映射表整表重建 node_wiki。
 * 只认已存在的文档 path 与已存在的节点 id，其余记进返回值让人看见，不静默丢。
 */
export function linkWikiDocs(db, map, notes = {}) {
  ensureWiki(db);
  const docIds = new Map(db.prepare('SELECT id, path FROM wiki_docs').all().map((r) => [r.path, r.id]));
  const nodeIds = new Set(db.prepare('SELECT id FROM nodes').all().map((r) => r.id));
  const unknownDocs = [];
  const unknownNodes = new Set();
  const ins = db.prepare('INSERT OR IGNORE INTO node_wiki (node_id, doc_id, note) VALUES (?,?,?)');
  let linked = 0;
  db.exec('BEGIN');
  db.exec('DELETE FROM node_wiki');
  for (const [path, nodeList] of Object.entries(map)) {
    const docId = docIds.get(path);
    if (!docId) {
      unknownDocs.push(path);
      continue;
    }
    for (const nodeId of nodeList) {
      if (!nodeIds.has(nodeId)) {
        unknownNodes.add(nodeId);
        continue;
      }
      ins.run(nodeId, docId, notes[path] ?? null);
      linked += 1;
    }
  }
  db.exec('COMMIT');
  return { linked, unmappedDocs: docIds.size - new Set(Object.keys(map)).size, unknownDocs, unknownNodes: [...unknownNodes] };
}

/** 幂等地建好知识库两张表（导入脚本在直接写表之前先调它）。 */
export function ensureWikiTables(db) {
  ensureWiki(db);
}

// ── 能力自测 ────────────────────────────────────────────────
/**
 * 存一次测评。五个维度一批写入，共用同一个 `at` —— 「最近一次」靠它来认，
 * 不靠自增 id 的批次推断（中间删过行就会错位）。
 */
export function saveSelfTest(db, scores, { now = new Date() } = {}) {
  const at = now.toISOString();
  const ins = db.prepare('INSERT INTO self_test (dimension, score, level, at) VALUES (?,?,?,?)');
  db.exec('BEGIN');
  try {
    for (const dim of SELF_TEST_DIMENSIONS) {
      const score = Math.max(0, Math.min(100, Math.round(Number(scores?.[dim] ?? 0))));
      ins.run(dim, score, selfTestLevel(score), at);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return at;
}

/** 最近一次测评的五维得分；一次都没测过返回 null。 */
export function lastSelfTest(db) {
  const at = db.prepare('SELECT MAX(at) AS at FROM self_test').get()?.at;
  if (!at) return null;
  const rows = db.prepare('SELECT dimension, score, level FROM self_test WHERE at = ?').all(at);
  const byDim = new Map(rows.map((r) => [r.dimension, r]));
  return {
    at,
    dims: SELF_TEST_DIMENSIONS.filter((d) => byDim.has(d)).map((d) => ({
      dim: d,
      score: byDim.get(d).score,
      level: byDim.get(d).level,
    })),
  };
}

/**
 * 每个节点「学完手里该多出什么」。取自课程文件的 `task.deliverable`，
 * 计划行要用它 —— 只写节点名和分钟数，看不出今天到底要产出什么。
 */
export function deliverableByNode(db) {
  const rows = db.prepare('SELECT node_id, task_json FROM node_lessons').all();
  const out = new Map();
  for (const r of rows) {
    let task = {};
    try {
      task = JSON.parse(r.task_json) ?? {};
    } catch {
      task = {};
    }
    const text = String(task.deliverable ?? task.goal ?? '').trim();
    if (text) out.set(r.node_id, text);
  }
  return out;
}

/**
 * 节点权属装载。幂等：先清空再重写 —— 权属是编辑决策，不是用户数据，
 * 每次启动都以上面的 NODE_CAPS 为准（改权重不该被 if not exists 蒙到下一次）。
 */
export function seedNodeCapabilities(db) {
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM node_capabilities');
    const ins = db.prepare('INSERT INTO node_capabilities (node_id, cap, weight) VALUES (?,?,?)');
    for (const [nodeId, rows] of Object.entries(NODE_CAPS)) {
      for (const [cap, weight] of rows) ins.run(nodeId, cap, weight);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** 节点 → [[cap, weight]]。计划排序与地图标注都要它。 */
export function nodeCapsMap(db) {
  const rows = db.prepare('SELECT node_id, cap, weight FROM node_capabilities').all();
  const out = new Map();
  for (const r of rows) {
    if (!out.has(r.node_id)) out.set(r.node_id, []);
    out.get(r.node_id).push([r.cap, r.weight]);
  }
  return out;
}

export function getProfile(db) {
  const rows = db.prepare('SELECT key, value, updated_at FROM direction_profile').all();
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const value = (k) => byKey.get(k)?.value ?? null;
  return {
    jobType: value('jobType'),
    aiDirection: value('aiDirection'),
    posture: value('posture'),
    codeDepth: value('codeDepth'),
    source: value('source'),
    updatedAt: byKey.get('jobType')?.updated_at ?? null,
  };
}

export function saveProfile(db, payload, { now = new Date(), source = 'chosen' } = {}) {
  const errors = [];
  if (!JOB_TYPES.includes(payload?.jobType)) errors.push('jobType');
  if (!AI_DIRECTIONS.includes(payload?.aiDirection)) errors.push('aiDirection');
  if (!POSTURES.includes(payload?.posture)) errors.push('posture');
  if (!CODE_DEPTHS.includes(payload?.codeDepth)) errors.push('codeDepth');
  if (!PROFILE_SOURCES.includes(source)) errors.push('source');
  if (errors.length) throw new Error(`画像不合法：${errors.join(',')}`);
  const at = now.toISOString();
  const up = db.prepare(
    'INSERT INTO direction_profile (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  );
  db.exec('BEGIN');
  try {
    up.run('jobType', payload.jobType, at);
    up.run('aiDirection', payload.aiDirection, at);
    up.run('posture', payload.posture, at);
    up.run('codeDepth', payload.codeDepth, at);
    up.run('source', source, at);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return getProfile(db);
}

/** 现有能力级（0–3）。自测没做过就是全 0 —— 那是真实状态，不要假装有分。 */
export function capsForUser(db) {
  const last = lastSelfTest(db);
  if (!last) return { caps: capsFromSelfTest([]), hasSelfTest: false };
  return { caps: capsFromSelfTest(last.dims), hasSelfTest: true, testedAt: last.at };
}
