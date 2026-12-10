/**
 * HTTP 服务：8 个 JSON 路由 + 4 个页面的服务端首屏渲染。
 * 只监听 127.0.0.1，单人本地工具不需要鉴权，也不该暴露到局域网。
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getMap, getNode, getStats, listResources, listCandidates, getCandidate,
  confirmCandidate, rejectCandidate, setProgress, getProgress,
  listSyncRuns, lastSyncRun, initDb,
  getLesson, getRecap, setRecap, gradeReview, getReviewCard, listDueReviews, countLearnRows, todayStr,
  searchWikiDocs, getWikiDoc, listWikiSections, listAllWikiDocs, listWikiDocsForNode, countWikiRows,
} from './db.mjs';
import { buildPlan, buildWeeks } from './plan.mjs';
import { makeClient } from './github.mjs';
import { runMetadataSync, runDiscovery, needsSync } from './sync.mjs';
import { isStatus, isTrack, TRACK_MAX_ORDINAL } from '../../packages/contracts/index.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WEB_ROOT = join(HERE, '..', 'web');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

export function createApp({ dbPath = join(HERE, '..', '..', 'data', 'app.db'), client = makeClient(), log = console.log } = {}) {
  const db = initDb(dbPath);
  // 同步互斥：按类型分别加锁。元数据同步与发现任务走的是 GitHub 两个独立的额度池
  // （core 60/小时、search 10/分钟），没必要互相阻塞；但同一种任务绝不能并发跑第二遍——
  // 那会把同一批仓库抓两次、把配额烧成两倍。
  const syncLocks = { metadata: false, discovery: false };
  const anySyncing = () => syncLocks.metadata || syncLocks.discovery;

  const json = (res, code, body) => {
    const payload = JSON.stringify(body);
    res.writeHead(code, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': Buffer.byteLength(payload),
      'cache-control': 'no-store',
    });
    res.end(payload);
  };

  // 带 HTTP 状态码的错误：请求方错（400/413）不该记成服务端故障。
  const statusError = (status, message) => Object.assign(new Error(message), { status });

  const readBody = (req) =>
    new Promise((resolve, reject) => {
      let raw = '';
      req.on('data', (c) => {
        raw += c;
        if (raw.length > 1e6) reject(statusError(413, '请求体过大'));
      });
      req.on('end', () => {
        if (!raw) return resolve({});
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch {
          return reject(statusError(400, '请求体不是合法 JSON'));
        }
        // 只接受 JSON 对象。JSON.parse('null') 得到 null，之后读 body.nodeId 会抛 TypeError
        // 变成 500；JSON.parse('123') 更危险——它会被当成 {} 并让 /api/sync 直接跑一整轮同步。
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(statusError(400, '请求体必须是 JSON 对象'));
        }
        resolve(parsed);
      });
      req.on('error', reject);
    });

  async function renderPage(res, file, boot) {
    let html = await readFile(join(WEB_ROOT, file), 'utf8');
    html = html.replace('__BOOT_JSON__', JSON.stringify(boot));
    html = html.replaceAll('{{nodeCount}}', String(boot.stats.nodeCount));
    html = html.replaceAll('{{resourceCount}}', String(boot.stats.resourceCount));
    html = html.replaceAll('{{doneCount}}', String(boot.stats.doneCount));
    html = html.replaceAll('{{staleCount}}', String(boot.stats.staleCount));
    html = html.replaceAll('{{syncedAt}}', boot.syncedAt ? new Date(boot.syncedAt).toLocaleString('zh-CN') : '尚未同步');
    res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store' });
    res.end(html);
  }

  async function serveStatic(res, pathname) {
    const safe = normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    const file = join(WEB_ROOT, safe);
    if (!file.startsWith(WEB_ROOT)) return json(res, 403, { error: '禁止访问' });
    try {
      const buf = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(buf);
    } catch {
      json(res, 404, { error: '文件不存在' });
    }
  }

  async function handleApi(req, res, url) {
    const { pathname, searchParams } = url;

    if (pathname === '/api/health') {
      return json(res, 200, {
        ok: true,
        now: new Date().toISOString(),
        rows: getStats(db, { maxOrdinal: 5 }),
        learn: countLearnRows(db),
        wiki: countWikiRows(db),
      });
    }

    if (pathname === '/api/map' && req.method === 'GET') {
      const track = searchParams.get('track') ?? 'career';
      if (!isTrack(track)) return json(res, 400, { error: `未知视图：${track}` });
      return json(res, 200, getMap(db, { track }));
    }

    if (pathname.startsWith('/api/node/') && req.method === 'GET') {
      let id;
      try {
        id = decodeURIComponent(pathname.slice('/api/node/'.length));
      } catch {
        // 手写或第三方工具拼错百分号编码时给 400，而不是让 URIError 冒到外层变成 500。
        return json(res, 400, { error: '节点 id 的百分号编码不合法' });
      }
      const data = getNode(db, id);
      if (!data) return json(res, 404, { error: `节点不存在：${id}` });
      // 课、复述、复习卡三块都挂在这个端点里，节点页一次请求就能渲染完整。
      return json(res, 200, {
        ...data,
        lesson: getLesson(db, id),
        recap: getRecap(db, id),
        review: getReviewCard(db, id),
        wiki: listWikiDocsForNode(db, id),
      });
    }

    // 复习队列：今天到期的卡（跨节点混排）。limit 只影响单个节点页旁边的「接下来复习」列表。
    if (pathname === '/api/review' && req.method === 'GET') {
      const limit = Number(searchParams.get('limit') ?? 20);
      return json(res, 200, {
        today: todayStr(),
        counts: countLearnRows(db),
        items: listDueReviews(db, { limit: Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 100) : 20 }),
      });
    }

    if (pathname === '/api/review' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.nodeId) return json(res, 400, { error: '缺少 nodeId' });
      try {
        return json(res, 200, { ok: true, ...gradeReview(db, body.nodeId, body.grade) });
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    if (pathname === '/api/recap' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.nodeId) return json(res, 400, { error: '缺少 nodeId' });
      if (typeof body.text !== 'string') return json(res, 400, { error: '缺少 text' });
      const checks = Array.isArray(body.checks) ? body.checks.map(Boolean) : [];
      try {
        return json(res, 200, { ok: true, recap: setRecap(db, body.nodeId, body.text, checks) });
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    if (pathname === '/api/plan' && req.method === 'GET') {
      const hours = Number(searchParams.get('hours') ?? 1.5);
      const track = searchParams.get('track') ?? 'career';
      if (!isTrack(track)) return json(res, 400, { error: `未知视图：${track}` });
      try {
        return json(res, 200, buildPlan(db, { hours, track }));
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    // 12 周推进表：和 /api/plan 共用同一份拓扑顺序，只是把「天」换成「周」的刻度。
    if (pathname === '/api/plan/weeks' && req.method === 'GET') {
      const hours = Number(searchParams.get('hours') ?? 1.5);
      const daysPerWeek = Number(searchParams.get('daysPerWeek') ?? 5);
      const targetWeeks = Number(searchParams.get('targetWeeks') ?? 12);
      const track = searchParams.get('track') ?? 'career';
      const startRaw = searchParams.get('start');
      const start = startRaw ? new Date(startRaw) : null;
      if (!isTrack(track)) return json(res, 400, { error: `未知视图：${track}` });
      if (startRaw && Number.isNaN(start.getTime())) return json(res, 400, { error: `起始日期看不懂：${startRaw}（要 YYYY-MM-DD）` });
      try {
        return json(res, 200, buildWeeks(db, { hours, daysPerWeek, targetWeeks, track, start }));
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    if (pathname === '/api/resources' && req.method === 'GET') {
      return json(res, 200, { items: listResources(db, { staleOnly: searchParams.get('stale') === '1' }) });
    }

    if (pathname === '/api/progress' && req.method === 'GET') {
      return json(res, 200, { items: getProgress(db) });
    }

    if (pathname === '/api/progress' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.nodeId) return json(res, 400, { error: '缺少 nodeId' });
      if (!isStatus(body.status)) return json(res, 400, { error: `非法状态：${body.status}` });
      try {
        return json(res, 200, { ok: true, ...setProgress(db, body.nodeId, body.status) });
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    if (pathname === '/api/candidates' && req.method === 'GET') {
      return json(res, 200, { items: listCandidates(db) });
    }

    const confirm = pathname.match(/^\/api\/candidates\/(\d+)\/confirm$/);
    if (confirm && req.method === 'POST') {
      try {
        return json(res, 200, { ok: true, ...confirmCandidate(db, Number(confirm[1])) });
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    const reject = pathname.match(/^\/api\/candidates\/(\d+)\/reject$/);
    if (reject && req.method === 'POST') {
      try {
        return json(res, 200, rejectCandidate(db, Number(reject[1])));
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    if (pathname === '/api/sync' && req.method === 'GET') {
      return json(res, 200, { runs: listSyncRuns(db, 20), syncing: anySyncing() });
    }

    if (pathname === '/api/sync' && req.method === 'POST') {
      const body = await readBody(req);
      const kind = body.kind ?? 'metadata';
      if (kind !== 'metadata' && kind !== 'discovery') return json(res, 400, { error: `非法同步类型：${kind}` });
      if (syncLocks[kind]) return json(res, 409, { error: `已有 ${kind} 同步任务进行中` });
      syncLocks[kind] = true;
      try {
        const result =
          kind === 'metadata' ? await runMetadataSync(db, client, { log }) : await runDiscovery(db, client, { log });
        return json(res, 200, { ok: true, kind, ...result });
      } catch (err) {
        return json(res, 500, { ok: false, error: err.message });
      } finally {
        syncLocks[kind] = false;
      }
    }

    // 知识库原文：列表 / 搜索。q 命中标题的排前面，其次命中正文。
    if (pathname === '/api/wiki' && req.method === 'GET') {
      const q = (searchParams.get('q') ?? '').trim();
      const section = searchParams.get('section') ?? '';
      const raw = Number(searchParams.get('limit') ?? 60);
      const limit = Number.isFinite(raw) ? Math.min(Math.max(raw, 1), 200) : 60;
      const items = q ? searchWikiDocs(db, { q, section, limit }) : listAllWikiDocs(db, { section, limit });
      return json(res, 200, {
        // count 是「这次真正返回给你的条数」—— 以前它恒等于全库总数，搜索 47 条却报 197，前端没法用
        count: items.length,
        total: countWikiRows(db).wiki_docs,
        sections: listWikiSections(db),
        q,
        section,
        items,
      });
    }

    // 单篇原文：站内直接读。path 就是主键，不带 path 直接 400，不给全库。
    if (pathname === '/api/wiki/doc' && req.method === 'GET') {
      const docPath = searchParams.get('path') ?? '';
      if (!docPath) return json(res, 400, { error: '缺少 path' });
      const doc = getWikiDoc(db, docPath);
      if (!doc) return json(res, 404, { error: `原文不存在：${docPath}` });
      return json(res, 200, { doc });
    }

    return json(res, 404, { error: '接口不存在' });
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);

      if (url.pathname === '/' || url.pathname === '/index.html') {
        return await renderPage(res, 'index.html', {
          stats: getStats(db, { maxOrdinal: 5 }),
          syncedAt: lastSyncRun(db, 'metadata')?.finished_at ?? null,
          now: new Date().toISOString(),
          dueCount: countLearnRows(db).due_today,
          reviewItems: listDueReviews(db, { limit: 3 }),
        });
      }
      if (url.pathname === '/contracts.js') {
        const buf = await readFile(join(HERE, '..', '..', 'packages', 'contracts', 'index.mjs'));
        res.writeHead(200, { 'content-type': MIME['.js'], 'cache-control': 'no-store' });
        return res.end(buf);
      }
      if (['/node.html', '/plan.html', '/candidates.html', '/wiki.html'].includes(url.pathname)) {
        return await renderPage(res, url.pathname.slice(1), {
          stats: getStats(db, { maxOrdinal: 5 }),
          syncedAt: lastSyncRun(db, 'metadata')?.finished_at ?? null,
          now: new Date().toISOString(),
        });
      }
      return await serveStatic(res, url.pathname);
    } catch (err) {
      // 请求方错（400/413）不打服务端错误日志，否则一次拼错的 URL 会淹没真正的故障。
      const status = err.status ?? 500;
      if (status >= 500) log(`[error] ${req.method} ${url.pathname}: ${err.stack ?? err.message}`);
      if (!res.headersSent) json(res, status, { error: err.message });
      else res.end();
    }
  });

  /**
   * 启动补跑：电脑关几天再打开也只需要一次同步。不阻塞服务启动——限速下 40 个仓库可能要几分钟。
   * 元数据每日一次（20 小时阈值），发现新仓库每日一次（24 小时阈值，spec R3.2）。
   * 两条路径都必须先拿到 syncLocks，否则「启动自动同步」和「手动点立即同步」会同时抓同一批仓库。
   */
  function startSyncInBackground() {
    const started = [];

    if (!syncLocks.metadata && needsSync(lastSyncRun(db, 'metadata'))) {
      syncLocks.metadata = true;
      started.push('metadata');
      log('[sync] 距上次同步超过 20 小时，已在后台启动元数据同步…');
      runMetadataSync(db, client, { log })
        .then((r) => log(`[sync] 完成：成功 ${r.fetched}，变更 ${r.changed}，失败 ${r.failed}`))
        .catch((err) => log(`[sync] 失败：${err.message}`))
        .finally(() => {
          syncLocks.metadata = false;
        });
    }

    if (!syncLocks.discovery && needsSync(lastSyncRun(db, 'discovery'), { maxAgeHours: 24 })) {
      syncLocks.discovery = true;
      started.push('discovery');
      log('[sync] 距上次发现超过 24 小时，已在后台启动新仓库发现…');
      runDiscovery(db, client, { log })
        .then((r) => log(`[discovery] 完成：抓取 ${r.fetched}，新增候选 ${r.inserted}，失败 ${r.failed}`))
        .catch((err) => log(`[discovery] 失败：${err.message}`))
        .finally(() => {
          syncLocks.discovery = false;
        });
    }

    return started;
  }

  return { server, db, log, startSyncInBackground };
}

export async function startServer({ port = Number(process.env.PORT ?? 4317), host = '127.0.0.1', ...opts } = {}) {
  const app = createApp(opts);
  const client = opts.client ?? makeClient();
  app.startSyncInBackground();

  // 常驻进程每小时检查一次，是否到了该同步的时间点由 needsSync 决定。
  const timer = setInterval(() => app.startSyncInBackground(), 3600 * 1000);
  timer.unref?.();

  await new Promise((resolve) => app.server.listen(port, host, resolve));
  return { ...app, timer, url: `http://${host}:${port}` };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  startServer().then(({ url }) => console.log(`\n  AI 产品经理学习地图已启动：${url}\n`));
}
