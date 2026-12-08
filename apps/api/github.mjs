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

  async function request(path) {
    let res;
    try {
      res = await fetchImpl(`${API}${path}`, { headers });
    } catch (err) {
      return { ok: false, status: 0, error: `网络错误：${err.message}` };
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
      return { ok: false, status: res.status, error: `HTTP ${res.status}：${body || '未知错误'}` };
    }

    let data;
    try {
      data = await res.json();
    } catch {
      return { ok: false, status: res.status, error: '响应不是合法 JSON' };
    }
    return { ok: true, status: res.status, data };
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
