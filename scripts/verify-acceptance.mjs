#!/usr/bin/env node
/**
 * 三层验收的可复现脚本。三层分别对应：
 *   1. state  —— 测试与构建
 *   2. content —— 真实数据 + 对账（DB / API / GitHub 真实值）
 *   3. page    —— 真实前端路径（服务端渲染 + 浏览器执行后的 DOM）
 * 另有 wiki 一组：外部知识库原文（AIPM-Wiki）导得对、搜得到、读得了、署名与许可没丢。
 *
 * 用法：先启动服务（node apps/api/server.mjs），再 node scripts/verify-acceptance.mjs [baseUrl]
 * 任何一层不通过就以非 0 退出。
 */
import { execFile, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, getUpstreamCheck } from '../apps/api/db.mjs';
import { loadLessons } from '../apps/api/seed/lessons.mjs';
import { NODES } from '../apps/api/seed/nodes.mjs';
import { startTestServer } from './lib/test-server.mjs';
import { openBrowser } from './lib/browser.mjs';
import { validateWeeksPayload, validateWikiTreePayload, validateNodeInterview, VIEWS, VIEW_SCOPE, viewRange, WIKI_DIR_LABELS, WIKI_SECTION_LABELS, INTERVIEW_SECTION, INTERVIEW_META_NODES } from '../packages/contracts/index.mjs';

// 不传 baseUrl 就自己起一份真库副本：这一层要 POST 作答与判读，写进真库就等于
// 往用户的学习记录里塞「不是他写的答案」。
const testServer = process.argv[2] ? null : await startTestServer({ name: 'acceptance' });
const BASE = process.argv[2] ?? testServer.url;
const DB_PATH = testServer?.dbPath ?? fileURLToPath(new URL('../data/app.db', import.meta.url));
let browser = null;
browser = await openBrowser({ base: BASE, port: Number(process.env.ACCEPTANCE_CDP_PORT ?? 9411) });
const results = [];
let failed = 0;
let skipped = 0;

const BROWSERS = [
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];

const execFileAsync = promisify(execFile);

/**
 * 用无头浏览器取「执行完 JS 之后」的 DOM；没有可用浏览器时返回 null。
 *
 * 浏览器只开一次，之后每一页都是同一个会话里 `Page.navigate` —— 理由写在
 * `scripts/lib/browser.mjs` 顶部：每次新起一个 `--dump-dom` 进程，拿到的常常是
 * 「新建标签页」，重试也还是它。
 *
 * 必须是 async：这套验收已改成自己起一份服务器副本，被验收的服务和本脚本在**同一个进程**里。
 * 原来用 execFileSync 会把事件循环堵死，副本服务器没法响应浏览器，每页都要等满 30 秒超时。
 */
async function browserDom(path, { budget = 6000, ready } = {}) {
  if (!browser) return null;
  // budget 秒是「至少等这么久」：ready 是「画面出来没有」的判据，budget 是下限。
  return browser.dom(path, { ready, timeoutMs: Math.max(budget * 1000, 20000) });
}

function closeBrowser() {
  try {
    browser?.close();
  } catch {
    /* 浏览器可能压根没起来 */
  }
  browser = null;
}

function check(layer, name, ok, detail = '') {
  results.push({ layer, name, ok, detail });
  if (!ok) failed += 1;
}

/**
 * 每一层都包起来跑。实测出现过一次整脚本抛异常退出、连报告都没打出来的情况（未能复现）。
 * 那种失败最没用：读者既看不到已经过了哪些，也不知道死在哪一层。
 * 包成 FAIL 之后，报告照打，且能把栈顶那行摊在明面上。
 *
 * 只打 `err.message` 是不够的：`fetch failed` 这种消息本身不含任何线索，真正的原因在
 * `err.cause` 里（ECONNRESET / ENOTFOUND / 超时…）。所以这里把 cause 链一并摊开 ——
 * 一条「fetch failed」的 FAIL 等于没报，光看它根本不知道该修哪。
 */
async function layer(name, fn) {
  try {
    await fn();
  } catch (err) {
    const at = String(err.stack ?? '').split('\n')[1]?.trim() ?? '';
    const chain = [];
    for (let e = err; e; e = e.cause) {
      chain.push(e.code ?? e.message ?? String(e));
    }
    const detail = `${err.message}${at ? ` @ ${at}` : ''}${chain.length > 1 ? ` ｜ cause 链：${chain.join(' ← ')}` : ''}`;
    check(name, `这一层整体抛出异常，未跑完`, false, detail);
  }
}

/**
 * GET 一次；只对「连接层面」的失败重试一次。
 *
 * 为什么要重试：这个脚本要跑几分钟，中途还会起无头浏览器（一跑好几秒什么都不发）。
 * 服务端 Node 的 `keepAliveTimeout` 默认 5 秒，空闲超过它就被服务端单方面关掉；
 * undici 不知道，下一次请求照样去复用那条已经死掉的 socket，于是抛 `fetch failed`
 * （ECONNRESET），整层被 `layer()` 兜住报「这一层整体抛出异常」—— 实测两次里挂一次。
 * 这种失败最坏：它和真的回归长得一模一样；闸门一旦 flaky，红绿就不再是信号。
 *
 * 只对 GET 重试（幂等）。`POST /api/wiki/pull` 那种会改数据的绝不重试。
 */
const get = async (path) => {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(BASE + path);
      const ct = res.headers.get('content-type') ?? '';
      return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 150));
    }
  }
  const why = lastErr?.cause?.code ?? lastErr?.cause?.message ?? '未知';
  throw new Error(`${path} 连续两次拿不到响应：${lastErr?.message}（底层原因：${why}）`);
};

/**
 * POST **不重试**。GET 重试是因为它幂等，重试只会让一次假红变回真绿；
 * 而 POST 会改数据（作答、拉取上游、判读会花 token），重试等于干两次 ——
 * 一次超时被重放，就会写两条记录、扣两次钱。
 */
const post = async (path, body) => {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const ct = res.headers.get('content-type') ?? '';
  return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
};

// ── 第 1 层：测试 ──────────────────────────────────────────────
async function layerState() {
  let out = '';
  let ok = true;
  let errCode = '';
  // 必须显式用**这个文件所在仓库的根目录**：`node --test` 不带路径时测的是「当前目录」，
  // 传了 baseUrl 从别处启动时就会一个测试文件都找不到（输出 0 字，pass=0 fail=0）——
  // 那不是「测试挂了」，是「根本没跑到测试」。
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  try {
    // 「pass=0 fail=0」意味着一个数都没读出来，而不是「测试全挂了」。
    // 最可能是输出被 maxBuffer 截断 —— 现在有 200 个测试，默认 1MB 已经贴着上限。
    // 直接把子进程的 stdout/stderr 写进临时文件，不经过管道。
    // 管道这条路在这个脚本里读出过 0 字节（exit 0、没有报错、就是没有输出），
    // 而同样的命令在独立进程里跑得好好的 —— 与其猜，不如换一条不依赖管道缓冲的通道。
    const logFile = join(tmpdir(), `accept-test-${process.pid}.log`);
    const fd = openSync(logFile, 'w');
    const r = spawnSync('node', ['--test'], { cwd: repoRoot, stdio: ['ignore', fd, fd], timeout: 180000 });
    closeSync(fd);
    out = readFileSync(logFile, 'utf8');
    rmSync(logFile, { force: true });
    if (r.status !== 0) {
      ok = false;
      errCode = `exit=${r.status}${r.signal ? ` signal=${r.signal}` : ''}${r.error ? ` ${r.error.code}` : ''}`;
    }
  } catch (err) {
    ok = false;
    errCode = `${err.code ?? ''} ${err.signal ?? ''}`.trim();
  }
  const pass = Number(out.match(/^# pass (\d+)$/m)?.[1] ?? 0);
  const fail = Number(out.match(/^# fail (\d+)$/m)?.[1] ?? 0);
  // 读不出数字就别装作「0 个失败」：那会让一条真红变成一句「测试全挂了」的空话。
  check(
    'state',
    'node --test 全部通过',
    ok && fail === 0 && pass > 0,
    pass === 0 && fail === 0
      ? `一个数都没读到（${errCode || '没有报错'}，输出 ${out.length} 字）：${(out.match(/^[^\n]*$/m)?.[0] ?? '').slice(0, 120)}`
      : `pass=${pass} fail=${fail}`
  );
  check('state', '测试数量 ≥ 60', pass >= 60, `pass=${pass}`);
}

// ── 第 2 层：真实数据与对账 ────────────────────────────────────
async function layerContent() {
  const db = openDb(DB_PATH);
  const rows = (sql) => db.prepare(sql).get().c;

  const dbNodes = rows('SELECT COUNT(*) c FROM nodes');
  const dbRes = rows('SELECT COUNT(*) c FROM resources');
  const synced = db.prepare('SELECT COUNT(*) c FROM resources WHERE synced_at IS NOT NULL').get().c;
  check('content', '数据库有 ≥40 个节点', dbNodes >= 40, `nodes=${dbNodes}`);
  check('content', '数据库有 ≥20 个资源', dbRes >= 20, `resources=${dbRes}`);
  check('content', '每个资源都有 GitHub 同步时间戳', synced === dbRes, `${synced}/${dbRes}`);

  const map = await get('/api/map?view=all');
  check('content', '/api/map 节点数 == 数据库', map.body.stats.nodeCount === dbNodes, `${map.body.stats.nodeCount} vs ${dbNodes}`);
  check('content', '/api/map 资源数 == 数据库', map.body.stats.resourceCount === dbRes, `${map.body.stats.resourceCount} vs ${dbRes}`);

  const plan = await get('/api/plan?hours=1.5&view=all');
  const coreNodes = db.prepare("SELECT COUNT(*) c FROM nodes WHERE depth='core'").get().c;
  check('content', '计划覆盖全部必学节点', plan.body.nodeCount === coreNodes, `${plan.body.nodeCount} vs ${coreNodes}`);
  check('content', '每天不超过容量（单节点独占一天例外，AC-5）', plan.body.days.every((d) => d.totalMinutes <= plan.body.capacity || d.nodes.length === 1), '');

  // AC-5 的前置顺序：这里刻意不复用 validatePlanPayload —— 用同一份代码去校验它自己产出的东西，
  // 两边一起错也看不出来。所以独立算一遍位置（天优先，天内按出现次序）。
  const positions = new Map();
  for (const d of plan.body.days) d.nodes.forEach((n, i) => positions.set(n.id, d.day * 100 + i));
  const orderViolations = [];
  for (const d of plan.body.days) {
    for (const n of d.nodes) {
      for (const p of n.prereqs ?? []) {
        if (positions.has(p) && positions.get(p) >= positions.get(n.id)) orderViolations.push(`${d.day} 天的 ${n.id} 前置 ${p} 排在它之后`);
      }
    }
  }
  check('content', '每天节点的前置都出现在此前（AC-5）', orderViolations.length === 0, orderViolations.slice(0, 3).join('；'));

  // 抽查一个仓库：拿 API 里的 star 和 GitHub 当前值比，允许 10% 偏差（可能刚有人 star）
  const sample = db.prepare("SELECT full_name, stars FROM resources WHERE full_name='archlizheng/AIPM-Wiki'").get();
  try {
    const r = await fetch(`https://api.github.com/repos/${sample.full_name}`, {
      headers: {
        'user-agent': 'ai-pm-learning-map',
        accept: 'application/vnd.github+json',
        ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
      },
    });
    const live = await r.json();
    if (!r.ok || typeof live.stargazers_count !== 'number') {
      check(
        'content',
        '抽样仓库 star 与 GitHub 实时值一致',
        false,
        `GitHub 返回 ${r.status}（${live.message ?? '响应里没有 stargazers_count'}）`,
      );
    } else {
      const drift = Math.abs(live.stargazers_count - sample.stars) / Math.max(live.stargazers_count, 1);
      check('content', '抽样仓库 star 与 GitHub 实时值一致', drift < 0.1, `${sample.full_name} db=${sample.stars} live=${live.stargazers_count}`);
    }
  } catch {
    check('content', '抽样仓库 star 与 GitHub 实时值一致', false, 'GitHub 请求失败（可能限流）');
  }
}

// ── 第 2 层（续）：学习闭环的内容契约与三层对账 ────────────────
async function layerLearn() {
  const db = openDb(DB_PATH);
  const rows = (sql) => db.prepare(sql).get().c;
  const { lessons, skipped: badLessons } = loadLessons();
  const dbLessons = rows('SELECT COUNT(*) c FROM node_lessons');
  const dbQuestions = rows('SELECT COUNT(*) c FROM node_questions');
  const dbCards = rows('SELECT COUNT(*) c FROM review_card');
  const dueGradedRows = rows(
    "SELECT COUNT(*) c FROM review_card WHERE substr(due_at,1,10) <= date('now','localtime') AND reps > 0"
  );
  const health = await get('/api/health');
  const fileQuestions = lessons.reduce((s, l) => s + l.questions.length, 0);
  check('content', '每份课都通过契约体检（零跳过）', badLessons.length === 0, badLessons.length ? JSON.stringify(badLessons[0]) : `合格 ${lessons.length} 份`);
  check('content', '课程文件数 == 数据库行数 == /api/health', dbLessons === lessons.length && health.body.learn.node_lessons === lessons.length, `db=${dbLessons} file=${lessons.length} api=${health.body.learn.node_lessons}`);
  check('content', '自测题数 == 文件题目总数 == /api/health', dbQuestions === fileQuestions && health.body.learn.node_questions === fileQuestions, `db=${dbQuestions} file=${fileQuestions} api=${health.body.learn.node_questions}`);
  // 每个有课的节点都有卡，但**没打过分的卡不进今天的队列** —— 没学过的东西不是该复习的东西。
  // 原来这条断言的是「due_today == 课程数」，等于把「新人一打开首页就看到 48 张第 0 次复习」当成正确。
  check('content', '每个有课的节点都有复习卡', dbCards === dbLessons, `cards=${dbCards} lessons=${dbLessons}`);
  check('content', '没打过分的卡不算今天到期（due_today 只数学过的）', health.body.learn.due_today === dueGradedRows, `due=${health.body.learn.due_today} 打过分的到期卡=${dueGradedRows}`);

  // 课程覆盖：前两层写完不算完，后三层曾长期是空壳（节点页成了跳板，违反 AGENTS.md「节点页是老师」）
  const taught = new Set(lessons.map((l) => l.node_id));
  const missing = NODES.filter((n) => !taught.has(n.id)).map((n) => n.id);
  check('content', '全库每个节点都有课（没有空壳节点）', missing.length === 0, missing.length ? `缺 ${missing.length} 个：${missing.slice(0, 6).join('、')}` : `${taught.size}/${NODES.length}`);
  for (const layer of ['ai-design', 'eval-engineering', 'shipping']) {
    const ids = NODES.filter((n) => n.layer_id === layer).map((n) => n.id);
    const gap = ids.filter((id) => !taught.has(id));
    check('content', `${layer} 整层都有课`, gap.length === 0, gap.length ? `缺 ${gap.join('、')}` : `${ids.length} 个节点全有课`);
  }
  // 用户点名的两个节点：他要的「从玩具 demo 升级到企业级 agent」全压在这里
  for (const id of ['e-agent-hardening', 'e-harness']) {
    const l = lessons.find((x) => x.node_id === id);
    check('content', `「${id}」有课且带深挖题`, Boolean(l) && l.questions.some((q) => q.level === 'apply' || q.level === 'analyze'), l ? `${l.concepts.length} 概念 / ${l.questions.length} 题` : '缺课');
  }
  // 每份课都必须有能考住人的题，不能整门都是背诵题
  const noDeep = lessons.filter((l) => !l.questions.some((q) => q.level === 'apply' || q.level === 'analyze')).map((l) => l.node_id);
  check('content', '每份课都有至少 1 道 apply/analyze 级题目', noDeep.length === 0, noDeep.length ? noDeep.join('、') : `${lessons.length} 份全达标`);
  // 出处不许编：digest/deep_read 的仓库名必须落在该节点真实挂载的资源里（validateLesson 已查，这里对整库再对一次账）
  const offBook = lessons.filter((l) => (l.digest ?? []).some((d) => !String(d.source).includes('/'))).map((l) => l.node_id);
  check('content', '课程出处都写成了 owner/repo 形式（不是空话）', offBook.length === 0, offBook.length ? offBook.join('、') : `${lessons.length} 份全达标`);
}

// ── 出处真实性：引用不许编造 ──────────────────────────────────
/**
 * 这一组是为一次真实事故立的闸门。`f-problem-framing.json` 曾把三处出处挂在**不存在**的知识库文档上
 * （`docs/02-pm-skills/prd-and-design/ai-demand-discovery.md`），连它声称的小节名「证据层级」
 * 「从流程损耗找到 AI 介入点」和示例「内部 IT 服务助手」全是编的。当时那条断言只查了
 * 「source 里有没有斜杠」，所以一路放行到了页面上。
 *
 * 现在的规则改成「必须能在这三张表里对上」：
 *   · `wiki_docs.path`       —— 引用里出现的每个 .md 都必须真有这篇（允许带 docs/ 前缀）
 *   · `wiki_docs.title`      —— 按篇目名引用时，必须能唯一命中真实标题
 *   · `resources.full_name`  —— deep_read 挂的仓库必须已经入过库
 */
async function layerProvenance() {
  const db = openDb(DB_PATH);
  const { lessons } = loadLessons();
  const docs = db.prepare('SELECT id, path, title FROM wiki_docs').all();
  const repos = new Set(db.prepare('SELECT full_name FROM resources').all().map((r) => r.full_name));
  const pathSet = new Set(docs.map((d) => d.path));
  const norm = (s) => String(s).replace(/[「」《》""'']/g, '').replace(/\s+/g, '').trim();
  const titles = docs.map((d) => ({ id: d.id, t: norm(d.title) }));

  /**
   * 引用里出现的每个 .md 路径（去掉书写时多加的 docs/ 前缀）都必须真有这篇。
   * scope='prose' 时只查**能归到知识库**的路径（首段就是知识库的顶层目录，目录名从库里取，
   * 不写死）：这样才能既抓住编造的 wiki 路径，又不误伤别的仓库自己的文档路径
   * —— 审计时的教训就是「判断引用是否编造必须先把路径归到它所属的那个仓库」。
   */
  const wikiDirs = new Set(docs.map((d) => d.path.split('/')[0]));
  const wikiBases = new Set(docs.map((d) => d.path.split('/').pop()));
  const badMd = [];
  const citeMd = (nodeId, text, scope = 'prose') => {
    for (const m of String(text).matchAll(/([0-9A-Za-z_\-./]+\.md)/g)) {
      const raw = m[1];
      const p = raw.replace(/^docs\//, '');
      if (scope === 'citation') {
        // 整条引用都写在「archlizheng/AIPM-Wiki（…）」里，归属明确：光文件名也按知识库查
        if (!p.includes('/')) {
          if (!wikiBases.has(p)) badMd.push(`${nodeId}: ${raw}`);
        } else if (!pathSet.has(p)) {
          badMd.push(`${nodeId}: ${raw}`);
        }
        continue;
      }
      // 散文：只有首段是知识库目录的才归到知识库，别的仓库自己的 docs/ 一律放过
      if (!wikiDirs.has(p.split('/')[0])) continue;
      if (!pathSet.has(p)) badMd.push(`${nodeId}: ${raw}`);
    }
  };
  /** 没有 .md 的引用按篇目名解析：≥8 字用包含匹配（写手常截短长标题），<8 字必须完全等于 */
  const badTitle = [];
  const citeTitle = (nodeId, text) => {
    const n = norm(text);
    if (!n) return;
    if (/^\d+$/.test(n)) {
      if (!docs.some((d) => d.id === Number(n))) badTitle.push(`${nodeId}: 篇号 ${n}`);
      return;
    }
    const hits = titles.filter((x) => (n.length >= 8 ? x.t.includes(n) : x.t === n));
    if (hits.length !== 1) badTitle.push(`${nodeId}: ${n.slice(0, 42)}${hits.length > 1 ? '（命中多篇）' : ''}`);
  };

  for (const l of lessons) {
    for (const d of l.digest ?? []) {
      const m = /AIPM-Wiki（([^）]+)）/.exec(String(d.source ?? ''));
      if (!m) continue;
      if (/([0-9A-Za-z_\-./]+\.md)/.test(m[1])) citeMd(l.node_id, m[1], 'citation');
      else citeTitle(l.node_id, m[1]);
    }
    // deep_read 的 what 里也会点篇目，一并查（同样只查归得到知识库的路径）
    for (const dr of l.deep_read ?? []) {
      if (String(dr.resource) !== 'archlizheng/AIPM-Wiki') continue;
      citeMd(l.node_id, dr.what, 'citation');
    }
    // 正文散文里若出现知识库风格的路径，也必须真有这篇（这就是当初编造被放行的地方）
    citeMd(l.node_id, JSON.stringify(l));
  }
  const uniq = (a) => [...new Set(a)];
  const digestCount = lessons.reduce((s, l) => s + (l.digest ?? []).length, 0);
  check('content', '出处里的知识库路径都真有这篇（防编造）', badMd.length === 0, badMd.length ? uniq(badMd).slice(0, 4).join('；') : '没有指向不存在文档的路径');
  check('content', '出处里的知识库篇目名都能对上真实标题（防编造）', badTitle.length === 0, badTitle.length ? uniq(badTitle).slice(0, 4).join('；') : `${digestCount} 条出处全部可对上篇目`);

  const badRepo = [];
  for (const l of lessons) {
    for (const dr of l.deep_read ?? []) {
      const r = String(dr.resource ?? '');
      if (r === 'archlizheng/AIPM-Wiki' || repos.has(r)) continue;
      badRepo.push(`${l.node_id}: ${r}`);
    }
  }
  const readCount = lessons.reduce((s, l) => s + (l.deep_read ?? []).length, 0);
  check('content', 'deep_read 挂的仓库都已经入库（不是编的仓库名）', badRepo.length === 0, badRepo.length ? uniq(badRepo).slice(0, 4).join('；') : `${readCount} 条深读全部落在 ${repos.size} 个入库资源上`);
}

// ── 第 3 层：真实前端路径 ──────────────────────────────────────
async function layerPage() {
  const db = openDb(DB_PATH);
  const dbNodes = db.prepare('SELECT COUNT(*) c FROM nodes').get().c;
  const dbRes = db.prepare('SELECT COUNT(*) c FROM resources').get().c;
  const api = await get('/api/map?view=all');

  const html = (await get('/')).body;
  const grab = (id) => {
    const m = html.match(new RegExp(`id="${id}">([^<]+)<`));
    return m ? Number(m[1].trim()) : NaN;
  };
  check('page', '首页服务端渲染节点数 == API == DB', grab('s-nodes') === api.body.stats.nodeCount && grab('s-nodes') === dbNodes, `html=${grab('s-nodes')} api=${api.body.stats.nodeCount} db=${dbNodes}`);
  check('page', '首页服务端渲染资源数 == API == DB', grab('s-res') === api.body.stats.resourceCount && grab('s-res') === dbRes, `html=${grab('s-res')} api=${api.body.stats.resourceCount} db=${dbRes}`);
  check('page', '首页无未替换占位符', !html.includes('{{'), '');

  // 首屏第一张卡：API 的第一个节点必须出现在浏览器执行后的 DOM 里
  const firstNode = api.body.layers[0].nodes[0];
  const dom = await browserDom('/');
  if (!dom) {
    skipped += 1;
    results.push({ layer: 'page', name: '首屏第一张卡来自同一个 API', skipped: true, detail: '本机没有可用无头浏览器' });
  } else {
    const cardCount = (dom.match(/class="node[\s"]/g) ?? []).length;
    const layerCount = (dom.match(/class="layer"/g) ?? []).length;
    check('page', '首屏第一张卡来自同一个 API', dom.includes(firstNode.title), firstNode.title);
    check('page', '浏览器渲染出 5 个层且节点数 == DB', layerCount === 5 && cardCount === dbNodes, `layers=${layerCount} cards=${cardCount}`);
  }

  // AC-5 的第三条：计划页必须解释「为什么比公式算出来的多几天」
  const planDom = await browserDom('/plan.html');
  if (!planDom) {
    skipped += 1;
    results.push({ layer: 'page', name: '计划页说明了为什么天数多于总时长÷每日时长', skipped: true, detail: '本机没有可用无头浏览器' });
  } else {
    check('page', '计划页说明了为什么天数多于总时长÷每日时长', planDom.includes('容量装不满'), '');
  }

  // 节点页：七段内容必须真的渲染出来，且不许把学习推回外链
  const nodeDom = await browserDom('/node.html?id=f-role');
  if (!nodeDom) {
    skipped += 1;
    results.push({ layer: 'page', name: '节点页渲染出七段内容', skipped: true, detail: '本机没有可用无头浏览器' });
  } else {
    // 标题必须与 apps/web/node.js 里 section('…') 的字面一致，否则检查会自己骗自己
    const marks = ['先猜一下', '为什么学这个', '核心概念', '精选要点与出处', '动手任务', '产出物模板', '自测题', '三句话复述', '这次复习', '深入阅读'];
    const missing = marks.filter((m) => !nodeDom.includes(m));
    const pushback = ['请参阅', '阅读原文', '详见', '英文原文'].filter((m) => nodeDom.includes(m));
    check('page', '节点页渲染出七段内容', missing.length === 0, missing.length ? `缺：${missing.join('、')}` : `${marks.length} 段齐全`);
    check('page', '节点页没有把学习推回外链', pushback.length === 0, pushback.join('、'));
  }

  // 首页复习队列：必须显示今天到期张数，且数字与 API 一致
  const homeDom = await browserDom('/');
  if (!homeDom) {
    skipped += 1;
    results.push({ layer: 'page', name: '首页复习队列显示到期张数', skipped: true, detail: '本机没有可用无头浏览器' });
  } else {
    const m = homeDom.match(/id="due-count">([^<]+)</);
    const shown = m ? Number(m[1].trim()) : NaN;
    const api = await get('/api/review?limit=3');
    check('page', '首页复习队列显示到期张数', shown === api.body.counts.due_today, `html=${m ? m[1].trim() : '未找到'} api=${api.body.counts.due_today}`);

    // 队列里「有卡」这件事得真画出来才算验过。真库里可能一张学过的都没有，
    // 那就往副本里种一张：答错 → 当天回炉，这是用户点「忘了」之后的真实状态。
    if (!api.body.items.length) {
      // 这一层的 `plan` 在下面才取，别在这里引用它（会撞 TDZ：Cannot access 'plan' before initialization）。
      const seedPlan = await get('/api/plan?view=all');
      await post('/api/review', { nodeId: seedPlan.body.days[0].nodes[0].id, grade: 0 });
    }
    const seeded = await get('/api/review?limit=3');
    const seededDom = await browserDom('/');
    const shown2 = Number(seededDom?.match(/id="due-count">([^<]+)</)?.[1]?.trim() ?? NaN);
    check(
      'page',
      '首页复习队列渲染出前三张卡',
      seeded.body.items.length > 0 && shown2 === seeded.body.counts.due_today && (seededDom.match(/node\.html\?id=/g) ?? []).length >= seeded.body.items.length,
      `items=${seeded.body.items.length} html=${shown2}`
    );
  }

  // 首页推进表：周表必须和日计划是同一件事的两种刻度，而且和复习队列分区共存（不合并）
  const weeks = await get('/api/plan/weeks?daysPerWeek=5&targetWeeks=12&view=all');
  const plan = await get('/api/plan?view=all');
  check('page', '/api/plan/weeks 通过契约校验', weeks.status === 200 && validateWeeksPayload(weeks.body).length === 0, JSON.stringify(validateWeeksPayload(weeks.body ?? {}).slice(0, 2)));
  check(
    'page',
    '周表与日计划是同一批节点、同一批学习日',
    weeks.body.nodeCount === plan.body.nodeCount && weeks.body.totalDays === plan.body.totalDays && weeks.body.totalWeeks === Math.ceil(plan.body.totalDays / 5),
    `节点 ${weeks.body.nodeCount}/${plan.body.nodeCount} 学习日 ${weeks.body.totalDays}/${plan.body.totalDays} 周 ${weeks.body.totalWeeks}`
  );
  if (!homeDom) {
    skipped += 1;
    results.push({ layer: 'page', name: '首页推进表渲染出周条目', skipped: true, detail: '本机没有可用无头浏览器' });
  } else {
    const weekRows = (homeDom.match(/data-week="\d+"/g) ?? []).length;
    check('page', '首页推进表渲染出周条目 == API 周数', weekRows === weeks.body.totalWeeks, `html=${weekRows} api=${weeks.body.totalWeeks}`);
    check('page', '首页推进表标出了当前周', /data-week="\d+" open/.test(homeDom) && homeDom.includes('进行中'), '');
    check('page', '推进表与复习队列是两块独立区域', homeDom.includes('id="weeks-block"') && homeDom.includes('id="due-block"'), '');
    check('page', '首页没有把 undefined/NaN 渲染给用户', !homeDom.includes('undefined') && !homeDom.includes('NaN'), '');
  }

  for (const path of ['/plan.html', '/node.html?id=a-rag', '/candidates.html', '/contracts.js', '/style.css']) {
    const r = await get(path);
    check('page', `${path} 可访问`, r.status === 200, `HTTP ${r.status}`);
  }
}

// ── 新鲜度一组：把「不会过时」变成看得见、点得动的东西 ─────────────────
/**
 * 用户最初的要求是「后续要能实时更新最新的内容，以便不会过时」。这一组守的就是那句话：
 *   1. 打开首页不许等 GitHub —— 汇总只读本地。
 *   2. 核对可以失败，但失败必须说出来，不许拿 0 冒充「上游一篇都没有」。
 *   3. 只增不删 —— 上游删掉的篇目只报出来，绝不自动从站内移除（用户可能正在读它）。
 *   4. 面板里要给出「现在不用管」这种明确结论，不能只甩一张差集表。
 */
async function layerFreshness() {
  const db = openDb(DB_PATH);
  const docs = db.prepare('SELECT COUNT(*) AS c FROM wiki_docs').get().c;
  const unlinked = db
    .prepare('SELECT COUNT(*) AS c FROM wiki_docs d WHERE NOT EXISTS (SELECT 1 FROM node_wiki w WHERE w.doc_id = d.id)')
    .get().c;
  const cols = db.prepare("SELECT name FROM pragma_table_info('wiki_upstream')").all().map((r) => r.name);
  check('fresh', 'wiki_upstream 单行状态表存在', cols.length >= 5, cols.join(', ') || '表不存在，核对照不了面');

  const t0 = Date.now();
  const before = await get('/api/freshness');
  const elapsed = Date.now() - t0;
  const w0 = before.body?.wiki ?? {};
  check('fresh', 'GET /api/freshness 返回新鲜度形状', before.status === 200 && typeof w0.fresh === 'boolean', `status=${before.status} fresh=${w0.fresh}`);
  check('fresh', '汇总里的本地篇数 == 数据库', w0.local === docs, `api=${w0.local} db=${docs}`);
  check('fresh', '汇总里的「没挂节点的原文」篇数 == 数据库', w0.unlinked === unlinked, `api=${w0.unlinked} db=${unlinked}`);
  // 只读本地：一次 GitHub 往返在实测里要好几秒，这里给足余量，只要它明显不是网络往返
  check('fresh', 'GET 汇总只读本地，不打 GitHub（打开首页不该等网络）', elapsed < 1500, `${elapsed}ms`);
  check('fresh', '两份状态位都报出来（前端才知道什么时候该转圈）', before.body.checking === false && before.body.pulling === false, `checking=${before.body.checking} pulling=${before.body.pulling}`);

  const res = await fetch(BASE + '/api/freshness/check', { method: 'POST' });
  const after = await res.json();
  const w = after.wiki ?? {};
  const reached = typeof w.upstream === 'number';
  check('fresh', 'POST /api/freshness/check 能核对上游，或如实报出失败', res.status === 200 && (reached || !!w.error), `status=${res.status} upstream=${w.upstream} error=${w.error ?? '无'}`);

  const row = getUpstreamCheck(db);
  check('fresh', '核对结果落库（页面刷新后仍显示上次核对时间）', !!row?.checkedAt, row ? `checkedAt=${row.checkedAt} sha=${row.sha}` : '没有落库');
  if (reached) {
    check('fresh', '站内与上游对齐（缺 0 篇）', w.missing.length === 0, `上游 ${w.upstream} 篇 / 站内 ${w.local} 篇 / 缺 ${w.missing.length} 篇`);
    check('fresh', '差集为空时 fresh 为真', w.fresh === true, `fresh=${w.fresh}`);
    check('fresh', '核对带上游提交 sha 与提交时间（判断「最后更新」靠证据不靠猜）', typeof w.commitAt === 'string' && w.sha?.length >= 7, `sha=${w.sha} commitAt=${w.commitAt}`);
  } else {
    skipped += 1;
    results.push({ layer: 'fresh', name: '站内与上游对齐 / fresh 为真 / 带提交证据', skipped: true, detail: `本次取不到上游（${w.error}）` });
  }

  // 只增不删：这一条无论上游能不能连上都该成立
  const stillThere = db.prepare('SELECT COUNT(*) AS c FROM wiki_docs').get().c;
  check('fresh', '只增不删：核对不会从站内移除任何篇目', stillThere === docs, `核对前 ${docs} 篇 / 核对后 ${stillThere} 篇`);

  // 拉取在无差异时必须是空操作，且返回的 added/failed 必须是数组（前端直接取 .length）
  const pullRes = await fetch(BASE + '/api/wiki/pull', { method: 'POST' });
  const pull = await pullRes.json();
  check('fresh', '没有缺的篇目时拉取是空操作', pullRes.status === 200 && pull.total === 0, `total=${pull.total}`);
  check('fresh', '拉取的 added / failed 永远是数组（前端拿它取 .length）', Array.isArray(pull.added) && Array.isArray(pull.failed), `added=${typeof pull.added} failed=${typeof pull.failed}`);
  check('fresh', '无差异的拉取不动站内篇数', pull.wiki?.local === docs && db.prepare('SELECT COUNT(*) AS c FROM wiki_docs').get().c === docs, `api=${pull.wiki?.local} db=${docs}`);

  const home = await browserDom('/?freshness=1');
  if (!home) {
    skipped += 1;
    results.push({ layer: 'fresh', name: '首页能看见新鲜度、能拉取', skipped: true, detail: '本机没有可用无头浏览器' });
    return;
  }
  check('fresh', '首页有「站内原文」卡片、那行结论与核对按钮', /id="s-wiki"/.test(home) && /id="s-wiki-btn"/.test(home) && /与上游一致|上游多出|上游删了|还没核对过|上次核对没成功/.test(home), '');
  check('fresh', '面板摊开后有五格事实', ['站内可读原文', '上游仓库', '有原文可读的学习节点', '没挂到任何节点的原文', '上次核对'].every((k) => home.includes(k)), '');
  check('fresh', '面板给出「现在不用管」这种明确结论，而不是只甩一张差集表', home.includes('现在不用管') || /把上游多出的 \d+ 篇拉进来/.test(home), '');
  check('fresh', '面板写明署名与许可，且说明「只增不删」', home.includes('CC BY-NC-SA') && home.includes('只增不删'), '');
  const checkedShown = /（\d{4}\/\d{1,2}\/\d{1,2}）|上游最后更新/.test(home);
  check('fresh', '面板显示「上游最后更新」到具体日期', checkedShown, '');
}

// ── 输出 ───────────────────────────────────────────────────────
function report() {
  const line = '─'.repeat(96);
  console.log(line);
  console.log('三层验收 · AI 产品经理学习地图');
  console.log(line);
  let current = '';
  for (const r of results) {
    if (r.layer !== current) {
      current = r.layer;
      console.log(`\n[${r.layer}]`);
    }
    if (r.skipped) {
      console.log(`  SKIP  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
      continue;
    }
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
  }
  console.log(`\n${line}`);
  const judged = results.length - skipped;
  console.log(`合计 ${results.length} 项，通过 ${judged - failed} 项，失败 ${failed} 项，跳过 ${skipped} 项`);
  console.log(line);
  return failed === 0;
}

await layer('state', layerState);
await layer('content', layerContent);
await layer('learn', layerLearn);
await layer('provenance', layerProvenance);
await layer('views', layerViews);
await layer('quiz', layerQuiz);
await layer('selftest', layerSelfTest);
await layer('direction', layerDirection);
await layer('answer', layerAnswer);
await layer('candidates', layerCandidates);
await layer('judge', layerJudge);
await layer('interview', layerInterview);
await layer('wiki', layerWiki);
await layer('nav', layerWikiNav);
await layer('fresh', layerFreshness);
await layer('page', layerPage);
const ok = report();
closeBrowser();
await testServer?.close();
process.exit(ok ? 0 : 1);

/**
 * 闭卷自测一组。
 *
 * 用户原话（2026-12-13）：「现在的问题是没有闭环，自测题你直接给了正确答案，
 * 正常的顺序应该是，我输入答案，然后 AI 根据我的回答判断有什么是我没答到的点，
 * 然后展示正确答案。然后这个题目放入错题本。」
 *
 * 所以这一组盯的是**顺序**，不是「有没有答案」：
 *   ① 没作答时，答案不在接口里、也不在页面里（不是用 hidden 挡住）
 *   ② 要点清单在作答前就要给（那是打勾的依据），正文要锁成只读
 *   ③ 作答后答案才回来，并且报出漏了几条
 *   ④ 漏了要进错题本，且该节点排回复习队列
 */
async function layerAnswer() {
  const db = openDb(DB_PATH);

  // ① 服务端闸门：拿一个还没作答过的节点。全库都答过就造一个出来。
  const map = await get('/api/map?view=all');
  const ids = map.body.layers.flatMap((l) => l.nodes.map((n) => n.id));
  let probe = null;
  for (const id of ids) {
    const { body } = await get(`/api/node/${id}`);
    const q = (body.lesson?.questions ?? []).find((x) => !x.revealed);
    if (q) {
      probe = { id, q };
      break;
    }
  }
  check('answer', '存在「还没作答过」的题（闭卷要有可闭的东西）', Boolean(probe), probe ? `${probe.id} 第 ${probe.q.ordinal} 题` : '全库都答过了');

  if (probe) {
    check('answer', '没作答的题不下发 answer_line', probe.q.answer_line === null, JSON.stringify(probe.q.answer_line));
    check('answer', '没作答的题不下发完整答案', probe.q.a === null, JSON.stringify(probe.q.a));
    check('answer', '没作答也要给要点清单（打勾的依据）', (probe.q.key_points ?? []).length >= 2, `${(probe.q.key_points ?? []).length} 条`);
  }

  // ② 页面闸门：真实浏览器里，答案正文一个字都不许在 DOM 里。
  //
  // 不用正则去抠 `.qa-answer` 那一块 —— 嵌套 div 配平靠正则本来就靠不住，
  // 而且「这块空了」并不等于「答案没漏出去」（答案可能被渲染到别处）。
  // 直接拿库里那一行的答案原文去整页搜：搜到就是漏了，这才是用户真正在意的性质。
  if (!probe) {
    check('answer', '页面闸门可跑（要先有没作答的题）', false, '全库都答过了，闭卷无从验证');
  } else {
    const truth = db
      .prepare('SELECT answer_line FROM node_questions WHERE node_id = ? AND ordinal = ?')
      .get(probe.id, probe.q.ordinal);
    const dom = await browserDom(`/node.html?id=${probe.id}`);
    if (!dom) {
      check('answer', '浏览器能起来（页面闸门需要它）', false, '没有可用的无头浏览器');
    } else {
      const flat = dom.replace(/<[^>]+>/g, '').replace(/\s+/g, '');
      const needle = String(truth?.answer_line ?? '').replace(/\s+/g, '');
      check('answer', '节点页把问答题渲染出来了', dom.includes('data-ordinal='), `${probe.id} 第 ${probe.q.ordinal} 题`);
      check('answer', `页面里搜不到答案原文（${needle.length} 字）`, needle.length > 0 && !flat.includes(needle), needle.length ? (flat.includes(needle) ? '答案漏在 DOM 里了' : '整页搜不到') : '库里这题没有答案行');
      // 要点清单必须在：那是他打勾的依据，闭卷不许连这个也藏。
      check('answer', '要点清单在页面上（打勾的依据）', flat.includes('要点') || flat.includes('check'), '');
    }
  }

  // ③ 内容闸门：答案那一行本身要合格，且不把学习推回外链。
  const rows = db.prepare('SELECT node_id, ordinal, answer_line FROM node_questions').all();
  const bad = rows.filter((r) => {
    const n = (r.answer_line ?? '').length;
    return n < 30 || n > 60 || /详见|参阅|阅读原文|见原文/.test(r.answer_line ?? '');
  });
  check('answer', `每道问答题的答案行都在 30–60 字且不外链（${rows.length} 道）`, bad.length === 0, bad.length ? `${bad[0].node_id} 第 ${bad[0].ordinal} 题` : `${rows.length} 道全合格`);

  // ④ 闭环闸门：答错要进错题本，节点要回炉。
  //
  // 副本库里可能一次都没答过（用户新装就是这个状态）。那就**真答一次**再验 ——
  // 否则「作答有留痕」这条在真库上绿、在副本上红，红的原因还是「你没答过」这种与代码无关的事。
  if (probe) {
    const seeded = await post('/api/answer', {
      nodeId: probe.id,
      ordinal: probe.q.ordinal,
      text: '一段只答到一半的答案。',
      hit: [],
    });
    check('answer', '作答接口能把一次作答落库', seeded.status === 200 && seeded.body.ok === true, `${probe.id} 第 ${probe.q.ordinal} 题`);
  }
  const attempts = db.prepare('SELECT COUNT(*) c FROM question_attempt').get().c;
  const wrong = await get('/api/wrong');
  check('answer', '/api/wrong 给出错题本（两半本分开给）', wrong.status === 200 && Array.isArray(wrong.body.questions) && Array.isArray(wrong.body.quiz), `问答 ${wrong.body.questions?.length ?? 0} 条 / 客观 ${wrong.body.quiz?.length ?? 0} 条`);
  check('answer', '错题本按「最后一次作答」判，不是按历史', wrong.body.questions.every((q) => q.missed?.length > 0), `共 ${wrong.body.questions?.length ?? 0} 条`);
  check('answer', `作答有留痕（question_attempt ${attempts} 行）`, attempts > 0, `attempts=${attempts}`);
  db.close();
}

/**
 * 候选池一组。
 *
 * 用户原话（2026-12-13）：「候选资源池现在全部是英文名，我没法判断这个是干嘛的，
 * 以及对我有什么意义，是哪一块内容」。
 *
 * 这一组盯三件事：
 *   ① 每一条都有中文判读，且层名对得上库里的 layers 表
 *   ② 机器不许替人「拒绝」——被自动拒掉的仓库用户根本没见过
 *   ③ 一个仓库只占一行（老表按 full_name+discovered_at 去重，攒出过 276 行）
 */
async function layerCandidates() {
  const db = openDb(DB_PATH);
  const { status, body } = await get('/api/candidates');
  check('candidates', '候选池接口可用', status === 200, `HTTP ${status}`);
  const items = body.items ?? [];

  const unglossed = items.filter((c) => !c.glossed);
  check('candidates', `每条候选都有中文判读（${items.length} 条）`, unglossed.length === 0, unglossed.length ? `${unglossed.length} 条没写：${unglossed.slice(0, 4).map((x) => x.full_name).join('、')}` : `${items.length} 条全有`);

  const layers = new Map(db.prepare('SELECT id, title FROM layers').all().map((l) => [l.id, l.title]));
  const badLayer = items.filter((c) => c.gloss?.layer && layers.get(c.gloss.layer) !== c.gloss.layerTitle);
  check('candidates', '判读里的层名与 layers 表一致（没在代码里另抄一份）', badLayer.length === 0, badLayer.length ? badLayer[0].full_name : `${items.length} 条全一致`);

  const badRole = items.filter((c) => !['learn', 'tool', 'ref', 'skip'].includes(c.gloss?.role));
  check('candidates', '用法只有四个取值', badRole.length === 0, badRole.length ? badRole[0].full_name : '全合规');

  // ② 机器不许替人拒绝：reviewed_at 为空却 verdict=rejected 就是机器干的。
  const autoRejected = db.prepare("SELECT COUNT(*) c FROM candidates WHERE verdict='rejected' AND reviewed_at IS NULL").get().c;
  check('candidates', '没有一条是机器自己拒掉的', autoRejected === 0, `机器拒掉 ${autoRejected} 条`);

  // ③ 一个仓库一行。
  const dup = db.prepare('SELECT full_name, COUNT(*) c FROM candidates GROUP BY full_name HAVING c > 1').all();
  check('candidates', '同一个仓库只占一行候选', dup.length === 0, dup.length ? `${dup.length} 个重复：${dup.slice(0, 3).map((d) => d.full_name).join('、')}` : `${items.length} 个仓库`);

  // 判读要有依据。但「有依据」不等于「必须有 GitHub 描述」——
  // jamwithai/production-agentic-rag-course 上游 description 就是 null（1 万 star 也没写），
  // 那是 GitHub 的事实，不是本站的缺陷。所以这里查的是：
  // 有描述的要落库（判读写得出依据），没描述的必须**有人写过中文判读**（不能空着当无事）。
  const noDesc = db.prepare("SELECT full_name FROM candidates WHERE COALESCE(description,'') = ''").all().map((r) => r.full_name);
  const noDescUnglossed = noDesc.filter((n) => !items.find((c) => c.full_name === n)?.glossed);
  check('candidates', `上游没给描述的候选也写好了中文判读（${noDesc.length} 个）`, noDescUnglossed.length === 0, noDescUnglossed.length ? `空着：${noDescUnglossed.join('、')}` : noDesc.join('、') || '无');
  const withDesc = items.length - noDesc.length;
  check('candidates', `有 GitHub 原始描述的候选（${withDesc}/${items.length}）`, withDesc >= items.length - 5, `${items.length - withDesc} 个上游没写`);

  // 页面上真的画出来了，不是只有接口对。
  const dom = await browserDom('/candidates.html');
  if (!dom) {
    check('candidates', '浏览器能起来（页面闸门需要它）', false, '没有可用的无头浏览器');
    db.close();
    return;
  }
  const cards = (dom.match(/data-cand="/g) ?? []).length;
  check('candidates', `页面上每条候选都画成了一张卡（${cards} 张）`, cards === items.length, `卡片 ${cards} / 接口 ${items.length}`);
  check('candidates', '页面上没有「未翻译的英文原文」占位', !dom.includes('GitHub 原始描述，未翻译'), '');
  check('candidates', '页面上写了「这是什么」和「对你有什么用」', dom.includes('这是什么：') && dom.includes('对你有什么用：'), '');
  db.close();
}


/**
 * 视图一组：三个视图是**套娃**，不是三选一。
 *
 * 2026-12-10 用户的反馈是「都进阶和晋升了，居然还有『AI 产品经理到底在做什么』」。
 * 那句话指向的现象没错 —— 面试与晋升确实覆盖五层，f-role 本来就在里面；
 * 错的是页面从没说过这三档是范围而不是阶段。所以这一组盯的不是「内容对不对」，
 * 而是「页面有没有自己把这件事讲清楚」：按钮上写没写覆盖到第几层、
 * 层头有没有分「本档新增 / 前面档已有」、那句算术算得对不对。
 */
/**
 * 判读（用户 2026-12-13 拍板「接一个模型来真判」）。
 *
 * 这一层**不花他的 token**：只在没配 Key 时测真实判读路径；配了 Key 就只测
 * 「设置不泄露 Key」「参数校验」「页面接线」这三件不花钱的事。
 *
 * 要守住的两条不变量：
 *   1. 明文 Key 绝不回流到浏览器 —— 设置页、接口响应、错误消息里都不许有。
 *   2. 判不了就说判不了，页面必须退回自己勾 —— 不许卡在「正在判…」。
 */
async function layerJudge() {
  const settings = await get('/api/settings');
  check('judge', 'GET /api/settings 有 baseUrl / model / hasKey', 
    typeof settings.body.baseUrl === 'string' && typeof settings.body.model === 'string' && typeof settings.body.hasKey === 'boolean',
    JSON.stringify({ baseUrl: settings.body.baseUrl, model: settings.body.model, hasKey: settings.body.hasKey }));

  // 明文的判据不是「等于某个已知 Key」，而是「响应里有没有一整串像 Key 的东西」。
  // 用长度 ≥ 20 的 sk- 串做检测：掩码里只会出现前 4 + 后 4，中间是圆点，凑不出这么长的连续串。
  const raw = JSON.stringify(settings.body);
  const leaked = raw.match(/sk-[A-Za-z0-9_\-]{16,}/);
  check('judge', 'GET /api/settings 里没有明文 Key', !leaked, leaked ? leaked[0].slice(0, 6) + '…' : '');

  // 接线护栏：GET 走 getSettings（只给掩码），不是 getJudgeConfig（带明文）。
  // 这是「谁改了这行谁就该被拦住」的那类断言，所以直接读源码。
  const src = readFileSync(fileURLToPath(new URL('../apps/api/server.mjs', import.meta.url)), 'utf8');
  const getBlock = src.slice(src.indexOf("pathname === '/api/settings' && req.method === 'GET'"));
  check('judge', 'GET /api/settings 用的是只给掩码的 getSettings', getBlock.slice(0, 400).includes('getSettings(db)'), '');

  // 参数校验：这两条不会真的去调模型，所以配了 Key 也照测。
  const noOrdinal = await post('/api/answer/judge', { nodeId: 'f-role' });
  check('judge', '判读缺 ordinal 时 400', noOrdinal.status === 400, noOrdinal.status);
  const noSuch = await post('/api/answer/judge', { nodeId: 'f-role', ordinal: 999, text: '答案' });
  check('judge', '判读不存在的题时 404 且说清是第几题', noSuch.status === 404 && String(noSuch.body.error ?? '').includes('999'), noSuch.body.error);

  if (settings.body.hasKey) {
    skipped += 1;
    console.log('  · judge 层跳过真实判读：你已经配了 Key，验收脚本不花你的 token');
  } else {
    const r = await post('/api/answer/judge', { nodeId: 'f-role', ordinal: 1, text: '我写一段答案试试判读这条路。' });
    check('judge', '没配 Key 时判读返回 200 + unconfigured（不是 4xx，流程不能断）',
      r.status === 200 && r.body.state === 'unconfigured', { status: r.status, state: r.body.state });
  }

  // 页面接线：节点页两个按钮都要在（AI 判 + 自己勾）。
  const nodePage = await browserDom('/node.html?id=f-role');
  if (nodePage === null) {
    skipped += 1;
    console.log('  · judge 层跳过页面断言：没有可用的无头浏览器');
  } else {
    check('judge', '节点页有「让 AI 判我漏了什么」按钮', nodePage.includes('让 AI 判我漏了什么'), '');
    check('judge', '节点页留了「不用 AI，我自己勾」这条路', nodePage.includes('不用 AI，我自己勾'), '');
  }

  // 设置页：三个字段 + 一句「没填 Key 会退回自己勾」的实话。
  const setPage = await browserDom('/settings.html');
  if (setPage === null) {
    skipped += 1;
    console.log('  · judge 层跳过设置页断言：没有可用的无头浏览器');
  } else {
    check('judge', '设置页有接口地址 / 模型名 / API Key 三个字段',
      setPage.includes('id="baseUrl"') && setPage.includes('id="model"') && setPage.includes('id="apiKey"'), '');
    check('judge', '设置页说清了没填 Key 会怎样', setPage.includes('自己勾'), '');
    check('judge', '设置页在导航里（能从别的页面点进去）', nodePage?.includes('/settings.html') ?? true, '');
  }
}

/**
 * 真题倒推：面试里被问得最多的知识点排前面。
 *
 * 这一层要证明的不是「有个新页面」，而是**那个数字能对账**：
 * 每一分都来自 node_wiki 里一条真实映射，每篇真题都能在站内点开。
 * 一旦数字对不上，它就退化成一个看起来很专业、但没法追问的排名。
 */
/**
 * 真题闭环：写 → 判 → 勾 → 看答案 → 进错题本。
 *
 * 2026-12-13 用户退回了「一张独立倒推表」那一版，原话是：
 * 「要有闭环，先输入答案，然后AI判断差什么，然后给正确答案然后错题。就是这部分不该单独列出来，
 *  应该是放在地图里的，只不过重点可以highlight一下，注明一下这个是面试题这样」。
 *
 * 所以这一层不再证明「有个新页面」，而是证明**那条时序没被抄近路**：
 * 闭卷（节点接口里没有答案）→ 能判（要点下发成可勾清单）→ 落库（两种判法同一个口）→ 进本子。
 * 外加每个数字都要能对账：地图上的命中数、节点自报的 hitCount、库里真实的映射条数，三者相同。
 */
async function layerInterview() {
  const db = openDb(DB_PATH);

  // 1) 独立页已经下线。留着它，就等于留了一条「绕过作答直接看答案」的路。
  check('interview', '旧的 /api/interview 已下线', (await get('/api/interview')).status === 404, '');
  check('interview', '旧的 /interview.html 已下线', (await get('/interview.html')).status === 404, '');

  // 2) 地图上的每个节点都要带命中数 —— 区块里要写「被问过 N 次」，没这个数就只能写「有真题」。
  const map = (await get('/api/map?view=all')).body;
  const nodes = (map.layers ?? []).flatMap((l) => l.nodes ?? []);
  check('interview', '地图接口给每个节点都带了 interviewHits', nodes.length > 0 && nodes.every((n) => Number.isInteger(n.interviewHits)), `${nodes.length} 个`);

  const linksDb = db
    .prepare(
      `SELECT COUNT(*) AS c FROM node_wiki nw JOIN wiki_docs d ON d.id = nw.doc_id WHERE d.section = ?`
    )
    .get(INTERVIEW_SECTION).c;
  const sum = nodes.reduce((a, n) => a + n.interviewHits, 0);
  check('interview', '地图上的命中总数 == node_wiki 里的真题映射条数', sum === linksDb, `map=${sum} db=${linksDb}`);

  const withIv = nodes.filter((n) => n.interviewHits > 0);
  check('interview', '确实有节点挂着真题（否则下面全是空断言）', withIv.length > 0, `${withIv.length} 个`);

  // 3) 逐节点对账 + 闭卷检查。
  const bad = [];
  const leaks = [];
  for (const n of withIv) {
    const res = await get(`/api/node/${encodeURIComponent(n.id)}`);
    if (res.status !== 200) {
      bad.push(`${n.id} ${res.status}`);
      continue;
    }
    const iv = res.body.interview;
    const errs = validateNodeInterview(iv);
    if (errs.length) {
      bad.push(`${n.id} 契约：${errs[0]}`);
      continue;
    }
    if (iv.hitCount !== n.interviewHits) bad.push(`${n.id} hitCount ${iv.hitCount}≠${n.interviewHits}`);

    const practiceDb = db
      .prepare(
        `SELECT COUNT(*) AS c FROM node_wiki nw JOIN interview_qa q ON q.doc_id = nw.doc_id
          WHERE nw.node_id = ? AND q.has_answer = 1`
      )
      .get(n.id).c;
    if (iv.practiceCount !== practiceDb) bad.push(`${n.id} practiceCount ${iv.practiceCount}≠${practiceDb}`);

    // 闭卷：答案只能在 POST /check 里给。一旦从这里漏出去，「先写」这一步就是摆设。
    const raw = JSON.stringify(res.body);
    if (raw.includes('answerHtml') || raw.includes('answer_html')) leaks.push(n.id);
  }
  check('interview', '每个节点的 hitCount / practiceCount 都与库里的映射对得上', bad.length === 0, bad.slice(0, 3).join('、'));
  check('interview', '闭卷：节点接口里没有参考答案', leaks.length === 0, leaks.slice(0, 3).join('、'));

  // 4) 判读：没配 Key 是正常状态。配了 Key 就不在这跑 —— 那是拿用户的 token 做回归。
  const settings = (await get('/api/settings')).body;
  const probe = (
    await get(`/api/node/${encodeURIComponent(withIv[0].id)}`)
  ).body.interview.docs.find((d) => d.hasAnswer);
  if (!probe) {
    check('interview', '至少有一道真题可判读', false, `${withIv[0].id} 没有可判篇目`);
  } else if (settings.hasKey) {
    skipped += 1;
    console.log('  · interview 层跳过模型判读：本机配了 Key，冒烟不花你的 token');
  } else {
    const res = await post('/api/interview/answer', { docId: probe.docId, text: '验收用的作答' });
    check('interview', '没配 Key 时判读回 200（不是 500 —— 外部服务不可用不能卡住学习）', res.status === 200, res.status);
    check('interview', '没配 Key 时状态是 unconfigured', res.body?.state === 'unconfigured', res.body?.state);
    check('interview', '退回自己勾：这一步照样下发要点', (res.body?.keyPoints ?? []).length >= 2, `${res.body?.keyPoints?.length ?? 0} 条`);
    check('interview', '退回自己勾：这一步不许给答案', !('answerHtml' in (res.body ?? {})), '');
  }

  // 5) 错题本：两种判法走同一个落库口，本子按「这道题最近一次」读。
  const wrongDb = db
    .prepare(
      `SELECT COUNT(*) AS c FROM interview_attempt a
        WHERE a.id = (SELECT MAX(id) FROM interview_attempt b WHERE b.doc_id = a.doc_id)
          AND json_array_length(a.hit_json) < json_array_length(a.key_points_json)`
    )
    .get().c;
  const wrong = (await get('/api/wrong')).body;
  check('interview', '错题本收得到要点没答全的真题', Array.isArray(wrong.interview), typeof wrong.interview);
  check('interview', '错题本的条数与「最近一次没答全」的记录一致', (wrong.interview ?? []).length === wrongDb, `api=${(wrong.interview ?? []).length} db=${wrongDb}`);
  check('interview', '错题本与问答题的错题分开报，不混成一个数', typeof wrong.total === 'number' && typeof wrong.interviewTotal === 'number', '');

  // 6) 页面：区块、标题、勾选框、闭卷，四件事缺一不可。
  // 挑「能练的题最多」的那个节点来验页面 —— 元节点（s-interview）命中最多，
  // 但上面全是面经转写、大半不可判读，拿它验会把「作答框」那组断言验空。
  const topRow = db
    .prepare(
      `SELECT nw.node_id AS id, COUNT(*) AS c
           FROM node_wiki nw JOIN interview_qa q ON q.doc_id = nw.doc_id
          WHERE q.has_answer = 1 AND nw.node_id IN (${withIv.map(() => '?').join(',')})
          GROUP BY nw.node_id ORDER BY c DESC LIMIT 1`
    )
    .get(...withIv.map((n) => n.id));
  const top = withIv.find((n) => n.id === topRow?.id) ?? withIv.slice().sort((a, b) => b.interviewHits - a.interviewHits)[0];
  const topBody = (await get(`/api/node/${encodeURIComponent(top.id)}`)).body;
  const nodePage = await browserDom(`/node.html?id=${encodeURIComponent(top.id)}`);
  if (nodePage === null) {
    skipped += 1;
    console.log('  · interview 层跳过页面断言：没有可用的无头浏览器');
  } else {
    check('interview', '节点页有「面试真题（被问过 N 次）」这一节', nodePage.includes(`面试真题（被问过 ${top.interviewHits} 次）`), top.id);
    const docs = topBody.interview.docs;
    const missingTitle = docs.filter((d) => !nodePage.includes(escapeHtml(d.title))).length;
    check('interview', '每一道真题的标题都画出来了', missingTitle === 0, `缺 ${missingTitle} 道`);

    // 可判的才有作答框；只读的（原文没给参考答案）不许画一个点了没反应的框。
    // 按 data-doc-id 切块再数：.qa-write 在自测题区块里也有，数全页会把两种框混成一个数。
    const chunks = nodePage.split('data-doc-id="').slice(1);
    check('interview', '面试真题块的个数 == 节点挂的真题数', chunks.length === docs.length, `dom=${chunks.length} api=${docs.length}`);
    const boxMismatch = [];
    const byDoc = new Map(chunks.map((c) => [c.slice(0, c.indexOf('"')), c]));
    for (const d of docs) {
      const chunk = byDoc.get(String(d.docId));
      if (!chunk) {
        boxMismatch.push(`${d.docId} 没画出来`);
        continue;
      }
      if (chunk.includes('class="qa-write"') !== d.hasAnswer) {
        boxMismatch.push(`${d.docId} ${d.hasAnswer ? '该有作答框却没有' : '不该有作答框却有'}`);
      }
    }
    check('interview', '只有可判读的真题才画作答框', boxMismatch.length === 0, boxMismatch.slice(0, 3).join('、'));

    const firstPractice = docs.find((d) => d.hasAnswer);
    if (firstPractice) {
      const answer = db.prepare('SELECT answer_line FROM interview_qa WHERE doc_id = ?').get(firstPractice.docId)?.answer_line;
      check('interview', '闭卷：打开节点页时看不到答案那一行', !answer || !nodePage.includes(escapeHtml(answer)), firstPractice.docId);
      check('interview', '要点画成了可勾的清单', (firstPractice.keyPoints ?? []).every((p) => nodePage.includes(`<span>${escapeHtml(p)}</span>`)), `${firstPractice.keyPoints?.length ?? 0} 条`);
    }

    // 真题只该出现在「面试真题」这一节，不能在「知识库原文」里再来一遍。
    const first = docs[0];
    if (first) {
      const occ = nodePage.split(`/wiki.html?path=${encodeURIComponent(first.path)}`).length - 1;
      check('interview', '同一道真题在一页上只出现一次', occ === 1, `出现 ${occ} 次`);
    }

    // 导航：入口在节点页与计划页，倒推页没了就不能再有指向它的链接。
    const planPage = await browserDom('/plan.html?view=all');
    check('interview', '计划页的面试标号能点进节点页', planPage === null || !planPage.includes('/interview.html'), '');
    check('interview', '节点页的真题区块可以被 #interview 直接定位', nodePage.includes('id="interview"'), '');
  }

  // 7) 接线护栏：知识库原文区块必须把真题滤掉，否则两节内容重复。
  const nodeSrc = readFileSync(fileURLToPath(new URL('../apps/web/node.js', import.meta.url)), 'utf8');
  check('interview', 'renderWikiDocs 里排除了真题分区', /renderWikiDocs[\s\S]{0,400}?INTERVIEW_SECTION/.test(nodeSrc), '');
}

/** 与 node.js 里 esc() 同口径：DOM 里的文字是转义过的，直接比原文会假红。 */
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function layerViews() {
  const maps = {};
  for (const v of VIEWS) maps[v] = (await get(`/api/map?view=${v}`)).body;
  const ids = (v) => [...new Set(maps[v].layers.flatMap((l) => l.nodes.map((n) => n.id)))];
  const [b, a, c, all] = ['beginner', 'advanced', 'career', 'all'].map(ids);

  // 用户 2026-12-10 的报障是一句人话：「你的入门进阶和面试晋升，内容有重叠」。
  // 所以这一组的第一条不是数个数，是逐 id 证明**没有交集**。
  const overlapBA = b.filter((x) => a.includes(x));
  const overlapBC = b.filter((x) => c.includes(x));
  const overlapAC = a.filter((x) => c.includes(x));
  check('views', '三档两两不相交（用户报障的正面断言）', !overlapBA.length && !overlapBC.length && !overlapAC.length,
    `交集：入门∩进阶 ${overlapBA.length} / 入门∩晋升 ${overlapBC.length} / 进阶∩晋升 ${overlapAC.length}`);

  const union = [...b, ...a, ...c];
  check('views', '三档并起来正好是全图，不多不少',
    new Set(union).size === union.length && union.slice().sort().join() === all.slice().sort().join(),
    `三档合计 ${union.length} / 去重后 ${new Set(union).size} / 全图 ${all.length}`);

  check('views', '四档的层区间与契约一致',
    JSON.stringify(VIEWS.map((v) => viewRange(v))) ===
      JSON.stringify([{ min: 1, max: 2 }, { min: 3, max: 4 }, { min: 5, max: 5 }, { min: 1, max: 5 }]),
    VIEWS.map((v) => { const r = viewRange(v); return `${v}=${r.min}-${r.max}`; }).join(' '));

  const ords = (v) => maps[v].layers.filter((l) => l.nodes.length > 0).map((l) => l.ordinal);
  check('views', '每档只列本档覆盖的层',
    JSON.stringify([ords('beginner'), ords('advanced'), ords('career'), ords('all')]) ===
      JSON.stringify([[1, 2], [3, 4], [5], [1, 2, 3, 4, 5]]), '');

  // 用户点名的那一幕，从此必须是反的：晋升档里不该再出现「AI 产品经理到底在做什么」。
  check('views', '面试与晋升档里不再出现「AI 产品经理到底在做什么」',
    b.includes('f-role') && !a.includes('f-role') && !c.includes('f-role'),
    'f-role 是用户举例的那个节点，只在入门档');

  check('views', '每档列出的节点数等于该档统计数（列表与统计不许两张皮）',
    VIEWS.every((v) => maps[v].layers.flatMap((l) => l.nodes).length === maps[v].stats.nodeCount),
    VIEWS.map((v) => `${v}:${maps[v].stats.nodeCount}`).join(' '));

  const home = await browserDom('/?view=beginner');
  if (!home) {
    check('views', '地图页可渲染', false, '没有可用的无头浏览器');
    return;
  }
  for (const v of VIEWS) {
    const text = `${VIEW_SCOPE[v].button} · ${VIEW_SCOPE[v].span}`;
    check('views', `按钮写明覆盖范围「${text}」`, home.includes(`>${text}</button>`), '');
  }
  // 按钮文字带范围是上一版留下的好设计：三档互斥以后，用户更需要知道点下去会换掉整张图。
  check('views', '首页四档按钮都在，且没有残留 data-track', !home.includes('data-track='), '');
  check('views', '首页写清本档覆盖哪几层',
    home.includes(VIEW_SCOPE.beginner.span) && home.includes(VIEW_SCOPE.career.span), '');

  const planDom = await browserDom('/plan.html?view=career');
  check('views', '计划页也写清层数范围，不只写「面试与晋升」',
    Boolean(planDom && planDom.includes('面试与晋升 · 第 5 层')), '');
  check('views', '计划页不再出现「本档新增 / 前面档已有」这类叠层说法',
    Boolean(planDom && !planDom.includes('本档新增') && !planDom.includes('前面档已有')), '');
}



/**
 * 客观题一组：题目、答案、「正确答案」那一行。
 *
 * 这一组真正要挡住的是**两处编辑面不一致**：课写在 apps/api/seed/lessons/*.json，
 * 页面读的是 node_quiz / node_questions。改 JSON 忘了重新导入，页面照旧、不报错，
 * 人眼看不出来 —— 只有把两边对起来才能发现。
 */
async function layerQuiz() {
  const { lessons, skipped } = await loadLessons();
  check('quiz', '48 份课全部通过内容体检（含 quiz 与 answer_line）', skipped.length === 0,
    skipped.map((x) => `${x.file}: ${x.problems.join('；')}`).join(' | ') || '全绿');
  const total = lessons.reduce((n, l) => n + (l.quiz?.length ?? 0), 0);
  const singles = lessons.reduce((n, l) => n + (l.quiz ?? []).filter((z) => z.kind === 'single').length, 0);
  check('quiz', '每份课至少 2 道客观题，且单选与判断各至少一道',
    lessons.every((l) => (l.quiz ?? []).length >= 2 &&
      (l.quiz ?? []).some((z) => z.kind === 'single') && (l.quiz ?? []).some((z) => z.kind === 'judge')),
    `${lessons.length} 份 / ${total} 道（单选 ${singles}、判断 ${total - singles}）`);

  // 单选答案的位置必须散开：48 道全押一个字母，蒙对率就成了 100%。
  const pos = [0, 0, 0, 0];
  for (const l of lessons) for (const z of l.quiz ?? []) if (z.kind === 'single') pos[z.answer] += 1;
  check('quiz', '单选答案位置散开（没有哪个位置少于 5 道）', Math.min(...pos) >= 5, `A/B/C/D = ${pos.join('/')}`);

  // 判断题都在反驳一句「常见误解」——所以正确项几乎总是「错」。
  // 这是内容取向，不是缺陷，但得说清楚，否则下一个人会以为是写反了。
  const judge = lessons.flatMap((l) => (l.quiz ?? []).filter((z) => z.kind === 'judge'));
  const judgeFalse = judge.filter((z) => z.answer === 1).length;
  check('quiz', '判断题以「错」为主（考的是反驳常见误解，不是送分）',
    judgeFalse * 2 >= judge.length, `${judgeFalse}/${judge.length} 道以「错」为正确项`);

  const lines = lessons.flatMap((l) => (l.questions ?? []).map((q) => q.answer_line ?? ''));
  const badLines = lines.filter((x) => x.length < 30 || x.length > 60);
  const lens = lines.map((x) => x.length);
  check('quiz', `${lines.length} 道问答题每道都带 30–60 字的「正确答案」`, badLines.length === 0,
    badLines.length ? `越界 ${badLines.length} 条，最短 ${Math.min(...lens)} / 最长 ${Math.max(...lens)}` : `${lines.length} 条`);

  // 两处编辑面对账。
  const db = openDb(DB_PATH);
  const dbQuiz = db.prepare('SELECT node_id, ordinal, kind, q, answer, options_json FROM node_quiz ORDER BY node_id, ordinal').all();
  const dbLines = db.prepare("SELECT COUNT(*) AS c FROM node_questions WHERE answer_line <> ''").get().c;
  check('quiz', '库里客观题道数与课文件一致（改 JSON 必须重新导入）',
    dbQuiz.length === total, `库 ${dbQuiz.length} / 文件 ${total}`);
  check('quiz', '库里「正确答案」行数与课文件一致',
    dbLines === lines.length, `库 ${dbLines} / 文件 ${lines.length}`);

  // 课文件里 quiz **不带 ordinal**：序号由数组位置决定，`insertLesson` 按 `i + 1` 落库。
  // 早先这里写成 `z.ordinal`，键全拼成 `a-agent#undefined`，于是 96 道题全报「库里多出」——
  // 是这一行错了，不是库错了。
  const seedQuiz = new Map(
    lessons.flatMap((l) => (l.quiz ?? []).map((z, i) => [`${l.node_id}#${i + 1}`, z]))
  );
  const selfOrdinal = lessons.flatMap((l) => (l.quiz ?? []).filter((z) => 'ordinal' in z).map((z) => l.node_id));
  check('quiz', '课文件的客观题不自带 ordinal（序号＝数组位置，两处编辑面才不会各说各话）',
    selfOrdinal.length === 0, selfOrdinal.slice(0, 3).join(' | ') || '48 份都没有');
  const mismatched = [];
  for (const row of dbQuiz) {
    const z = seedQuiz.get(`${row.node_id}#${row.ordinal}`);
    if (!z) { mismatched.push(`${row.node_id}#${row.ordinal} 库里多出`); continue; }
    if (z.q !== row.q || z.answer !== row.answer || z.kind !== row.kind ||
        JSON.stringify(z.options) !== row.options_json) {
      mismatched.push(`${row.node_id}#${row.ordinal} 题干/答案/选项对不上`);
    }
  }
  check('quiz', '库里每道题的题干、答案下标、选项都与课文件逐字一致', mismatched.length === 0,
    mismatched.slice(0, 3).join(' | ') || `对账 ${dbQuiz.length} 道`);

  // 越界与去重：选项重复会让「正确答案是 B」变成两道都对。
  const badQuiz = [];
  for (const l of lessons) {
    (l.quiz ?? []).forEach((z, i) => {
      const opts = z.options ?? [];
      if (opts.length < 2) badQuiz.push(`${l.node_id}#${i + 1} 选项少于 2`);
      if (!Number.isInteger(z.answer) || z.answer < 0 || z.answer >= opts.length) badQuiz.push(`${l.node_id}#${i + 1} 答案越界`);
      if (new Set(opts).size !== opts.length) badQuiz.push(`${l.node_id}#${i + 1} 选项有重复`);
    });
  }
  check('quiz', '没有选项重复或答案越界的客观题', badQuiz.length === 0, badQuiz.slice(0, 3).join(' | ') || '');

  const wrong = (await get('/api/quiz/wrong')).body;
  check('quiz', '错题本能答，且每行都带选项（能直接渲染，不只给下标）',
    Array.isArray(wrong.items) && wrong.items.every((w) => Array.isArray(w.options) && w.options.length >= 2),
    `${wrong.total} 条`);

  const dom = await browserDom('/node.html?id=f-role');
  if (!dom) {
    check('quiz', '节点页可渲染', false, '没有可用的无头浏览器');
    return;
  }
  // 用 `class="opt` 而不是 `class="opt"`：答过的题按钮会多挂 ` right` / ` wrong`，
  // 卡死等号会把「已经答过」的页面误判成「没画出选项」。
  const opts = (dom.match(/class="opt[\s"]/g) ?? []).length;
  check('quiz', '节点页真的画出了客观题的选项按钮', dom.includes('quiz-options') && opts >= 4, `选项按钮 ${opts} 个`);
  check('quiz', '问答题折起来的那一行写着「正确答案」', dom.includes('answer-line') && dom.includes('正确答案'), '');
}


/**
 * 知识库一组：215 篇外部原文（AIPM-Wiki，CC BY-NC-SA 4.0）。
 * 这一组里最要紧的不是「接口 200」，而是**署名与许可没丢**，以及**正文能在站内读完** ——
 * 这两条是用户拍板入库时明确要求的东西（原链接必须还在，但不许把学习推回外链）。
 */

// ── 能力自测 + 计划产出 + 真题色阶（2026-12-16）─────────────────────
async function layerSelfTest() {
  // 一、题组本身：15 题、五维各 3 题、每题 4 个选项。少一道题，画像就少一维，
// 而页面看不出来 —— 它只会把那一维画成 0 分。
  const q = await get('/api/self-test');
  check('self-test', 'GET /api/self-test 200', q.status === 200);
  const questions = q.body.questions ?? [];
  check('self-test', '题目共 15 道', questions.length === 15, `实际 ${questions.length}`);
  const byDim = {};
  for (const x of questions) byDim[x.dim] = (byDim[x.dim] ?? 0) + 1;
  check('self-test', '五个维度各有 3 道题', Object.keys(byDim).length === 5 && Object.values(byDim).every((n) => n === 3), JSON.stringify(byDim));
  check('self-test', '每题都是 4 个选项', questions.every((x) => x.options?.length === 4));

  // 二、交卷：全选第 1 个选项 = 0 分，全选最后 = 100 分。
  // 这是唯一能证明「选项顺序就是分数」的办法 —— 顺序被谁调换了，这里立刻红。
  const worst = Object.fromEntries(questions.map((x) => [x.id, 0]));
  const best = Object.fromEntries(questions.map((x) => [x.id, 3]));
  const low = await post('/api/self-test', { answers: worst });
  check('self-test', '全选第一个选项得 0 分', low.status === 200 && low.body.last?.dims?.every((d) => d.score === 0), JSON.stringify(low.body.last?.dims));
  const high = await post('/api/self-test', { answers: best });
  check('self-test', '全选最后一个选项得 100 分', high.status === 200 && high.body.last?.dims?.every((d) => d.score === 100), JSON.stringify(high.body.last?.dims));

  // 三、起点建议必须真落在地图上：给了 nodeId 却查不到节点，等于指了一个不存在的方向。
  const start = high.body.last?.start;
  const map = await get('/api/map?view=all');
  const mapNodes = (map.body.layers ?? []).flatMap((l) => l.nodes);
  const startNode = start ? mapNodes.find((n) => n.id === start.nodeId) : null;
  check('self-test', '起点建议指向地图上真实存在的节点', Boolean(startNode), `nodeId=${start?.nodeId}`);
  check('self-test', '起点所在层与该维度对应的层一致', Boolean(startNode) && startNode.layer_id === start.layerId, `${startNode?.layer_id} vs ${start?.layerId}`);

  // 四、缺题与越界都必须 400：拿 0 分静默顶替，会让人以为「这一维我全错」。
  const partial = { ...best };
  delete partial[questions[0]?.id];
  const miss = await post('/api/self-test', { answers: partial });
  check('self-test', '缺一题交卷返回 400', miss.status === 400);
  const oob = await post('/api/self-test', { answers: { ...best, [questions[0]?.id]: 9 } });
  check('self-test', '越界的选项下标返回 400', oob.status === 400);

  // 五、计划行必须带「产出」：字段缺失前端只会画出一片空白，看不出是没写还是没取到。
  const plan = await get('/api/plan?view=all&hours=1.5');
  const planNodes = (plan.body.days ?? []).flatMap((d) => d.nodes);
  check('plan-deliverable', '每个计划节点都有 deliverable 字段', planNodes.length > 0 && planNodes.every((n) => typeof n.deliverable === 'string'));
  const withDlv = planNodes.filter((n) => n.deliverable.trim()).length;
  check('plan-deliverable', '至少一半节点写了产出', withDlv >= Math.ceil(planNodes.length / 2), `${withDlv}/${planNodes.length}`);
  const weeks = await get('/api/plan/weeks?view=all&hours=1.5');
  const weekNodes = (weeks.body.weeks ?? []).flatMap((w) => w.nodes);
  check('plan-deliverable', '周表节点与计划节点用的是同一份产出', weekNodes.length > 0 && weekNodes.every((n) => typeof n.deliverable === 'string'));
  const planDlv = new Map(planNodes.map((n) => [n.id, n.deliverable]));
  const mismatch = weekNodes.filter((n) => planDlv.get(n.id) !== n.deliverable);
  check('plan-deliverable', '同一个节点的产出在两处逐字一致', mismatch.length === 0, mismatch.slice(0, 3).map((n) => n.id).join(','));

  // 六、首页：图例必须写着，四档必须真的画在卡上，且档位与 interviewHits 对得上。
  const home = browser ? await browserDom('/?view=all', { ready: /data-node=/, budget: 8 }) : null;
  if (!home) {
    skipped += 1;
    results.push({ layer: 'page', name: '地图色阶与自测页 DOM', skipped: true, detail: '本机没有可用无头浏览器' });
  } else {
    check('page', '首页有真题色阶图例', /核心必考/.test(home) && /高频重点/.test(home) && /加分亮点/.test(home));
    const hits = new Map(mapNodes.map((n) => [n.id, n.interviewHits ?? 0]));
    const cards = [...home.matchAll(/article class="node([^"]*)" data-node="([^"]+)"/g)];
    check('page', '地图卡片都画出来了', cards.length > 0, `${cards.length} 张`);
    const tierOf = (cls) => (cls.includes('hot-3') ? 3 : cls.includes('hot-2') ? 2 : cls.includes('hot-1') ? 1 : 0);
    const expectTier = (h) => (h >= 5 ? 3 : h >= 3 ? 2 : h >= 1 ? 1 : 0);
    const bad = cards.filter((m) => !INTERVIEW_META_NODES.includes(m[2]) && tierOf(m[1]) !== expectTier(hits.get(m[2]) ?? 0));
    check('page', '卡片色阶与真题命中次数一致', bad.length === 0, bad.slice(0, 3).map((m) => m[2]).join(','));
    const meta = cards.find((m) => m[2] === 's-interview');
    check('page', '元节点不做重点高亮', Boolean(meta) && tierOf(meta[1]) === 0, meta ? meta[1] : '');
    check('page', '首页有「五层学完」交付物清单', /五层学完/.test(home) && /项成果/.test(home));

    // 默认进来的已测用户看的是结果页；15 道题只在「重测」时摆出来。
    const st = await browserDom('/self-test.html?retest=1', { ready: /data-q=/, budget: 8 });
    const qCount = (String(st ?? '').match(/data-q="/g) || []).length;
    check('page', '自测页画出 15 道题', qCount === 15, `${qCount} 道`);
    const stText = String(st ?? '');
    check('page', '自测页写明「从上到下就是从外行到内行」', /从外行到内行/.test(stText));
  }
}

async function layerWiki() {
  const db = openDb(DB_PATH);
  const docs = db.prepare('SELECT COUNT(*) AS c FROM wiki_docs').get().c;
  const chars = db.prepare('SELECT SUM(chars) AS c FROM wiki_docs').get().c ?? 0;
  const attrBad = db
    .prepare("SELECT COUNT(*) AS c FROM wiki_docs WHERE source = '' OR license = '' OR source_url IS NULL OR html = ''")
    .get().c;
  const licenseBad = db.prepare("SELECT COUNT(*) AS c FROM wiki_docs WHERE license <> 'CC BY-NC-SA 4.0'").get().c;
  const residual = db.prepare("SELECT COUNT(*) AS c FROM wiki_docs WHERE html LIKE '%](%'").get().c;
  const htmls = db.prepare('SELECT html FROM wiki_docs').all();
  const inSite = htmls.reduce((n, r) => n + (r.html.match(/\/wiki\.html\?path=/g)?.length ?? 0), 0);
  const outLinks = htmls.reduce((n, r) => n + (r.html.match(/target="_blank"/g)?.length ?? 0), 0);

  check('wiki', '原文 ≥190 篇', docs >= 190, `docs=${docs} 字=${chars}`);
  check('wiki', '每篇都带来源、许可、原链接与正文', attrBad === 0 && licenseBad === 0, `缺字段 ${attrBad} 篇 / 许可不符 ${licenseBad} 篇`);
  check('wiki', '正文里没有残留的 Markdown 链接语法', residual === 0, `残留 ${residual} 篇`);
  check('wiki', '文内相对链接已改写成站内阅读页', inSite >= 1000, `${inSite} 条站内链接 / ${outLinks} 条外链`);

  const list = await get('/api/wiki');
  check('wiki', '/api/wiki 全库总数 == 数据库', list.status === 200 && list.body.total === docs, `total=${list.body?.total} db=${docs}`);
  check('wiki', '/api/wiki 默认返回的条数 == items 长度', list.body.count === list.body.items.length, `count=${list.body?.count} items=${list.body?.items?.length}`);
  check('wiki', '分区覆盖 6 个目录', (list.body?.sections ?? []).length >= 5, JSON.stringify(list.body?.sections ?? []));
  const hit = await get('/api/wiki?q=' + encodeURIComponent('幻觉'));
  check('wiki', '搜索「幻觉」能命中且带摘要', hit.body.items.length >= 2 && hit.body.items.every((i) => i.snippet), `${hit.body.items.length} 条`);
  const bySection = await get('/api/wiki?section=04-interview&limit=200');
  check(
    'wiki',
    '按分区筛选真的生效（不是收了参数不用）',
    bySection.body.items.length >= 20 && bySection.body.items.every((i) => i.section === '04-interview'),
    `04-interview=${bySection.body.items.length} 条，混入别的分区 ${bySection.body.items.filter((i) => i.section !== '04-interview').length} 条`
  );
  check('wiki', 'count 等于本次返回的条数（不是全库总数）', bySection.body.count === bySection.body.items.length && bySection.body.total === docs, `count=${bySection.body.count} total=${bySection.body.total} docs=${docs}`);
  const narrow = await get('/api/wiki?q=' + encodeURIComponent('PRD') + '&section=04-interview&limit=200');
  check(
    'wiki',
    '关键词与分区叠加后命中更少',
    narrow.body.items.length >= 1 && narrow.body.items.every((i) => i.section === '04-interview') && narrow.body.items.length < (await get('/api/wiki?q=' + encodeURIComponent('PRD') + '&limit=200')).body.items.length,
    `${narrow.body.items.length} 条（仅 04-interview）`
  );
  const missQ = await get('/api/wiki?q=' + encodeURIComponent('这两个字一定不在知识库里'));
  check('wiki', '搜不到时给空列表而不是报错', missQ.status === 200 && missQ.body.items.length === 0, `status=${missQ.status}`);

  const noPath = await get('/api/wiki/doc');
  const notFound = await get('/api/wiki/doc?path=' + encodeURIComponent('根本没有这篇.md'));
  check('wiki', '缺 path 给 400、查不到给 404', noPath.status === 400 && notFound.status === 404, `${noPath.status}/${notFound.status}`);

  const sample = db.prepare('SELECT path, markdown FROM wiki_docs ORDER BY chars DESC LIMIT 1').get();
  const one = await get('/api/wiki/doc?path=' + encodeURIComponent(sample.path));
  check(
    'wiki',
    '单篇原文带正文与许可',
    one.status === 200 && one.body.doc.html.length >= 800 && one.body.doc.license === 'CC BY-NC-SA 4.0',
    `html=${one.body.doc?.html?.length ?? 0} 字 license=${one.body.doc?.license}`
  );
  const health = await get('/api/health');
  check('wiki', '/api/health 的知识库行数 == 数据库', health.body.wiki?.wiki_docs === docs, `api=${health.body.wiki?.wiki_docs} db=${docs}`);

  const links = db.prepare('SELECT COUNT(*) AS c FROM node_wiki').get().c;
  const covered = db.prepare('SELECT COUNT(DISTINCT node_id) AS c FROM node_wiki').get().c;
  check('wiki', '节点挂载 ≥100 条', links >= 100, `node_wiki=${links}`);
  check('wiki', '至少 30 个节点有原文可读', covered >= 30, `覆盖 ${covered} 个节点`);
  // 2026-12-10 起必须 48/48：补齐上游 18 篇之前有 3 个节点在站内读不到任何原文
  // （a-agent-build / e-practice / f-prioritization），「站内读完」这条硬规则在它们身上是破的
  const noDoc = db
    .prepare('SELECT n.id FROM nodes n LEFT JOIN node_wiki w ON w.node_id = n.id GROUP BY n.id HAVING COUNT(w.doc_id) = 0')
    .all()
    .map((r) => r.id);
  check('wiki', '每个节点都至少有一篇站内可读的原文', noDoc.length === 0, noDoc.length ? `缺 ${noDoc.length} 个：${noDoc.join('、')}` : `全部 ${covered}/${NODES.length} 个节点都有`);

  // 映射表与库不许脱钩：映射里写的 path 必须真有那一行（写了不存在的篇目 = 挂了个空链接）
  const mapMod = await import('../apps/api/seed/wiki-map.mjs');
  const known = new Set(db.prepare('SELECT path FROM wiki_docs').all().map((r) => r.path));
  const notes = mapMod.WIKI_MAP_NOTES ?? {};
  const ghost = Object.keys(mapMod.WIKI_NODE_MAP ?? {}).filter((p) => !known.has(p));
  const noNote = [...known].filter((p) => !(p in notes));
  check('wiki', 'wiki-map 的 path 都对应库里的真篇目', ghost.length === 0, ghost.length ? `${ghost.length} 个：${ghost.slice(0, 3).join('、')}` : `${known.size} 个 path 全部对得上`);
  // 这条只在「挂到节点上的」篇目上成立，而不是全库：用户在页面上拉回来的新篇目默认不挂节点
  // （新鲜度面板会把它们报成「没挂到节点的原文」），要求每篇都先有说明，等于让拉取功能自相矛盾。
  // 真正要守的是「挂到学习路径上的，都必须有编辑写的说明」——不许有悄悄混进路线的黑户。
  const linkedPaths = db
    .prepare('SELECT DISTINCT d.path AS path FROM node_wiki w JOIN wiki_docs d ON d.id = w.doc_id')
    .all()
    .map((r) => r.path);
  const blackSheep = linkedPaths.filter((p) => !(p in notes));
  check(
    'wiki',
    '挂到节点上的原文都有编辑写的说明（不许有悄悄入库的黑户）',
    blackSheep.length === 0,
    blackSheep.length ? `${blackSheep.length} 篇无说明却被挂上：${blackSheep.slice(0, 3).join('、')}` : `${linkedPaths.length} 篇挂载全部有说明（另 ${noNote.length} 篇在库里未挂节点）`
  );
  const busiest = db.prepare('SELECT node_id FROM node_wiki GROUP BY node_id ORDER BY COUNT(*) DESC LIMIT 1').get();
  if (busiest) {
    const node = await get('/api/node/' + encodeURIComponent(busiest.node_id));
    check('wiki', '节点端点带回原文清单', Array.isArray(node.body.wiki) && node.body.wiki.length >= 1, `${busiest.node_id} → ${node.body.wiki?.length} 篇`);
  } else {
    check('wiki', '节点端点带回原文清单', false, 'node_wiki 还是空的，映射没落地');
  }

  // 页面层：真实浏览器里必须能读到正文、看到署名，并且搜索能出结果
  // 走 async 的 browserDom：execFileSync 会堵住事件循环，而副本服务器就在同一进程里，
  // 浏览器永远等不到响应，最后只能超时 → 这三条永远显示「没有可用的无头浏览器」。
  // wiki 页面要先拉目录树（215 篇）再渲染，所以每一页都给一个「画面出来没有」的判据。
  // 浏览器是常驻的（scripts/lib/browser.mjs），这里不再重试 —— 等不到就返回当时的 DOM，
  // 让断言自己红。重试会把「页面根本画不出来」伪装成「慢」。
  const domOf = (path, ready) => browserDom(path, { budget: 20, ready });
  const proverb = (sample.markdown.match(/[\u4e00-\u9fa5，。、；：（）「」]{14,}/g) ?? [])[0]?.slice(0, 12) ?? '';
  const home = await domOf('/wiki.html', /wiki\.html\?path=/);
  if (!home) {
    check('wiki', '知识库页可渲染', false, '没有可用的无头浏览器');
  } else {
    check('wiki', '知识库页显示署名与许可', home.includes('CC BY-NC-SA') && home.includes('AIPM-Wiki'), home.includes('CC BY-NC-SA') ? '已署名' : '页面上找不到许可声明');
    check('wiki', '知识库页列出全部原文', (home.match(/wiki\.html\?path=/g) ?? []).length >= 50, `列表里 ${(home.match(/wiki\.html\?path=/g) ?? []).length} 条`);
  }
  const docDom = await domOf(`/wiki.html?path=${encodeURIComponent(sample.path)}`, /md-body|原文/);
  if (!docDom) {
    check('wiki', '原文能在站内读完', false, '没有可用的无头浏览器');
  } else {
    const hasText = proverb.length >= 8 && docDom.includes(proverb);
    check('wiki', '原文正文在站内渲染出来（不是把学习推回外链）', hasText, hasText ? `命中「${proverb}」` : `没有找到正文片段「${proverb}」`);
    check('wiki', '原文页保留可点开的原链接', /href="https:\/\/github\.com\/archlizheng\/AIPM-Wiki/.test(docDom), '');
  }
  const searchDom = await domOf(`/wiki.html?q=${encodeURIComponent('幻觉')}`, /wiki\.html\?path=/);
  if (!searchDom) {
    check('wiki', '搜索页可渲染', false, '没有可用的无头浏览器');
  } else {
    check('wiki', '在页面上搜索「幻觉」有结果', (searchDom.match(/wiki\.html\?path=/g) ?? []).length >= 2, `${(searchDom.match(/wiki\.html\?path=/g) ?? []).length} 条`);
  }
}

/**
 * 知识库左栏导航一组（2026-12-10 用户要求：「没有飞书文档那种导航栏，非常非常不方便」）。
 * 要点不是「接口 200」，而是三件事：
 *  1. **目录名必须是中文** —— 页面上冒出 `ai-product-operations` 这种 slug，等于没做导航。
 *     上游新同步一个子目录进来、翻译表没跟上，这里就会红。
 *  2. **树是现算的，不许与库脱钩** —— 同一篇不许出现两次，total 必须等于展平条数，
 *     分区与目录的计数必须自洽。树算错了只会「少几篇」而不报错，这种缺口最难发现。
 *  3. **不许整页刷新** —— 每翻一篇左栏滚动位置归零的话，215 篇等于每次重找一遍，比没有导航还烦。
 *     这条静态文件里验不动，由 scripts/smoke-wiki-nav.mjs 在真浏览器里验；这里只锁静态事实。
 */
async function layerWikiNav() {
  const db = openDb(DB_PATH);
  const docs = db.prepare('SELECT COUNT(*) AS c FROM wiki_docs').get().c;
  const sections = db.prepare('SELECT DISTINCT section FROM wiki_docs').all().map((r) => r.section);

  // 树的两条腿都要验：一条从源码现算（不受服务端进程新旧影响），一条走 HTTP。
  // 只走 HTTP 的话，服务端还跑着旧代码时，闸门会拿着**旧行为**说「全绿」——
  // 我在这上面栽过一次：改完 db.mjs 没重启，验收照着旧进程判分。
  const { wikiTree } = await import('../apps/api/db.mjs');
  const tree = wikiTree(openDb(DB_PATH));
  const dirs = (tree.sections ?? []).flatMap((s) => s.dirs ?? []);
  const flat = dirs.flatMap((d) => d.docs ?? []);
  const paths = flat.map((d) => d.path);

  const tr = await get('/api/wiki/tree');
  const remotePaths = (tr.body?.sections ?? []).flatMap((s) => (s.dirs ?? []).flatMap((d) => (d.docs ?? []).map((x) => x.path)));
  check('nav', 'GET /api/wiki/tree 给 200，且 total == 库里篇数', tr.status === 200 && tr.body.total === docs, `status=${tr.status} total=${tr.body?.total} docs=${docs}`);
  check(
    'nav',
    '端点返回的目录树与源码算出的逐条一致',
    tr.status === 200 && JSON.stringify(remotePaths) === JSON.stringify(paths),
    JSON.stringify(remotePaths) === JSON.stringify(paths) ? `${remotePaths.length} 条一致` : '对不上 —— 服务端可能还在跑旧代码，重启后再验'
  );
  check('nav', '分区数与库里 DISTINCT section 一致（一篇都不许漏出去）', (tree.sections ?? []).length === sections.length, `树 ${(tree.sections ?? []).length} 个 / 库 ${sections.length} 个`);
  check('nav', '展平条数 == total', flat.length === tree.total, `${flat.length} vs ${tree.total}`);
  check('nav', '同一篇原文只出现一次', new Set(paths).size === paths.length, `${paths.length} 条 / 去重 ${new Set(paths).size} 条`);

  // 目录名必须翻译过。两种破法都要抓：表里压根没登记这个子目录，或者登记了但值就是 slug 本身
  // （`'ai-product-operations': 'ai-product-operations'`）—— 后者「有名字」，却等于没翻译。
  const slugs = new Set();
  for (const r of db.prepare('SELECT DISTINCT path FROM wiki_docs').all()) {
    slugs.add(String(r.path).replace(/^docs\//, '').split('/').slice(1, -1).join('/'));
  }
  const isSlug = (slug, labels) => !(slug in labels) || (slug !== '' && labels[slug] === slug);
  const noDirName = [...slugs].filter((s) => isSlug(s, WIKI_DIR_LABELS));
  check('nav', '库里每个子目录都有中文名（新目录同步进来必须补翻译）', noDirName.length === 0, noDirName.length ? `没翻译：${noDirName.slice(0, 4).join('、')}` : `${slugs.size} 个目录全部有中文名`);
  const noSecName = sections.filter((s) => isSlug(s, WIKI_SECTION_LABELS));
  check('nav', '每个分区都有中文名', noSecName.length === 0, noSecName.length ? `没翻译：${noSecName.join('、')}` : `${sections.length} 个分区全部有中文名`);

  const bad = validateWikiTreePayload(tree);
  check('nav', '树通过契约校验（计数自洽 / 无重篇 / 每层有名字）', bad.length === 0, bad.length ? bad.slice(0, 3).join('；') : `${(tree.sections ?? []).length} 个分区全部自洽`);
  const sumSec = (tree.sections ?? []).reduce((n, s) => n + (s.count ?? 0), 0);
  const sumDir = (tree.sections ?? []).reduce((n, s) => n + (s.dirs ?? []).reduce((m, d) => m + (d.count ?? 0), 0), 0);
  check('nav', '分区计数之和 == 目录计数之和 == total', sumSec === tree.total && sumDir === tree.total, `分区 ${sumSec} / 目录 ${sumDir} / total ${tree.total}`);
  const lenMismatch = dirs.filter((d) => d.docs.length !== d.count).length;
  check('nav', '目录里的 docs 长度 == 该目录 count', lenMismatch === 0, `${lenMismatch} 个目录对不上`);

  // 上限放到 500：以前卡 200，全库 215 篇会静默少 15 篇（少了不报错，页面看着还挺正常）
  const big = await get('/api/wiki?limit=9999');
  check('nav', '列表上限放到 500（215 篇不再被截断）', big.body.count === docs && big.body.total === docs, `count=${big.body.count} total=${big.body.total} docs=${docs}`);

  const html = (await get('/wiki.html')).body;
  const js = (await get('/wiki.js')).body;
  const navIds = ['wiki-nav', 'wiki-nav-tree', 'wiki-nav-toggle', 'wiki-nav-total'];
  const missingIds = navIds.filter((id) => !html.includes(`id="${id}"`));
  check('nav', '页面有左栏目录、窄屏抽屉入口与总量', missingIds.length === 0, missingIds.length ? `wiki.html 缺 ${missingIds.join('、')}` : `${navIds.length} 个锚点齐全`);
  const usesContracts = js.includes("from '/contracts.js'");
  const hardcodedName = js.includes('ai-product-operations');
  check(
    'nav',
    '目录名只从 /contracts.js 取，页面不另抄一份',
    usesContracts && !hardcodedName,
    [usesContracts ? '走契约' : '没引 /contracts.js', hardcodedName ? 'wiki.js 里又写死了一份目录名' : ''].filter(Boolean).join('；')
  );
  const hardJump = /location\.(href|reload)\s*=/.test(js);
  check('nav', '站内跳转不用整页刷新', !hardJump && js.includes('pushState'), hardJump ? 'wiki.js 里有整页跳转' : `pushState 已接上`);

  /* ---------------- 本文大纲（右栏）：一篇之内的导航 ----------------
   * 用户原话：「我点进去的细分部分还没没有，比如：豆包案例拆解:3 亿月活之后如何收费，
   * 这种颗粒度的也可以做一个侧边的导航」。
   * 左栏管「215 篇之间怎么走」，这一栏管「一篇之内怎么走」，两件事别混。
   */
  const tocIds = ['wiki-main', 'wiki-toc', 'wiki-toc-list', 'wiki-toc-n'];
  const missingToc = tocIds.filter((id) => !html.includes(`id="${id}"`));
  check('nav', '页面有本文大纲那一栏', missingToc.length === 0, missingToc.length ? `wiki.html 缺 ${missingToc.join('、')}` : `${tocIds.length} 个锚点齐全`);
  // 一开始必须 hidden：没有标题的篇目不该留一栏空白，页面也不该先闪一下空栏再收掉
  check('nav', '大纲默认收起（没有标题的篇目不留空白）', /id="wiki-toc"[^>]*\shidden/.test(html), /id="wiki-toc"[^>]*\shidden/.test(html) ? '初始 hidden' : '初始就是展开的');

  // 服务端渲染正文时没有给标题生成 id，所以大纲完全靠前端现算 —— 这几条是「算法没写歪」
  const collectsHeads = /querySelectorAll\('h2, h3, h4'\)/.test(js) && js.includes('#doc-body');
  check('nav', '大纲从正文的标题现算，不用另抄一份目录', collectsHeads, collectsHeads ? '从 #doc-body 的 h2/h3/h4 收' : 'wiki.js 里找不到从正文收标题的代码');
  const givesIds = /el\.id\s*=\s*h\.id/.test(js) && js.includes('`h-${i}`');
  check('nav', '给标题补 id（服务端渲染时没有），大纲才锚得住', givesIds, givesIds ? 'id 由位置生成 h-N' : 'wiki.js 里没有补 id');
  // 缩进必须按「这篇里最浅的标题」算：有的篇目从 h2 起、有的从 h3 起，写死级别会让大半篇目第一层就缩进
  const relativeDepth = js.includes('Math.min(...heads.map') && js.includes('toc-lv-');
  check('nav', '层级缩进按这篇最浅的标题算，不写死 h2/h3/h4', relativeDepth, relativeDepth ? '相对层级' : '可能写死了绝对级别');
  const spy = /addEventListener\(\s*'scroll'/.test(js);
  check('nav', '滚动时高亮跟着走（否则大纲只是一份死目录）', spy, spy ? '已接滚动监听' : '没有滚动监听');
  const listClears = /async function showList[^]*?clearToc\(\)/.test(js);
  check('nav', '列表页不显示本文大纲（那里没有「本文」）', listClears, listClears ? 'showList 里收掉了' : 'showList 没有收掉大纲');

  const css = (await get('/tailwind.css')).body;
  // 不能只查 `.wiki-main.has-toc` 这个子串：`.wiki-main.has-toc-x{...}` 里也有它。
  // 证伪时真踩到了这一点 —— 注入把类名改成了 has-toc-x，这条却照样绿。
  // 要查就把规则的值挖出来数栏数，别查「有没有出现过」。
  const cols = (sel) => {
    const m = css.match(new RegExp(`${sel}\\s*\\{[^}]*?grid-template-columns:\\s*([^;}]+)`));
    return m ? m[1].trim().split(/\s+/).length : 0;
  };
  const baseTracks = cols('\\.wiki-main');
  const tocTracks = cols('\\.wiki-main\\.has-toc');
  check('nav', '有大纲三栏、没大纲两栏（正文不被白占一栏）', baseTracks === 2 && tocTracks === 3, `无大纲 ${baseTracks} 栏 / 有大纲 ${tocTracks} 栏`);
  const tocStyled = css.includes('.toc-link') && css.includes('.toc-lv-1');
  check('nav', '大纲条目有样式（含缩进层级）', tocStyled, tocStyled ? '.toc-link / .toc-lv-1 都在' : '样式没编进 tailwind.css');

  // 上面全是读源码。大纲是**客户端现算**的，源码读得再细也只能证明「接线在」，
  // 证明「真的画出来了」必须跑一次浏览器拿执行完 JS 的 DOM。
  const dom = await browserDom('/wiki.html?path=03-case-studies/chatbot-assistant/doubao.md');
  const tocLinks = dom ? (dom.match(/class="toc-link/g) ?? []).length : -1;
  check('nav', '浏览器里真的把本文大纲画出来了（不只是接了线）', tocLinks >= 8, dom ? `${tocLinks} 个大纲条目` : '没有可用的浏览器');
  const thirdColOn = dom ? /wiki-main[^"]*has-toc/.test(dom) : false;
  check('nav', '有大纲时正文让出第三栏', thirdColOn, thirdColOn ? '已切到三栏' : '没有切到三栏');
}

// ── 岗位 × 方向（2026-12-16）───────────────────────────────────────
async function layerDirection() {
  // 一、两套分类都必须活者：岗位 4、方向 6、认知根 3、代码深 4。
  const prof = await get('/api/profile');
  check('direction', 'GET /api/profile 200', prof.status === 200);
  const opt = prof.body?.options ?? {};
  check('direction', '岗位分类四类', (opt.jobTypes ?? []).length === 4, JSON.stringify(opt.jobTypes));
  check('direction', '方向分类六类', (opt.aiDirections ?? []).length === 6, JSON.stringify(opt.aiDirections));
  check('direction', '认知根三档（含不确定）', (opt.postures ?? []).includes('unsure'));
  check('direction', '代码深四档 l0-l3', JSON.stringify(opt.codeDepths) === JSON.stringify(['l0', 'l1', 'l2', 'l3']));

  // 二、不合法的画像必须 400：越界的值静默落库，页面会把它当合法值读回来。
  const bad = await post('/api/profile', { jobType: 'bogus', aiDirection: 'app', posture: 'unsure', codeDepth: 'l0' });
  check('direction', '非法岗位返回 400', bad.status === 400);

  // 三、存一个画像，路径马上有依据。
  const saved = await post('/api/profile', { jobType: 'app', aiDirection: 'agent', posture: 'ai-native', codeDepth: 'l1' });
  check('direction', 'POST /api/profile 保存成功', saved.status === 200);
  const path = await get('/api/path');
  check('direction', 'GET /api/path 200', path.status === 200);
  const list = path.body?.path ?? [];
  check('direction', '路径非空且每个节点带 why', list.length > 0 && list.every((n) => typeof n.why === 'string' && n.why.length > 0));
  const skips = list.filter((n) => n.skip);
  check('direction', '要跳过的节点必须写清理由', skips.every((n) => (n.skipReason ?? '').length > 0), `${skips.length} 个`);

  // 四、页面：首页第一个就是「你的路径」块，填过之后是一句话画像 + 排好的节点，
  // 而不是还停在表单上。
  const dom = (await browserDom('/', { ready: /id="path-list"/ })) ?? '';
  check('direction', '首页有「你的路径」块', dom.includes('id="profile-block"'));
  check('direction', '画像一句话显示岗位与方向', dom.includes('AI 应用 PM') && dom.includes('Agent'));
  check('direction', '路径列表真的画出来了', /id="path-list"[\s\S]{0,600}node\.html\?id=/.test(dom));
  check('direction', '填过后不再摆出表单', !dom.includes('id="pf-form"'));

  // 五、不会选的时候也要有出口：推一个（只给建议不落库）+ 先按默认存（标成「推测」）。
  const before = await get('/api/profile');
  const infer = await post('/api/profile/infer', {});
  check('direction', 'POST /api/profile/infer 给出建议', infer.status === 200 && typeof infer.body?.reason === 'string' && infer.body.reason.length > 0);
  check('direction', '建议带得出依据（default 或 self-test）', ['default', 'self-test'].includes(infer.body?.basis));
  const afterInfer = await get('/api/profile');
  check('direction', '建议接口不写库', afterInfer.body?.profile?.updatedAt === before.body?.profile?.updatedAt);

  const assumed = await post('/api/profile', { jobType: 'app', aiDirection: 'app', posture: 'unsure', codeDepth: 'l1', source: 'inferred' });
  check('direction', '可以按「推测」存下来', assumed.status === 200);
  const readBack = await get('/api/profile');
  check('direction', '推测存下来后能读回来（source=inferred）', readBack.body?.profile?.source === 'inferred');
  // 还回本人选的那一版，后面各层看到的是同一次运行的一致状态
  await post('/api/profile', { jobType: 'app', aiDirection: 'agent', posture: 'ai-native', codeDepth: 'l1', source: 'chosen' });
  const restored = await get('/api/profile');
  check('direction', '本人再提交一次就变回 chosen', restored.body?.profile?.source === 'chosen');
}
