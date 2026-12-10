/**
 * GitHub API 客户端。
 * 约定：任何单条请求失败都不抛到调用方，而是返回 { ok:false, error }。
 * 这样同步任务可以逐条隔离失败（plan.md 异常层）。
 */

const API = 'https://api.github.com';

export function makeClient({ token = process.env.GITHUB_TOKEN, fetchImpl = globalThis.fetch, userAgent = 'ai-pm-learning-map' } = {}) {
  // D12：HTTP 头只接受 Latin-1，token 里有中文/空格会在 fetch 内部抛 ByteString TypeError，
  // 44 条资源一起失败却看不出该改哪里。这里早失败、并把「怎么改」写进错误里。
  // 注意：不设 GITHUB_TOKEN 仍然走未认证通道（spec R3.6），只有「设了但设错」才会到这里。
  if (token && !/^[\x21-\x7e]+$/.test(token)) {
    throw new Error(
      'GITHUB_TOKEN 含非 ASCII 字符或空白，无法放进 HTTP 请求头。请检查 .run/github-token 里是不是写成了占位符、中文或带换行；' +
        '也可以直接清空该变量，用未认证的 60/小时通道运行。',
    );
  }
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': userAgent,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let lastRateLimit = null;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /**
   * 单次 HTTP。网络抖动在这个环境下是常态（曾有整轮同步被一次 ECONNRESET 打挂），
   * 所以 request() 里统一带重试 —— 但**只在「重试可能改变结果」的情况下重试**：
   * 网络错误、5xx。404 和 403/429 立刻返回，重试只会浪费配额。
   */
  async function once(path, { accept, raw } = {}) {
    let res;
    try {
      res = await fetchImpl(`${API}${path}`, { headers: accept ? { ...headers, Accept: accept } : headers });
    } catch (err) {
      return { ok: false, status: 0, error: `网络错误：${err.message}`, retryable: true };
    }

    const remaining = res.headers?.get?.('x-ratelimit-remaining');
    const reset = res.headers?.get?.('x-ratelimit-reset');
    if (remaining !== null && remaining !== undefined) {
      lastRateLimit = {
        remaining: Number(remaining),
        resetAt: reset ? new Date(Number(reset) * 1000).toISOString() : null,
      };
    }

    if (!res.ok) {
      let body = '';
      try {
        const j = await res.json();
        body = j?.message ?? '';
      } catch {
        /* 响应不是 JSON，保持空字符串 */
      }
      if (res.status === 404) return { ok: false, status: 404, error: `仓库不存在或已改名：${body || path}` };
      if (res.status === 403 || res.status === 429) {
        const hint = lastRateLimit?.resetAt ? `，配额重置时间 ${lastRateLimit.resetAt}` : '';
        return { ok: false, status: res.status, error: `触发限流${hint}：${body || 'rate limited'}`, rateLimited: true };
      }
      if (res.status >= 500) return { ok: false, status: res.status, error: `HTTP ${res.status}：${body || '服务端错误'}`, retryable: true };
      return { ok: false, status: res.status, error: `HTTP ${res.status}：${body || '未知错误'}` };
    }

    // raw 模式直接给文本（知识库原文走这条），其余走 JSON
    if (raw) {
      try {
        return { ok: true, status: res.status, text: await res.text() };
      } catch (err) {
        return { ok: false, status: res.status, error: `读取正文失败：${err.message}`, retryable: true };
      }
    }

    let data;
    try {
      data = await res.json();
    } catch {
      return { ok: false, status: res.status, error: '响应不是合法 JSON', retryable: true };
    }
    return { ok: true, status: res.status, data };
  }

  async function request(path, opts = {}) {
    const tries = opts.tries ?? 3;
    let last;
    for (let i = 1; i <= tries; i += 1) {
      last = await once(path, opts);
      if (last.ok || !last.retryable) return last;
      if (i < tries) await sleep(300 * i);
    }
    return last;
  }

  return {
    get rateLimit() {
      return lastRateLimit;
    },

    async repo(fullName) {
      const r = await request(`/repos/${fullName}`);
      if (!r.ok) return r;
      const d = r.data;
      return {
        ok: true,
        data: {
          full_name: d.full_name,
          title: d.full_name,
          description: d.description ?? '',
          stars: d.stargazers_count ?? 0,
          pushed_at: d.pushed_at ?? null,
          license: d.license?.spdx_id ?? null,
          archived: Boolean(d.archived),
          topics: d.topics ?? [],
          html_url: d.html_url,
          language: d.language ?? null,
          forks: d.forks_count ?? 0,
        },
      };
    },

    /**
     * 仓库某个分支的完整文件树（一条请求拿全，recursive=1）。
     * 知识库核对靠这个：一次调用就能拿到上游全部 .md 路径，跟本地做差集。
     * 注意 GitHub 对超大仓库会截断（truncated:true），调用方要知道自己拿到的是不是全量。
     */
    async tree(fullName, branch = 'main') {
      const r = await request(`/repos/${fullName}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
      if (!r.ok) return r;
      const blobs = (r.data.tree ?? []).filter((n) => n.type === 'blob').map((n) => n.path);
      return { ok: true, data: { paths: blobs, truncated: Boolean(r.data.truncated) } };
    },

    /** 分支最新一次提交：用来判断「上游到底动过没有」，比逐个比文件便宜。 */
    async latestCommit(fullName, branch = 'main') {
      const r = await request(`/repos/${fullName}/commits/${encodeURIComponent(branch)}`);
      if (!r.ok) return r;
      return {
        ok: true,
        data: {
          sha: r.data.sha ?? null,
          commitAt: r.data.commit?.committer?.date ?? r.data.commit?.author?.date ?? null,
          message: (r.data.commit?.message ?? '').split('\n')[0],
        },
      };
    },

    /**
     * 取单个文件的原文。走 contents 端点而不是 raw.githubusercontent.com：
     * 后者在这个网络环境下会整片 `fetch failed`（实测 18 篇只回来 4 篇），前者稳定。
     */
    async rawFile(fullName, path, ref = 'main') {
      const r = await request(`/repos/${fullName}/contents/${path}?ref=${encodeURIComponent(ref)}`, {
        accept: 'application/vnd.github.raw',
        raw: true,
      });
      if (!r.ok) return r;
      return { ok: true, text: r.text };
    },

    /** GitHub 搜索：按 star 与更新时间排序，限制返回条数。 */
    async searchRepos(query, { perPage = 10, sort = 'stars', order = 'desc' } = {}) {
      const q = encodeURIComponent(query);
      const r = await request(`/search/repositories?q=${q}&sort=${sort}&order=${order}&per_page=${perPage}`);
      if (!r.ok) return r;
      return {
        ok: true,
        data: (r.data.items ?? []).map((d) => ({
          full_name: d.full_name,
          description: d.description ?? '',
          stars: d.stargazers_count ?? 0,
          pushed_at: d.pushed_at ?? null,
          license: d.license?.spdx_id ?? null,
          archived: Boolean(d.archived),
          topics: d.topics ?? [],
        })),
      };
    },
  };
}
