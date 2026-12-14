/**
 * 冒烟与验收专用的**一次服务器**：把 data/app.db 复制一份到 .run/，在随机端口起服务。
 *
 * 为什么必须复制：默认写法是让脚本打 4317 上那个真实库，于是每跑一次回归，
 * 就有一份「不是用户写的答案」被写进 interview_attempt / question_attempt / quiz_attempt。
 * 用户打开节点页看到的预填答案与预勾要点，就是这么来的（2026-12-14 原话：
 * 「你有预设，比如你现在是有自己选好了答案的，不是用户自己选的」）。
 * 回归可以随便写，但不许写进他的学习记录里。
 *
 * 复制时顺手清掉 judge_api_key：配了 Key 的机器上跑冒烟，不该花他的 token。
 */
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { startServer } from '../../apps/api/server.mjs';

const RUN_DIR = fileURLToPath(new URL('../../.run/', import.meta.url));
const REAL_DB = fileURLToPath(new URL('../../data/app.db', import.meta.url));

export async function startTestServer({ name = 'verify', source = REAL_DB } = {}) {
  mkdirSync(RUN_DIR, { recursive: true });
  const dbPath = join(RUN_DIR, `${name}-${process.pid}.db`);
  copyFileSync(source, dbPath);
  for (const suffix of ['-wal', '-shm']) {
    try {
      copyFileSync(source + suffix, dbPath + suffix);
    } catch {
      // 没有 WAL 文件是正常的
    }
  }

  // 复制过来的是真库，Key 也在里面。这里清掉，避免回归花用户的钱。
  const db = new DatabaseSync(dbPath);
  try {
    db.prepare("UPDATE app_settings SET value = '' WHERE key = 'judge_api_key'").run();
  } catch {
    // 老库可能还没有这张表
  }
  db.close();

  // background: false —— 副本服务器不去打 GitHub。回归要的是本站自己的行为，
  // 不是「今天 GitHub 通不通」。
  const app = await startServer({ port: 0, dbPath, log: () => {}, background: false });
  const { port } = app.server.address();

  return {
    url: `http://127.0.0.1:${port}`,
    dbPath,
    async close() {
      app.timer?.unref?.();
      await new Promise((resolve) => app.server.close(resolve));
      for (const suffix of ['', '-wal', '-shm']) {
        rmSync(dbPath + suffix, { force: true });
      }
    },
  };
}
