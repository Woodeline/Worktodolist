// 多选集合的纯函数（无 React / DOM）。
//
// 多选只服务「一次改一批」，所以集合本身不落盘、不进 store —— 它是视图状态。
// 运行时 id 每次解析现算（见 todoParser 的注释），所以集合随时可能被「重载」清空：
// pruneIds 负责把已经不存在的 id 悄悄剔掉，避免批量操作打到空气上。

/** 切换一条：已在集合里就拿掉，不在就加上。返回新数组（不改原数组）。 */
export function toggleId(ids, id) {
  const cur = ids || [];
  return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
}

/**
 * 区间选择：按「本屏渲染顺序」从 fromId 到 toId（含两端）取一串 id。
 * 两个 id 有一个不在顺序里 → 返回空数组（宁可不选，也不要选出一段错位的区间）。
 */
export function rangeIds(orderedIds, fromId, toId) {
  const order = orderedIds || [];
  const from = order.indexOf(fromId);
  const to = order.indexOf(toId);
  if (from === -1 || to === -1) return [];
  const [lo, hi] = from <= to ? [from, to] : [to, from];
  return order.slice(lo, hi + 1);
}

/** 合并两段 id 并去重，顺序保持「先原有、后新增」。 */
export function mergeIds(base, extra) {
  return [...new Set([...(base || []), ...(extra || [])])];
}

/** 剔掉已经不在列表里的 id（重载 / 切视图之后集合会过期）。没变化时返回原引用。 */
export function pruneIds(ids, validIds) {
  const cur = ids || [];
  const valid = new Set(validIds || []);
  const next = cur.filter((id) => valid.has(id));
  // 没剔掉任何一条就返回原数组：调用方多半直接 setState，换引用会白渲染一次。
  return next.length === cur.length ? cur : next;
}

/** 本屏全部可选的 id（去重）。 */
export function allIds(orderedIds) {
  return [...new Set(orderedIds || [])];
}
