/**
 * 把候选池里每个仓库的真实描述与主题补进库。
 *
 * 为什么要单独一个脚本：`description` 和 `topics` 从第一天起就由 GitHub 搜索接口返回
 * （见 `apps/api/github.mjs` 的 `searchRepos`），但 `insertCandidate` 一直把它们丢掉了。
 * 于是候选池只剩一个英文仓库名 —— 用户的原话是「全部是英文名，我没法判断这个是干嘛的」。
 *
 * 现在补两件事：
 *  1. 落库（`candidates.description` / `topics_json`），发现任务今后自己会写
 *  2. 给已经躺在库里、那两列还是空的旧行补一次（这个脚本的存在理由）
 *
 * 跑法：
 *     GITHUB_TOKEN=$(cat .run/github-token) node scripts/refresh-candidates.mjs
 *     GITHUB_TOKEN=... node scripts/refresh-candidates.mjs --write
 *
 * 不写 token 也能跑，但未认证只有 60 次/小时，66 个仓库会中途撞限流 —— 撞了就如实报出来，别假装补全了。
 */
import { readFileSync } from 'node:fs';
import { openDb, migrate, listCandidates } from '../apps/api/db.mjs';
import { makeClient } from '../apps/api/github.mjs';

const write = process.argv.includes('--write');
const dbPath = process.env.APP_DB ?? 'data/app.db';

async function main() {
  const token = process.env.GITHUB_TOKEN ?? '';
  if (!token) console.log('⚠ 没有 GITHUB_TOKEN，未认证额度 60 次/小时，可能中途撞限流。\n');

  const db = migrate(openDb(dbPath));
  const rows = listCandidates(db).filter((c) => !c.description || c.topics_json === '[]');
  console.log(`待补描述与主题：${rows.length} 个仓库${write ? '' : '（干跑，加 --write 才落库）'}\n`);

  const client = makeClient({ token });
  const stmt = db.prepare('UPDATE candidates SET description = ?, topics_json = ? WHERE full_name = ?');
  let ok = 0;
  let failed = 0;
  const errors = [];

  for (const [i, row] of rows.entries()) {
    const r = await client.repo(row.full_name);
    if (!r.ok) {
      failed += 1;
      errors.push(`${row.full_name}: ${r.error}`);
      console.log(`  ✗ ${row.full_name} → ${r.error}`);
      if (r.rateLimited) {
        console.log('\n撞限流了，先停。剩下的下次再跑。');
        break;
      }
      continue;
    }
    const d = r.data;
    ok += 1;
    console.log(`  ${String(i + 1).padStart(2)}. ${row.full_name}`);
    console.log(`      ${(d.description || '（上游没有写描述）').slice(0, 96)}`);
    if (d.topics.length) console.log(`      主题：${d.topics.join(', ')}`);
    if (write) stmt.run(d.description ?? '', JSON.stringify(d.topics ?? []), row.full_name);
    await new Promise((res) => setTimeout(res, 600));
  }

  console.log(`\n补上 ${ok} 个，失败 ${failed} 个。`);
  if (errors.length) console.log(`失败明细：\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  if (!write) console.log('（干跑，什么都没写。）');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
