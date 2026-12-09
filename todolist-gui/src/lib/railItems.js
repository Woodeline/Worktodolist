// rail 可隐藏项的清单与偏好（外观，不写进 todo.txt —— 红线③）。
//
// 参照现代 AI 客户端的侧栏：点 rail 底部的「⋯」弹出清单，每行右侧一枚图钉 ——
// 钉住 = 留在 rail 上，取消 = 暂时藏起来。清单本身只描述「有哪些按钮」，
// 显隐由 App 按这份偏好投影到活动栏与侧栏图标栏上。
//
// 「⋯」那一枚自己永不可隐藏：它是找回被藏按钮的唯一入口。
import { createConfigStore } from './configStore.js';

export const RAIL_GROUPS = [
  { id: 'shell', label: '外壳' },
  { id: 'view', label: '视图' },
];

export const RAIL_ITEMS = [
  // 活动栏（.tabs）上的外壳动作
  { id: 'appmenu', group: 'shell', label: '应用菜单', icon: 'menu' },
  { id: 'settings', group: 'shell', label: '设置', icon: 'settings' },
  { id: 'tools', group: 'shell', label: '工具', icon: 'toolbox' },
  { id: 'pintop', group: 'shell', label: '窗口置顶', icon: 'pin' },
  { id: 'theme', group: 'shell', label: '主题', icon: 'monitor' },
  // 侧栏（展开态 = 文字目录，收起态 = 图标栏）上的视图入口
  { id: 'today', group: 'view', label: '今日', icon: 'check-circle' },
  { id: 'upcoming', group: 'view', label: '即将到期', icon: 'calendar-clock' },
  { id: 'all', group: 'view', label: '全部', icon: 'grid' },
  { id: 'calendar', group: 'view', label: '日历', icon: 'calendar' },
  { id: 'done', group: 'view', label: '日志', icon: 'history' },
  // 标签：只在收起态出现（展开态侧栏里本来就是分组本身）
  { id: 'labels', group: 'view', label: '标签', icon: 'tag' },
];

export const RAIL_ITEM_IDS = RAIL_ITEMS.map((it) => it.id);

/** 只认清单里的 id：手改过 localStorage 也不会把界面带进未知状态。 */
export function normalizeHidden(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((id) => RAIL_ITEM_IDS.includes(id)))];
}

/** 切换一项的隐藏状态（纯函数，返回新数组）。 */
export function toggleHiddenRailItem(hidden, id) {
  const cur = normalizeHidden(hidden);
  if (!RAIL_ITEM_IDS.includes(id)) return cur;
  return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
}

export function isRailItemHidden(hidden, id) {
  return normalizeHidden(hidden).includes(id);
}

const prefs = createConfigStore({
  key: 'worktodolist.rail-hidden',
  defaults: { hidden: [] },
  normalize: (c) => ({ hidden: normalizeHidden(c && c.hidden) }),
});

/** 读偏好（没配过 = 全部显示）。 */
export function loadHiddenRailItems() {
  return prefs.loadOr().hidden;
}

export function saveHiddenRailItems(hidden) {
  return prefs.save({ hidden: normalizeHidden(hidden) });
}

export function clearHiddenRailItems() {
  return prefs.clear();
}
