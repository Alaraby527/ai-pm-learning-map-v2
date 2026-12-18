/**
 * 学习计划生成器。
 * 顺序依据是「依赖」而不是「层级」——层告诉你大概在哪，依赖告诉你现在能学什么。
 */
import { capacityMinutes, viewRange, VIEW_DEFAULT, directionGaps, CAP_LABELS } from '../../packages/contracts/index.mjs';
// 只读一个派生量（节点被几道真题点到），**不参与排序** —— 顺序仍由依赖决定。
import { interviewHits, deliverableByNode, nodeCapsMap, getProfile, capsForUser } from './db.mjs';

/** Kahn 拓扑排序，同层内按时长从长到短（先啃硬骨头），再按 id 保证确定性。 */
export function topoSort(nodes, edges, { layerOrdinal = new Map() } = {}) {
  const ids = nodes.map((n) => n.id);
  const idSet = new Set(ids);
  const indeg = new Map(ids.map((id) => [id, 0]));
  const adj = new Map(ids.map((id) => [id, []]));

  for (const { prev_id, next_id } of edges) {
    if (!idSet.has(prev_id) || !idSet.has(next_id)) continue;
    adj.get(prev_id).push(next_id);
    indeg.set(next_id, indeg.get(next_id) + 1);
  }

  const rank = (n) =>
    [layerOrdinal.get(n.layer_id) ?? 99, -n.est_minutes, n.id];
  const cmp = (a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i += 1) {
      if (ra[i] < rb[i]) return -1;
      if (ra[i] > rb[i]) return 1;
    }
    return 0;
  };

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const ready = nodes.filter((n) => indeg.get(n.id) === 0).sort(cmp);
  const order = [];

  while (ready.length) {
    const n = ready.shift();
    order.push(n);
    for (const next of adj.get(n.id)) {
      indeg.set(next, indeg.get(next) - 1);
      if (indeg.get(next) === 0) ready.push(byId.get(next));
    }
    ready.sort(cmp);
  }

  if (order.length !== nodes.length) {
    const left = ids.filter((id) => !order.some((n) => n.id === id));
    throw new Error(`依赖图存在环，无法排序。未能排序的节点：${left.join(', ')}`);
  }
  return order;
}

/**
 * 按每日容量把节点切成天。
 * 规则：顺序填充；放不下的节点顺延到次日；单节点大于容量时独占一天（不切分）。
 *
 * 传入 prereqMap 时启用「填满当前天」策略：在依赖已满足的前提下，优先把后面能塞进
 * 今天的节点提上来。否则纯顺序填充会把 45 分钟和 60 分钟的节点排成两天，
 * 白白拉长一倍周期。
 */
export function packDays(ordered, capacity, prereqMap = null) {
  if (!prereqMap) return packSequential(ordered, capacity);

  const pending = [...ordered];
  const satisfied = new Set();
  const days = [];
  let guard = 0;

  while (pending.length) {
    guard += 1;
    if (guard > ordered.length + 5) throw new Error('排期失败：依赖关系无法推进');
    const day = { day: days.length + 1, nodes: [], totalMinutes: 0 };
    let i = 0;
    while (i < pending.length) {
      const node = pending[i];
      const depsDone = (prereqMap.get(node.id) ?? []).every((p) => satisfied.has(p));
      const fits = day.totalMinutes + node.est_minutes <= capacity;
      if (depsDone && (fits || day.nodes.length === 0)) {
        day.nodes.push(node);
        day.totalMinutes += node.est_minutes;
        satisfied.add(node.id);
        pending.splice(i, 1);
      } else {
        i += 1;
      }
    }
    if (day.nodes.length === 0) throw new Error('排期失败：没有可安排的节点');
    days.push(day);
  }
  return days;
}

function packSequential(ordered, capacity) {
  const days = [];
  let current = { day: 1, nodes: [], totalMinutes: 0 };

  for (const node of ordered) {
    const fits = current.totalMinutes + node.est_minutes <= capacity;
    const isEmpty = current.nodes.length === 0;
    if (fits || isEmpty) {
      current.nodes.push(node);
      current.totalMinutes += node.est_minutes;
    } else {
      days.push(current);
      current = { day: days.length + 1, nodes: [node], totalMinutes: node.est_minutes };
    }
  }
  if (current.nodes.length) days.push(current);
  return days;
}

/** 有画像时算一次定制路径；没填过画像返回 null，计划退回普通必修序。 */
function customPathForPlan(db) {
  const prof = getProfile(db);
  if (!prof?.jobType || !prof?.aiDirection) return null;
  const { caps } = capsForUser(db);
  return buildCustomPath(db, { jobType: prof.jobType, aiDirection: prof.aiDirection, caps });
}

/**
 * 取出某个视图（层落在 [min,max] 内的必学节点）的拓扑顺序与依赖表。
 * `buildPlan`（按天）和 `buildWeeks`（按周）都从这里取数 —— 两张表共用同一个顺序，
 * 所以「12 周表」和「每日计划」在结构上不可能互相矛盾。
 */
function coreOrder(db, min, max) {
  const nodes = db
    .prepare(
      `SELECT n.id, n.layer_id, n.title, n.est_minutes, n.depth, n.track
       FROM nodes n JOIN layers l ON l.id = n.layer_id
       WHERE l.ordinal BETWEEN ? AND ? AND n.depth = 'core'`
    )
    .all(min, max);

  const edges = db.prepare('SELECT prev_id, next_id FROM node_deps').all();
  const layerOrdinal = new Map(db.prepare('SELECT id, ordinal FROM layers').all().map((l) => [l.id, l.ordinal]));

  // 依赖可能指向本视图之外的节点（例如 optional），这里只保留两端都在集合内的边。
  let ordered = topoSort(nodes, edges, { layerOrdinal });
  // 有画像时，定制路径就是计划与周表的唯一顺序来源。
  // 否则首页说「今天学 A」、周表周一排 B，两边都自称权威 —— 这正是审计里的 F01。
  const custom = customPathForPlan(db);
  let skipped = new Set();
  if (custom) {
    const rank = new Map(custom.path.map((p, i) => [p.nodeId, i]));
    skipped = new Set(custom.path.filter((p) => p.skip).map((p) => p.nodeId));
    // 可跳过节点不删，计划必须覆盖全部必学节点（验收 AC「计划覆盖全部必学节点」）；
    // 只换顺序，并在节点上带 skip 标记，让人在计划/周表里也看得出哪一节可以不学。
    ordered = ordered.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
  }
  const inPlan = new Set(ordered.map((n) => n.id));

  const allPrereqs = new Map();
  for (const { prev_id, next_id } of edges) {
    if (!allPrereqs.has(next_id)) allPrereqs.set(next_id, []);
    allPrereqs.get(next_id).push(prev_id);
  }
  const prereqMap = new Map(
    [...allPrereqs.entries()].map(([id, ps]) => [id, ps.filter((p) => inPlan.has(p))])
  );

  return { ordered, prereqMap, allPrereqs, custom: Boolean(custom), skipped };
}

/**
 * 生成计划。返回结构见 packages/contracts 的 validatePlanPayload。
 */
export function buildPlan(db, { hours = 1.5, view = VIEW_DEFAULT, now = new Date() } = {}) {
  const { min, max } = viewRange(view);
  const capacity = capacityMinutes(hours);

  const { ordered, prereqMap, allPrereqs, custom, skipped } = coreOrder(db, min, max);
  // 有画像时路径是唯一顺序：不再用「填满今天」提前拉节点，否则日计划会
  // 把路径里的第 4 个提到第 2 个，两边又对不上。纯顺序装天仍然尊重依赖。
  const days = custom ? packSequential(ordered, capacity) : packDays(ordered, capacity, prereqMap);

  const satisfied = new Set();
  const completed = new Set(
    db.prepare("SELECT node_id FROM progress WHERE status='done'").all().map((r) => r.node_id)
  );

  // 面试命中数只用来「标出哪几天含金量高」，不参与排序：
  // 顺序是硬依赖驱动的，AGENTS.md 钉死「推进表与日计划必须是同一个顺序」。
  const hits = interviewHits(db);
  const deliverables = deliverableByNode(db);

  const shaped = days.map((d) => {
    const items = [];
    for (const n of d.nodes) {
      const inTrack = prereqMap.get(n.id) ?? [];
      const outOfTrack = (allPrereqs.get(n.id) ?? []).length - inTrack.length;
      const already = inTrack.filter((p) => satisfied.has(p) || completed.has(p));
      items.push({
        id: n.id,
        title: n.title,
        est_minutes: n.est_minutes,
        layer_id: n.layer_id,
        interviewHits: hits.get(n.id) ?? 0,
        deliverable: deliverables.get(n.id) ?? '',
        skip: skipped.has(n.id),
        prereqs: inTrack,
        prereqsSatisfied: already,
        why: inTrack.length
          ? `前置已满足：${already.join('、')}`
          : outOfTrack > 0
            ? `本视图外的 ${outOfTrack} 个前置不影响本节点，可直接开始`
            : '无前置依赖，可作为起点',
      });
      satisfied.add(n.id);
    }
    return { day: d.day, nodes: items, totalMinutes: d.totalMinutes };
  });

  return {
    view,
    hours: Number(hours),
    capacity,
    generatedAt: now.toISOString(),
    totalDays: shaped.length,
    totalMinutes: ordered.reduce((s, n) => s + n.est_minutes, 0),
    nodeCount: ordered.length,
    doneCount: ordered.filter((n) => completed.has(n.id)).length,
    skippedCount: ordered.filter((n) => skipped.has(n.id)).length,
    days: shaped,
  };
}

/** 取某个日期所在周的周一（本地时区），并归零到 00:00。 */
function mondayOf(date) {
  const d = new Date(date);
  const offset = (d.getDay() + 6) % 7; // 周一 = 0
  d.setDate(d.getDate() - offset);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function ymd(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/**
 * 12 周推进表。
 *
 * 做法：先用 `buildPlan` 那套按天分装（每天 = `hours` 小时），再把**相邻的 `daysPerWeek` 天并成一周**。
 * 这样周表不是「另算一遍」，而是日计划换一个刻度看 —— 节点集合、先后顺序、每周边界都重合，
 * 所以两张表不可能互相矛盾。周数因此是算出来的：`ceil(总天数 / 每周天数)`，不是写死的 12。
 *
 * 「12 周」在这里的身份是**目标**，不是事实：pace 会告诉你按目标周数收工需要每天学多久。
 */
export function buildWeeks(
  db,
  { hours = 1.5, daysPerWeek = 5, view = VIEW_DEFAULT, targetWeeks = 12, start = null, now = new Date() } = {}
) {
  const { min, max } = viewRange(view);

  const perWeek = Math.round(Number(daysPerWeek));
  if (!Number.isFinite(perWeek) || perWeek < 1 || perWeek > 7) {
    throw new Error(`每周学习天数要在 1–7 之间，收到 "${daysPerWeek}"`);
  }
  const target = Math.round(Number(targetWeeks));
  if (!Number.isFinite(target) || target < 1 || target > 104) {
    throw new Error(`目标周数要在 1–104 之间，收到 "${targetWeeks}"`);
  }

  const capacityPerDay = capacityMinutes(hours);
  const capacityPerWeek = capacityPerDay * perWeek;

  const { ordered, prereqMap, custom, skipped } = coreOrder(db, min, max);
  const days = custom ? packSequential(ordered, capacityPerDay) : packDays(ordered, capacityPerDay, prereqMap);
  const hits = interviewHits(db);
  const deliverables = deliverableByNode(db);

  const layers = db.prepare('SELECT id, title, ordinal, exit_artifact FROM layers').all();
  const layerById = new Map(layers.map((l) => [l.id, l]));

  // 每一层在本视图里共几个节点 —— 用来判断某一周是否「收掉了一层」。
  const layerTotal = new Map();
  for (const n of ordered) layerTotal.set(n.layer_id, (layerTotal.get(n.layer_id) ?? 0) + 1);

  const done = new Set(db.prepare("SELECT node_id FROM progress WHERE status='done'").all().map((r) => r.node_id));
  const firstOpen = ordered.findIndex((n) => !done.has(n.id));
  const firstOpenId = firstOpen === -1 ? null : ordered[firstOpen].id;

  const startMonday = mondayOf(start ?? now);
  const seenByLayer = new Map();
  let currentAssigned = false;

  const weeks = [];
  for (let i = 0; i < days.length; i += perWeek) {
    const chunk = days.slice(i, i + perWeek);
    const weekNo = weeks.length + 1;

    const nodes = chunk.flatMap((d) =>
      d.nodes.map((n) => {
        seenByLayer.set(n.layer_id, (seenByLayer.get(n.layer_id) ?? 0) + 1);
        return {
          id: n.id,
          title: n.title,
          est_minutes: n.est_minutes,
          layer_id: n.layer_id,
          interviewHits: hits.get(n.id) ?? 0,
        deliverable: deliverables.get(n.id) ?? '',
          skip: skipped.has(n.id),
          layer_title: layerById.get(n.layer_id)?.title ?? n.layer_id,
        };
      })
    );
    const totalMinutes = chunk.reduce((s, d) => s + d.totalMinutes, 0);

    // 这一周把哪些层收尾了？收尾的层，它的「出口产物」就是本周的产出。
    const closedLayers = [...seenByLayer.entries()]
      .filter(([id, seen]) => seen === layerTotal.get(id))
      .filter(([id]) => nodes.some((n) => n.layer_id === id))
      .map(([id]) => layerById.get(id))
      .filter(Boolean);

    const allDone = nodes.every((n) => done.has(n.id));
    const holdsOpen = !allDone && !currentAssigned && firstOpenId !== null && nodes.some((n) => n.id === firstOpenId);
    if (holdsOpen) currentAssigned = true;

    const layerIds = [...new Set(nodes.map((n) => n.layer_id))];
    weeks.push({
      week: weekNo,
      label: `第 ${weekNo} 周`,
      start: ymd(addDays(startMonday, weeks.length * 7)),
      end: ymd(addDays(startMonday, weeks.length * 7 + 6)),
      days: chunk.map((d) => d.day),
      nodeCount: nodes.length,
      totalMinutes,
      layerIds,
      layerTitles: layerIds.map((id) => layerById.get(id)?.title ?? id),
      nodes,
      closedLayers: closedLayers.map((l) => ({ id: l.id, title: l.title, exit_artifact: l.exit_artifact })),
      milestone: closedLayers.map((l) => l.exit_artifact).filter(Boolean).join('；'),
      status: allDone ? 'done' : holdsOpen ? 'current' : 'todo',
    });
  }

  const totalMinutes = ordered.reduce((s, n) => s + n.est_minutes, 0);
  const minutesPerWeekForTarget = Math.ceil(totalMinutes / target);
  const minutesPerDayForTarget = Math.ceil(minutesPerWeekForTarget / perWeek);
  const hoursPerDayForTarget = Math.round((minutesPerDayForTarget / 60) * 4) / 4;

  return {
    view,
    hours: Number(hours),
    daysPerWeek: perWeek,
    targetWeeks: target,
    capacityPerDay,
    capacityPerWeek,
    totalMinutes,
    totalDays: days.length,
    nodeCount: ordered.length,
    doneCount: ordered.filter((n) => done.has(n.id)).length,
    skippedCount: ordered.filter((n) => skipped.has(n.id)).length,
    totalWeeks: weeks.length,
    meetsTarget: weeks.length <= target,
    currentWeek: weeks.find((w) => w.status === 'current')?.week ?? null,
    pace: {
      weeksAtCurrentPace: weeks.length,
      minutesPerWeekForTarget,
      minutesPerDayForTarget,
      hoursPerDayForTarget,
      // 想按目标周数收工，每天要比现在多学多久（负数代表现在提前就能完成）
      deltaMinutesPerDay: minutesPerDayForTarget - capacityPerDay,
    },
    generatedAt: now.toISOString(),
    weeks,
  };
}

/**
 * 定制路径（2026-12-16）：不是另排一张表，而是**给同一张依赖图换一个优先序**。
 *
 * 分数 = 节点挂着的最重「缺口 × 权」项。依赖仍排在最前：父节点没学完，
 * 子节点分再高也不能提前 —— 否则路径会叫人先学 RAG 再学 Embedding。
 * 缺口为 0 的节点不删，只标 `skip`（可跳过），这样「全图」还在，只是前面不再堆它。
 */
export function buildCustomPath(db, { jobType, aiDirection, caps } = {}) {
  const gaps = directionGaps(jobType, aiDirection, caps ?? {});
  const gapByCap = new Map(gaps.map((g) => [g.cap, g]));
  const anyGap = gaps.some((g) => g.gap > 0);

  const nodes = db
    .prepare(
      `SELECT n.id, n.layer_id, n.title, n.est_minutes, l.title AS layerTitle, l.ordinal AS layerOrdinal
       FROM nodes n JOIN layers l ON l.id = n.layer_id
       WHERE n.depth = 'core'`
    )
    .all();
  const layerOrdinal = new Map(db.prepare('SELECT id, ordinal FROM layers').all().map((l) => [l.id, l.ordinal]));
  const capsMap = nodeCapsMap(db);
  const edges = db.prepare('SELECT prev_id, next_id FROM node_deps').all();
  const statusByNode = new Map(db.prepare('SELECT node_id, status FROM progress').all().map((r) => [r.node_id, r.status]));

  const rowsByNode = new Map(
    nodes.map((n) => [
      n.id,
      (capsMap.get(n.id) ?? []).map(([cap, weight]) => {
        const g = gapByCap.get(cap);
        const have = g?.have ?? 0;
        const need = g?.need ?? 0;
        const gap = g?.gap ?? 0;
        return { cap, label: CAP_LABELS[cap], weight, have, need, gap, score: weight * gap };
      }),
    ])
  );

  // F06：skip 不能只看节点自身够不够，还要看它是不是某个必修节点的前置。
  // 从「缺口 > 0」的必修种子沿依赖边反向走一遍闭包：闭包里的节点一律不标 skip。
  const prevOf = new Map();
  for (const { prev_id, next_id } of edges) {
    if (!prevOf.has(next_id)) prevOf.set(next_id, []);
    prevOf.get(next_id).push(prev_id);
  }
  const mustClosure = new Set();
  const stack = [];
  for (const [id, rows] of rowsByNode) {
    if (rows.some((r) => r.gap > 0)) {
      mustClosure.add(id);
      stack.push(id);
    }
  }
  while (stack.length) {
    const id = stack.pop();
    for (const prev of prevOf.get(id) ?? []) {
      if (rowsByNode.has(prev) && !mustClosure.has(prev)) {
        mustClosure.add(prev);
        stack.push(prev);
      }
    }
  }

  const scored = nodes.map((n) => {
    const rows = rowsByNode.get(n.id) ?? [];
    rows.sort((a, b) => b.score - a.score || a.cap.localeCompare?.(b.cap));
    const top = rows.find((r) => r.score > 0) ?? null;
    const score = top ? top.score : 0;
    const skip = anyGap && rows.length > 0 && rows.every((r) => r.gap === 0) && !mustClosure.has(n.id);
    let why = '基础必修，不挂单项能力目标';
    if (top) why = `补「${top.label}」：你现在 ${top.have} 级，目标 ${top.need} 级（权重 ${top.weight}）`;
    else if (skip) why = `${rows.map((r) => `「${r.label}」`).join('')}已够用，可以跳过`;
    return {
      nodeId: n.id,
      layerId: n.layer_id,
      layerTitle: n.layerTitle,
      layerOrdinal: n.layerOrdinal,
      status: statusByNode.get(n.id) ?? 'todo',
      title: n.title,
      estMinutes: n.est_minutes,
      score,
      why,
      skip,
      skipReason: skip ? `${rows.map((r) => `「${r.label}」`).join('')}已够用` : '',
      caps: rows.map((r) => r.cap),
    };
  });

  // 依赖优先的 Kahn：就绪池里取分数最高者，同分退回「层序 → 时长 → id」保证确定性。
  const ids = new Set(scored.map((s) => s.nodeId));
  const byId = new Map(scored.map((s) => [s.nodeId, s]));
  const indeg = new Map([...ids].map((id) => [id, 0]));
  const adj = new Map([...ids].map((id) => [id, []]));
  for (const { prev_id, next_id } of edges) {
    if (!ids.has(prev_id) || !ids.has(next_id)) continue;
    adj.get(prev_id).push(next_id);
    indeg.set(next_id, indeg.get(next_id) + 1);
  }
  const cmp = (a, b) =>
    b.score - a.score ||
    (layerOrdinal.get(a.layerId) ?? 99) - (layerOrdinal.get(b.layerId) ?? 99) ||
    b.estMinutes - a.estMinutes ||
    (a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0);

  const ready = scored.filter((s) => indeg.get(s.nodeId) === 0).sort(cmp);
  const out = [];
  while (ready.length) {
    const n = ready.shift();
    out.push(n);
    for (const next of adj.get(n.nodeId)) {
      indeg.set(next, indeg.get(next) - 1);
      if (indeg.get(next) === 0) ready.push(byId.get(next));
    }
    ready.sort(cmp);
  }
  if (out.length !== scored.length) throw new Error('依赖图存在环，定制路径无法排序');
  return { gaps: gaps, path: out };
}
