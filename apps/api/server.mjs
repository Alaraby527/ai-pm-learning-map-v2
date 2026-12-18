/**
 * HTTP 服务：8 个 JSON 路由 + 4 个页面的服务端首屏渲染。
 * 只监听 127.0.0.1，单人本地工具不需要鉴权，也不该暴露到局域网。
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getMap, getNode, getStats, listResources, listCandidates, getCandidate, confirmCandidate, rejectCandidate, setProgress, getProgress, listSyncRuns, lastSyncRun, initDb, getLesson, getRecap, setRecap, gradeReview, getReviewCard, listDueReviews, countLearnRows, todayStr, searchWikiDocs, getWikiDoc, listWikiSections, listAllWikiDocs, listWikiDocsForNode, countWikiRows, wikiTree, getUpstreamCheck, recordQuizAttempt, listWrongQuiz, recordQuestionAttempt, listWrongAnswers, getSettings, saveSettings, getJudgeConfig, recordJudgeRun, lastJudgeRun, getInterviewQa, recordInterviewAttempt, lastInterviewAttempt, listWrongInterview, saveSelfTest, lastSelfTest, getProfile, saveProfile, capsForUser
} from './db.mjs';
import { SELF_TEST_QUESTIONS } from './seed/self-test.mjs';
import { buildPlan, buildWeeks, buildCustomPath } from './plan.mjs';
import { makeClient } from './github.mjs';
import { runMetadataSync, runDiscovery, needsSync, LOW_SCORE } from './sync.mjs';
import { checkUpstream, checkIsFresh, pullMissing, linkNodes, freshnessSummary } from './wiki.mjs';
import { describeCandidate } from './gloss.mjs';
import { judgeAnswer, pingModel } from './judge.mjs';
import {
  isStatus,
  isView,
  VIEW_DEFAULT,
  JUDGE_DEFAULTS,
  validateNodeInterview,
  SELF_TEST_DIMENSIONS,
  SELF_TEST_DIM_LAYER,
  SELF_TEST_DIM_LABELS,
  SELF_TEST_PER_DIM,
  SELF_TEST_MAX_SCORE,
  SELF_TEST_THRESHOLDS,
  JOB_TYPES,
  AI_DIRECTIONS,
  POSTURES,
  CODE_DEPTHS,
  effectiveTargets,
  directionGaps,
  validateProfilePayload,
  inferDirection,
  PROFILE_SOURCES,
  selfTestLevel,
  selfTestStart,
  INTERVIEW_SECTION,
} from '../../packages/contracts/index.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WEB_ROOT = join(HERE, '..', 'web');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

/**
 * 取视图参数。主名是 `view`，`track` 是同义的旧名——早期版本的链接和书签里写的是 `track`，
 * 没必要为了改名让它们 400。两个都没给就用 `VIEW_DEFAULT`。
 */
function pickView(searchParams) {
  return searchParams.get('view') ?? searchParams.get('track') ?? VIEW_DEFAULT;
}

/** 拼服务端生成的小段 HTML 时用，避免标题里的符号破坏标签。 */
function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}


/**
 * 能力自测的响应体：题目 + 最近一次结果（含起点建议）。
 *
 * 起点建议是**算出来的**，不是写死的：取最弱且对得上地图层的那一维，
 * 再按计划顺序取该层里第一个还没学的节点。两步都复用现有代码，不另立一套顺序。
 */
function profilePayload(db) {
  const profile = getProfile(db);
  const { caps, hasSelfTest, testedAt } = capsForUser(db);
  const targets = profile.jobType && profile.aiDirection
    ? effectiveTargets(profile.jobType, profile.aiDirection)
    : null;
  return {
    profile,
    caps,
    hasSelfTest,
    testedAt: testedAt ?? null,
    targets,
    gaps: targets ? directionGaps(profile.jobType, profile.aiDirection, caps) : [],
    // 不会选的时候的预勾选：给得出理由才算建议，给不出就退回默认（basis='default'）。
    suggest: inferDirection({ caps, hasSelfTest }),
    options: {
      jobTypes: JOB_TYPES,
      aiDirections: AI_DIRECTIONS,
      postures: POSTURES,
      codeDepths: CODE_DEPTHS,
    },
  };
}

function selfTestPayload(db) {
  const questions = SELF_TEST_QUESTIONS.map((q) => ({ id: q.id, dim: q.dim, q: q.q, options: q.options }));
  let last = null;
  const raw = lastSelfTest(db);
  if (raw) {
    const start = selfTestStart(raw.dims);
    const ordered = buildPlan(db, { view: 'all' }).days.flatMap((d) => d.nodes);
    const startNode = start ? ordered.find((n) => n.layer_id === start.layerId) : null;
    const startOrdinal = start ? db.prepare('SELECT ordinal FROM layers WHERE id = ?').get(start.layerId)?.ordinal : null;
    last = {
      at: raw.at,
      dims: raw.dims,
      start: startNode
        ? { dim: start.dim, dimLabel: SELF_TEST_DIM_LABELS[start.dim], layerId: start.layerId, layerOrdinal: startOrdinal, nodeId: startNode.id, nodeTitle: startNode.title }
        : null,
    };
  }
  return { questions, last };
}

export function createApp({ dbPath = join(HERE, '..', '..', 'data', 'app.db'), client = makeClient(), log = console.log } = {}) {
  const db = initDb(dbPath);
  // 同步互斥：按类型分别加锁。元数据同步与发现任务走的是 GitHub 两个独立的额度池
  // （core 60/小时、search 10/分钟），没必要互相阻塞；但同一种任务绝不能并发跑第二遍——
  // 那会把同一批仓库抓两次、把配额烧成两倍。
  const syncLocks = { metadata: false, discovery: false };
  const anySyncing = () => syncLocks.metadata || syncLocks.discovery;

  // 知识库新鲜度也有自己的锁：核对（便宜，可以自动跑）和拉取（逐篇下载，只能手点）分开，
  // 但两者都会写 wiki_docs / wiki_upstream，所以拉取期间不许有第二个核对插进来。
  let wikiLock = false;
  let pullLock = false;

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

  /** 首屏那行字：把「和上游比差在哪」压成一句话，页面不必等 JS 才知道自己新不新。 */
  function wikiNote(w) {
    if (!w) return '正在核对上游…';
    if (w.error) return '上次核对没成功';
    if (w.upstream == null) return '还没核对过上游';
    if (w.missing.length) return `上游多出 ${w.missing.length} 篇`;
    if (w.removed.length) return `上游删了 ${w.removed.length} 篇`;
    return '与上游一致';
  }

  async function renderPage(res, file, boot) {
    let html = await readFile(join(WEB_ROOT, file), 'utf8');
    html = html.replace('__BOOT_JSON__', JSON.stringify(boot));
    html = html.replaceAll('{{nodeCount}}', String(boot.stats.nodeCount));
    html = html.replaceAll('{{resourceCount}}', String(boot.stats.resourceCount));
    html = html.replaceAll('{{doneCount}}', String(boot.stats.doneCount));
    html = html.replaceAll('{{staleCount}}', String(boot.stats.staleCount));
    html = html.replaceAll('{{syncedAt}}', boot.syncedAt ? new Date(boot.syncedAt).toLocaleString('zh-CN') : '尚未同步');
    html = html.replaceAll('{{wikiCount}}', String(boot.wiki?.local ?? 0));
    html = html.replaceAll('{{wikiNote}}', boot.wikiNote ?? '正在核对上游…');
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
        rows: getStats(db),
        learn: countLearnRows(db),
        wiki: countWikiRows(db),
      });
    }

    if (pathname === '/api/map' && req.method === 'GET') {
      const view = pickView(searchParams);
      if (!isView(view)) return json(res, 400, { error: `未知视图：${view}` });
      return json(res, 200, getMap(db, { view }));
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
      // 「被问过 N 次」与它下面那份清单是两个来源，对不上就 500 ——
      // 页面照样能画，只是数字在说谎，而这比报错更难发现。
      const ivErrs = validateNodeInterview(data.interview);
      if (ivErrs.length) {
        return json(res, 500, { error: `${id} 的真题数据自相矛盾：${ivErrs.join('；')}` });
      }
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

    // 客观题作答留痕。`answer` 其实是随 /api/node 一起下发的（本地单人学习工具，
    // 把正确答案藏起来只是骗自己），所以前端当场就能判对错、不卡顿；
    // 这个端点负责**记下来**（错题本要用），顺手在服务端再判一次，
    // 两边算出来的对错必须一致 —— 不一致说明答案下标和选项对不上，宁可在这里报错。
    if (pathname === '/api/quiz/attempt' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.nodeId) return json(res, 400, { error: '缺少 nodeId' });
      if (!Number.isInteger(body.ordinal)) return json(res, 400, { error: '缺少 ordinal（第几道题，从 1 数）' });
      if (!Number.isInteger(body.chosen)) return json(res, 400, { error: '缺少 chosen（选了第几个选项，从 0 数）' });
      try {
        return json(res, 200, { ok: true, ...recordQuizAttempt(db, body.nodeId, body.ordinal, body.chosen) });
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    // 错题本：各节点最后作答为错、且之后没答对过的题。
    if (pathname === '/api/quiz/wrong' && req.method === 'GET') {
      const items = listWrongQuiz(db);
      return json(res, 200, { total: items.length, items });
    }

    // 问答题作答留痕。服务端**仍然不判分** —— 判读由模型在 /api/answer/judge 里做完，
    // 这里收到的 `hit` 是用户最终确认的下标（模型预勾过，但他改过）。
    // 所以这里只做两件事：校验下标合法、算漏了哪几条、漏了就把节点排回今天。
    if (pathname === '/api/answer' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.nodeId) return json(res, 400, { error: '缺少 nodeId' });
      if (!Number.isInteger(body.ordinal)) return json(res, 400, { error: '缺少 ordinal（第几道题，从 1 数）' });
      if (typeof body.text !== 'string' || !body.text.trim()) {
        return json(res, 400, { error: '先写下你的回答，再对要点 —— 空着交等于直接看答案。' });
      }
      try {
        return json(res, 200, {
          ok: true,
          ...recordQuestionAttempt(db, body.nodeId, body.ordinal, body.text ?? '', body.hit ?? []),
        });
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    // ── 判读：让模型说「你漏了哪几条」 ────────────────────────────
    //
    // 用户 2026-12-13 拍板「接一个模型来真判」。这里只负责转手，判断逻辑在 judge.mjs。
    // 两条边界：
    //   · 没配 Key → 200 + state='unconfigured'，**不是** 4xx。没配是正常状态，页面要能照常学。
    //   · 模型挂了 → 200 + state='failed' + error 人话。外部服务失败不该变成白屏。
    if (pathname === '/api/answer/judge' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.nodeId) return json(res, 400, { error: '缺少 nodeId' });
      if (!Number.isInteger(body.ordinal)) return json(res, 400, { error: '缺少 ordinal（第几道题，从 1 数）' });
      if (typeof body.text !== 'string' || !body.text.trim()) {
        return json(res, 400, { error: '先写下你的回答，再让模型判 —— 空着交等于直接看答案。' });
      }
      const lesson = getLesson(db, body.nodeId);
      const q = (lesson?.questions ?? []).find((x) => x.ordinal === body.ordinal);
      if (!q) return json(res, 404, { error: `这个节点没有第 ${body.ordinal} 道问答题：${body.nodeId}` });

      const result = await judgeAnswer({
        config: getJudgeConfig(db),
        question: q.q,
        keyPoints: q.key_points ?? [],
        text: body.text ?? '',
      });
      // 失败也记 —— 失败的原因本身是他要看的；而且事后能分清「模型判错」与「我答错」。
      // **unconfigured 不记**：那次根本没调模型，记下来就是一条「模型说：空」的假证据，
      // 错题本里会凭空多出一句「deepseek-chat 当时说：（只给了勾，没给理由）」。
      if (result.state !== 'unconfigured') {
        recordJudgeRun(db, {
          nodeId: body.nodeId,
          ordinal: body.ordinal,
          covered: result.covered,
          missed: result.missed,
          note: result.note,
          model: result.model,
          error: result.error,
        });
      }
      return json(res, 200, result);
    }

    // ── 真题作答：与问答题**同一条判读路** ──────────────────────
    //
    // 用户 2026-12-13：「真题倒推也是一样的，要有闭环，先输入答案，然后 AI 判断差什么，
    // 然后给正确答案然后错题。」所以这里不另写一套判读，直接复用 judgeAnswer。
    // 要点来自原文的「## 考察点」，不是模型生成的 —— 判读的依据必须能指回那句原文。
    //
    // 三条边界：
    //   · 没配 Key → 200 + unconfigured，并且**照样把要点和参考答案给他**（退回自己勾）。
    //   · 这篇只读（考察点不足 2 条）→ 400，说清为什么，不要假装能判。
    //   · 判读失败也要把答案给出去 —— 答案本来就在原文里，不该被模型的可用性绑架。
    if (pathname === '/api/interview/answer' && req.method === 'POST') {
      const body = await readBody(req);
      if (!Number.isInteger(body.docId)) return json(res, 400, { error: '缺少 docId（哪一道真题）' });
      const qa = getInterviewQa(db, body.docId);
      if (!qa) return json(res, 404, { error: `没有这道真题：${body.docId}` });

      if (!qa.hasAnswer) {
        return json(res, 400, {
          error: '这篇没有「考察点 / 参考答案」两节，只能读不能判 —— 它是面经或准备方法，不是一道题。',
        });
      }
      if (typeof body.text !== 'string' || !body.text.trim()) {
        return json(res, 400, { error: '先写下你的回答，再让模型判 —— 空着交等于直接看答案。' });
      }

      const result = await judgeAnswer({
        config: getJudgeConfig(db),
        question: qa.title,
        keyPoints: qa.keyPoints,
        text: body.text,
      });

      // 判完**不落库**：判读只是替他预勾一遍，他还没点「对完了，看答案」。
      // 在这里落库会让刷新后的页面显示「已作答」，而他从没确认过要点，更没看过答案。
      // 判读理由由前端带回 /api/interview/check，随确认的那一次一起落库。
      return json(res, 200, { ...result, keyPoints: qa.keyPoints, title: qa.title });
    }

    // ── 真题「不用 AI，我自己勾」 ────────────────────────────────
    // 与问答题同一条降级路径：模型不可用时流程不能断，但记录仍要走同一个表。
    if (pathname === '/api/interview/check' && req.method === 'POST') {
      const body = await readBody(req);
      if (!Number.isInteger(body.docId)) return json(res, 400, { error: '缺少 docId（哪一道真题）' });
      const qa = getInterviewQa(db, body.docId);
      if (!qa) return json(res, 404, { error: `没有这道真题：${body.docId}` });
      if (!qa.hasAnswer) {
        return json(res, 400, { error: '这篇没有「考察点 / 参考答案」两节，只能读不能判。' });
      }
      if (!Array.isArray(body.hit)) return json(res, 400, { error: '缺少 hit（你勾了哪几条）' });
      if (typeof body.text !== 'string' || !body.text.trim()) {
        return json(res, 400, { error: '先写下你的回答，再对要点 —— 空着交等于直接看答案。' });
      }
      const hit = [...new Set(body.hit.filter((i) => Number.isInteger(i) && i >= 0 && i < qa.keyPoints.length))].sort(
        (a, b) => a - b
      );
      const nodeId = typeof body.nodeId === 'string' && body.nodeId ? body.nodeId : null;
      const note = typeof body.note === 'string' ? body.note : null;
      const model = typeof body.model === 'string' ? body.model : null;
      const record = recordInterviewAttempt(db, {
        docId: body.docId,
        text: body.text,
        hit,
        keyPoints: qa.keyPoints,
        note,
        model,
        error: null,
        nodeId,
      });
      return json(res, 200, {
        state: 'ok',
        hit,
        missed: qa.keyPoints.map((_, i) => i).filter((i) => !hit.includes(i)),
        answerLine: qa.answerLine,
        answerHtml: qa.answerHtml,
        review: record?.review ?? null,
      });
    }

    // 刷新后看回上次作答的答案（只读）：必须真存过一次作答才给，
    // 且答案只走这个单独接口 —— /api/node 的真题清单仍不带 answerHtml（闭卷契约）。
    if (pathname === '/api/interview/reveal' && req.method === 'GET') {
      const docId = Number(searchParams.get('docId'));
      if (!Number.isInteger(docId)) return json(res, 400, { error: '缺少 docId' });
      const qa = getInterviewQa(db, docId);
      if (!qa) return json(res, 404, { error: `没有这道真题：${docId}` });
      if (!qa.hasAnswer) return json(res, 400, { error: '这篇没有参考答案，只能读原文。' });
      const attempt = lastInterviewAttempt(db, docId);
      if (!attempt) return json(res, 403, { error: '先作答并保存，再看答案。' });
      return json(res, 200, {
        state: 'ok',
        answerLine: qa.answerLine,
        answerHtml: qa.answerHtml,
        text: attempt.text,
        hit: attempt.hit,
        missed: attempt.missed,
        at: attempt.at,
      });
    }

    // 设置：读出来的**永远不含明文 Key**（见 db.mjs getSettings 的注释）。
    if (pathname === '/api/settings' && req.method === 'GET') {
      return json(res, 200, { ...getSettings(db), defaults: JUDGE_DEFAULTS });
    }

    if (pathname === '/api/settings' && req.method === 'POST') {
      const body = await readBody(req);
      try {
        return json(res, 200, { ok: true, ...saveSettings(db, body) });
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    // 「测一下通不通」：拿一个 token 换一句 ok。与判读分开，免得为了测连通性真去判一道题。
    if (pathname === '/api/settings/ping' && req.method === 'POST') {
      return json(res, 200, await pingModel({ config: getJudgeConfig(db) }));
    }

    // 错题本合订本：问答题与客观题各一段。两半本的「算不算错」规则相同（都判最后一次作答），
    // 但判定方式不同（自己勾要点 / 机器比下标），所以分开给而不是硬拼成一个数组。
    if (pathname === '/api/wrong' && req.method === 'GET') {
      const questions = listWrongAnswers(db).map((q) => ({
        ...q,
        // 模型当时怎么判的。判错了要能事后查得到 —— 否则「它说我漏了这条」只能是印象。
        judge: lastJudgeRun(db, q.nodeId, q.ordinal),
      }));
      const quiz = listWrongQuiz(db);
      // 真题与自测题是两条独立的路（各存各的表），错题本里必须并排出现 ——
      // 只在其中一个里记错，另一个就会永远是空的，而空看起来像「都答对了」。
      const interview = listWrongInterview(db);
      return json(res, 200, {
        total: questions.length + quiz.length + interview.length,
        questions,
        quiz,
        quizTotal: quiz.length,
        interview,
        interviewTotal: interview.length,
      });
    }

    if (pathname === '/api/plan' && req.method === 'GET') {
      const hours = Number(searchParams.get('hours') ?? 1.5);
      const view = pickView(searchParams);
      if (!isView(view)) return json(res, 400, { error: `未知视图：${view}` });
      try {
        return json(res, 200, buildPlan(db, { hours, view }));
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    // 12 周推进表：和 /api/plan 共用同一份拓扑顺序，只是把「天」换成「周」的刻度。
    if (pathname === '/api/plan/weeks' && req.method === 'GET') {
      const hours = Number(searchParams.get('hours') ?? 1.5);
      const daysPerWeek = Number(searchParams.get('daysPerWeek') ?? 5);
      const targetWeeks = Number(searchParams.get('targetWeeks') ?? 12);
      const view = pickView(searchParams);
      const startRaw = searchParams.get('start');
      const start = startRaw ? new Date(startRaw) : null;
      if (!isView(view)) return json(res, 400, { error: `未知视图：${view}` });
      if (startRaw && Number.isNaN(start.getTime())) return json(res, 400, { error: `起始日期看不懂：${startRaw}（要 YYYY-MM-DD）` });
      try {
        return json(res, 200, buildWeeks(db, { hours, daysPerWeek, targetWeeks, view, start }));
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }

    // 能力自测：GET 拿题与上次结果，POST 交卷。
    // 卷子必须 15 题全答、每答都是 0–3 的整数 —— 缺一题就 400，不拿 0 分静默顶替。
    if (pathname === '/api/self-test' && req.method === 'GET') {
      return json(res, 200, selfTestPayload(db));
    }

    if (pathname === '/api/self-test' && req.method === 'POST') {
      const body = await readBody(req);
      const answers = body?.answers ?? {};
      const sums = new Map(SELF_TEST_DIMENSIONS.map((d) => [d, 0]));
      const counts = new Map(SELF_TEST_DIMENSIONS.map((d) => [d, 0]));
      for (const q of SELF_TEST_QUESTIONS) {
        const chosen = answers[q.id];
        if (!Number.isInteger(chosen) || chosen < 0 || chosen > q.options.length - 1) {
          return json(res, 400, { error: `第 ${q.id} 题没有有效的选项下标` });
        }
        sums.set(q.dim, sums.get(q.dim) + chosen);
        counts.set(q.dim, counts.get(q.dim) + 1);
      }
      const scores = {};
      for (const d of SELF_TEST_DIMENSIONS) {
        // 百分比 = 得分 ÷ 满分 × 100。满分从题数算出来，不写死 9 —— 以后加题不用回头改这里。
        scores[d] = Math.round((sums.get(d) / (counts.get(d) * (SELF_TEST_MAX_SCORE / SELF_TEST_PER_DIM))) * 100);
      }
      try {
        saveSelfTest(db, scores);
      } catch (err) {
        return json(res, 500, { error: err.message });
      }
      return json(res, 200, { ok: true, ...selfTestPayload(db) });
    }

    // 画像：岗位 × 方向 × 认知根 × 代码深。GET 给出选项与推导出的目标，POST 存一行。
    if (pathname === '/api/profile' && req.method === 'GET') {
      return json(res, 200, profilePayload(db));
    }

    // 不会选：只给建议，不落库。落库必须由人确认，否则「推的」会被当成「他选的」。
    if (pathname === '/api/profile/infer' && req.method === 'POST') {
      const { caps, hasSelfTest } = capsForUser(db);
      return json(res, 200, { ok: true, ...inferDirection({ caps, hasSelfTest }), caps, hasSelfTest });
    }

    if (pathname === '/api/profile' && req.method === 'POST') {
      const body = await readBody(req);
      const problems = validateProfilePayload(body);
      if (problems.length) return json(res, 400, { error: problems.join('; ') });
      const source = PROFILE_SOURCES.includes(body?.source) ? body.source : 'chosen';
      try {
        saveProfile(db, body, { source });
      } catch (err) {
        return json(res, 500, { error: err.message });
      }
      return json(res, 200, { ok: true, ...profilePayload(db) });
    }

    // 定制路径：同一张依赖图换优先序，按「岗位 × 方向目标 − 现有能力」的缺口打分。
    if (pathname === '/api/path' && req.method === 'GET') {
      const prof = getProfile(db);
      if (!prof.jobType || !prof.aiDirection) {
        return json(res, 200, { profile: prof, needProfile: true, gaps: [], path: [] });
      }
      const { caps, hasSelfTest } = capsForUser(db);
      try {
        const built = buildCustomPath(db, { jobType: prof.jobType, aiDirection: prof.aiDirection, caps });
        return json(res, 200, { profile: prof, caps, hasSelfTest, ...built });
      } catch (err) {
        return json(res, 500, { error: err.message });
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
      // 每条候选必须带上中文判读，否则用户看到的是一堆英文仓库名，没法判断要不要。
      // `glossed` 是「这条有没有人写过中文」，没写过的界面上要说清楚，不许假装有。
      // 层的中文名从 `layers` 表现取，不在 gloss.mjs 里再抄一份。
      const layerTitle = new Map(
        db.prepare('SELECT id, title FROM layers').all().map((l) => [l.id, l.title]),
      );
      const items = listCandidates(db).map((row) => {
        const g = describeCandidate(row);
        return {
          ...row,
          gloss: { ...g, layerTitle: g.layer ? layerTitle.get(g.layer) ?? null : null },
          glossed: g.known,
          // 分数低只表示「按 star 和活跃度排得靠后」，不表示没用。界面上要说清这句，
          // 否则用户会以为机器在替他做决定（它以前真的这么干过，见 sync.mjs 的 verdictFor）。
          lowScore: (row.score ?? 0) < LOW_SCORE,
          // 已经在图里的仓库不该再出现在候选池里让人「确认」第二次。
          inMap: Boolean(
            db.prepare('SELECT 1 FROM resources WHERE full_name = ?').get(row.full_name),
          ),
        };
      });
      return json(res, 200, { items });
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
      // 上限 500：全库已经 215 篇，卡在 200 会让「全部」列表静默少 15 篇 ——
      // 少了不报错，只是页面看着正常而内容不全，这种缺口最难发现。
      const limit = Number.isFinite(raw) ? Math.min(Math.max(raw, 1), 500) : 60;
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

    // 导航树：分区 → 子目录 → 篇目。一条只带 path/title/chars，215 条也就几十 KB，一次给全。
    // 树必须「全」才有意义 —— 分页的目录树等于没有目录树，用户永远不知道自己在第几页。
    if (pathname === '/api/wiki/tree' && req.method === 'GET') {
      return json(res, 200, wikiTree(db));
    }

    // 单篇原文：站内直接读。path 就是主键，不带 path 直接 400，不给全库。
    if (pathname === '/api/wiki/doc' && req.method === 'GET') {
      const docPath = searchParams.get('path') ?? '';
      if (!docPath) return json(res, 400, { error: '缺少 path' });
      const doc = getWikiDoc(db, docPath);
      if (!doc) return json(res, 404, { error: `原文不存在：${docPath}` });
      // 闭卷只靠接口守：面试真题分区在知识库不展开带参考答案的正文。
      // 想练这道题就沿链接去节点页的「面试真题」作答区，写完保存后才会拿到答案。
      if (doc.section === INTERVIEW_SECTION) {
        const links = (doc.nodes ?? [])
          .map((n) => `<li><a href="/node.html?id=${encodeURIComponent(n.id)}#interview">${escapeHtml(n.title)}</a></li>`)
          .join('');
        doc.html =
          '<div class="note warn"><p><b>这是面试真题原文，知识库不直接展示参考答案。</b></p>' +
          '<p>为了不让「先写、再判、再看答案」的闭环被绕过，请从下面对应的学习节点进入「面试真题」区块：先写下你的回答，保存后再看参考答案与考察点。</p>' +
          (links ? `<p>去对应节点作答：</p><ul>${links}</ul>` : '<p>去地图里挂着这道题的节点作答。</p>') +
          '</div>';
        doc.gated = true;
      }
      return json(res, 200, { doc });
    }

    // 新鲜度汇总：只读本地，不发网络请求（开首页不该等 GitHub）。
    if (pathname === '/api/freshness' && req.method === 'GET') {
      return json(res, 200, { ...freshnessSummary(db), checking: wikiLock, pulling: pullLock });
    }

    // 核对上游有没有新篇目。打 2 次 GitHub，便宜，可以反复点。
    if (pathname === '/api/freshness/check' && req.method === 'POST') {
      if (wikiLock) return json(res, 409, { error: '已有核对任务进行中' });
      wikiLock = true;
      try {
        await checkUpstream(db, client, { now: new Date() });
        return json(res, 200, { ok: true, ...freshnessSummary(db) });
      } catch (err) {
        return json(res, 500, { ok: false, error: err.message });
      } finally {
        wikiLock = false;
      }
    }

    // 把上游多出来的篇目拉进站内。要逐篇下载正文，只能由人按一下。
    if (pathname === '/api/wiki/pull' && req.method === 'POST') {
      if (pullLock) return json(res, 409, { error: '已有拉取任务进行中' });
      pullLock = true;
      try {
        const result = await pullMissing(db, client, { now: new Date(), log });
        // 拉完重挂一次：新篇目里凡是 wiki-map 已经写好的，立刻就能在学习节点上读到
        const linked = await linkNodes(db);
        return json(res, 200, { ok: true, ...result, linked: linked.linked, ...freshnessSummary(db) });
      } catch (err) {
        return json(res, 500, { ok: false, error: err.message });
      } finally {
        pullLock = false;
      }
    }

    return json(res, 404, { error: '接口不存在' });
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);

      if (url.pathname === '/' || url.pathname === '/index.html') {
        const wiki = freshnessSummary(db).wiki;
        return await renderPage(res, 'index.html', {
          stats: getStats(db),
          syncedAt: lastSyncRun(db, 'metadata')?.finished_at ?? null,
          now: new Date().toISOString(),
          dueCount: countLearnRows(db).due_today,
          reviewItems: listDueReviews(db, { limit: 3 }),
          wiki,
          wikiNote: wikiNote(wiki),
        });
      }
      if (url.pathname === '/contracts.js') {
        const buf = await readFile(join(HERE, '..', '..', 'packages', 'contracts', 'index.mjs'));
        res.writeHead(200, { 'content-type': MIME['.js'], 'cache-control': 'no-store' });
        return res.end(buf);
      }
      if (['/node.html', '/plan.html', '/candidates.html', '/wiki.html', '/wrong.html', '/settings.html', '/self-test.html'].includes(url.pathname)) {
        return await renderPage(res, url.pathname.slice(1), {
          stats: getStats(db),
          syncedAt: lastSyncRun(db, 'metadata')?.finished_at ?? null,
          now: new Date().toISOString(),
          // 设置页的首屏就用这一份：**不含明文 Key**，只给掩码。
          judge: getSettings(db),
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

  /**
   * 知识库新鲜度：启动时顺手核一次，之后由调用方按小时轮询。
   *
   * 只核对、不自动拉取 —— 拉取会往站内塞新内容，属于「改变你的学习材料」，必须由人按一下。
   * 核对只要 2 次 GitHub 调用（文件树 + 最新提交），代价小到可以自动跑。
   */
  function startWikiCheckInBackground() {
    if (wikiLock || pullLock) return false;
    if (checkIsFresh(getUpstreamCheck(db))) return false;
    wikiLock = true;
    log('[wiki] 距上次核对上游超过阈值，已在后台核对知识库…');
    checkUpstream(db, client, { now: new Date() })
      .then((r) => {
        const gap = (r.missing?.length ?? 0) + (r.removed?.length ?? 0);
        log(
          r.error
            ? `[wiki] 核对失败：${r.error}`
            : `[wiki] 完成：上游 ${r.upstreamCount} 篇，站内 ${r.localCount} 篇，差集 ${gap} 篇${gap ? '（打开首页可以一键拉进来）' : ''}`
        );
      })
      .catch((err) => log(`[wiki] 核对失败：${err.message}`))
      .finally(() => {
        wikiLock = false;
      });
    return true;
  }

  return { server, db, log, startSyncInBackground, startWikiCheckInBackground };
}

export async function startServer({ port = Number(process.env.PORT ?? 4317), host = '127.0.0.1', background = true, ...opts } = {}) {
  const app = createApp(opts);
  const client = opts.client ?? makeClient();
  // 回归用的副本服务器把 background 关掉：它本来就不该在测试里去打 GitHub
  // （打的是真网络、真限速，而且会把一次「页面渲染慢」变成随机红）。
  if (background) {
    app.startSyncInBackground();
    app.startWikiCheckInBackground();
  }

  // 常驻进程每小时检查一次，是否到了该同步的时间点由 needsSync / checkIsFresh 决定。
  const timer = setInterval(() => {
    if (!background) return;
    app.startSyncInBackground();
    app.startWikiCheckInBackground();
  }, 3600 * 1000);
  timer.unref?.();

  await new Promise((resolve) => app.server.listen(port, host, resolve));
  return { ...app, timer, url: `http://${host}:${port}` };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  startServer().then(({ url }) => console.log(`\n  AI 产品经理学习地图已启动：${url}\n`));
}
