/**
 * 把面试真题原文拆成「能判读」的结构：考察点清单 / 一句话答案 / 参考答案正文。
 *
 * 为什么要拆：用户要的闭环是「先输入答案 → AI 判断差什么 → 给正确答案 → 进错题本」。
 * 判读要的是一份**要点清单**，页面要的是一份**参考答案**，而原文里这两样是散文，
 * 不是数据。不拆就只能让模型自由发挥 —— 那等于我替面试官编答案。
 *
 * 三条硬规矩：
 *   1. 要点**逐字来自原文的「## 考察点」小节**，不增不减、不改写。抽不出来就记 null，
 *      页面退回「只读」——宁可少一个功能，也不许把编的要点当成面试官的考察点。
 *   2. 参考答案**整节照搬**原文并渲染成 HTML，不摘抄、不总结。
 *   3. 每篇都是幂等的：同一份 markdown 跑两次，结果一样；原文改了，重跑就跟着变。
 *
 * 用法：node scripts/parse-interview.mjs [--dry]
 *   --dry  只打印统计，不写库
 */
import { fileURLToPath } from 'node:url';
import { openDb, ensureWikiTables, upsertInterviewQa } from '../apps/api/db.mjs';
import { renderMarkdown } from './import-wiki.mjs';

const DB_PATH = fileURLToPath(new URL('../data/app.db', import.meta.url));

/** 取 `## 标题` 这一节的内容（到下一个 `## ` 或文末为止）。抽不到返回 null。 */
function section(markdown, heading) {
  const lines = String(markdown ?? '').split('\n');
  const start = lines.findIndex((l) => new RegExp(`^##\\s*${heading}\\s*$`).test(l.trim()));
  if (start < 0) return null;
  const body = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return body.join('\n').trim();
}

/** 「## 考察点」下的无序列表条目。原文用 - 也用过 *，编号列表也认。 */
function bullets(text) {
  if (!text) return [];
  return text
    .split('\n')
    .map((l) => l.match(/^\s*(?:[-*+]|\d+\.)\s+(.*)$/))
    .filter(Boolean)
    .map((m) => m[1].trim())
    .filter(Boolean);
}

/** `**难度**:⭐⭐⭐ 进阶` → { stars: 3, level: '进阶' } */
function parseDifficulty(markdown) {
  const m = String(markdown ?? '').match(/\*\*难度\*\*\s*[:：]\s*(⭐+)\s*(\S+)?/);
  if (!m) return { stars: null, level: null };
  return { stars: m[1].length, level: m[2] ?? null };
}

/** `**出现频率**:高(...)` → '高' */
function parseFrequency(markdown) {
  const m = String(markdown ?? '').match(/\*\*出现频率\*\*\s*[:：]\s*(高|中|低)/);
  return m ? m[1] : null;
}

/**
 * 一句话答案：优先取 `**一句话**：…`；没有就取参考答案里**第一条加粗领起的话**。
 * 后者是原文自己写的「核心矛盾 / 一句话对比」这类小标题，等价于一句话答案，
 * 不是我编的 —— 抽不到仍然返回 null。
 */
/** 一句话答案要能直接显示在 <b>正确答案</b> 后面，所以先把 markdown 标记剥掉。
 * 不剥的话，页面上会原样印出两个星号 —— 用户看到的是源码，不是句子。 */
function plain(text) {
  return String(text ?? "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function parseAnswerLine(markdown, answerMarkdown) {
  const direct = String(markdown ?? '').match(/\*\*一句话\*\*\s*[:：]\s*(.+)/);
  if (direct) return plain(direct[1]);
  const lead = String(answerMarkdown ?? '').match(/^\s*\*\*([^*]+)\*\*\s*[:：]\s*(.+)$/m);
  if (lead) return plain(lead[2]);
  return null;
}

/**
 * 拆一篇真题。没有「## 考察点」或「## 参考答案」的篇目（94 篇里有 28 篇是 README /
 * 经验总结 / 准备方法）照样返回，只是 `hasAnswer=false` —— 它们能被读，但不该被拿来判分。
 */
export function parseInterviewDoc(markdown, { docPath = '' } = {}) {
  const kp = bullets(section(markdown, '考察点'));
  const rawAnswer = section(markdown, '参考答案');
  const { stars, level } = parseDifficulty(markdown);

  // 「**一句话**：…」在原文里既在开头、又常是参考答案的第一段。页面上它是单独一行，
  // 所以渲染正文时把那一行摘掉 —— 否则同一句话在一屏里出现两次。
  const direct = String(markdown ?? '').match(/\*\*一句话\*\*\s*[:：]\s*(.+)/);
  const answerMd = direct
    ? String(rawAnswer ?? '').replace(/^\s*\*\*一句话\*\*\s*[:：].*(\n|$)/, '').trim()
    : rawAnswer;

  const answerHtml = answerMd ? renderMarkdown(answerMd, { docPath }) : null;
  return {
    keyPoints: kp,
    answerLine: parseAnswerLine(markdown, answerMd),
    answerHtml,
    difficulty: level,
    stars,
    frequency: parseFrequency(markdown),
    // 要点少于 2 条就没法判「漏了哪条」，只读；超过 12 条模型一次判不准，也退回只读。
    hasAnswer: kp.length >= 2 && kp.length <= 12 && Boolean(answerHtml),
  };
}

function main() {
  const dry = process.argv.includes('--dry');
  const db = openDb(DB_PATH);
  ensureWikiTables(db);

  const docs = db.prepare("SELECT id, path, title, markdown FROM wiki_docs WHERE section = '04-interview' ORDER BY path").all();
  const rows = docs.map((d) => ({ ...d, qa: parseInterviewDoc(d.markdown, { docPath: d.path }) }));

  const withAnswer = rows.filter((r) => r.qa.hasAnswer);
  console.log(`真题共 ${rows.length} 篇，可判读 ${withAnswer.length} 篇，只读 ${rows.length - withAnswer.length} 篇`);

  const tooFew = rows.filter((r) => r.qa.keyPoints.length < 2);
  if (tooFew.length) console.log(`  其中「考察点不足 2 条」${tooFew.length} 篇（README / 经验总结 / 准备方法）`);

  const noLine = withAnswer.filter((r) => !r.qa.answerLine);
  if (noLine.length) {
    console.log(`  ${noLine.length} 篇抽不到「一句话答案」，页面上会只给参考答案全文：`);
    for (const r of noLine.slice(0, 5)) console.log('    ' + r.path);
  }

  if (dry) {
    console.log('（--dry：不写库）');
    return;
  }
  for (const r of rows) upsertInterviewQa(db, r.id, r.qa);
  console.log(`已写入 interview_qa：${rows.length} 行`);
}

if (process.argv[1] && process.argv[1].endsWith('parse-interview.mjs')) main();
